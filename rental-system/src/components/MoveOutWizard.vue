<template>
  <Teleport to="body">
    <div class="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="move-out-modal-title"
        class="relative bg-white dark:bg-card-dark rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[92vh]"
      >

        <!-- Header -->
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-100 dark:border-gray-700 shrink-0">
          <h2 id="move-out-modal-title" class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center gap-2">
            <span class="material-symbols-outlined text-[20px] text-red-500" aria-hidden="true">exit_to_app</span>
            辦理退租
          </h2>
          <button @click="$emit('close')" aria-label="關閉" class="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
            <span class="material-symbols-outlined text-gray-500" aria-hidden="true">close</span>
          </button>
        </div>

        <!-- Step indicator -->
        <div class="px-6 py-3 flex items-center border-b border-gray-50 dark:border-gray-800 shrink-0">
          <template v-for="(s, i) in steps" :key="s.id">
            <div class="flex items-center gap-1.5 shrink-0">
              <div class="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold transition-all"
                :class="step > s.id ? 'bg-green-500 text-white' : step === s.id ? 'bg-gold-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-400'">
                <span v-if="step > s.id" class="material-symbols-outlined text-[14px]">check</span>
                <span v-else>{{ s.id }}</span>
              </div>
              <span class="text-xs font-medium hidden sm:block"
                :class="step === s.id ? 'text-gold-600 dark:text-gold-400' : 'text-text-secondary-light'">{{ s.label }}</span>
            </div>
            <div v-if="i < steps.length - 1" class="flex-1 h-0.5 mx-2"
              :class="step > s.id ? 'bg-green-400' : 'bg-gray-200 dark:bg-gray-700'"></div>
          </template>
        </div>

        <!-- Scrollable content -->
        <div class="flex-1 overflow-y-auto p-6 space-y-5">

          <!-- ── STEP 1: 退租資訊 ── -->
          <template v-if="step === 1">
            <div class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl space-y-2.5 text-sm">
              <div class="flex justify-between">
                <span class="text-text-secondary-light">租客</span>
                <span class="font-semibold">{{ tenant.name }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-text-secondary-light">房間</span>
                <span class="font-semibold">{{ tenant.room }}</span>
              </div>
              <div class="flex justify-between">
                <span class="text-text-secondary-light">租約期間</span>
                <span class="font-semibold text-right">{{ tenant.leaseStart || '—' }} ~ {{ tenant.leaseEnd || '—' }}</span>
              </div>
            </div>

            <div>
              <label for="moveout-date" class="block text-sm font-medium text-text-secondary-light mb-1">實際退租日</label>
              <input id="moveout-date" v-model="moveOutDate" type="date" class="form-input" />
            </div>

            <div>
              <label for="moveout-reason" class="block text-sm font-medium text-text-secondary-light mb-1">退租原因</label>
              <select id="moveout-reason" v-model="moveOutReason" class="form-input">
                <option value="expired">到期退租</option>
                <option value="early">提前退租</option>
                <option value="other">其他</option>
              </select>
            </div>

            <p v-if="agreedDate" class="text-sm text-text-secondary-light dark:text-text-secondary-dark">
              完成退租前，請先在帳務管理確認最後一期租金和收退款差額。
            </p>

            <div v-if="loadingData" class="flex items-center gap-2 text-sm text-text-secondary-light py-2">
              <span class="material-symbols-outlined animate-spin text-[18px]">sync</span>
              載入資料中...
            </div>

            <div v-else-if="unpaidBillCount > 0"
              class="flex items-start gap-3 p-3 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 rounded-xl text-sm">
              <span class="material-symbols-outlined text-amber-500 text-[20px] shrink-0 mt-0.5">warning</span>
              <p class="text-amber-700 dark:text-amber-300">
                尚有 <strong>{{ unpaidBillCount }} 筆</strong>未收帳單，合計
                <strong>NT$ {{ unpaidBillAmount.toLocaleString() }}</strong>，退租後仍可手動結清。
              </p>
            </div>

            <div v-if="!loadingData && creditBalance > 0"
              class="flex items-start gap-3 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-700 rounded-xl text-sm">
              <span class="material-symbols-outlined text-blue-500 text-[20px] shrink-0 mt-0.5" aria-hidden="true">savings</span>
              <p class="text-blue-700 dark:text-blue-300">
                此租客有預收餘額 <strong>NT$ {{ creditBalance.toLocaleString() }}</strong>，將併入退款。
              </p>
            </div>
          </template>

          <!-- ── STEP 2: 物品點交 ── -->
          <template v-if="step === 2">
            <div v-if="moveOutItems.length === 0"
              class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl text-sm text-text-secondary-light text-center space-y-1">
              <p>此租客無入住點交清單，可略過本步驟。</p>
              <p class="text-xs">提示：日後可於租客抽屜先建立「入住點交」，退租時即自動帶入逐項點交。</p>
            </div>
            <template v-else>
              <div v-if="fromInspection"
                class="flex items-start gap-2 p-3 rounded-xl bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800">
                <span class="material-symbols-outlined text-[18px] text-green-600 shrink-0" aria-hidden="true">verified</span>
                <div class="text-xs text-green-800 dark:text-green-300">
                  <p class="font-bold">狀況取自雙方簽署的退租點交</p>
                  <p class="mt-0.5">
                    狀況欄不可在此修改——那是雙方在現場逐項確認並簽名的結論。要改請回退租點交重新協調。
                    賠償比例已依「入住→退租」的惡化程度預填，仍可逐項調整。
                  </p>
                </div>
              </div>

              <div v-else class="flex items-start gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800">
                <span class="material-symbols-outlined text-[18px] text-amber-600 shrink-0" aria-hidden="true">info</span>
                <div class="text-xs text-amber-800 dark:text-amber-300">
                  <p class="font-bold">尚未做雙方退租點交</p>
                  <p class="mt-0.5">
                    以下為房東單方認定，沒有租客簽名，日後有爭議時舉證力較弱。
                    建議先關閉此視窗，在租客抽屜點「退租點交」與租客一起逐項確認。
                  </p>
                </div>
              </div>

              <p class="text-xs text-text-secondary-light">賠償＝單價 × 數量 × 比例，將自動併入押金扣款。</p>

              <div v-for="(item, i) in moveOutItems" :key="i"
                class="p-3 rounded-xl border transition-colors"
                :class="item.moveOutCondition === 'normal'
                  ? 'border-gray-100 dark:border-gray-800'
                  : item.moveOutCondition === 'minor'
                    ? 'border-gold-200 dark:border-gold-800 bg-gold-50/40 dark:bg-gold-900/10'
                    : 'border-red-200 dark:border-red-800 bg-red-50/40 dark:bg-red-900/10'">
                <div class="flex justify-between items-center">
                  <span class="font-medium text-sm">{{ item.name }}
                    <span class="text-text-secondary-light text-xs">×{{ item.quantity }}</span>
                  </span>
                  <span class="text-xs text-text-secondary-light">單價 NT$ {{ (item.unitPrice || 0).toLocaleString() }}</span>
                </div>
                <p v-if="item.moveInCondition !== 'normal'" class="text-[11px] text-amber-600 dark:text-amber-400 mt-0.5">
                  入住既有狀況：{{ CONDITION_LABELS[item.moveInCondition] }}<span v-if="item.moveInNote">（{{ item.moveInNote }}）</span>
                </p>
                <p v-if="fromInspection && item.moveOutNote" class="text-[11px] text-text-secondary-light mt-0.5">
                  退租狀況說明：{{ item.moveOutNote }}
                </p>
                <div class="grid grid-cols-2 gap-2 mt-2">
                  <div>
                    <label class="block text-[10px] text-text-secondary-light mb-0.5">退租狀況</label>
                    <div v-if="fromInspection"
                      class="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-surface-light dark:bg-ink-800 text-sm">
                      <span class="material-symbols-outlined text-[15px] text-green-600" aria-hidden="true">lock</span>
                      <span class="font-medium">{{ CONDITION_LABELS[item.moveOutCondition] }}</span>
                      <span v-if="item.moveOutCondition === item.moveInCondition"
                        class="ml-auto text-[10px] text-green-700 dark:text-green-400">與入住相同</span>
                    </div>
                    <select v-else v-model="item.moveOutCondition" @change="onConditionChange(item)" class="form-input text-sm">
                      <option value="normal">正常</option>
                      <option value="minor">輕微毀損</option>
                      <option value="total">完全毀損</option>
                    </select>
                  </div>
                  <div v-if="item.moveOutCondition !== 'normal'">
                    <label class="block text-[10px] text-text-secondary-light mb-0.5">賠償比例 %</label>
                    <input type="number" min="0" max="100"
                      :value="Math.round(item.ratio * 100)"
                      @input="item.ratio = (Number(($event.target as HTMLInputElement).value) || 0) / 100"
                      class="form-input text-sm" />
                  </div>
                </div>
                <div v-if="item.moveOutCondition !== 'normal'" class="flex justify-between mt-1.5 text-sm">
                  <span class="text-text-secondary-light">賠償金額</span>
                  <span class="font-semibold text-red-600 dark:text-red-400">NT$ {{ rowComp(item).toLocaleString() }}</span>
                </div>
              </div>

              <div class="flex justify-between items-center p-3 bg-gold-50 dark:bg-gold-900/20 border border-gold-200 dark:border-gold-700 rounded-xl text-sm font-bold">
                <span class="text-gold-700 dark:text-gold-300">物品賠償合計（{{ damagedCount }} 項毀損）</span>
                <span class="text-red-600 dark:text-red-400">NT$ {{ damageTotal.toLocaleString() }}</span>
              </div>
              <p class="text-[11px] text-text-secondary-light text-center">完成點交與費用結清後，可於最後一步「確認執行」簽名並下載含簽名的點交清單。</p>
            </template>
          </template>

          <!-- ── STEP 3: 費用結清 ── -->
          <template v-if="step === 3">

            <!-- Paid deposits -->
            <div class="space-y-2">
              <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">已收押金</p>
              <div class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl text-sm space-y-2">
                <div v-if="paidDeposits.length === 0" class="text-text-secondary-light text-xs">無已收押金記錄</div>
                <div v-for="dep in paidDeposits" :key="dep.label" class="flex justify-between">
                  <span class="text-text-secondary-light">{{ dep.label }}</span>
                  <span class="font-medium text-green-600 dark:text-green-400">NT$ {{ dep.amount.toLocaleString() }}</span>
                </div>
                <div class="flex justify-between pt-2 border-t border-gray-200 dark:border-gray-700 font-semibold">
                  <span>押金合計</span>
                  <span>NT$ {{ totalDepositPaid.toLocaleString() }}</span>
                </div>
              </div>
            </div>

            <!-- Electricity settlement -->
            <div class="space-y-2">
              <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">電費結清</p>
              <div class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl text-sm space-y-3">
                <div class="flex justify-between">
                  <span class="text-text-secondary-light">基準度數（上次）</span>
                  <span class="font-medium">{{ lastMeterReading !== null ? lastMeterReading + ' 度' : '無資料' }}</span>
                </div>
                <div>
                  <label for="moveout-meter-reading" class="block text-text-secondary-light mb-1">退租時電表度數</label>
                  <input id="moveout-meter-reading" v-model.number="finalMeterReading" type="number" min="0" class="form-input"
                    placeholder="請輸入電表讀數（可留空）" />
                </div>
                <template v-if="electricityUsage !== null && finalMeterReading !== null">
                  <div class="flex justify-between text-text-secondary-light">
                    <span>本期用電</span>
                    <span class="font-medium text-text-primary-light dark:text-text-primary-dark">{{ electricityUsage }} 度</span>
                  </div>
                  <!-- Fixed mode: auto calc -->
                  <template v-if="elecMode === 'fixed'">
                    <div class="flex justify-between font-medium">
                      <span class="text-text-secondary-light">電費（固定 {{ fixedRate }} 元/度）</span>
                      <span class="text-orange-600">NT$ {{ autoElecAmount.toLocaleString() }}</span>
                    </div>
                    <label class="flex items-center gap-2 text-xs text-text-secondary-light cursor-pointer">
                      <input type="checkbox" v-model="overrideElec" class="rounded" />
                      手動調整電費金額
                    </label>
                    <input v-if="overrideElec" v-model.number="electricityAmount" type="number" min="0" class="form-input"
                      placeholder="手動輸入電費" />
                  </template>
                  <!-- Non-fixed: manual only -->
                  <template v-else>
                    <div class="text-xs text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20 rounded-lg px-3 py-2">
                      計費模式：{{ elecModeLabel }}，請手動輸入電費金額
                    </div>
                    <input v-model.number="electricityAmount" type="number" min="0" class="form-input"
                      placeholder="電費金額（NT$）" />
                  </template>
                </template>
                <div v-else class="text-xs text-text-secondary-light">
                  輸入電表度數後自動計算，或留空不計電費
                </div>
              </div>
            </div>

            <!-- Water settlement -->
            <div class="space-y-2">
              <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">水費結清（選填）</p>
              <div class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl">
                <input v-model.number="waterAmount" type="number" min="0" class="form-input"
                  placeholder="若無水費欠款請留空" />
              </div>
            </div>

            <!-- Deductions -->
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">損壞扣款（選填）</p>
                <button @click="addDeduction"
                  class="text-xs text-gold-600 hover:text-gold-700 font-medium flex items-center gap-1">
                  <span class="material-symbols-outlined text-[14px]">add</span>新增
                </button>
              </div>
              <div v-if="deductions.length > 0" class="space-y-2">
                <div v-for="(d, i) in deductions" :key="i" class="flex gap-2 items-center">
                  <input v-model="d.label" type="text" class="form-input flex-1 text-sm" placeholder="說明（如：牆壁修繕）" />
                  <input v-model.number="d.amount" type="number" min="0" class="form-input w-28 text-sm" placeholder="金額" />
                  <button @click="deductions.splice(i, 1)" class="text-red-400 hover:text-red-600 shrink-0">
                    <span class="material-symbols-outlined text-[20px]">close</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Refund calculation -->
            <div class="p-4 bg-gold-50 dark:bg-gold-900/20 border border-gold-200 dark:border-gold-700 rounded-xl space-y-2 text-sm">
              <p class="text-xs font-bold text-gold-700 dark:text-gold-300 uppercase tracking-wide mb-2">應退押金計算</p>
              <div class="flex justify-between text-text-secondary-light">
                <span>押金合計</span>
                <span>NT$ {{ totalDepositPaid.toLocaleString() }}</span>
              </div>
              <div v-if="effectiveElecAmount > 0" class="flex justify-between text-orange-600 dark:text-orange-400">
                <span>－ 電費</span>
                <span>NT$ {{ effectiveElecAmount.toLocaleString() }}</span>
              </div>
              <div v-if="(waterAmount || 0) > 0" class="flex justify-between text-orange-600 dark:text-orange-400">
                <span>－ 水費</span>
                <span>NT$ {{ (waterAmount || 0).toLocaleString() }}</span>
              </div>
              <p v-if="agreementDeduction" class="text-sm text-text-secondary-light dark:text-text-secondary-dark">
                提前 {{ agreementDeduction.days }} 天，按各月實際天數計算。
                上限為原約定一個月押金 NT$ {{ agreementDeduction.monthlyDeposit.toLocaleString() }}，並以已收押金為限。
              </p>
              <div v-for="(d, di) in effectiveDeductions" :key="di"
                class="flex justify-between text-red-600 dark:text-red-400">
                <span>－ {{ d.label || '扣款' }}</span>
                <span>NT$ {{ d.amount.toLocaleString() }}</span>
              </div>
              <div class="flex justify-between font-bold text-base pt-2 border-t border-gold-200 dark:border-gold-700">
                <span>應退金額</span>
                <span class="text-gold-700 dark:text-gold-300">NT$ {{ computedRefund.toLocaleString() }}</span>
              </div>
              <label v-if="!agreementDeduction" class="flex items-center gap-2 text-xs text-text-secondary-light cursor-pointer pt-1">
                <input type="checkbox" v-model="overrideRefund" class="rounded" />
                手動調整退還金額
              </label>
              <input v-if="overrideRefund && !agreementDeduction" v-model.number="depositRefundOverride" type="number" min="0" class="form-input" />
            </div>
          </template>

          <!-- ── STEP 4: 確認執行 ── -->
          <template v-if="step === 4">
            <div class="space-y-4 text-sm">
              <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">退租摘要</p>
              <div class="p-4 bg-surface-light dark:bg-surface-dark rounded-xl space-y-2.5">
                <div class="flex justify-between">
                  <span class="text-text-secondary-light">租客</span>
                  <span class="font-semibold">{{ tenant.name }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-text-secondary-light">退租房間</span>
                  <span class="font-semibold">{{ tenant.room }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-text-secondary-light">退租日期</span>
                  <span class="font-semibold">{{ moveOutDate }}</span>
                </div>
                <div class="flex justify-between">
                  <span class="text-text-secondary-light">退租原因</span>
                  <span>{{ moveOutReasonLabel }}</span>
                </div>
                <template v-if="effectiveElecAmount > 0">
                  <div class="flex justify-between text-orange-600 dark:text-orange-400">
                    <span>電費結清</span>
                    <span>NT$ {{ effectiveElecAmount.toLocaleString() }}</span>
                  </div>
                </template>
                <template v-if="(waterAmount || 0) > 0">
                  <div class="flex justify-between text-orange-600 dark:text-orange-400">
                    <span>水費結清</span>
                    <span>NT$ {{ (waterAmount || 0).toLocaleString() }}</span>
                  </div>
                </template>
                <div v-for="(d, di) in effectiveDeductions" :key="di"
                  class="flex justify-between text-red-600 dark:text-red-400">
                  <span>{{ d.label }}</span>
                  <span>NT$ {{ d.amount.toLocaleString() }}</span>
                </div>
                <div v-if="creditBalance > 0" class="flex justify-between text-blue-600 dark:text-blue-400">
                  <span>預收餘額退還</span>
                  <span>＋ NT$ {{ creditBalance.toLocaleString() }}</span>
                </div>
                <div class="flex justify-between font-bold pt-2 border-t border-gray-200 dark:border-gray-700">
                  <span>應退押金</span>
                  <span class="text-gold-700 dark:text-gold-400">NT$ {{ finalRefundAmount.toLocaleString() }}</span>
                </div>
                <div v-if="unpaidBillCount > 0" class="flex justify-between text-amber-600 dark:text-amber-400">
                  <span>未收帳單</span>
                  <span>{{ unpaidBillCount }} 筆（NT$ {{ unpaidBillAmount.toLocaleString() }}）</span>
                </div>
              </div>

              <div class="p-4 bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-800 rounded-xl">
                <p class="text-xs font-bold text-blue-700 dark:text-blue-300 mb-2">確認後將自動執行：</p>
                <ul class="space-y-1.5 text-xs text-blue-700 dark:text-blue-300">
                  <li class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[14px]">check_circle</span>
                    合約標記為「已終止」
                  </li>
                  <li class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[14px]">check_circle</span>
                    房間改回「空房」，最終度數設為下個租客電費基準
                  </li>
                  <li class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[14px]">check_circle</span>
                    新增押金退還帳務記錄
                  </li>
                  <li class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[14px]">check_circle</span>
                    清除租客租約資料（保留歷史檔案）
                  </li>
                  <li class="flex items-center gap-1.5">
                    <span class="material-symbols-outlined text-[14px]">check_circle</span>
                    建立退租紀錄存檔
                  </li>
                </ul>
              </div>

              <div>
                <label for="moveout-notes" class="block text-sm font-medium text-text-secondary-light mb-1">備註（選填）</label>
                <textarea id="moveout-notes" v-model="notes" class="form-input min-h-[60px]"
                  placeholder="點交說明、特殊事項等..."></textarea>
              </div>

              <!-- 雙方簽名 -->
              <div class="space-y-2">
                <p class="text-xs font-bold text-text-secondary-light uppercase tracking-wide">雙方簽名</p>
                <div class="grid grid-cols-2 gap-3">
                  <div class="p-3 rounded-xl border border-gray-100 dark:border-gray-800">
                    <p class="text-[11px] text-text-secondary-light mb-1">出租人（房東）</p>
                    <div class="h-14 flex items-end">
                      <img v-if="landlordSignature" :src="landlordSignature" alt="房東簽名" class="max-h-14 max-w-full object-contain" />
                      <span v-else class="text-[11px] text-text-secondary-light">未設定，將留白<br>（可至設定 → 我的簽名）</span>
                    </div>
                  </div>
                  <div class="p-3 rounded-xl border border-gray-100 dark:border-gray-800">
                    <p class="text-[11px] text-text-secondary-light mb-1">承租人（租客）</p>
                    <div class="h-14 flex items-end justify-between gap-2">
                      <img v-if="tenantSignature" :src="tenantSignature" alt="租客簽名" class="max-h-14 max-w-[60%] object-contain" />
                      <span v-else class="text-[11px] text-text-secondary-light">尚未簽名</span>
                      <button @click="showSignPad = true"
                        class="shrink-0 px-2.5 py-1.5 rounded-lg bg-gold-500 text-white text-xs font-bold hover:bg-gold-600 transition-colors">
                        {{ tenantSignature ? '重簽' : '請租客簽名' }}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <button @click="previewHandover" :disabled="isPreviewingHandover"
                class="w-full py-2.5 rounded-xl border border-gold-300 dark:border-gold-700 text-gold-700 dark:text-gold-300 text-sm font-bold hover:bg-gold-50 dark:hover:bg-gold-900/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                <span class="material-symbols-outlined text-[18px]" :class="{ 'animate-spin': isPreviewingHandover }">{{ isPreviewingHandover ? 'sync' : 'print' }}</span>
                下載退租點交清單（含簽名）
              </button>
            </div>
          </template>

        </div>

        <!-- 結清單預覽 / 下載（確認退租前） -->
        <div v-if="step === lastStep" class="px-6 pt-1 shrink-0">
          <button @click="previewSettlement" :disabled="isPreviewingSettlement"
            class="w-full py-2.5 rounded-xl border border-gold-300 dark:border-gold-700 text-gold-700 dark:text-gold-300 text-sm font-bold hover:bg-gold-50 dark:hover:bg-gold-900/20 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            <span class="material-symbols-outlined text-[18px]" :class="{ 'animate-spin': isPreviewingSettlement }">{{ isPreviewingSettlement ? 'sync' : 'preview' }}</span>
            預覽 / 下載退租結清單
          </button>
          <p class="mt-1.5 text-[11px] text-text-secondary-light text-center">確認退租前可先預覽，於列印視窗選「另存為 PDF」下載交付租客</p>
        </div>

        <!-- Footer actions -->
        <div class="px-6 py-4 border-t border-gray-100 dark:border-gray-700 flex gap-3 shrink-0">
          <button v-if="step > 1" @click="step--" :disabled="isExecuting"
            class="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors disabled:opacity-50">
            ← 上一步
          </button>
          <button v-if="step < lastStep" @click="nextStep" :disabled="loadingData"
            class="flex-1 py-2.5 rounded-xl bg-gold-500 text-white text-sm font-bold hover:bg-gold-600 transition-colors disabled:opacity-50 shadow-md">
            下一步 →
          </button>
          <button v-if="step === lastStep" @click="execute" :disabled="isExecuting"
            class="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-bold hover:bg-red-600 transition-colors disabled:opacity-50 shadow-md flex items-center justify-center gap-2">
            <span v-if="isExecuting" class="material-symbols-outlined animate-spin text-[16px]">sync</span>
            {{ isExecuting ? '處理中...' : '確認退租' }}
          </button>
        </div>

      </div>
    </div>

    <Signature v-model:visible="showSignPad" @confirm="onTenantSignConfirm" />
  </Teleport>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { db } from '../firebase/config';
import { useToastStore } from '../stores/toast';
import {
  collection, query, where, getDocs, getDoc, runTransaction,
  doc, serverTimestamp, orderBy, limit, arrayUnion,
} from 'firebase/firestore';
import { outstandingOf, type PayableBill } from '../utils/financials/payments';
import { printHtmlPdf } from '../utils/contractRender';
import { amountToChineseCapital } from '../utils/chineseAmount';
import moveoutSummaryTemplate from '../templates/moveoutSummary.html?raw';
import handoverChecklistTemplate from '../templates/handoverChecklist.html?raw';
import {
  CONDITION_LABELS, defaultRatioFor, calcCompensation,
  type Condition, type InspectionItem,
} from '../utils/inventory';
import { suggestedRatio, effectiveCondition, composeNote } from '../utils/inspection';
import { latestSignedMoveOut, stampPhotoCleanup } from '../services/inspectionService';
import Signature from './Signature.vue';
import { loadLandlordSignature, BLANK_PIXEL } from '../utils/signature';
import { agreedMoveOutDate, validDate, type EarlyMoveOut } from '../utils/meter/billing';
import {
  agreedMoveOutDeduction, matchesAgreedMoveOutDeduction, moveOutDepositTotal, moveOutRefund, paidMoveOutDeposits,
} from '../../functions/billing/moveout.mjs';

interface Tenant {
  id: string;
  name: string;
  room: string;
  phone?: string;
  leaseStart?: string;
  leaseEnd?: string;
  rent?: number;
  contractId?: string;
  depositMonths?: number;
  roomId?: string;
  earlyMoveOut?: EarlyMoveOut;
  uid?: string;
  moveInInspection?: { inspectedAt?: any; items?: InspectionItem[] };
  /** 預收餘額（溢繳），退租時併入退款 */
  credit?: number;
}

interface DepositItem {
  label: string;
  amount: number;
  status: 'paid' | 'unpaid';
}

const props = defineProps<{ tenant: Tenant & { version?: string }; landlordId: string; adminReason?: string }>();
const emit = defineEmits<{ close: []; completed: [] }>();
const toast = useToastStore();

// ── Steps ──
const steps = [
  { id: 1, label: '退租資訊' },
  { id: 2, label: '物品點交' },
  { id: 3, label: '費用結清' },
  { id: 4, label: '確認執行' },
];
const step = ref(1);
const lastStep = steps.length;

// ── Step 1 ──
const agreedDate = agreedMoveOutDate(props.tenant);
const moveOutDate = ref(agreedDate || new Date().toISOString().slice(0, 10));
const moveOutReason = ref<'expired' | 'early' | 'other'>(agreedDate ? 'early' : 'expired');
const moveOutReasonLabel = computed(() =>
  ({ expired: '到期退租', early: '提前退租', other: '其他' }[moveOutReason.value])
);
const loadingData = ref(true);
const unpaidBillCount = ref(0);
const unpaidBillAmount = ref(0);
// 預收餘額是租客的錢，退租時要一併退還，否則會無聲地留在系統裡
const creditBalance = computed(() => Math.max(0, Math.round(Number(props.tenant.credit) || 0)));

// ── Step 2: Deposits ──
const contractDeposits = ref<DepositItem[]>([]);
const contractDepositMonths = ref<number>();
const paidDeposits = computed(() => paidMoveOutDeposits(contractDeposits.value));
const totalDepositPaid = computed(() => moveOutDepositTotal(contractDeposits.value));

// ── Step 2: Electricity ──
const lastMeterReading = ref<number | null>(null);
const finalMeterReading = ref<number | null>(null);
const electricityUsage = computed(() => {
  if (finalMeterReading.value === null || lastMeterReading.value === null) return null;
  return Math.max(0, finalMeterReading.value - lastMeterReading.value);
});
const elecMode = ref('fixed');
const elecModeLabel = computed(() =>
  ({ fixed: '固定費率', tiered: '獨立累進費率', bill_share: '帳單分攤制' }[elecMode.value] ?? elecMode.value)
);
const fixedRate = ref(5);
const autoElecAmount = computed(() => {
  if (elecMode.value === 'fixed' && electricityUsage.value !== null)
    return Math.round(electricityUsage.value * fixedRate.value);
  return 0;
});
const overrideElec = ref(false);
const electricityAmount = ref(0);
const effectiveElecAmount = computed(() => {
  if (elecMode.value === 'fixed' && !overrideElec.value) return autoElecAmount.value;
  return electricityAmount.value || 0;
});

// ── Step 2: 物品點交 ──
interface MoveOutItem {
  name: string;
  quantity: number;
  unitPrice: number;
  moveInCondition: Condition;
  moveInNote: string;
  moveOutCondition: Condition;
  moveOutNote?: string;
  ratio: number;
}
const moveOutItems = ref<MoveOutItem[]>([]);
/** 已簽署的雙方退租點交；有的話狀況由它決定，房東只調整賠償比例 */
const moveOutInspectionId = ref('');
const fromInspection = computed(() => !!moveOutInspectionId.value);

/**
 * 以雙方退租點交為準載入品項。
 *
 * 狀況欄鎖住不給改——那是租客與房東在現場逐項確認並簽名過的結論，
 * 事後在結算畫面單方面改掉，等於那份簽名沒有意義。要改就回去重新協調。
 * 賠償比例仍可調整：狀況是事實，賠多少是協商。
 */
const loadFromMoveOutInspection = async (): Promise<boolean> => {
  try {
    const insp = await latestSignedMoveOut(props.landlordId, props.tenant.id);
    if (!insp?.items?.length) return false;
    moveOutInspectionId.value = insp.id;
    moveOutItems.value = insp.items
      .filter(e => e.kind === 'asset')
      .map(e => {
        const moveOut = effectiveCondition(e);
        const moveIn = e.baseline?.condition || 'normal';
        return {
          name: e.name,
          quantity: Number(e.quantity) || 1,
          unitPrice: Number(e.unitPrice) || 0,
          moveInCondition: moveIn,
          moveInNote: e.baseline?.note || '',
          moveOutCondition: moveOut,
          moveOutNote: composeNote(e) || e.landlordNote || '',
          ratio: suggestedRatio(moveIn, moveOut),
        };
      });
    return true;
  } catch {
    return false;
  }
};

const loadInspection = () => {
  const src = props.tenant.moveInInspection?.items || [];
  moveOutItems.value = src
    .filter(it => it.present)
    .map(it => ({
      name: it.name,
      quantity: Number(it.quantity) || 1,
      unitPrice: Number(it.unitPrice) || 0,
      moveInCondition: it.condition || 'normal',
      moveInNote: it.note || '',
      moveOutCondition: 'normal' as Condition,
      ratio: 0,
    }));
};
const onConditionChange = (item: MoveOutItem) => { item.ratio = defaultRatioFor(item.moveOutCondition); };
const rowComp = (item: MoveOutItem) => calcCompensation(item.unitPrice, item.quantity, item.ratio);
const damageTotal = computed(() => moveOutItems.value.reduce((s, it) => s + rowComp(it), 0));
const damagedCount = computed(() => moveOutItems.value.filter(it => it.moveOutCondition !== 'normal').length);

// ── Step 3: Water & Deductions ──
const waterAmount = ref(0);
const deductions = ref<{ label: string; amount: number }[]>([]);
const addDeduction = () => deductions.value.push({ label: '', amount: 0 });
const agreementDeduction = computed(() => agreedMoveOutDeduction(
  props.tenant, moveOutDate.value, contractDeposits.value, contractDepositMonths.value ?? props.tenant.depositMonths,
));
const effectiveDeductions = computed(() => {
  const base = deductions.value.filter(d => (d.amount || 0) > 0);
  if (damageTotal.value > 0) base.push({ label: '物品賠償', amount: damageTotal.value });
  return agreementDeduction.value ? [agreementDeduction.value, ...base] : base;
});

// ── Step 2: Refund ──
const computedRefund = computed(() =>
  moveOutRefund(totalDepositPaid.value, creditBalance.value, effectiveElecAmount.value, waterAmount.value || 0, effectiveDeductions.value)
);
const overrideRefund = ref(false);
const depositRefundOverride = ref(0);
const finalRefundAmount = computed(() =>
  overrideRefund.value && !agreementDeduction.value ? (depositRefundOverride.value || 0) : computedRefund.value
);

// ── Step 4 ──
const notes = ref('');
const isExecuting = ref(false);
const operationId = crypto.randomUUID();

// ── 雙方簽名（房東自設定帶入、租客當場簽） ──
const landlordSignature = ref('');
const tenantSignature = ref('');
const showSignPad = ref(false);
const onTenantSignConfirm = (img: string) => { tenantSignature.value = img; };

// ── Data loading ──
onMounted(async () => {
  try {
    // 有雙方簽署的退租點交就用它，否則退回舊的手動點交（租客已經走了也要能結案）
    if (!(await loadFromMoveOutInspection())) loadInspection();
    await Promise.all([
      loadSettings(), loadUnpaidBills(), loadDeposits(), loadLastMeterReading(),
      loadLandlordSignature(props.landlordId).then(img => { landlordSignature.value = img; }),
    ]);
  } catch (e) {
    console.warn('MoveOutWizard load error:', e);
  } finally {
    loadingData.value = false;
  }
});

const loadSettings = async () => {
  try {
    const snap = await getDoc(doc(db, 'settings', props.landlordId));
    if (snap.exists()) {
      const s = snap.data();
      elecMode.value = s.mode || 'fixed';
      fixedRate.value = s.fixedRate || 5;
    }
  } catch { /* settings may not exist */ }
};

const loadUnpaidBills = async () => {
  const snap = await getDocs(query(
    collection(db, 'bills'),
    where('landlordId', '==', props.landlordId),
    where('relatedTenantDocId', '==', props.tenant.id),
    where('status', 'in', ['pending', 'overdue']),
    where('type', '==', 'income'),
  ));
  unpaidBillCount.value = snap.size;
  unpaidBillAmount.value = snap.docs.reduce((s, d) => s + outstandingOf(d.data() as PayableBill), 0);
};

const loadDeposits = async () => {
  if (!props.tenant.contractId) return;
  const snap = await getDoc(doc(db, 'contracts', props.tenant.contractId));
  if (!snap.exists()) return;
  contractDeposits.value = snap.data().deposits || [];
  contractDepositMonths.value = snap.data().depositMonths;
};

const loadLastMeterReading = async () => {
  // Try rooms document first (fastest path)
  const roomSnap = await getDocs(query(
    collection(db, 'rooms'),
    where('landlordId', '==', props.landlordId),
    where('name', '==', props.tenant.room),
  ));
  if (!roomSnap.empty) {
    const rd = roomSnap.docs[0]!.data();
    if (rd.lastMeterReading !== undefined) {
      lastMeterReading.value = rd.lastMeterReading;
      return;
    }
  }
  // Fallback: latest meter_readings record
  const readSnap = await getDocs(query(
    collection(db, 'meter_readings'),
    where('landlordId', '==', props.landlordId),
    where('roomName', '==', props.tenant.room),
    orderBy('yearMonth', 'desc'),
    limit(1),
  ));
  if (!readSnap.empty) {
    lastMeterReading.value = readSnap.docs[0]!.data().currentReading ?? null;
  }
};

// ── Navigation ──
const nextStep = () => {
  if (step.value === 1 && !validDate(moveOutDate.value)) {
    toast.warning('請選擇退租日期');
    return;
  }
  if (step.value === 1 && props.tenant.leaseStart && moveOutDate.value < props.tenant.leaseStart) {
    toast.warning('退租日不得早於起租日');
    return;
  }
  step.value++;
};

// ── 退租結清單預覽 / 下載 ──
const fmtAmt = (v: any) => (v != null && v !== '') ? `NT$ ${Number(v).toLocaleString()}` : '—';
const buildSettlementData = () => {
  const creditHtml = creditBalance.value > 0
    ? `<tr><td class="k">預收餘額退還</td><td class="v">＋ ${fmtAmt(creditBalance.value)}</td></tr>`
    : '';
  const deductionsHtml = creditHtml + effectiveDeductions.value
    .map(d => `<tr><td class="k neg">扣款：${d.label || '其他'}</td><td class="v neg">－ ${fmtAmt(d.amount)}</td></tr>`)
    .join('');
  const refund = Number(finalRefundAmount.value) || 0;
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    tenantName: props.tenant.name,
    phone: props.tenant.phone || '',
    room: props.tenant.room || '',
    leaseStart: props.tenant.leaseStart || '',
    leaseEnd: props.tenant.leaseEnd || '',
    moveOutDate: moveOutDate.value || '',
    moveOutReason: moveOutReasonLabel.value || '',
    depositPaid: fmtAmt(totalDepositPaid.value),
    electricitySettlement: fmtAmt(effectiveElecAmount.value),
    waterSettlement: fmtAmt(waterAmount.value),
    deductionsHtml,
    depositRefund: fmtAmt(finalRefundAmount.value),
    refundWords: refund > 0 ? amountToChineseCapital(refund) : '',
    notes: notes.value || '',
    today: now.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }),
    settlementNo: `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`,
    landlordSignature: landlordSignature.value || BLANK_PIXEL,
    tenantSignature: tenantSignature.value || BLANK_PIXEL,
  };
};

const isPreviewingSettlement = ref(false);
const previewSettlement = async () => {
  isPreviewingSettlement.value = true;
  try {
    await printHtmlPdf(moveoutSummaryTemplate, buildSettlementData(), `退租結清單_${props.tenant.name}`);
  } catch (e) {
    console.error('預覽退租結清單失敗:', e);
    toast.error('預覽結清單失敗，請稍後再試');
  } finally {
    isPreviewingSettlement.value = false;
  }
};

// ── 退租點交清單 PDF（本地組裝） ──
const condTag = (c: Condition) => {
  const cls = c === 'normal' ? 'ok' : c === 'minor' ? 'minor' : 'total';
  return `<span class="tag ${cls}">${CONDITION_LABELS[c]}</span>`;
};
const buildHandoverData = () => {
  const itemRows = moveOutItems.value.map(it => {
    const comp = rowComp(it);
    return `<tr>
      <td>${it.name}</td>
      <td class="num">${it.quantity}</td>
      <td class="ctr">${condTag(it.moveInCondition)}</td>
      <td class="ctr">${condTag(it.moveOutCondition)}</td>
      <td class="num">NT$ ${(Number(it.unitPrice) || 0).toLocaleString()}</td>
      <td class="num comp ${comp > 0 ? '' : 'zero'}">${comp > 0 ? `NT$ ${comp.toLocaleString()}` : '—'}</td>
    </tr>`;
  }).join('');
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    tenantName: props.tenant.name,
    room: props.tenant.room || '',
    leaseStart: props.tenant.leaseStart || '',
    leaseEnd: props.tenant.leaseEnd || '',
    moveOutDate: moveOutDate.value || '',
    itemRows: itemRows || '<tr><td colspan="6" style="text-align:center;color:#6F6049;padding:14px">無入住點交清單，本次無物品點交</td></tr>',
    compensationTotal: `NT$ ${damageTotal.value.toLocaleString()}`,
    totalZeroClass: damageTotal.value > 0 ? '' : 'zero',
    notes: notes.value || '',
    today: now.toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' }),
    handoverNo: `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`,
    landlordSignature: landlordSignature.value || BLANK_PIXEL,
    tenantSignature: tenantSignature.value || BLANK_PIXEL,
  };
};

const isPreviewingHandover = ref(false);
const previewHandover = async () => {
  isPreviewingHandover.value = true;
  try {
    await printHtmlPdf(handoverChecklistTemplate, buildHandoverData(), `退租點交清單_${props.tenant.name}`);
  } catch (e) {
    console.error('預覽退租點交清單失敗:', e);
    toast.error('預覽點交清單失敗，請稍後再試');
  } finally {
    isPreviewingHandover.value = false;
  }
};

// ── Execute ──
const execute = async () => {
  isExecuting.value = true;
  try {
    const today = new Date().toISOString().split('T')[0] as string;
    const moveOutPayload = {
      moveOutDate: moveOutDate.value,
      moveOutReason: moveOutReason.value,
      finalMeterReading: finalMeterReading.value,
      electricitySettlement: effectiveElecAmount.value,
      waterSettlement: waterAmount.value || 0,
      deductions: effectiveDeductions.value,
      depositPaid: totalDepositPaid.value,
      creditRefund: creditBalance.value,
      depositRefund: finalRefundAmount.value,
      notes: notes.value,
      moveOutInspection: {
        total: damageTotal.value,
        items: moveOutItems.value.map(it => ({
          name: it.name,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          moveInCondition: it.moveInCondition,
          moveOutCondition: it.moveOutCondition,
          ratio: it.ratio,
          compensation: rowComp(it),
        })),
      },
      signatures: {
        landlord: landlordSignature.value || '',
        tenant: tenantSignature.value || '',
        signedAt: today,
      },
    };

    if (props.adminReason !== undefined) {
      const { adminCall } = await import('../services/adminService');
      await adminCall({ action: 'domain', operation: 'moveout', landlordId: props.landlordId, key: props.tenant.id,
        version: props.tenant.version, operationId, reason: props.adminReason, payload: moveOutPayload });
      toast.success(`${props.tenant.name} 退租手續已完成`);
      emit('completed');
      return;
    }

    const tenant = props.tenant;
    const tenantRef = doc(db, 'tenants', tenant.id);
    const contractRef = tenant.contractId ? doc(db, 'contracts', tenant.contractId) : null;
    const recordRef = doc(db, 'moveOutRecords', operationId);
    const roomRef = tenant.roomId ? doc(db, 'rooms', tenant.roomId)
      : (await getDocs(query(collection(db, 'rooms'), where('landlordId', '==', props.landlordId),
        where('name', '==', tenant.room), limit(1)))).docs[0]?.ref;

    await runTransaction(db, async tx => {
      const current = (await tx.get(tenantRef)).data();
      if (current?.isHistorical && current.moveOutSummary?.operationId === operationId) return;
      const lease = contractRef ? (await tx.get(contractRef)).data() : undefined;
      const room = roomRef ? (await tx.get(roomRef)).data() : undefined;
      if (!current || current.isHistorical || current.landlordId !== props.landlordId
        || (current.contractId || '') !== (tenant.contractId || '')
        || current.room !== tenant.room || current.roomId !== tenant.roomId
        || current.leaseStart !== tenant.leaseStart || current.leaseEnd !== tenant.leaseEnd
        || agreedMoveOutDate(current) !== agreedDate
        || (contractRef && (!lease || lease.landlordId !== props.landlordId || lease.status !== 'active'))) {
        throw new Error('租約資料已變動，請重新開啟退租結算');
      }
      const deposits = lease?.deposits || [];
      const expected = agreedMoveOutDeduction(current, moveOutPayload.moveOutDate, deposits,
        lease?.depositMonths ?? current.depositMonths);
      if (moveOutPayload.depositPaid !== moveOutDepositTotal(deposits)
        || moveOutPayload.creditRefund !== Math.max(0, Math.round(Number(current.credit) || 0))
        || !matchesAgreedMoveOutDeduction(moveOutPayload.deductions, expected)) {
        throw new Error('押金或預收已變動，請重新開啟退租結算');
      }

      if (contractRef) {
        tx.update(contractRef, { status: 'terminated', ...moveOutPayload, terminatedAt: serverTimestamp() });
      }
      tx.update(tenantRef, {
        isHistorical: true,
        room: '',
        leaseStart: '',
        leaseEnd: '',
        rent: 0,
        contractId: '',
        ...(moveOutPayload.creditRefund > 0 ? {
          credit: 0,
          creditLog: arrayUnion({
            amount: -moveOutPayload.creditRefund, date: today, note: '退租併入退款', at: new Date().toISOString(),
          }),
        } : {}),
        moveOutSummary: {
          room: tenant.room,
          leaseStart: tenant.leaseStart || '',
          leaseEnd: tenant.leaseEnd || '',
          moveOutDate: moveOutPayload.moveOutDate,
          moveOutReason: moveOutPayload.moveOutReason,
          depositRefund: moveOutPayload.depositRefund,
          contractId: tenant.contractId || '',
          operationId,
        },
        updatedAt: serverTimestamp(),
      });
      if (roomRef && room?.landlordId === props.landlordId) {
        tx.update(roomRef, {
          status: 'vacant',
          tenantName: '',
          leaseEnd: '',
          ...(moveOutPayload.finalMeterReading === null ? {} : {
            lastMeterReading: moveOutPayload.finalMeterReading, lastMeterDate: moveOutPayload.moveOutDate,
          }),
        });
      }
      if (moveOutPayload.depositRefund > 0) {
        tx.set(doc(db, 'bills', operationId), {
          landlordId: props.landlordId,
          tenantId: tenant.uid || null,
          relatedTenantDocId: tenant.id,
          relatedContractId: tenant.contractId || null,
          date: today,
          type: 'expense',
          category: '押金退還',
          description: `${tenant.name} 退租押金退還`,
          amount: moveOutPayload.depositRefund,
          status: 'completed',
          createdAt: serverTimestamp(),
        });
      }
      tx.set(recordRef, {
        landlordId: props.landlordId,
        tenantDocId: tenant.id,
        contractId: tenant.contractId || null,
        tenantName: tenant.name,
        room: tenant.room,
        leaseStart: tenant.leaseStart || '',
        leaseEnd: tenant.leaseEnd || '',
        ...moveOutPayload,
        createdAt: serverTimestamp(),
      });
    });

    // 退租結清起算兩年後可刪點交原檔，排程會補處理未標記的照片。
    void stampPhotoCleanup(props.landlordId, tenant.id, Date.parse(moveOutPayload.moveOutDate));

    toast.success(`${props.tenant.name} 退租手續已完成`);
    emit('completed');
  } catch (e) {
    console.error('MoveOutWizard execute error:', e);
    toast.error(e instanceof Error ? e.message : '退租處理失敗，請稍後再試');
  } finally {
    isExecuting.value = false;
  }
};
</script>
