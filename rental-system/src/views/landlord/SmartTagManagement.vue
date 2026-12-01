<template>
  <div class="service-page mx-auto max-w-6xl space-y-5" data-sentry-block>
    <ServicePageHeading role="landlord" title="數位門牌與設備" :links="[{ label: '返回房源管理', to: '/landlord/rooms' }]" />
    <p v-if="plan && plan !== 'pilot'" class="text-sm">SmartTag 方案 · {{ plan === 'doorplate' ? '門牌' : '物業管理' }}</p>
    <p v-if="loading" role="status">讀取房源中…</p>
    <p v-else-if="!available" role="status">{{ notice || '此帳號尚未開放 SmartTag。' }}</p>
    <p v-else-if="!rooms.length">請先在房源管理將房間指派至建物。</p>

    <template v-if="available && rooms.length">
      <div class="grid gap-3 sm:grid-cols-2">
        <div>
          <label for="smarttag-room">房間</label>
          <select id="smarttag-room" v-model="roomId" class="field" :disabled="busy">
            <option v-for="room in rooms" :key="room.id" :value="room.id">{{ room.name }}</option>
          </select>
        </div>
        <div>
          <label for="smarttag-item">管理項目</label>
          <select id="smarttag-item" v-model="selected" class="field" :disabled="busy || refreshing">
            <option value="">房間門牌</option>
            <optgroup v-if="assets.length" label="設備">
              <option v-for="asset in assets" :key="asset.id" :value="asset.id">{{ asset.name }}{{ asset.status === 'archived' ? '（已報廢）' : '' }}</option>
            </optgroup>
            <option value="new">新增設備</option>
          </select>
        </div>
      </div>

      <p v-if="notice" role="status" class="rounded-lg border border-gray-200 p-3 dark:border-gray-700">{{ notice }}</p>
      <p v-if="refreshing" role="status">讀取資料中…</p>
      <div v-else-if="details" class="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <form v-if="!selected" class="panel space-y-4" @submit.prevent="saveGuide">
          <h2 class="text-lg font-bold">房間生活指南</h2>
          <p class="text-sm">公開欄位可供持有門牌連結的訪客查看。請避免填入房號、住戶姓名、電話或密碼。</p>
          <label v-for="[field, label] in guideFields" :key="field" class="block">{{ label }}
            <textarea v-model="guide[field]" class="field" maxlength="1000" rows="2" />
          </label>
          <details class="space-y-2 rounded border border-gray-300 p-3 dark:border-gray-700">
            <summary>查詢臺北市官方垃圾清運點</summary>
            <label>行政區 <select v-model="trash.district" class="field">
              <option value="">選擇行政區</option><option v-for="district in districts" :key="district">{{ district }}</option>
            </select></label>
            <label>里別或地點 <input v-model="trash.keyword" maxlength="60" class="field"></label>
            <button type="button" class="secondary" :disabled="trash.loading" @click="lookupTrash">查詢點位</button>
            <p v-if="trash.message" role="status">{{ trash.message }}</p>
            <ul class="space-y-2">
              <li v-for="(stop, index) in trash.stops" :key="index">
                <button type="button" class="text-left underline" @click="useStop(stop)">
                  {{ stop.address }} · {{ stop.start }}–{{ stop.end }}
                </button>
              </li>
            </ul>
          </details>
          <div class="grid gap-3 sm:grid-cols-2">
            <label>官方來源 <input v-model="guide.source" class="field" maxlength="300"></label>
            <label>資料核對日期 <input v-model="guide.checkedOn" type="date" class="field"></label>
          </div>
          <label class="flex items-center gap-2"><input v-model="guide.published" type="checkbox">發布以上生活資訊</label>
          <fieldset class="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-700">
            <legend class="sr-only">租客 Wi-Fi</legend>
            <h3 class="font-bold">租客 Wi-Fi</h3>
            <div class="grid gap-3 sm:grid-cols-2">
              <label>網路名稱 <input v-model="guide.ssid" class="field" maxlength="64" autocomplete="off"></label>
              <label>密碼 <input v-model="guide.password" type="password" class="field" maxlength="128" autocomplete="new-password"></label>
            </div>
            <label class="flex items-center gap-2"><input v-model="guide.shareWifi" type="checkbox">分享給目前的承租人</label>
            <p class="text-sm">退租後門牌會取消租客權限。請同時更換實體 Wi-Fi 密碼。</p>
          </fieldset>
          <button class="primary" type="submit" :disabled="busy">儲存指南</button>
        </form>

        <div v-else class="space-y-5">
          <form class="panel space-y-4" @submit.prevent="saveAsset">
            <h2 class="text-lg font-bold">{{ selected === 'new' ? '新增設備' : form.name }}</h2>
            <fieldset :disabled="busy || details.asset?.status === 'archived'" class="space-y-4">
              <div class="grid gap-3 sm:grid-cols-2">
                <label v-for="[field, label, max] in assetTextFields" :key="field">{{ label }}
                  <input v-model="form[field]" class="field" :maxlength="max" :required="field === 'name'">
                </label>
                <label>購入日 <input v-model="form.purchaseDate" type="date" class="field"></label>
                <label>保固到期日 <input v-model="form.warrantyEnd" type="date" class="field"></label>
                <label>購入成本 <input v-model.number="form.cost" type="number" class="field" min="0" max="100000000" step=".01"></label>
              </div>
              <label class="block">使用說明 <textarea v-model="form.manual" class="field" maxlength="2000" rows="3" /></label>
              <div class="space-y-2">
                <img v-if="form.photo ?? details.asset?.photo" :src="form.photo ?? details.asset?.photo" alt="設備照片" class="max-h-48 max-w-full rounded-lg object-contain">
                <label class="block">照片（JPEG、PNG 或 WebP，最多 290 KB）
                  <input class="field" type="file" accept="image/jpeg,image/png,image/webp" @change="attachPhoto">
                </label>
                <button v-if="form.photo || details.asset?.photo" type="button" class="underline" @click="form.photo = ''">移除照片</button>
              </div>
              <button type="submit" class="primary">儲存設備</button>
            </fieldset>
            <p v-if="details.asset?.status === 'archived'">此設備已報廢。</p>
          </form>
          <section v-if="details.asset" class="panel space-y-4">
            <h2 class="text-lg font-bold">調度與履歷</h2>
            <form v-if="details.asset.status !== 'archived'" class="space-y-3" @submit.prevent="transfer">
              <label class="block">移至房間
                <select v-model="destination" class="field" required>
                  <option value="" disabled>選擇房間</option>
                  <option v-for="room in rooms.filter(item => item.id !== roomId)" :key="room.id" :value="room.id">{{ room.name }}</option>
                </select>
              </label>
              <div class="flex flex-wrap gap-3">
                <button type="submit" class="secondary" :disabled="busy || !destination">調度設備</button>
                <button type="button" class="secondary" :disabled="busy" @click="archive">報廢設備</button>
              </div>
            </form>
            <ul class="space-y-2 text-sm">
              <li v-for="(event, index) in details.history" :key="index">
                {{ actionLabels[event.action] ?? event.action }} · {{ formatDate(event.at) }}
                <span v-if="event.action === 'transferAsset'">{{ roomName(event.fromRoomId) }} → {{ roomName(event.roomId) }}</span>
              </li>
            </ul>
          </section>
        </div>

        <section v-if="selected !== 'new' && details.asset?.status !== 'archived'" class="panel space-y-4">
          <h2 class="text-lg font-bold">NFC 與備用 QR 碼</h2>
          <p>{{ details.tagStatus ? tagLabels[details.tagStatus] : '尚無標籤' }}</p>
          <div class="flex flex-wrap gap-2">
            <button type="button" class="primary" :disabled="busy" @click="issue">
              {{ details.tagStatus && details.tagStatus !== 'revoked' ? '換發標籤' : '發行標籤' }}
            </button>
            <button
v-if="details.tagStatus && details.tagStatus !== 'revoked'" type="button" class="secondary"
              :disabled="busy" @click="revoke('disabled')">停用</button>
            <button
v-if="details.tagStatus && details.tagStatus !== 'revoked'" type="button" class="secondary"
              :disabled="busy" @click="revoke('lost')">標記遺失</button>
          </div>
          <div v-if="issuedUrl" class="space-y-3">
            <p class="text-sm">請先保存連結與 QR 碼。離開後，系統只保留雜湊值。</p>
            <label class="block">NDEF 網址 <input readonly :value="issuedUrl" class="field" @focus="selectText"></label>
            <img :src="qrUrl" alt="標籤的備用 QR 碼" width="180" height="180" class="rounded bg-white">
            <a :href="qrUrl" download="smarttag-qr.gif" class="underline">下載 QR 碼</a>
          </div>
          <form v-if="details.tagStatus === 'pending'" class="space-y-3" @submit.prevent="activate">
            <label class="block">讀回的標籤網址
              <input v-model="readBack" type="url" required class="field" autocomplete="off" placeholder="貼上手機讀到的網址">
            </label>
            <button type="submit" class="secondary" :disabled="busy">驗證並啟用</button>
          </form>
        </section>
      </div>
      <template v-if="plan !== 'doorplate' && roomId && details">
        <details :open="layoutOpen" class="space-y-3" @toggle="layoutOpen = disclosureOpen($event)">
          <summary class="cursor-pointer font-semibold">房間 2D 配置</summary>
          <RoomLayout v-if="layoutOpen" :key="roomId" :room-id="roomId" :assets="assets" editable />
        </details>
        <details :open="opsOpen" class="space-y-3" @toggle="opsOpen = disclosureOpen($event)">
          <summary class="cursor-pointer font-semibold">庫存、保養與批量標籤</summary>
          <SmartTagOperations
            v-if="opsOpen" :key="roomId" :room-id="roomId" :assets="assets"
            :initial-target="typeof route.query.opsTarget === 'string' ? route.query.opsTarget : undefined" />
        </details>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import RoomLayout from '../../components/smarttag/RoomLayout.vue'
import SmartTagOperations from '../../components/smarttag/SmartTagOperations.vue'
import ServicePageHeading from '../../components/ServicePageHeading.vue'
import { smartTag, type AssetFields, type Guide, type Management, type Wifi } from '../../services/smartTag'
import { getRooms } from '../../services/roomService'
import { useAuthStore } from '../../stores/auth'
import { toQrDataUrl } from '../../utils/qr'
import type { Room } from '../../types'

const route = useRoute()
const layoutOpen = ref(false)
const opsOpen = ref(route.query.ops === '1')
const disclosureOpen = (event: globalThis.Event) => (event.currentTarget as globalThis.HTMLDetailsElement).open
watch(() => route.query.ops, value => { if (value === '1') opsOpen.value = true })
const authStore = useAuthStore()
const rooms = ref<Room[]>([])
const roomId = ref('')
const selected = ref('')
const destination = ref('')
const available = ref(false)
const plan = ref<'pilot' | 'doorplate' | 'operations'>()
const loading = ref(true)
const refreshing = ref(false)
const busy = ref(false)
const notice = ref('')
const roomDetails = ref<Management>()
const details = ref<Management>()
const assets = computed(() => roomDetails.value?.assets ?? [])
const issuedUrl = ref('')
const readBack = ref('')
const qrUrl = computed(() => toQrDataUrl(issuedUrl.value))
const tagLabels = { active: '使用中', pending: '待寫入驗證', revoked: '已停用' }
const actionLabels: Record<string, string> = {
  createAsset: '新增', updateAsset: '修改', transferAsset: '調度', archiveAsset: '報廢',
}
type TrashStop = { address: string; start: string; end: string }
const districts = ['松山區', '信義區', '大安區', '中山區', '中正區', '大同區', '萬華區', '文山區', '南港區', '內湖區', '士林區', '北投區']
const trash = reactive({ district: '', keyword: '', loading: false, message: '', stops: [] as TrashStop[], source: '', checkedOn: '' })
async function lookupTrash() {
  const currentRoom = roomId.value
  trash.loading = true
  trash.message = ''
  trash.stops = []
  try {
    const results = await smartTag<{ stops: TrashStop[]; source: string; checkedOn: string }>('trashLookup', {
      district: trash.district, keyword: trash.keyword,
    })
    if (roomId.value !== currentRoom) return
    Object.assign(trash, results)
    if (!results.stops.length) trash.message = '找不到點位，請調整關鍵字。'
  } catch (reason) {
    if (roomId.value === currentRoom) trash.message = reason instanceof Error ? reason.message : '暫時無法查詢。'
  } finally { trash.loading = false }
}
function useStop(stop: TrashStop) {
  guide.trash = `${stop.address}，${stop.start}–${stop.end}。清運日、分類與臨時停收以臺北市環保局公告為準。`
  guide.source = trash.source
  guide.checkedOn = trash.checkedOn
}
const guideFields = [
  ['transport', '交通'], ['shops', '商店'], ['medical', '醫療'], ['trash', '垃圾清運與分類'],
] as const
const assetTextFields = [
  ['name', '名稱', 100], ['category', '分類', 80], ['brand', '品牌', 80],
  ['model', '型號', 80], ['serial', '序號', 100],
] as const
const emptyGuide = () => ({
  transport: '', shops: '', medical: '', trash: '', source: '', checkedOn: '',
  published: false, ssid: '', password: '', shareWifi: false,
})
const emptyAsset = () => ({
  name: '', category: '', brand: '', model: '', serial: '', purchaseDate: '', warrantyEnd: '', cost: null, manual: '',
})
const guide = reactive<Guide & Wifi & { shareWifi: boolean }>(emptyGuide())
const form = reactive<Omit<AssetFields, 'cost'> & { cost: number | string | null }>(emptyAsset())
const target = () => selected.value && selected.value !== 'new'
  ? { targetType: 'asset', targetId: selected.value }
  : { targetType: 'room', targetId: roomId.value }

const roomName = (id: string | null) => rooms.value.find(room => room.id === id)?.name ?? '原房間'
const formatDate = (value: string) => value ? new Intl.DateTimeFormat('zh-TW', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Taipei',
}).format(new Date(value)) : ''

let generation = 0
async function refresh() {
  if (!roomId.value) return
  const ticket = ++generation
  const chosenRoom = roomId.value
  const assetTarget = target()
  refreshing.value = true
  details.value = undefined
  try {
    const current = await smartTag<Management>('manage', { targetId: chosenRoom })
    if (ticket !== generation) return
    roomDetails.value = current
    if (assetTarget.targetType === 'asset' && !current.assets.some(asset => asset.id === assetTarget.targetId)) {
      selected.value = ''
      return
    }
    const selection = assetTarget.targetType === 'asset'
      ? await smartTag<Management>('manage', assetTarget) : current
    if (ticket !== generation) return
    details.value = selection
    const { publicGuide, privateGuide, asset } = selection
    const guideDefaults = emptyGuide()
    Object.assign(guide, Object.fromEntries(Object.entries(guideDefaults).map(([key, value]) => [
      key, publicGuide?.[key as keyof Guide] ?? privateGuide?.[key as keyof typeof privateGuide] ?? value,
    ])))
    const assetInput = Object.fromEntries(Object.keys(emptyAsset()).map(key => [key, asset?.[key as keyof AssetFields]]))
    Object.assign(form, emptyAsset(), asset ? assetInput : {}, { photo: undefined })
  } catch {
    if (ticket === generation) notice.value = '無法載入資料，請檢查權限後重試。'
  } finally {
    if (ticket === generation) refreshing.value = false
  }
}

onMounted(async () => {
  try {
    if (!authStore.user?.uid) return
    available.value = (await smartTag<{ enabled: boolean }>('status')).enabled
    if (!available.value) return
    plan.value = (await smartTag<{ tier: 'pilot' | 'doorplate' | 'operations' }>('plan')).tier
    rooms.value = (await getRooms(authStore.user.uid)).filter(room => room.propertyId)
    const initial = rooms.value.find(room => room.id === route.query.room) ?? rooms.value[0]
    roomId.value = initial?.id ?? ''
    selected.value = typeof route.query.asset === 'string' && initial?.id === route.query.room ? route.query.asset : ''
  } catch {
    available.value = false
    notice.value = '暫時無法讀取 SmartTag 設定。'
  } finally {
    loading.value = false
  }
})
watch(roomId, (now, previous) => {
  if (now !== previous && previous) selected.value = ''
}, { flush: 'sync' })
watch([roomId, selected], () => {
  issuedUrl.value = ''
  readBack.value = ''
  destination.value = ''
  notice.value = ''
  if (!busy.value) void refresh()
})

async function mutate(action: string, fields: Record<string, unknown>, message: string, after?: (response: { token?: string; assetId?: string }) => void) {
  if (busy.value) return
  busy.value = true
  try {
    const response = await smartTag<{ token?: string; assetId?: string }>(action, { ...target(), ...fields })
    if (after) after(response)
    await nextTick()
    await refresh()
    notice.value = message
  } catch (error) {
    notice.value = error instanceof Error ? error.message : '操作失敗，請重試。'
  } finally {
    busy.value = false
  }
}
const saveGuide = () => mutate('saveGuide', {
  ...guide, revision: details.value?.publicGuide?.revision ?? 0,
}, '已儲存指南。')
const saveAsset = () => mutate(selected.value === 'new' ? 'createAsset' : 'updateAsset', {
  ...form,
  cost: form.cost === '' ? null : form.cost, version: details.value?.asset?.version ?? null,
}, '已儲存設備。', ({ assetId }) => { if (assetId) selected.value = assetId })
function transfer() {
  if (!globalThis.confirm('確定調度設備？原設備標籤將失效。')) return
  const nextRoom = destination.value
  const asset = selected.value
  return mutate('transferAsset', { roomId: nextRoom, version: details.value?.asset?.version }, '設備已調度，請重新發行標籤。', () => {
    roomId.value = nextRoom
    selected.value = asset
  })
}
function archive() {
  if (globalThis.confirm('確定報廢設備？履歷會保留，設備標籤將失效。')) {
    return mutate('archiveAsset', { version: details.value?.asset?.version }, '已報廢設備。')
  }
}
function issue() {
  if (details.value?.tagStatus && details.value.tagStatus !== 'revoked' && !globalThis.confirm('換發後，舊標籤會立即失效。確定換發？')) return
  return mutate('issue', {}, '已發行，請寫入並驗證。', ({ token }) => {
    if (token) issuedUrl.value = new globalThis.URL('/t/' + token, globalThis.window.location.origin).href
  })
}
function revoke(reason: string) {
  if (!globalThis.confirm('確定讓目前標籤立即失效？')) return
  return mutate('revoke', { reason }, '標籤已停用。', () => { issuedUrl.value = ''; readBack.value = '' })
}
function activate() {
  try {
    const url = new globalThis.URL(readBack.value.trim())
    const match = /^\/t\/([A-Za-z0-9_-]{32})$/.exec(url.pathname)
    if (url.origin !== globalThis.window.location.origin || url.username || url.password || url.search || url.hash || !match) throw new Error()
    return mutate('activate', { token: match[1] }, '標籤已啟用。', () => { readBack.value = '' })
  } catch {
    notice.value = '請貼上同一站台讀回的完整標籤網址。'
  }
}
function selectText(event: globalThis.FocusEvent) {
  if (event.target instanceof globalThis.HTMLInputElement) event.target.select()
}
function attachPhoto(event: globalThis.Event) {
  if (!(event.target instanceof globalThis.HTMLInputElement)) return
  const file = event.target.files?.[0]
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 290 * 1024) {
    notice.value = '請選擇 290 KB 以下的 JPEG、PNG 或 WebP 照片。'
    event.target.value = ''
    return
  }
  const ticket = generation
  const reader = new globalThis.FileReader()
  reader.onload = () => { if (ticket === generation && typeof reader.result === 'string') form.photo = reader.result }
  reader.onerror = () => { if (ticket === generation) notice.value = '無法讀取照片。' }
  reader.readAsDataURL(file)
}
</script>

<style scoped>
@reference "../../style.css";
.panel { @apply rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-900; }
.field { @apply mt-1 block w-full min-w-0 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 dark:border-gray-600 dark:bg-gray-800; }
.primary { @apply rounded-lg bg-gold-600 px-4 py-2 font-medium text-white disabled:opacity-50; }
.secondary { @apply rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium disabled:opacity-50 dark:border-gray-600; }
</style>
