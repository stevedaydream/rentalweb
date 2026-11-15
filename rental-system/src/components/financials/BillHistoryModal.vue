<template>
  <div v-if="show" class="fixed inset-0 z-[100] flex items-center justify-center p-4">
    <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="$emit('update:show', false)"></div>

    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-history-modal-title"
      class="relative bg-white dark:bg-card-dark rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[80vh]"
    >
      <div class="p-6 border-b border-ink-100 dark:border-ink-700 flex justify-between items-center">
        <div>
          <h2 id="bill-history-modal-title" class="text-xl font-bold text-text-primary-light dark:text-text-primary-dark">{{ payments ? '收款與修改紀錄' : '修改紀錄' }}</h2>
          <p class="text-xs text-text-secondary-light">{{ payments ? '逐筆收款、預收沖抵，以及變更前的資料快照' : '系統自動保留變更前的資料快照' }}</p>
        </div>
        <button @click="$emit('update:show', false)" aria-label="關閉" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
          <span class="material-symbols-outlined" aria-hidden="true">close</span>
        </button>
      </div>

      <div class="p-6 overflow-y-auto space-y-4">
        <section v-if="payments" aria-labelledby="bill-payments-title" class="space-y-2">
          <h3 id="bill-payments-title" class="text-sm font-bold text-text-primary-light dark:text-text-primary-dark">收款明細</h3>
          <p v-if="payments.length === 0" class="text-sm text-text-secondary-light">
            尚無逐筆收款紀錄（較早以前標記結清的帳單不會有明細）
          </p>
          <ul v-else class="divide-y divide-ink-100 dark:divide-ink-700 rounded-lg border border-ink-100 dark:border-ink-700">
            <li v-for="(p, i) in sortedPayments" :key="i" class="flex items-start justify-between gap-3 px-3 py-2.5 text-sm">
              <div class="min-w-0">
                <p class="font-medium text-text-primary-light dark:text-text-primary-dark">
                  {{ p.date }}
                  <span class="ml-1 inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium"
                    :class="p.source === 'credit'
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                      : 'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300'">
                    {{ p.source === 'credit' ? '預收沖抵' : '收款' }}
                  </span>
                </p>
                <p v-if="p.note" class="text-xs text-text-secondary-light break-words">{{ p.note }}</p>
              </div>
              <span class="shrink-0 font-bold tabular-nums text-text-primary-light dark:text-text-primary-dark">NT$ {{ p.amount.toLocaleString() }}</span>
            </li>
            <li class="flex justify-between px-3 py-2 text-sm bg-surface-light dark:bg-surface-dark">
              <span class="text-text-secondary-light">合計</span>
              <span class="font-bold tabular-nums">NT$ {{ paymentTotal.toLocaleString() }}</span>
            </li>
          </ul>
          <h3 class="pt-2 text-sm font-bold text-text-primary-light dark:text-text-primary-dark">修改紀錄</h3>
        </section>

        <div v-if="history.length === 0" class="text-center text-text-secondary-light py-8">
          <span class="material-symbols-outlined text-4xl mb-2 text-ink-200">history_toggle_off</span>
          <p>此筆資料尚無修改紀錄</p>
        </div>

        <div v-else class="relative border-l-2 border-ink-100 dark:border-ink-700 ml-3 space-y-6">
          <div v-for="(record, index) in history" :key="index" class="relative pl-6">
            <div class="absolute -left-[9px] top-0 w-4 h-4 rounded-full bg-white dark:bg-ink-800 border-2 border-gold-500"></div>

            <div class="text-xs text-text-secondary-light mb-1">
              {{ record.modifiedAt ? new Date(record.modifiedAt).toLocaleString() : '未知時間' }}
            </div>

            <p v-if="record.note" class="mb-1.5 text-sm font-bold text-blue-600 dark:text-blue-300">{{ record.note }}</p>
            <div class="bg-surface-light dark:bg-surface-dark p-3 rounded-lg border border-ink-100 dark:border-ink-700 text-sm">
              <p class="font-bold mb-1">變更前版本：</p>
              <div class="space-y-1 text-text-secondary-light">
                <p>金額: {{ record.data.amount }}</p>
                <p>日期: {{ record.data.date }}</p>
                <p>對象: {{ record.data.target }}</p>
                <p>備註: {{ record.data.description }}</p>
                <p>狀態: {{ statusLabels[record.data.status] }}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { statusLabels, type TransactionHistory } from './types'
import type { PaymentEntry } from '../../utils/financials/payments'

const props = defineProps<{
  show: boolean
  history: TransactionHistory[]
  /** 收入帳單的逐筆收款；null 表示不顯示收款區（支出） */
  payments?: PaymentEntry[] | null
}>()

const sortedPayments = computed(() =>
  [...(props.payments ?? [])].sort((a, b) => a.date.localeCompare(b.date) || (a.at || '').localeCompare(b.at || '')))
const paymentTotal = computed(() => sortedPayments.value.reduce((s, p) => s + (Number(p.amount) || 0), 0))

defineEmits<{ 'update:show': [value: boolean] }>()
</script>
