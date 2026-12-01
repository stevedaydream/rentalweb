<template>
  <section class="space-y-4 rounded-xl border border-gray-300 p-4 dark:border-gray-700">
    <h2 class="text-lg font-bold">房間配置</h2>
    <p v-if="error" role="status">{{ error }}</p>
    <p v-if="!layout">尚未設定房間配置。</p>
    <template v-else>
      <div class="flex flex-wrap items-end gap-3">
        <template v-if="editable">
          <label>寬（cm） <input v-model.number="layout.width" type="number" min="100" max="10000" class="field w-24" @focus="remember"></label>
          <label>長（cm） <input v-model.number="layout.height" type="number" min="100" max="10000" class="field w-24" @focus="remember"></label>
          <label>網格（cm） <input v-model.number="layout.grid" type="number" min="5" max="100" class="field w-24" @focus="remember"></label>
          <label>底圖 <input type="file" accept="image/jpeg,image/png,image/webp" class="block max-w-52 text-sm" @change="attach"></label>
          <button v-if="layout.background" type="button" class="control" @click="removeBackground">清除底圖</button>
        </template>
        <label>縮放
          <select v-model.number="zoom" class="field">
            <option :value="0.75">75%</option><option :value="1">100%</option><option :value="1.5">150%</option>
          </select>
        </label>
        <button type="button" class="control" :aria-pressed="perspective" @click="perspective = !perspective">
          {{ perspective ? '返回平面' : '立體預覽' }}
        </button>
      </div>
      <div class="max-h-[32rem] overflow-auto rounded-lg border border-gray-300 p-2 dark:border-gray-700">
        <div
ref="board" class="board relative mx-auto overflow-hidden"
          :class="{ perspective }" :style="boardStyle">
          <button
v-for="shape in layout.shapes" :key="shape.id"
            type="button" class="absolute flex items-center justify-center overflow-hidden rounded border px-1 text-xs"
            :class="[shape.kind, { active: selected === shape.id }]" :style="shapeStyle(shape)"
            :aria-label="shape.label || shapeNames[shape.kind]" :aria-pressed="selected === shape.id"
            @click="selected = shape.id" @pointerdown="startDrag($event, shape)" @pointermove="dragShape"
            @pointerup="finishDrag" @pointercancel="finishDrag">
            <span class="truncate" :style="{ transform: 'rotate(' + -shape.rotation + 'deg)' }">{{ shape.label || shapeNames[shape.kind] }}</span>
          </button>
        </div>
      </div>
      <p v-if="current?.assetId" class="break-all text-sm">
        {{ current.label }} · 設備編號 {{ current.assetId }}
        <RouterLink
v-if="editable" class="underline"
          :to="{ name: 'SmartTagManagement', query: { room: roomId, asset: current.assetId } }">查看設備資料</RouterLink>
      </p>
      <template v-if="editable">
        <div class="flex flex-wrap gap-2">
          <button v-for="kind in kinds" :key="kind" type="button" class="control" @click="add(kind)">新增{{ shapeNames[kind] }}</button>
          <label class="sr-only" for="layout-asset">選擇設備</label>
          <select id="layout-asset" v-model="assetId" class="field">
            <option value="">選擇設備</option>
            <option v-for="asset in usableAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
          </select>
          <button :disabled="!assetId" type="button" class="control" @click="add('asset')">放入設備</button>
        </div>
        <fieldset v-if="current" class="grid grid-cols-2 gap-2 rounded border p-3 sm:grid-cols-3">
          <legend>圖元設定</legend>
          <label v-if="current.kind !== 'asset'">名稱 <input v-model="current.label" class="field w-full" maxlength="60" @focus="remember"></label>
          <label v-for="[key, label] in geometry" :key="key">{{ label }}
            <input v-model.number="current[key]" type="number" class="field w-full" @focus="remember">
          </label>
          <button type="button" class="control" @click="rotate">旋轉 90°</button>
          <button type="button" class="control" @click="remove">移除圖元</button>
        </fieldset>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" :disabled="!undo.length" class="control" @click="restore">復原</button>
          <button type="button" :disabled="busy" class="control font-semibold" @click="save">儲存配置</button>
          <button type="button" :disabled="busy" class="control" @click="load">重新載入</button>
          <span class="text-sm">版本 {{ layout.version }}</span>
        </div>
      </template>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch, type CSSProperties } from 'vue'
import { smartTag, type Asset } from '../../services/smartTag'
import { shapeNames, type LayoutShape, type RoomLayout } from '../../services/smartTagLayout'

const props = defineProps<{ roomId?: string; editable?: boolean; assets?: Asset[]; snapshot?: RoomLayout }>()
const layout = ref<RoomLayout>()
const error = ref('')
const selected = ref('')
const assetId = ref('')
const busy = ref(false)
const zoom = ref(1)
const perspective = ref(false)
const board = ref<globalThis.HTMLElement>()
const undo = ref<RoomLayout[]>([])
const kinds = ['wall', 'door', 'furniture'] as const
const geometry = [['x', '水平位置'], ['y', '垂直位置'], ['width', '寬度'], ['height', '深度'], ['rotation', '角度']] as const
const current = computed(() => layout.value?.shapes.find(item => item.id === selected.value))
const usableAssets = computed(() => (props.assets ?? []).filter(asset =>
  asset.status === 'active' && !layout.value?.shapes.some(item => item.assetId === asset.id)))
const boardStyle = computed<CSSProperties>(() => {
  const data = layout.value
  if (!data) return {}
  const x = data.grid / Math.max(data.width, 1) * 100
  const y = data.grid / Math.max(data.height, 1) * 100
  return { width: (zoom.value * 100) + '%', aspectRatio: Math.max(data.width, 1) + ' / ' + Math.max(data.height, 1),
    backgroundSize: data.background ? '100% 100%' : x + '% ' + y + '%',
    backgroundImage: data.background ? 'url("' + data.background + '")' : undefined }
})
const percent = (value: number, total: number) => value / Math.max(total, 1) * 100 + '%'
function shapeStyle(shape: LayoutShape): CSSProperties {
  const data = layout.value!
  return { left: percent(shape.x, data.width), top: percent(shape.y, data.height), width: percent(shape.width, data.width),
    height: percent(shape.height, data.height), transform: 'rotate(' + shape.rotation + 'deg)' }
}
let generation = 0
async function load() {
  const ticket = ++generation
  error.value = ''
  selected.value = ''
  undo.value = []
  if (props.snapshot) {
    layout.value = props.snapshot
    return
  }
  if (!props.roomId) return
  const roomId = props.roomId
  try {
    const response = await smartTag<{ layout: RoomLayout | null }>('layout', { targetId: roomId })
    if (ticket !== generation) return
    layout.value = response.layout ?? (props.editable ? { width: 500, height: 400, grid: 10, version: 0, shapes: [] } : undefined)
  } catch {
    if (ticket === generation) { layout.value = undefined; error.value = '暫時無法讀取配置。' }
  }
}
watch(() => [props.roomId, props.snapshot], load, { immediate: true })
function remember() {
  if (layout.value) undo.value = [...undo.value.slice(-19), JSON.parse(JSON.stringify(layout.value)) as RoomLayout]
}
function restore() {
  const last = undo.value.pop()
  if (last) layout.value = last
}
function add(kind: LayoutShape['kind']) {
  if (!layout.value || layout.value.shapes.length >= 80) return
  remember()
  const asset = kind === 'asset' ? usableAssets.value.find(entry => entry.id === assetId.value) : undefined
  const id = globalThis.crypto.randomUUID()
  layout.value.shapes.push({ id, kind, x: 0, y: 0, width: 80, height: kind === 'wall' ? 12 : 50,
    rotation: 0, label: asset?.name ?? shapeNames[kind], ...(asset ? { assetId: asset.id } : {}) })
  selected.value = id
  assetId.value = ''
}
function remove() {
  if (!layout.value) return
  remember()
  layout.value.shapes = layout.value.shapes.filter(item => item.id !== selected.value)
  selected.value = ''
}
function rotate() {
  if (!current.value) return
  remember()
  const shape = current.value
  shape.rotation = (shape.rotation + 90) % 360
  const data = layout.value!
  const [marginX, marginY] = rotationMargins(shape)
  shape.x = Math.max(marginX, Math.min(data.width - shape.width - marginX, shape.x))
  shape.y = Math.max(marginY, Math.min(data.height - shape.height - marginY, shape.y))
}
function rotationMargins(shape: LayoutShape) {
  const angle = shape.rotation * Math.PI / 180
  const cosine = Math.abs(Math.cos(angle))
  const sine = Math.abs(Math.sin(angle))
  return [
    Math.max(0, (shape.width * cosine + shape.height * sine - shape.width) / 2),
    Math.max(0, (shape.height * cosine + shape.width * sine - shape.height) / 2),
  ] as const
}
function removeBackground() {
  if (!layout.value) return
  remember()
  layout.value.background = ''
}
function attach(event: globalThis.Event) {
  const file = (event.target as globalThis.HTMLInputElement)?.files?.[0]
  if (!file || !layout.value) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 290 * 1024) {
    error.value = '請選擇 290 KB 以下的 JPEG、PNG 或 WebP。'
    return
  }
  const ticket = generation
  const reader = new globalThis.FileReader()
  reader.onload = () => {
    if (ticket !== generation || !layout.value || typeof reader.result !== 'string') return
    remember()
    layout.value.background = reader.result
  }
  reader.onerror = () => { if (ticket === generation) error.value = '讀取底圖失敗。' }
  reader.readAsDataURL(file)
}
let drag: { id: string; x: number; y: number; startX: number; startY: number; pointer: number } | undefined
function startDrag(event: globalThis.PointerEvent, shape: LayoutShape) {
  if (!props.editable || perspective.value || event.button !== 0) return
  remember()
  selected.value = shape.id
  drag = { id: shape.id, x: shape.x, y: shape.y, startX: event.clientX, startY: event.clientY, pointer: event.pointerId }
  const control = event.currentTarget as globalThis.HTMLElement
  control.setPointerCapture(event.pointerId)
}
function dragShape(event: globalThis.PointerEvent) {
  const data = layout.value
  if (!data || !board.value || !drag || drag.pointer !== event.pointerId || current.value?.id !== drag.id) return
  const size = board.value.getBoundingClientRect()
  const [marginX, marginY] = rotationMargins(current.value)
  const snap = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(value / data.grid) * data.grid))
  current.value.x = snap(drag.x + (event.clientX - drag.startX) * data.width / size.width, marginX, data.width - current.value.width - marginX)
  current.value.y = snap(drag.y + (event.clientY - drag.startY) * data.height / size.height, marginY, data.height - current.value.height - marginY)
}
function finishDrag() { drag = undefined }
async function save() {
  if (!layout.value || !props.roomId || busy.value) return
  busy.value = true
  error.value = ''
  const ticket = generation
  try {
    const result = await smartTag<{ layout: RoomLayout }>('saveLayout', { ...layout.value, targetId: props.roomId })
    if (ticket === generation) { layout.value = result.layout; undo.value = []; error.value = '已儲存配置。' }
  } catch (reason) {
    if (ticket === generation) error.value = reason instanceof Error ? reason.message : '無法儲存配置。'
  } finally { busy.value = false }
}
</script>

<style scoped>
@reference "../../style.css";
.field, .control { @apply rounded border border-gray-300 bg-transparent px-2 py-1 dark:border-gray-600; }
.control { @apply disabled:opacity-50; }
.board { background-color: var(--service-surface); background-image: linear-gradient(to right, #a090772a 1px, transparent 1px), linear-gradient(to bottom, #a090772a 1px, transparent 1px); }
.board.perspective { transform: perspective(1000px) rotateX(27deg) rotateZ(-8deg) scale(.88); }
.board.perspective button { box-shadow: 3px 6px 0 #1115; }
.board button { touch-action: none; }
.wall { background: #4b4a45; color: white; }
.door { background: #9b6737; color: white; }
.furniture { background: #795c8a; color: white; }
.asset { background: #296d6b; color: white; }
.active { outline: 2px solid #db9e34; outline-offset: 1px; }
</style>
