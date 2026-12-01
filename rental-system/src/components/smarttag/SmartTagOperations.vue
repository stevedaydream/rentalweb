<template>
  <section class="space-y-4 rounded-xl border border-gray-300 p-4 dark:border-gray-700">
    <h2 class="text-lg font-bold">庫存、保養與其他標籤</h2>
    <p v-if="notice" role="status">{{ notice }}</p>
    <div class="grid gap-4 xl:grid-cols-2">
      <form class="panel" @submit.prevent="saveLocation">
        <h3 class="font-semibold">儲位</h3>
        <label>編輯儲位 <select v-model="location.id" class="field" @change="selectLocation">
          <option value="">新增儲位</option><option v-for="row in data.locations" :key="row.id" :value="row.id">{{ row.name }}</option>
        </select></label>
        <label>儲位名稱 <input v-model="location.name" required maxlength="100" class="field"></label>
        <button class="control" :disabled="busy">儲存儲位</button>
      </form>
      <form class="panel" @submit.prevent="saveStock">
        <h3 class="font-semibold">耗材品項</h3>
        <label>編輯品項 <select v-model="stock.id" class="field" @change="selectStock">
          <option value="">新增品項</option><option v-for="row in data.stock" :key="row.id" :value="row.id">{{ row.name }}</option>
        </select></label>
        <label>品項名稱 <input v-model="stock.name" required maxlength="100" class="field"></label>
        <label>所在儲位 <select v-model="stock.locationId" required class="field">
          <option value="">選擇儲位</option><option v-for="row in data.locations" :key="row.id" :value="row.id">{{ row.name }}</option>
        </select></label>
        <div class="grid gap-2 sm:grid-cols-3">
          <label>單位 <input v-model="stock.unit" required maxlength="20" class="field"></label>
          <label>安全庫存 <input v-model.number="stock.minimum" type="number" min="0" required class="field"></label>
          <label>單位成本 <input v-model.number="stock.unitCost" type="number" min="0" step=".01" required class="field"></label>
        </div>
        <button class="control" :disabled="busy">儲存品項</button>
      </form>
      <form class="panel" @submit.prevent="recordMovement">
        <h3 class="font-semibold">庫存異動</h3>
        <ul v-if="data.stock.length" class="space-y-1 text-sm">
          <li v-for="row in data.stock" :key="row.id">{{ row.name }} · {{ row.quantity }} {{ row.unit }}
            <strong v-if="row.quantity <= row.minimum" class="text-red-700 dark:text-red-300">{{ row.quantity ? '低於或等於安全庫存' : '缺貨' }}</strong>
          </li>
        </ul>
        <label>異動品項 <select v-model="move.stockItemId" required class="field">
          <option value="">選擇品項</option><option v-for="row in data.stock" :key="row.id" :value="row.id">{{ row.name }}</option>
        </select></label>
        <label>異動方式 <select v-model="move.operation" class="field">
          <option v-for="[key, label] in operations" :key="key" :value="key">{{ label }}</option>
        </select></label>
        <label>{{ move.operation === 'count' ? '實際結存' : '數量' }}
          <input v-model.number="move.quantity" type="number" required :min="move.operation === 'count' ? 0 : 1" class="field">
        </label>
        <label>關聯設備 <select v-model="move.assetId" class="field">
          <option value="">無</option><option v-for="asset in activeAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
        </select></label>
        <label>報修單識別碼 <input v-model="move.repairId" class="field"></label>
        <button class="control" :disabled="busy">登錄庫存異動</button>
        <details class="mt-2">
          <summary>近期庫存歷史</summary>
          <ul class="space-y-2 pt-2 text-sm">
            <li v-for="row in data.movements" :key="row.id">
              {{ data.stock.find(item => item.id === row.stockItemId)?.name }} · {{ operationLabel(row.operation) }}
              {{ row.delta > 0 ? '+' : '' }}{{ row.delta }} · 結存 {{ row.balance }}
              <button
v-if="row.operation !== 'reverse' && !data.movements.some(item => item.reversalId === row.id)"
                class="underline" type="button" :disabled="busy" @click="reverse(row)">沖回</button>
            </li>
          </ul>
        </details>
      </form>
      <form class="panel" @submit.prevent="recordMaintenance">
        <h3 class="font-semibold">保養與巡檢</h3>
        <p class="text-sm">到期 {{ due.length }} 件 · 已記錄費用 NT$ {{ totalCost.toLocaleString('zh-TW') }}</p>
        <ul v-if="due.length" class="space-y-1 text-sm">
          <li v-for="row in due" :key="row.id">{{ assetName(row.assetId) }} · 到期 {{ row.nextDueAt }}</li>
        </ul>
        <label>保養設備 <select v-model="maintenance.assetId" required class="field">
          <option value="">選擇設備</option><option v-for="asset in activeAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
        </select></label>
        <label>作業 <select v-model="maintenance.type" class="field">
          <option value="schedule">排定保養</option><option value="service">完成保養</option><option value="inspection">完成巡檢</option>
        </select></label>
        <label v-if="maintenance.type !== 'schedule'">完成日期
          <input v-model="maintenance.performedAt" required type="date" class="field">
        </label>
        <label>下次到期日 <input v-model="maintenance.nextDueAt" :required="maintenance.type === 'schedule'" type="date" class="field"></label>
        <template v-if="maintenance.type !== 'schedule'">
          <label>保養週期（天，0 為不自動帶入下次到期日）
            <input v-model.number="maintenance.intervalDays" type="number" min="0" max="3650" class="field">
          </label>
          <label>廠商 <input v-model="maintenance.vendor" maxlength="100" class="field"></label>
          <div class="grid grid-cols-2 gap-2">
            <label>零件費 <input v-model.number="maintenance.parts" required min="0" type="number" step=".01" class="field"></label>
            <label>人工費 <input v-model.number="maintenance.labor" required min="0" type="number" step=".01" class="field"></label>
          </div>
          <label>已完成報修單識別碼 <input v-model="maintenance.repairId" class="field"></label>
        </template>
        <label>備註 <textarea v-model="maintenance.notes" maxlength="2000" class="field" rows="2" /></label>
        <button class="control" :disabled="busy">登錄保養</button>
        <details>
          <summary>保養紀錄</summary>
          <ul class="space-y-2 pt-2 text-sm">
            <li v-for="row in orderedMaintenance" :key="row.id">
              {{ assetName(row.assetId) }} · {{ row.performedAt || '排程' }} · {{ row.nextDueAt || '無後續排程' }}
              <span v-if="row.cost">· NT$ {{ row.cost }} <span v-if="row.billId">（已歸戶）</span></span>
            </li>
          </ul>
        </details>
      </form>
      <form class="panel" @submit.prevent="saveAuxiliary">
        <h3 class="font-semibold">電表與公共區域</h3>
        <label>管理標的 <select v-model="auxiliary.id" class="field" @change="selectAuxiliary">
          <option value="">新增標的</option><option v-for="row in data.auxiliary" :key="row.id" :value="row.id">{{ row.name }}</option>
        </select></label>
        <label>類型 <select v-model="auxiliary.kind" class="field" :disabled="!!auxiliary.id">
          <option value="meter">電表</option><option value="common">公共區域</option>
        </select></label>
        <label>名稱 <input v-model="auxiliary.name" required maxlength="100" class="field"></label>
        <label>使用說明 <textarea v-model="auxiliary.instructions" maxlength="2000" class="field" rows="2" /></label>
        <button class="control" :disabled="busy">儲存標的</button>
        <template v-if="auxiliary.id && auxiliary.kind === 'meter'">
          <p v-if="meter">{{ meter.kwh }} kWh · {{ meter.at.slice(0, 10) }}</p>
          <div class="flex flex-wrap gap-2">
            <button class="control" type="button" :disabled="busy" @click="provisionMeter">發行裝置金鑰</button>
            <button class="control" type="button" :disabled="busy" @click="revokeMeter">撤銷裝置金鑰</button>
          </div>
          <label v-if="deviceKey">本次裝置金鑰 <input class="field" readonly :value="deviceKey"></label>
        </template>
      </form>
      <div class="panel">
        <h3 class="font-semibold">批量發行 NFC 與 QR</h3>
        <div class="space-y-2 border-b pb-3">
          <div class="flex flex-wrap gap-2">
            <button class="control" type="button" :disabled="busy" @click="startStudio">產生 NFC Studio 連線碼</button>
            <button class="control" type="button" :disabled="busy" @click="stopStudio">撤銷 Studio 連線</button>
          </div>
          <label v-if="studioSession">15 分鐘連線碼 <input :value="studioSession" class="field" readonly></label>
        </div>
        <fieldset class="grid max-h-60 gap-2 overflow-y-auto">
          <legend class="text-sm">最多 20 個標的</legend>
          <label v-for="row in targetChoices" :key="row.key" class="flex items-center gap-2">
            <input v-model="chosen" type="checkbox" :value="row.key"> {{ row.name }}
          </label>
        </fieldset>
        <button class="control" type="button" :disabled="busy || !chosen.length || chosen.length > 20" @click="issueBatch">發行所選標籤</button>
        <label>讀回驗證或撤銷標的 <select v-model="tag.target" class="field">
          <option value="">選擇標的</option><option v-for="row in targetChoices" :key="row.key" :value="row.key">{{ row.name }}</option>
        </select></label>
        <label>已讀回的標籤網址 <input v-model="tag.url" type="url" class="field"></label>
        <div class="flex flex-wrap gap-2">
          <button class="control" type="button" :disabled="busy || !tag.target || !tag.url" @click="activate">驗證啟用</button>
          <button class="control" type="button" :disabled="busy || !tag.target" @click="revoke">撤銷標籤</button>
        </div>
        <article v-for="issued in issuedTags" :key="issued.targetId" class="space-y-2 border-t pt-2">
          <h4 class="font-semibold">{{ targetChoices.find(row => row.id === issued.targetId)?.name }}</h4>
          <label>寫入網址 <input readonly class="field" :value="localUrl(issued.url)"></label>
          <img :src="toQrDataUrl(localUrl(issued.url))" width="160" height="160" alt="備用 QR 碼">
          <a class="underline" :href="toQrDataUrl(localUrl(issued.url))" download="smarttag-qr.gif">下載 QR 碼</a>
        </article>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { smartTag, type Asset } from '../../services/smartTag'
import { toQrDataUrl } from '../../utils/qr'

interface RecordBase { id: string; name: string; version: number }
interface Stock extends RecordBase { locationId: string; unit: string; quantity: number; minimum: number; unitCost: number }
interface Movement { id: string; operation: string; stockItemId: string; delta: number; balance: number; reversalId: string | null }
interface Maintenance { id: string; assetId: string; performedAt: string; nextDueAt: string; at: string; cost: number; billId: string | null }
interface Aux extends RecordBase { kind: 'meter' | 'common'; instructions: string }
interface Data { stock: Stock[]; locations: RecordBase[]; movements: Movement[]; maintenance: Maintenance[]; auxiliary: Aux[]; meters: { id: string; kwh: number; at: string }[]; today: string }
interface Issued { targetId: string; url: string }
const props = defineProps<{ roomId: string; assets: Asset[]; initialTarget?: string }>()
const data = ref<Data>({ stock: [], locations: [], movements: [], maintenance: [], auxiliary: [], meters: [], today: '' })
const location = reactive({ id: '', name: '', version: 0 })
const stock = reactive({ id: '', name: '', version: 0, locationId: '', unit: '', minimum: 0, unitCost: 0 })
const auxiliary = reactive({ id: '', name: '', version: 0, kind: 'meter' as Aux['kind'], instructions: '' })
const move = reactive({ stockItemId: '', operation: 'take', quantity: 1, assetId: '', repairId: '' })
const maintenance = reactive({ assetId: '', type: 'schedule', performedAt: '', nextDueAt: '', intervalDays: 0, labor: 0, parts: 0, vendor: '', repairId: '', notes: '' })
const tag = reactive({ target: '', url: '' })
const deviceKey = ref('')
const meter = computed(() => data.value.meters.find(row => row.id === auxiliary.id))
watch(() => auxiliary.id, () => { deviceKey.value = '' })
function provisionMeter() {
  if (!globalThis.confirm('發行新金鑰會停用前一把裝置金鑰。確定發行？')) return
  return mutate<{ deviceKey: string }>('provisionMeter', { meterId: auxiliary.id }, result => { deviceKey.value = result.deviceKey })
}
function revokeMeter() {
  if (!globalThis.confirm('確定撤銷目前的裝置金鑰？')) return
  return mutate('revokeMeter', { meterId: auxiliary.id }, () => { deviceKey.value = '' })
}
const studioSession = ref('')
function startStudio() {
  return mutate<{ studioSession: string }>('startStudio', {}, response => { studioSession.value = response.studioSession })
}
function stopStudio() {
  return mutate('stopStudio', {}, () => { studioSession.value = '' })
}
const chosen = ref<string[]>([])
const issuedTags = ref<Issued[]>([])
const notice = ref('')
const busy = ref(false)
const operations = [['take', '領用'], ['receive', '補貨'], ['return', '退回'], ['count', '盤點']] as const
const operationLabel = (operation: string) => operations.find(([key]) => key === operation)?.[1] ?? '沖回'
const activeAssets = computed(() => props.assets.filter(asset => asset.status === 'active'))
const assetName = (id: string) => props.assets.find(asset => asset.id === id)?.name ?? '既有設備'
const targetChoices = computed(() => [
  { id: props.roomId, key: 'room/' + props.roomId, name: '房間門牌' },
  ...activeAssets.value.map(row => ({ id: row.id, key: 'asset/' + row.id, name: '設備 · ' + row.name })),
  ...data.value.locations.map(row => ({ id: row.id, key: 'location/' + row.id, name: '儲位 · ' + row.name })),
  ...data.value.stock.map(row => ({ id: row.id, key: 'stock/' + row.id, name: '品項 · ' + row.name })),
  ...data.value.auxiliary.map(row => ({ id: row.id, key: row.kind + '/' + row.id, name: row.name })),
])
const orderedMaintenance = computed(() => [...data.value.maintenance].sort((a, b) => b.at.localeCompare(a.at)))
const due = computed(() => {
  const latest = new Map<string, Maintenance>()
  for (const row of orderedMaintenance.value) if (!latest.has(row.assetId)) latest.set(row.assetId, row)
  return [...latest.values()].filter(row => activeAssets.value.some(asset => asset.id === row.assetId) &&
    row.nextDueAt && row.nextDueAt <= data.value.today)
})
const totalCost = computed(() => Math.round(data.value.maintenance.reduce((total, row) => total + row.cost, 0) * 100) / 100)
const selectLocation = () => Object.assign(location, data.value.locations.find(row => row.id === location.id) ?? { id: '', name: '', version: 0 })
const selectStock = () => Object.assign(stock, data.value.stock.find(row => row.id === stock.id) ?? { id: '', name: '', version: 0, locationId: '', unit: '', minimum: 0, unitCost: 0 })
const selectAuxiliary = () => Object.assign(auxiliary, data.value.auxiliary.find(row => row.id === auxiliary.id) ?? { id: '', name: '', version: 0, kind: 'meter', instructions: '' })
async function reload() {
  const roomId = props.roomId
  try {
    const result = await smartTag<Data>('operations', { targetId: roomId })
    if (props.roomId === roomId) data.value = result
  } catch { if (props.roomId === roomId) notice.value = '無法載入庫存及保養資料。' }
}
watch(() => props.roomId, () => {
  issuedTags.value = []; chosen.value = []; tag.target = ''; tag.url = ''
  location.id = ''; stock.id = ''; auxiliary.id = ''
  selectLocation(); selectStock(); selectAuxiliary()
  move.stockItemId = ''; maintenance.assetId = ''
  void reload().then(() => {
    const initial = props.initialTarget
    if (!initial || !targetChoices.value.some(row => row.key === initial)) return
    tag.target = initial
    const [kind, key] = initial.split('/')
    if (kind === 'stock' && key) {
      stock.id = key
      move.stockItemId = key
      selectStock()
    }
    if (kind === 'location' && key) { location.id = key; selectLocation() }
    if ((kind === 'meter' || kind === 'common') && key) { auxiliary.id = key; selectAuxiliary() }
  })
}, { immediate: true })
async function mutate<T = unknown>(action: string, input: Record<string, unknown>, update?: (result: T) => void) {
  if (busy.value) return
  const roomId = props.roomId
  busy.value = true
  notice.value = ''
  try {
    const response = await smartTag<T>(action, { targetId: roomId, ...input })
    if (roomId !== props.roomId) return
    await reload()
    update?.(response)
    notice.value = '已完成操作。'
  } catch (reason) {
    if (roomId === props.roomId) notice.value = reason instanceof Error ? reason.message : '操作未完成。'
  } finally { busy.value = false }
}
const saveLocation = () => mutate<{ id: string }>('saveLocation', { ...location }, ({ id }) => { location.id = id; selectLocation() })
const saveStock = () => mutate<{ id: string }>('saveStock', { ...stock }, ({ id }) => { stock.id = id; selectStock() })
const saveAuxiliary = () => mutate<{ id: string }>('saveAuxiliary', { ...auxiliary }, ({ id }) => { auxiliary.id = id; selectAuxiliary() })
const pending = new Map<string, string>()
function idempotent(action: string, payload: Record<string, unknown>) {
  const key = JSON.stringify([props.roomId, action, payload])
  const requestId = pending.get(key) ?? globalThis.crypto.randomUUID()
  pending.set(key, requestId)
  return mutate(action, { ...payload, requestId }, () => { pending.delete(key) })
}
const recordMovement = () => idempotent('moveStock', { ...move })
function reverse(row: Movement) {
  if (globalThis.confirm('建立反向交易以沖回這筆庫存異動？')) {
    return idempotent('moveStock', { stockItemId: row.stockItemId, operation: 'reverse', reversalId: row.id })
  }
}
const recordMaintenance = () => idempotent('recordMaintenance', {
  ...maintenance, ...(maintenance.type === 'schedule' ? { performedAt: '', intervalDays: 0, labor: 0, parts: 0, repairId: '' } : {}),
})
function target(value: string) {
  const [targetType, targetId] = value.split('/')
  return { targetType, targetId }
}
function issueBatch() {
  if (!globalThis.confirm('所選標的的舊標籤將立即失效。確定發行？')) return
  return mutate<{ tags: Issued[] }>('issueBatch', { targets: chosen.value.map(target) }, result => {
    issuedTags.value = result.tags
  })
}
const localUrl = (url: string) => import.meta.env.DEV
  ? new globalThis.URL(new globalThis.URL(url).pathname, globalThis.location.origin).href : url
function activate() {
  try {
    const url = new globalThis.URL(tag.url.trim())
    const match = /^\/t\/([A-Za-z0-9_-]{32})$/.exec(url.pathname)
    const issued = issuedTags.value.find(row => row.targetId === target(tag.target).targetId)
    const validOrigin = url.origin === globalThis.location.origin || (issued && url.href === issued.url)
    if (!validOrigin || !match || url.search || url.hash || url.username || url.password) throw new Error()
    return mutate('activate', { ...target(tag.target), token: match[1] }, () => { tag.url = '' })
  } catch { notice.value = '請貼上此站讀回的完整標籤網址。' }
}
function revoke() {
  if (globalThis.confirm('確定撤銷標籤？')) return mutate('revoke', target(tag.target))
}
</script>

<style scoped>
@reference "../../style.css";
.panel { @apply grid content-start gap-3 rounded-xl border border-gray-300 p-4 dark:border-gray-700; }
.field { @apply block w-full min-w-0 rounded border border-gray-300 bg-transparent px-2 py-1 dark:border-gray-600; }
.control { @apply w-fit rounded border border-gray-300 px-3 py-2 dark:border-gray-600 disabled:opacity-50; }
</style>
