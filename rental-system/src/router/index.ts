// [修改開始]：src/router/index.ts
import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { useFeatureFlagStore } from '../stores/featureFlags';
import { takeSmartTag } from '../utils/smartTagLogin';
import { featureForRoute } from '../utils/featureFlags';
import { auth, db } from '../firebase/config';
import { doc, getDoc } from 'firebase/firestore';

// 視圖組件導入
const Identity = () => import('../views/auth/Identity.vue');
const Login = () => import('../views/auth/Login.vue');
const ActivateTenant = () => import('../views/auth/ActivateTenant.vue');
const TenantWelcome = () => import('../views/tenant/Welcome.vue');
const Register = () => import('../views/auth/Register.vue');
const Onboarding = () => import('../views/auth/Onboarding.vue');
const TenantOnboardForm = () => import('../views/auth/TenantOnboardForm.vue');

const LandlordLayout = () => import('../layouts/LandlordLayout.vue');
const TenantLayout = () => import('../layouts/TenantLayout.vue');
const SuperAdminLayout = () => import('../layouts/SuperAdminLayout.vue');

const LandlordDashboard = () => import('../views/landlord/Dashboard.vue');
const RoomManagement = () => import('../views/landlord/RoomManagement.vue');
const TenantList = () => import('../views/landlord/TenantList.vue');
const Financials = () => import('../views/landlord/Financials.vue');
const MeterReading = () => import('../views/landlord/MeterReading.vue');
const MeterReadingHistory = () => import('../views/landlord/MeterReadingHistory.vue');
const RepairRequests = () => import('../views/landlord/RepairRequests.vue');
const LandlordAnnouncements = () => import('../views/landlord/Announcements.vue');
const Contract = () => import('../views/landlord/Contract.vue');
const Receipts = () => import('../views/landlord/Receipts.vue');
const LandlordSettings = () => import('../views/landlord/Settings.vue');
const LandlordDataImport = () => import('../views/landlord/DataImport.vue');
const LandlordHistoricalImport = () => import('../views/landlord/HistoricalImport.vue');
const LandlordMessages = () => import('../views/landlord/Messages.vue');
const InvestmentCalculator = () => import('../views/landlord/InvestmentCalculator.vue');
const LandlordBuildingInfo = () => import('../views/landlord/BuildingInfo.vue');
const OnboardingMode = () => import('../views/landlord/OnboardingMode.vue');

const TenantDashboard = () => import('../views/tenant/Dashboard.vue');
const TenantBills = () => import('../views/tenant/Bills.vue');
const TenantAnnouncements = () => import('../views/tenant/Announcements.vue');
const TenantRepairs = () => import('../views/tenant/Repairs.vue');
const TenantContact = () => import('../views/tenant/Contact.vue');
const TenantBuildingInfo = () => import('../views/tenant/BuildingInfo.vue');
const TenantMyContract = () => import('../views/tenant/MyContract.vue');

const AdminLogin = () => import('../views/admin/AdminLogin.vue');
const AdminDashboard = () => import('../views/admin/OperationsDashboard.vue');

const AdminDatabase = () => import('../views/admin/DatabaseManagement.vue');

const AdminFeatureFlags = () => import('../views/admin/FeatureFlags.vue');
const Maintenance = () => import('../views/Maintenance.vue');

const RoomExplore = () => import('../views/explore/RoomExplore.vue');
const LandlordProfile = () => import('../views/explore/LandlordProfile.vue');
const LandlordReviews = () => import('../views/landlord/Reviews.vue');
const Guide = () => import('../views/Guide.vue');
const SignContract = () => import('../views/SignContract.vue');

const routes = [
  { path: '/', name: 'Identity', component: Identity },
  { path: '/login', name: 'Login', component: Login },
  { path: '/t/:token', name: 'SmartTag', component: () => import('../views/SmartTag.vue') },
  { path: '/register', name: 'Register', component: Register },
  { path: '/onboarding', name: 'Onboarding', component: Onboarding, meta: { requiresAuth: true } },
  { path: '/onboard/:code', name: 'TenantOnboard', component: TenantOnboardForm }, // 公開填表（免登入）
  { path: '/activate/:code', name: 'ActivateTenant', component: ActivateTenant }, // 帳號啟用（免登入）
  { path: '/sign/:code', name: 'SignContract', component: SignContract }, // 遠端簽約（免登入）
  { path: '/explore', name: 'RoomExplore', component: RoomExplore },
  { path: '/explore/landlord/:landlordId', name: 'LandlordProfile', component: LandlordProfile },
  { path: '/guide', name: 'Guide', component: Guide }, // 操作說明（免登入）
  { path: '/admin/login', name: 'AdminLogin', component: AdminLogin },
  { path: '/service-suspended', name: 'ServiceSuspended', component: () => import('../views/ServiceSuspended.vue'), meta: { requiresAuth: true } },
  
  // 房東系統
  {
    path: '/landlord',
    component: LandlordLayout,
    meta: { requiresAuth: true, role: 'landlord' },
    children: [
      { path: 'dashboard', name: 'LandlordDashboard', component: LandlordDashboard },
      { path: 'support', name: 'LandlordSupport', component: () => import('../views/PlatformSupport.vue') },
      { path: 'messages', name: 'LandlordMessages', component: LandlordMessages },
      { path: 'rooms', name: 'RoomManagement', component: RoomManagement },
      { path: 'smarttag', name: 'SmartTagManagement', component: () => import('../views/landlord/SmartTagManagement.vue') },
      { path: 'tenants', name: 'TenantList', component: TenantList },
      { path: 'announcements', name: 'LandlordAnnouncements', component: LandlordAnnouncements },
      { path: 'financials', name: 'Financials', component: Financials },
      { path: 'meter-reading', name: 'MeterReading', component: MeterReading },
      { path: 'meter-history', name: 'MeterReadingHistory', component: MeterReadingHistory },
      { path: 'repairs', name: 'RepairRequests', component: RepairRequests },
      { path: 'settings', name: 'Settings', component: LandlordSettings },
      { path: 'data-import', name: 'LandlordDataImport', component: LandlordDataImport },
      { path: 'historical-import', name: 'LandlordHistoricalImport', component: LandlordHistoricalImport },
      { path: 'contract', name: 'Contract', component: Contract },
      { path: 'receipts', name: 'Receipts', component: Receipts },
      { path: 'investment', name: 'InvestmentCalculator', component: InvestmentCalculator },
      { path: 'building-info', name: 'LandlordBuildingInfo', component: LandlordBuildingInfo },
      { path: 'reviews', name: 'LandlordReviews', component: LandlordReviews },
      { path: 'maintenance', name: 'LandlordMaintenance', component: Maintenance },
    ]
  },

  // 租客上線（全螢幕獨立模式，換掉房東後台 chrome）
  {
    path: '/landlord/onboarding/:tenantId?',
    name: 'OnboardingMode',
    component: OnboardingMode,
    meta: { requiresAuth: true, role: 'landlord' },
  },

  // 雙方點交（全螢幕獨立模式：租客那一輪要把裝置交出去，不能有側邊選單）
  {
    path: '/landlord/inspection/:inspectionId',
    name: 'InspectionSession',
    component: () => import('../views/landlord/InspectionSession.vue'),
    meta: { requiresAuth: true, role: 'landlord' },
  },

  // 租客系統
  {
    path: '/tenant',
    component: TenantLayout,
    meta: { requiresAuth: true, role: 'tenant' },
    children: [
      { path: 'dashboard', name: 'TenantDashboard', component: TenantDashboard },
      { path: 'bills', name: 'TenantBills', component: TenantBills },
      { path: 'announcements', name: 'TenantAnnouncements', component: TenantAnnouncements },
      { path: 'repairs', name: 'TenantRepairs', component: TenantRepairs },
      { path: 'contact', name: 'ContactLandlord', component: TenantContact },
      { path: 'building-info', name: 'TenantBuildingInfo', component: TenantBuildingInfo },
      { path: 'contract', name: 'TenantMyContract', component: TenantMyContract },
      { path: 'inspection', name: 'TenantInspection', component: () => import('../views/tenant/Inspection.vue') },
      { path: 'maintenance', name: 'TenantMaintenance', component: Maintenance },
      // 帳號設定性質，比照儀表板不納入功能維護開關——關掉會讓租客連改密碼都做不到
      { path: 'profile', name: 'TenantProfile', component: () => import('../views/tenant/Profile.vue') },
    ]
  },
  {
    // 首次啟用後的引導頁。刻意不掛在 TenantLayout 下——引導流程不該出現
    // 側邊選單，否則租客會直接點走而跳過綁定
    path: '/tenant/welcome',
    name: 'TenantWelcome',
    component: TenantWelcome,
    meta: { requiresAuth: true, role: 'tenant' },
  },

  // 管理員系統
  {
    path: '/admin',
    component: SuperAdminLayout,
    meta: { requiresAuth: true, role: 'admin' },
    children: [
      { path: 'dashboard', name: 'AdminDashboard', component: AdminDashboard },
      { path: '', redirect: '/admin/dashboard' },
      { path: 'manage/:kind', name: 'AdminOperationsList', component: () => import('../views/admin/OperationsList.vue') },
      { path: 'record/:kind/:key', name: 'AdminOperationsDetail', component: () => import('../views/admin/OperationsDetail.vue') },
      { path: 'create/:kind', name: 'AdminOperationsCreate', component: () => import('../views/admin/OperationsCreate.vue') },
      { path: 'support', name: 'AdminSupport', component: () => import('../views/PlatformSupport.vue') },
      { path: 'audit', name: 'AdminAudit', component: () => import('../views/admin/OperationsAudit.vue') },
      { path: 'maintenance', name: 'AdminMaintenance', component: () => import('../views/admin/OperationsMaintenance.vue') },
      { path: 'landlords', name: 'AdminLandlords', redirect: '/admin/manage/users' },
      { path: 'tenants', name: 'AdminTenants', redirect: '/admin/manage/tenants' },
      { path: 'database', name: 'AdminDatabase', component: AdminDatabase },
      { path: 'features', name: 'AdminFeatureFlags', component: AdminFeatureFlags },
      {
        path: 'simulator',
        name: 'SystemSimulator',
        component: () => import('../views/admin/SystemSimulator.vue')
      },
    ]
  },

  // 自動分流導向
  {
    path: '/dashboard',
    name: 'Dashboard',
    redirect: () => {
      const authStore = useAuthStore();
      const role = authStore.userProfile?.role;
      if (role === 'landlord') return { name: 'LandlordDashboard' };
      if (role === 'tenant') return { name: 'TenantDashboard' };
      if (role === 'admin') return { name: 'AdminDashboard' };
      return authStore.user ? { name: 'Onboarding' } : { name: 'Identity' };
    }
  },

  // 404 catch-all（必須放最後）
  {
    path: '/:pathMatch(.*)*',
    name: 'NotFound',
    component: () => import('../views/NotFound.vue')
  }
];

const router = createRouter({
  history: createWebHistory(),
  routes
});

// 路由守衛核心
router.beforeEach(async (to, _from, next) => {
  const authStore = useAuthStore();

  if (!authStore.isInitialized) {
    await authStore.init();
  }

  const firebaseUser = auth.currentUser;
  const isAuthenticated = !!firebaseUser;

  if (isAuthenticated && firebaseUser && !authStore.userProfile) {
    try {
      const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (snap.exists()) authStore.userProfile = snap.data();
    } catch {}
  }

  if (to.name === 'RoomExplore' || to.name === 'LandlordProfile') return next();
  const isAuthPage = ['Identity', 'Login', 'Register', 'AdminLogin'].includes(to.name as string);
  if (isAuthenticated && isAuthPage) {
    if (to.name === 'Login' && to.query.smarttag === '1') {
      const destination = takeSmartTag();
      if (destination) return next(destination);
    }
    const userRole = authStore.userProfile?.role;
    if (userRole === 'landlord') return next({ name: 'LandlordDashboard' });
    if (userRole === 'tenant') return next({ name: 'TenantDashboard' });
    if (userRole === 'admin') return next({ name: 'AdminDashboard' });
    return next({ name: 'Onboarding' });
  }

  if (to.meta.requiresAuth && !isAuthenticated) {
    console.warn('[Guard] 未登入，導向 Login');
    return next({ name: 'Login', query: { redirect: to.fullPath } });
  }

  if (['AdminDatabase', 'SystemSimulator'].includes(String(to.name)) && !import.meta.env.DEV) return next({ name: 'AdminMaintenance' });
  if (isAuthenticated && to.meta.requiresAuth && authStore.userProfile?.role !== 'admin'
      && !['ServiceSuspended', 'LandlordSupport'].includes(String(to.name))) {
    const profile = authStore.userProfile;
    const lid = profile?.role === 'landlord' ? firebaseUser!.uid : profile?.landlordId;
    if (lid) {
      try {
        const state = (await getDoc(doc(db, 'platform_accounts', lid))).data();
        if (state?.archived || ['all', 'deleting', 'deleted'].includes(state?.mode) || (profile?.role === 'landlord' && state?.mode === 'landlord')) return next({ name: 'ServiceSuspended' });
      } catch { return next({ name: 'ServiceSuspended' }); }
    }
  }

  if (isAuthenticated && to.meta.role) {
    const userRole = authStore.userProfile?.role;
    const requiredRole = to.meta.role as string;

    if (userRole !== requiredRole) {
      if (userRole === 'admin' && requiredRole === 'landlord' && authStore.impersonatingLandlord) {
        return next();
      }
      console.warn(`[Guard] 角色不符，目前是: ${userRole}`);
      if (userRole === 'landlord') return next({ name: 'LandlordDashboard' });
      if (userRole === 'tenant') return next({ name: 'TenantDashboard' });
      if (userRole === 'admin') return next({ name: 'AdminDashboard' });
      return next({ name: 'Identity' });
    }
  }

  // 維護開關：被管理員關掉的功能，直接輸入網址也擋在維修頁
  if (isAuthenticated) {
    const target = featureForRoute(to.name);
    if (target) {
      const flags = useFeatureFlagStore();
      await flags.ensureLoaded();
      if (flags.isDisabled(target.role, target.feature.id)) {
        const page = target.role === 'landlord' ? 'LandlordMaintenance' : 'TenantMaintenance';
        if (to.name === page) return next();
        return next({ name: page, query: { f: target.feature.label } });
      }
    }
  }

  next();
});

export default router;
// [修改結束]
