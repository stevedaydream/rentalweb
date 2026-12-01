<template>
  <main class="service-page mx-auto max-w-3xl space-y-5 p-5 sm:p-8" data-sentry-block>
    <ServicePageHeading
:role="result?.access === 'tenant' ? 'tenant' : 'public'"
      :title="result?.name || (result ? '房間生活指南' : 'SmartTag')" />
    <p v-if="loading" role="status">讀取標籤中…</p>
    <p v-else-if="failed" role="status">這個標籤目前無法使用。</p>
    <template v-if="!loading && result">
      <section v-if="result.kind === 'room'" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="mb-3 text-lg font-bold">生活資訊</h2>
        <dl class="space-y-4">
          <div v-for="[field, label] in guideFields" :key="field">
            <dt class="font-medium">{{ label }}</dt>
            <dd class="whitespace-pre-wrap break-words text-sm">{{ result.guide?.[field] || '未設定' }}</dd>
          </div>
          <div v-if="result.guide?.source">
            <dt class="font-medium">資料來源</dt>
            <dd class="break-words text-sm">{{ result.guide.source }} · {{ result.guide.checkedOn }}</dd>
          </div>
        </dl>
      </section>
      <section v-if="result.wifi?.ssid" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="text-lg font-bold">Wi-Fi</h2>
        <p class="mt-2 break-words">{{ result.wifi.ssid }}</p>
        <button
v-if="result.wifi.password" class="mt-2 underline" type="button"
          :aria-expanded="showPassword" @click="showPassword = !showPassword">
          {{ showPassword ? '隱藏密碼' : '顯示密碼' }}
        </button>
        <p v-if="showPassword" class="break-all">{{ result.wifi.password }}</p>
      </section>
      <section v-if="result.equipment?.length" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="text-lg font-bold">房內設備</h2>
        <ul class="mt-3 space-y-3">
          <li v-for="(asset, index) in result.equipment" :key="index">
            <p class="font-medium">{{ asset.name }} <span class="text-sm">{{ asset.category }}</span></p>
            <p v-if="asset.manual" class="whitespace-pre-wrap break-words text-sm">{{ asset.manual }}</p>
          </li>
        </ul>
      </section>
      <section v-if="result.lease" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="text-lg font-bold">我的租期</h2>
        <p class="my-3">{{ result.lease.start }} 至 {{ result.lease.end }}，剩餘 {{ result.lease.remainingDays }} 天</p>
        <nav class="flex flex-wrap gap-4 underline" aria-label="租客服務">
          <RouterLink :to="{ name: 'TenantMyContract' }">我的合約與規範</RouterLink>
          <RouterLink :to="{ name: 'TenantBills' }">帳單與繳費</RouterLink>
          <RouterLink :to="{ name: 'ContactLandlord' }">聯絡房東</RouterLink>
          <RouterLink :to="{ name: 'TenantRepairs' }">報修</RouterLink>
          <RouterLink :to="{ name: 'TenantInspection' }">入住與退租點交</RouterLink>
        </nav>
      </section>
      <section v-if="result.kind === 'asset'" class="space-y-3 rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <p v-if="result.category || result.brand || result.model">{{ [result.category, result.brand, result.model].filter(Boolean).join(' · ') }}</p>
        <h2 class="text-lg font-bold">使用說明</h2>
        <p class="whitespace-pre-wrap break-words">{{ result.manual || '未設定' }}</p>
        <button
v-if="result.access === 'tenant' && !reporting" type="button" class="underline"
          @click="startRepair">報修這件設備</button>
        <form v-if="reporting" class="space-y-3" @submit.prevent="submitRepair">
          <label class="block">主旨 <input v-model="repair.title" required maxlength="100" class="tag-field"></label>
          <label class="block">問題說明 <textarea v-model="repair.description" required maxlength="2000" class="tag-field" rows="3" /></label>
          <label class="block">緊急程度
            <select v-model="repair.priority" class="tag-field">
              <option value="low">一般</option><option value="medium">緊急</option><option value="high">非常緊急</option>
            </select>
          </label>
          <button type="submit" :disabled="submitting" class="rounded-lg bg-gold-600 px-4 py-2 font-medium text-white disabled:opacity-50">送出報修</button>
        </form>
        <p v-if="repairMessage" role="status">{{ repairMessage }}</p>
        <RouterLink v-if="repaired" class="underline" :to="{ name: 'TenantRepairs' }">查看報修紀錄</RouterLink>
      </section>
      <RoomLayout v-if="result.layoutRoomId" :room-id="result.layoutRoomId" />
      <section v-if="result.instructions" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="text-lg font-bold">使用說明</h2>
        <p class="whitespace-pre-wrap break-words">{{ result.instructions }}</p>
      </section>
      <section v-if="result.occupantName" class="rounded-xl border border-gray-200 p-5 dark:border-gray-700">
        <h2 class="text-lg font-bold">目前承租人</h2>
        <p class="my-2">{{ result.occupantName }}</p>
        <RouterLink class="underline" :to="{ name: 'TenantList' }">租客管理</RouterLink>
      </section>
      <RouterLink
v-if="result.roomId" class="underline"
        :to="{ name: 'SmartTagManagement', query: { room: result.roomId, asset: result.assetId, ops: result.targetId ? '1' : undefined, opsTarget: result.targetId ? result.kind + '/' + result.targetId : undefined } }">
        {{ result.kind === 'asset' ? '管理設備' : result.kind === 'room' ? '管理門牌' : '管理標的' }}
      </RouterLink>
    </template>
    <button
v-if="!loading && !authStore.user" type="button" class="rounded-lg bg-gold-600 px-4 py-2 font-medium text-white"
      @click="login">登入查看租住資訊</button>
    <p v-if="loginError" role="alert">瀏覽器無法保存回跳位置，登入後請重新掃描標籤。</p>
  </main>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import RoomLayout from '../components/smarttag/RoomLayout.vue'
import ServicePageHeading from '../components/ServicePageHeading.vue'
import { useAuthStore } from '../stores/auth'
import { smartTag, type Resolution } from '../services/smartTag'
import { rememberSmartTag } from '../utils/smartTagLogin'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const result = ref<Resolution>()
const loading = ref(true)
const failed = ref(false)
const loginError = ref(false)
const showPassword = ref(false)
const reporting = ref(false)
const submitting = ref(false)
const repaired = ref(false)
const repairMessage = ref('')
const repair = reactive({ title: '', description: '', priority: 'low', requestId: '' })
const guideFields = [
  ['transport', '交通'], ['shops', '商店'], ['medical', '醫療'], ['trash', '垃圾清運與分類'],
] as const

watch([() => route.params.token, () => authStore.user?.uid], async ([token], _, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  result.value = undefined
  showPassword.value = false
  reporting.value = false
  repaired.value = false
  repairMessage.value = ''
  failed.value = false
  loginError.value = false
  loading.value = true
  try {
    const resolved = await smartTag<Resolution>('resolve', { token })
    if (!stale) result.value = resolved
  } catch {
    if (!stale) failed.value = true
  } finally {
    if (!stale) loading.value = false
  }
}, { immediate: true })

async function login() {
  if (!rememberSmartTag(route.path)) {
    loginError.value = true
    return
  }
  await router.push({ name: 'Login', query: { smarttag: '1' } })
}
function startRepair() {
  Object.assign(repair, { title: result.value?.name || '', description: '', priority: 'low', requestId: globalThis.crypto.randomUUID() })
  reporting.value = true
}
async function submitRepair() {
  const current = result.value
  if (!current?.assetId) return
  submitting.value = true
  repairMessage.value = ''
  try {
    await smartTag('repair', { ...repair, assetId: current.assetId })
    if (current !== result.value) return
    reporting.value = false
    repaired.value = true
    repairMessage.value = '已送出報修。'
  } catch {
    if (current === result.value) repairMessage.value = '未能確認送出，請再試一次。'
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
@reference "../style.css";
.tag-field { @apply mt-1 block w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2 dark:border-gray-600; }
</style>
