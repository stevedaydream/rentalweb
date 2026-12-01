import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { auth, db } from '../firebase/config';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  linkWithPopup,
  type User
} from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { useRouter } from 'vue-router';
import { useUserStore } from './user';
import { takeSmartTag } from '../utils/smartTagLogin';
import { loginDestination } from '../utils/loginDestination';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null);
  const userProfile = ref<any>(null);
  const selectedRole = ref<string | null>(localStorage.getItem('selectedRole'));
  const loading = ref(true);
  const isInitialized = ref(false);
  const router = useRouter();

  // 模擬房東身份（僅 admin 使用）
  const impersonatingLandlord = ref<{ uid: string; name: string; landlordCode: string } | null>(null);
  // 有效 UID：模擬中時回傳被模擬房東的 UID，否則回傳自己的 UID
  const effectiveUid = computed<string>(() => impersonatingLandlord.value?.uid ?? user.value?.uid ?? '');

  const setRole = (role: string) => {
    selectedRole.value = role;
    localStorage.setItem('selectedRole', role);
  };

  const handleAuthSuccess = async (firebaseUser: User) => {
    try {
      const userStore = useUserStore();
      const docRef = doc(db, 'users', firebaseUser.uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const profile = docSnap.data();
        userProfile.value = profile;
        userStore.setProfile(firebaseUser.uid, profile); // 填入快取
        const query = router.currentRoute.value.query;
        const smartTagPath = query.smarttag === '1' ? takeSmartTag() : undefined;
        const targetPath = smartTagPath ?? loginDestination(profile.role, query.redirect);
        router.replace(targetPath).catch(() => {
          window.location.replace(targetPath);
        });
      } else {
        router.push({ name: 'Onboarding' });
      }
    } catch (error) {
      console.error('handleAuthSuccess 讀取 Profile 失敗:', error);
      router.push({ name: 'Onboarding' });
    }
  };

  const loadProfile = async (currentUser: User) => {
    try {
      const userStore = useUserStore();
      const cached = userStore.cache[currentUser.uid];
      if (cached) {
        userProfile.value = cached;
      } else {
        const docRef = doc(db, 'users', currentUser.uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          userProfile.value = docSnap.data();
          userStore.setProfile(currentUser.uid, docSnap.data());
        }
      }
    } catch (e) {
      console.warn('讀取用戶資料受阻:', e);
    }
  };

  const init = async () => {
    if (isInitialized.value) return;

    // authStateReady() 等待 Firebase Auth 確定初始狀態（避免手機上先 fire null 的問題）
    await auth.authStateReady();

    const currentUser = auth.currentUser;
    user.value = currentUser;
    if (currentUser) {
      await loadProfile(currentUser);
    }

    loading.value = false;
    isInitialized.value = true;

    // 監聽後續 auth 狀態變化（登出等）
    onAuthStateChanged(auth, async (currentUser) => {
      const hadUser = !!user.value;
      user.value = currentUser;
      if (!currentUser) {
        userProfile.value = null;
        impersonatingLandlord.value = null;
        // 登入階段中途失效（逾期、他處登出、清除瀏覽資料）時，畫面仍停在受保護頁，
        // 之後每個寫入都會撞 PERMISSION_DENIED 且看不出原因，故主動導回登入。
        // 僅在「原本有人」時導向，避免首次載入尚未還原登入狀態就把人踢走。
        if (hadUser && router.currentRoute.value.meta?.requiresAuth) {
          router.push({ name: 'Login', query: { redirect: router.currentRoute.value.fullPath } });
        }
        return;
      }
      if (!userProfile.value) {
        await loadProfile(currentUser);
      }
    });
  };

  const loginWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await signInWithPopup(auth, provider);
    await handleAuthSuccess(result.user);
  };

  const loginEmail = async (email: string, pass: string) => {
    const result = await signInWithEmailAndPassword(auth, email, pass);
    await handleAuthSuccess(result.user);
  };

  /**
   * 以 Cloud Function 發的一次性 token 登入（租客啟用連結用）。
   *
   * 不走 handleAuthSuccess 的自動導向——啟用流程要先進引導頁設密碼與綁 LINE，
   * 導向時機交給呼叫端決定。
   */
  const loginWithCustomToken = async (token: string) => {
    const result = await signInWithCustomToken(auth, token);
    user.value = result.user;
    setRole('tenant');
    const snap = await getDoc(doc(db, 'users', result.user.uid));
    if (snap.exists()) userProfile.value = snap.data();
    return result.user;
  };

  const registerEmail = async (email: string, pass: string) => {
    const result = await createUserWithEmailAndPassword(auth, email, pass);
    await handleAuthSuccess(result.user);
  };

  const logout = async () => {
    impersonatingLandlord.value = null;
    await signOut(auth);
    user.value = null;
    userProfile.value = null;
    localStorage.removeItem('selectedRole');
    // 清除 user store 快取
    try { useUserStore().clear(); } catch { /* store 可能已銷毀 */ }
    router.replace({ name: 'Identity' });
  };

  const startImpersonation = (landlord: { uid: string; name: string; landlordCode: string }) => {
    impersonatingLandlord.value = landlord;
    router.push({ name: 'LandlordDashboard' });
  };

  const stopImpersonation = () => {
    impersonatingLandlord.value = null;
    router.push({ name: 'AdminDashboard' });
  };

  // 是否為房東建立的帳號（用手機+身分證登入的租客）
  const isLandlordCreated = computed(() => userProfile.value?.isLandlordCreated === true);

  // 是否已綁定 Google
  const hasGoogleLinked = computed(() =>
    user.value?.providerData.some(p => p.providerId === 'google.com') ?? false
  );

  // 綁定 Google 帳號（linkWithPopup）
  const linkWithGoogle = async () => {
    if (!user.value) throw new Error('尚未登入');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const result = await linkWithPopup(user.value, provider);
    // 同步更新 Firestore，標記已綁定
    await updateDoc(doc(db, 'users', user.value.uid), { googleLinked: true });
    return result;
  };

  return {
    user,
    userProfile,
    selectedRole,
    loading,
    isInitialized,
    impersonatingLandlord,
    effectiveUid,
    init,
    setRole,
    loginWithGoogle,
    loginEmail,
    loginWithCustomToken,
    registerEmail,
    logout,
    startImpersonation,
    stopImpersonation,
    isLandlordCreated,
    hasGoogleLinked,
    linkWithGoogle,
  };
});