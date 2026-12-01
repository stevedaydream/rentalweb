<template>
  <section v-if="available || snapshot" class="mt-4 space-y-3 rounded-xl border border-gray-300 p-4 dark:border-gray-700">
    <h2 class="font-bold">點交設備與配置快照</h2>
    <template v-if="available && editable">
      <label v-for="item in entries.filter(row => row.kind === 'asset')" :key="item.key" class="grid gap-1 text-sm">
        {{ item.name }}
        <select v-model="mapping[item.key]" class="rounded border border-gray-300 p-2 dark:bg-gray-800">
          <option value="">不關聯設備</option>
          <option v-for="asset in assets" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
        </select>
      </label>
      <label class="flex gap-2"><input v-model="includeLayout" type="checkbox">附上目前配置圖</label>
      <button :disabled="busy" class="rounded border border-gray-300 px-3 py-2" type="button" @click="save">保存快照</button>
    </template>
    <p v-if="notice" role="status">{{ notice }}</p>
    <ul v-if="snapshot?.items.length" class="space-y-1 text-sm">
      <li v-for="item in snapshot.items" :key="item.itemKey">{{ [item.name, item.brand, item.model].filter(Boolean).join(' · ') }}</li>
    </ul>
    <RoomLayout v-if="snapshot?.layout" :snapshot="snapshot.layout" />
  </section>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import type { InspectionEntry } from '../../utils/inspection'
import { smartTag, type Asset, type Management } from '../../services/smartTag'
import type { InspectionAssetSnapshot } from '../../services/smartTagLayout'
import RoomLayout from './RoomLayout.vue'

const props = defineProps<{
  roomId?: string
  inspectionId: string
  entries: InspectionEntry[]
  editable?: boolean
  snapshot?: InspectionAssetSnapshot
  beforeSave?: () => Promise<unknown>
}>()
const emit = defineEmits<{ saved: [snapshot: InspectionAssetSnapshot] }>()
const available = ref(false)
const busy = ref(false)
const notice = ref('')
const includeLayout = ref(false)
const mapping = reactive<Record<string, string>>({})
const assets = ref<Asset[]>([])
watch(() => [props.roomId, props.editable, props.snapshot] as const, async ([roomId, editable, snapshot], _, onCleanup) => {
  let stale = false
  onCleanup(() => { stale = true })
  available.value = false
  for (const key of Object.keys(mapping)) delete mapping[key]
  for (const item of snapshot?.items ?? []) mapping[item.itemKey] = item.assetId
  includeLayout.value = !!snapshot?.layout
  if (!roomId || !editable) return
  try {
    const result = await smartTag<Management>('manage', { targetId: roomId })
    if (stale) return
    assets.value = result.assets.filter(asset => asset.status === 'active')
    available.value = true
  } catch {
    if (!stale && snapshot) notice.value = '目前只能查看已保存快照。'
  }
}, { immediate: true })
async function save() {
  if (busy.value || !props.roomId) return
  busy.value = true
  const mappings = props.entries.filter(item => item.kind === 'asset' && mapping[item.key])
    .map(item => ({ key: item.key, assetId: mapping[item.key] }))
  try {
    await props.beforeSave?.()
    const result = await smartTag<{ snapshot: InspectionAssetSnapshot }>('saveInspectionAssets', {
      targetId: props.roomId, inspectionId: props.inspectionId, mappings, includeLayout: includeLayout.value,
    })
    emit('saved', result.snapshot)
    notice.value = '已保存快照。'
  } catch (reason) {
    notice.value = reason instanceof Error ? reason.message : '無法保存快照。'
  } finally { busy.value = false }
}
</script>
