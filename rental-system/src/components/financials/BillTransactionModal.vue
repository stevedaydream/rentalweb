<template>
  <Transition name="modal">
    <div v-if="show" class="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="close"></div>

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="bill-transaction-modal-title"
        class="relative bg-white dark:bg-card-dark w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92dvh]"
      >

        <!-- Header -->
        <div class="px-6 pt-5 pb-4 flex items-center justify-between border-b border-ink-100 dark:border-ink-800 shrink-0">
          <div class="flex items-center gap-3">
            <div class="w-9 h-9 rounded-xl flex items-center justify-center"
              :class="local.type === 'income' ? 'bg-green-100 dark:bg-green-900/30' : 'bg-red-100 dark:bg-red-900/30'">
              <span class="material-symbols-outlined text-[20px]" aria-hidden="true"
                :class="local.type === 'income' ? 'text-green-600' : 'text-red-500'">
                {{ local.type === 'income' ? 'add_circle' : 'remove_circle' }}
              </span>
            </div>
            <h2 id="bill-transaction-modal-title" class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark">
              {{ isEditing ? '編輯紀錄' : '記一筆' }}
            </h2>
          </div>
          <button @click="close" aria-label="關閉" class="p-1.5 rounded-full hover:bg-surface-light dark:hover:bg-surface-dark transition-colors text-ink-300 hover:text-ink-600">
            <span class="material-symbols-outlined" aria-hidden="true">close</span>
          </button>
        </div>

        <!-- Body -->
        <div class="overflow-y-auto flex-1 px-6 py-5 space-y-5">

          <!-- Type Toggle -->
          <div class="flex gap-3">
            <button
              @click="setType('income')"
              class="flex-1 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border-2 transition-all"
              :class="local.type === 'income'
                ? 'bg-green-50 dark:bg-green-900/20 border-green-400 text-green-700 dark:text-green-300'
                : 'border-ink-100 dark:border-ink-700 text-ink-400 hover:border-ink-200'"
            >
              <span class="material-symbols-outlined text-[20px]">trending_up</span>
              收入
            </button>
            <button
              @click="setType('expense')"
              class="flex-1 py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 border-2 transition-all"
              :class="local.type === 'expense'
                ? 'bg-red-50 dark:bg-red-900/20 border-red-400 text-red-600 dark:text-red-400'
                : 'border-ink-100 dark:border-ink-700 text-ink-400 hover:border-ink-200'"
            >
              <span class="material-symbols-outlined text-[20px]">trending_down</span>
              支出
            </button>
          </div>

          <!-- Amount (large, prominent) -->
          <div>
            <label for="bill-amount" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">金額</label>
            <div class="relative">
              <span class="absolute left-4 top-1/2 -translate-y-1/2 text-ink-400 font-medium text-sm">NT$</span>
              <input
                id="bill-amount"
                v-model.number="local.amount"
                type="number"
                inputmode="numeric"
                class="w-full pl-12 pr-4 py-3.5 bg-surface-light dark:bg-surface-dark border-2 rounded-xl text-2xl font-bold outline-none transition-colors"
                :class="local.type === 'income'
                  ? 'border-transparent focus:border-green-400 text-green-700 dark:text-green-300'
                  : 'border-transparent focus:border-red-400 text-red-600 dark:text-red-400'"
                placeholder="0"
              >
            </div>
          </div>

          <!-- Category chips -->
          <div>
            <label class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">類別</label>
            <div class="flex flex-wrap gap-2">
              <button
                v-for="cat in currentCategories"
                :key="cat.value"
                @click="local.category = cat.value"
                class="px-3 py-1.5 rounded-full text-sm font-medium border transition-all"
                :class="local.category === cat.value
                  ? `${cat.active} border-transparent`
                  : 'bg-surface-light dark:bg-surface-dark border-ink-100 dark:border-ink-700 text-ink-500 hover:border-ink-300'"
              >
                {{ cat.label }}
              </button>
            </div>
          </div>

          <!-- Date + Target (2 cols) -->
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="bill-date" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">日期</label>
              <input id="bill-date" v-model="local.date" type="date" class="form-input text-sm" />
            </div>
            <div class="relative" ref="targetRef">
              <label for="bill-target" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">對象 / 房號{{ local.propertyId || defaultTarget ? '（選填）' : '' }}</label>
              <div class="relative">
                <input
                  id="bill-target"
                  v-model="targetSearch"
                  @focus="showTargetDrop = true"
                  @input="showTargetDrop = true"
                  type="text"
                  class="form-input text-sm pr-8"
                  :placeholder="local.propertyId ? '留空則記為建物名稱' : defaultTarget ? `留空則記為${defaultTarget}` : '搜尋租客或房號...'"
                  autocomplete="off"
                />
                <button v-if="local.target" @click="clearTarget"
                  class="absolute right-2 top-1/2 -translate-y-1/2 text-ink-300 hover:text-ink-600">
                  <span class="material-symbols-outlined text-[16px]">close</span>
                </button>
              </div>
              <!-- Dropdown -->
              <div v-if="showTargetDrop && filteredTenants.length"
                class="absolute left-0 right-0 top-full mt-1 bg-white dark:bg-ink-800 border border-ink-100 dark:border-ink-700 rounded-xl shadow-xl z-50 max-h-44 overflow-y-auto">
                <button
                  v-for="t in filteredTenants" :key="t.id"
                  @mousedown.prevent="selectTarget(t)"
                  class="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-surface-light dark:hover:bg-surface-dark text-left transition-colors"
                >
                  <div class="w-7 h-7 rounded-full bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center text-xs font-bold text-blue-600 shrink-0">
                    {{ t.name[0] }}
                  </div>
                  <div>
                    <p class="text-sm font-medium text-text-primary-light dark:text-text-primary-dark">{{ t.name }}</p>
                    <p class="text-xs text-text-secondary-light">{{ t.room || '未設定房號' }}</p>
                  </div>
                  <span class="ml-auto text-xs text-ink-300">{{ t.room }}</span>
                </button>
                <!-- 手動輸入選項 -->
                <button v-if="targetSearch && !filteredTenants.find(t => targetLabel(t) === targetSearch)"
                  @mousedown.prevent="selectCustomTarget"
                  class="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-surface-light dark:hover:bg-surface-dark text-left border-t border-ink-100 dark:border-ink-700">
                  <span class="material-symbols-outlined text-[16px] text-ink-400">edit</span>
                  <span class="text-sm text-ink-500">使用「{{ targetSearch }}」</span>
                </button>
              </div>
            </div>
          </div>

          <!-- 選了租客的收入：是收到錢（沖銷欠款）還是另開一筆應收 -->
          <div v-if="canReceive" class="space-y-3">
            <div class="flex gap-2">
              <button type="button" @click="mode = 'payment'" :aria-pressed="mode === 'payment'"
                class="flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all"
                :class="mode === 'payment' ? 'bg-green-50 text-green-700 border-green-400 dark:bg-green-900/20 dark:text-green-300' : 'border-ink-100 dark:border-ink-700 text-ink-400'">
                收到租客付款
              </button>
              <button type="button" @click="mode = 'charge'" :aria-pressed="mode === 'charge'"
                class="flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all"
                :class="mode === 'charge' ? 'bg-orange-50 text-orange-700 border-orange-300 dark:bg-orange-900/20 dark:text-orange-300' : 'border-ink-100 dark:border-ink-700 text-ink-400'">
                新增一筆應收
              </button>
            </div>

            <div v-if="mode === 'payment'" class="rounded-xl bg-surface-light dark:bg-surface-dark p-3 text-xs space-y-1.5">
              <p v-if="tenantOpen.length === 0" class="text-text-secondary-light">
                此租客目前沒有未繳帳單，這筆會全數存為預收餘額，下次生成帳單時自動沖抵。
              </p>
              <template v-else>
                <p class="text-text-secondary-light">
                  此租客尚欠 NT$ {{ tenantOwed.toLocaleString() }}（{{ tenantOpen.length }} 筆），先扣{{ local.category }}，其餘由最舊的開始：
                </p>
                <ul class="space-y-0.5">
                  <li v-for="row in receiptRows" :key="row.id" class="flex justify-between gap-2">
                    <span class="truncate text-text-secondary-light">{{ row.date }} {{ row.category }}</span>
                    <span class="shrink-0 font-bold" :class="row.settles ? 'text-green-600' : 'text-orange-600'">
                      扣 {{ row.apply.toLocaleString() }}{{ row.settles ? '（繳清）' : `（剩 ${row.left.toLocaleString()}）` }}
                    </span>
                  </li>
                </ul>
                <p v-if="receipt.leftover > 0" class="font-medium text-blue-600 dark:text-blue-300">
                  多收 NT$ {{ receipt.leftover.toLocaleString() }} 存為預收餘額
                </p>
              </template>
            </div>
            <p v-else class="text-xs text-text-secondary-light">會另外新增一張帳單（例如補收清潔費），不會沖銷既有欠款。</p>
          </div>

          <!-- 建物支出（如屋頂防水）：寫入 propertyId，年度損益才歸得到棟 -->
          <div v-if="local.type === 'expense' && local.category !== '台電帳單' && (properties?.length ?? 0) > 0">
            <label for="bill-property" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">所屬建物</label>
            <select id="bill-property" v-model="local.propertyId" class="form-input text-sm">
              <option value="">不指定</option>
              <option v-for="p in properties" :key="p.id" :value="p.id">{{ p.name }}</option>
            </select>
            <p class="text-xs text-text-secondary-light mt-1">整棟的支出（例如屋頂防水工程）請選建物，年度損益會算進該棟。</p>
          </div>

          <!-- 台電支出的所屬總表：選錯棟時在這裡改，對應的台電帳單會一併更新 -->
          <div v-if="local.category === '台電帳單' && (groups?.length ?? 0) > 1">
            <label for="bill-group" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">所屬總表</label>
            <select id="bill-group" v-model="local.groupId" class="form-input text-sm">
              <option value="" disabled>請選擇總表</option>
              <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
            <p class="text-xs text-text-secondary-light mt-1">台電按電號寄帳單，選錯棟會讓該棟的電費盈虧算錯。</p>
          </div>

          <!-- Description -->
          <div>
            <label for="bill-description" class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">備註</label>
            <textarea
              id="bill-description"
              v-model="local.description"
              class="form-input text-sm resize-none"
              rows="2"
              placeholder="輸入備註說明（選填）"
            ></textarea>
          </div>

          <!-- Status：新增時也看得到，已收的錢才不會被默默存成「待收款」；支出記的是已付出的錢，不需要狀態 -->
          <div v-if="!isReceiving && local.type === 'income'">
            <label class="block text-xs font-semibold text-text-secondary-light uppercase tracking-wide mb-2">狀態</label>
            <div class="flex gap-2">
              <button
                v-for="s in statusOptions"
                :key="s.value"
                @click="local.status = s.value as any"
                class="flex-1 py-2 rounded-xl text-xs font-bold border-2 transition-all"
                :class="local.status === s.value ? s.active : 'border-ink-100 dark:border-ink-700 text-ink-400'"
              >
                {{ s.label }}
              </button>
            </div>
          </div>

        </div>

        <!-- Footer -->
        <div class="px-6 py-4 border-t border-ink-100 dark:border-ink-800 flex gap-3 shrink-0">
          <button @click="close"
            class="flex-1 py-3 rounded-xl text-sm font-bold border border-ink-200 dark:border-ink-700 text-ink-500 hover:bg-surface-light transition-colors">
            取消
          </button>
          <button @click="handleSave"
            class="flex-1 py-3 rounded-xl text-sm font-bold text-white transition-colors shadow-lg"
            :class="local.type === 'income'
              ? 'bg-green-600 hover:bg-green-700 shadow-green-500/20'
              : 'bg-red-500 hover:bg-red-600 shadow-red-500/20'">
            {{ isEditing ? '更新' : isReceiving ? '登記收款' : '儲存' }}
          </button>
        </div>

      </div>
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import type { TransactionForm } from './types'
import { allocatePayment, outstandingOf, type PayableBill } from '../../utils/financials/payments'

interface TenantOption { id: string; name: string; room: string; uid?: string | null }
interface OpenBill extends PayableBill { relatedTenantDocId?: string; tenantId?: string }

const props = defineProps<{
  show: boolean
  modelValue: TransactionForm
  isEditing: boolean
  tenants?: TenantOption[]
  /** 所有未繳帳單；選了租客時用來判斷這筆是不是收款 */
  openBills?: OpenBill[]
  /** 台電總表；超過一顆時台電支出可選所屬總表 */
  groups?: { id: string; name: string }[]
  /** 建物；支出可指定所屬建物 */
  properties?: { id: string; name: string }[]
}>()

const emit = defineEmits<{
  'update:show': [value: boolean]
  'update:modelValue': [value: TransactionForm]
  'save': []
  'receive': [payload: { tenantDocId: string; label: string; amount: number; date: string; category: string; note: string }]
}>()

const local = ref<TransactionForm>(JSON.parse(JSON.stringify(props.modelValue)))
const targetRef = ref<HTMLElement | null>(null)
const targetSearch = ref('')
const showTargetDrop = ref(false)

// 開啟當下的對象字串：只要沒被改動就保留原有的租客綁定（編輯既有帳單時很重要）
const openedTarget = ref('')
// 不屬於租客的支出預填付款對象；只覆蓋空白或其他類別的預填值，不動使用者自己輸入的對象
const DEFAULT_TARGETS: Record<string, string> = {
  台電帳單: '台灣電力公司',
  台水帳單: '台灣自來水公司',
  房屋稅: '稅務局',
  地價稅: '稅務局',
  火災險: '保險公司',
}
const defaultTarget = computed(() => local.value.type === 'expense' ? DEFAULT_TARGETS[local.value.category] ?? '' : '')
watch(defaultTarget, (next) => {
  const cur = targetSearch.value.trim()
  if (cur && !Object.values(DEFAULT_TARGETS).includes(cur)) return
  if (cur !== next) targetSearch.value = next
})

watch(() => props.show, (val) => {
  if (val) {
    local.value = JSON.parse(JSON.stringify(props.modelValue))
    local.value.propertyId ??= ''
    openedTarget.value = props.modelValue.target || ''
    targetSearch.value = openedTarget.value
    // 早期手動帳單只有 target 字串：沒改對象直接儲存也要補上綁定
    if (!local.value.relatedTenantDocId) {
      const t = matchTenant(openedTarget.value)
      if (t) bindTenant(t)
    }
  }
})

// 選單標籤完全相符，或直接打房號／姓名且恰好一位吻合；
// 沒綁到租客的帳單，電費盈虧歸不到棟、收款也沖不到欠款
const matchTenant = (v: string) => {
  const list = props.tenants ?? []
  const picked = list.find(t => targetLabel(t) === v)
  if (picked) return picked
  const q = v.trim()
  const hits = q ? list.filter(t => t.room === q || t.name === q) : []
  return hits.length === 1 ? hits[0] : undefined
}

// Sync targetSearch → local.target when typing freely
// 自由輸入時解除租客綁定，避免改了對象卻仍歸戶到原租客
watch(targetSearch, (v) => {
  local.value.target = v
  if (v === openedTarget.value && local.value.relatedTenantDocId) return // 未改動，維持載入時的綁定
  const t = matchTenant(v)
  if (t) bindTenant(t)
  else unbindTenant()
})

// 用空值而非 delete：編輯既有帳單時 updateDoc 才會真的清掉舊的綁定
const unbindTenant = () => {
  local.value.relatedTenantDocId = ''
  local.value.tenantId = null
}

const targetLabel = (t: TenantOption) => t.room ? `${t.room} ${t.name}` : t.name

// 綁定租客文件 id：列印通知單／前期未繳都靠這個欄位歸戶，比 target 字串可靠
const bindTenant = (t: TenantOption) => {
  local.value.relatedTenantDocId = t.id
  local.value.tenantId = t.uid ?? null
}

// --- 收款模式 ---
// 房東「記一筆收入」多半是收到了錢；若照舊另開一張帳單，原本的欠款不會減少
const mode = ref<'payment' | 'charge'>('charge')

const boundTenant = computed(() =>
  (props.tenants ?? []).find(t => t.id === local.value.relatedTenantDocId))

const tenantOpen = computed(() => {
  const t = boundTenant.value
  if (!t) return []
  return (props.openBills ?? []).filter(b =>
    b.type === 'income' && outstandingOf(b) > 0 &&
    (b.relatedTenantDocId === t.id || (!!t.uid && b.tenantId === t.uid)))
})
const tenantOwed = computed(() => tenantOpen.value.reduce((s, b) => s + outstandingOf(b), 0))

const canReceive = computed(() => !props.isEditing && local.value.type === 'income' && !!boundTenant.value)
const isReceiving = computed(() => canReceive.value && mode.value === 'payment')

// 換了租客就重新判斷預設：有欠款預設當收款，沒有則當一般應收
watch(() => local.value.relatedTenantDocId, () => {
  mode.value = canReceive.value && tenantOpen.value.length > 0 ? 'payment' : 'charge'
})

const receipt = computed(() =>
  allocatePayment(tenantOpen.value, local.value.amount ?? 0, { preferCategory: local.value.category }))
const receiptRows = computed(() =>
  receipt.value.allocations.map(a => {
    const b = tenantOpen.value.find(x => x.id === a.billId)!
    return { id: a.billId, date: b.date, category: b.category, apply: a.apply, settles: a.settles, left: outstandingOf(b) - a.apply }
  }))

const filteredTenants = computed(() => {
  const q = targetSearch.value.toLowerCase()
  if (!q) return props.tenants ?? []
  return (props.tenants ?? []).filter(t =>
    t.name.toLowerCase().includes(q) || t.room.toLowerCase().includes(q)
  )
})

const selectTarget = (t: TenantOption) => {
  local.value.target = targetLabel(t)
  targetSearch.value = targetLabel(t)
  bindTenant(t)
  showTargetDrop.value = false
}

const selectCustomTarget = () => {
  local.value.target = targetSearch.value
  unbindTenant()
  showTargetDrop.value = false
}

const clearTarget = () => {
  local.value.target = ''
  targetSearch.value = ''
  unbindTenant()
}

// Close dropdown on outside click
const handleOutside = (e: MouseEvent) => {
  if (targetRef.value && !targetRef.value.contains(e.target as Node)) {
    showTargetDrop.value = false
  }
}
onMounted(() => document.addEventListener('mousedown', handleOutside))
onUnmounted(() => document.removeEventListener('mousedown', handleOutside))

const incomeCategories = [
  { value: '租金收入', label: '租金收入', active: 'bg-blue-100 text-blue-700 border-blue-300 dark:bg-blue-900/30 dark:text-blue-300' },
  { value: '入住款項', label: '入住款項', active: 'bg-purple-100 text-purple-700 border-purple-300 dark:bg-purple-900/30 dark:text-purple-300' },
  { value: '電費', label: '電費', active: 'bg-yellow-100 text-yellow-700 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-300' },
  { value: '水費', label: '水費', active: 'bg-sky-100 text-sky-700 border-sky-300 dark:bg-sky-900/30 dark:text-sky-300' },
  { value: '押金', label: '押金', active: 'bg-indigo-100 text-indigo-700 border-indigo-300 dark:bg-indigo-900/30 dark:text-indigo-300' },
  { value: '其他收入', label: '其他', active: 'bg-green-100 text-green-700 border-green-300 dark:bg-green-900/30 dark:text-green-300' },
]

const expenseCategories = [
  { value: '台電帳單', label: '台電帳單', active: 'bg-red-100 text-red-700 border-red-300 dark:bg-red-900/30 dark:text-red-300' },
  // 台水帳單正常由「更多 → 台水帳單」登錄並分攤，保留手動選項供補登
  { value: '台水帳單', label: '台水帳單', active: 'bg-cyan-100 text-cyan-700 border-cyan-300 dark:bg-cyan-900/30 dark:text-cyan-300' },
  // 以下三項正常由「稅費與保險」標記已繳時自動落帳，保留手動選項供補登舊資料
  { value: '房屋稅', label: '房屋稅', active: 'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-900/30 dark:text-rose-300' },
  { value: '地價稅', label: '地價稅', active: 'bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-300' },
  { value: '火災險', label: '火災險', active: 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-900/30 dark:text-orange-300' },
  { value: '修繕費', label: '修繕費', active: 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-900/30 dark:text-orange-300' },
  { value: '清潔費', label: '清潔費', active: 'bg-teal-100 text-teal-700 border-teal-300 dark:bg-teal-900/30 dark:text-teal-300' },
  { value: '退還押金', label: '退還押金', active: 'bg-pink-100 text-pink-700 border-pink-300 dark:bg-pink-900/30 dark:text-pink-300' },
  { value: '其他支出', label: '其他', active: 'bg-gray-100 text-gray-700 border-gray-300 dark:bg-gray-700 dark:text-gray-300' },
]

const currentCategories = computed(() =>
  local.value.type === 'income' ? incomeCategories : expenseCategories
)

const setType = (type: 'income' | 'expense') => {
  local.value.type = type
  if (type === 'income') local.value.propertyId = ''
  local.value.status = type === 'expense' ? 'completed' : 'pending'
  // auto-select first category of new type
  const cats = type === 'income' ? incomeCategories : expenseCategories
  if (!cats.find(c => c.value === local.value.category)) {
    local.value.category = cats[0]!.value
  }
}

const statusOptions = [
  { value: 'pending', label: '待收款', active: 'bg-orange-50 text-orange-600 border-orange-300' },
  { value: 'completed', label: '已結清', active: 'bg-green-50 text-green-600 border-green-400' },
  { value: 'overdue', label: '逾期', active: 'bg-red-50 text-red-600 border-red-400' },
]

const close = () => emit('update:show', false)

const handleSave = () => {
  if (isReceiving.value && boundTenant.value) {
    const amount = Math.round(Number(local.value.amount) || 0)
    if (amount <= 0 || !local.value.date) return
    emit('receive', {
      tenantDocId: boundTenant.value.id,
      label: local.value.target,
      amount,
      date: local.value.date,
      category: local.value.category,
      note: local.value.description,
    })
    return
  }
  if (local.value.type === 'expense') local.value.status = 'completed'
  if (!local.value.target?.trim() && !local.value.propertyId && defaultTarget.value) local.value.target = defaultTarget.value
  emit('update:modelValue', JSON.parse(JSON.stringify(local.value)))
  emit('save')
}
</script>

<style scoped>
.modal-enter-active, .modal-leave-active { transition: opacity 0.2s; }
.modal-enter-active .relative, .modal-leave-active .relative { transition: transform 0.2s; }
.modal-enter-from, .modal-leave-to { opacity: 0; }
.modal-enter-from .relative { transform: translateY(20px); }
</style>
