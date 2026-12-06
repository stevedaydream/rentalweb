<template>
  <div class="service-page max-w-4xl mx-auto space-y-6">
    
    <div class="service-page__header">
      <ServicePageHeading role="landlord" title="系統設定" description="管理您的帳戶資訊與系統偏好" />
    </div>

    <div role="tablist" aria-label="設定分類" class="flex gap-1 p-1 bg-gray-100 dark:bg-gray-800 rounded-xl overflow-x-auto">
      <button
        v-for="tab in tabs"
        :id="`settings-tab-${tab.id}`"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        :aria-controls="`settings-panel-${tab.id}`"
        class="relative shrink-0 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
        :class="activeTab === tab.id ? 'bg-white dark:bg-card-dark shadow text-text-primary-light dark:text-white' : 'text-text-secondary-light hover:text-text-primary-light dark:hover:text-white'"
        @click="selectTab(tab.id)"
      >
        <span class="material-symbols-outlined text-[18px]" aria-hidden="true">{{ tab.icon }}</span>
        {{ tab.label }}
        <span v-if="tab.dirty?.value" class="w-2 h-2 rounded-full bg-amber-500" aria-label="有未儲存的變更"></span>
      </button>
    </div>

    <div v-if="activeTab === 'import'" id="settings-panel-import" role="tabpanel" aria-labelledby="settings-tab-import">
      <DataImport />
    </div>

    <!-- ===== 帳戶 ===== -->
    <div v-if="activeTab === 'account'" id="settings-panel-account" role="tabpanel" aria-labelledby="settings-tab-account" class="space-y-6">
        <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-800">
          <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-4">
            <span class="material-symbols-outlined mr-2 text-blue-500">person</span>
            基本資料
          </h2>
          <div class="space-y-4">
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label for="settings-name" class="block text-sm font-medium text-text-secondary-light mb-1">顯示名稱</label>
                <input
                  id="settings-name"
                  v-model="formData.name"
                  type="text"
                  autocomplete="name"
                  class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                  placeholder="例如：陳房東"
                >
              </div>
              <div>
                <label for="settings-phone" class="block text-sm font-medium text-text-secondary-light mb-1">聯絡電話</label>
                <input
                  id="settings-phone"
                  v-model="formData.phone"
                  type="tel"
                  autocomplete="tel"
                  class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                  placeholder="0912-345-678"
                >
              </div>
            </div>
            <div>
              <label for="settings-id" class="block text-sm font-medium text-text-secondary-light mb-1">身分證號</label>
              <input
                id="settings-id"
                v-model="formData.idNumber"
                type="text"
                autocomplete="off"
                spellcheck="false"
                class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                placeholder="A123456789"
              >
            </div>
            <div>
              <label for="settings-address" class="block text-sm font-medium text-text-secondary-light mb-1">通訊地址（合約出租人欄位）</label>
              <input
                id="settings-address"
                v-model="formData.address"
                type="text"
                autocomplete="street-address"
                class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                placeholder="戶籍或通訊地址"
              >
            </div>
            <div>
              <label for="settings-email" class="block text-sm font-medium text-text-secondary-light mb-1">電子信箱 (帳號)</label>
              <input
                id="settings-email"
                :value="authStore.user?.email"
                disabled
                type="email"
                autocomplete="email"
                class="w-full px-4 py-2 bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg text-gray-500 cursor-not-allowed"
              >
              <p class="text-xs text-text-secondary-light mt-1">如需更改信箱請聯繫系統管理員</p>
            </div>
            <div>
              <label class="block text-sm font-medium text-text-secondary-light mb-1">
                公開簡介
                <span class="text-xs font-normal ml-1 text-blue-500">（顯示於找房頁面的房東資料）</span>
              </label>
              <textarea
                v-model="formData.description"
                rows="3"
                maxlength="200"
                class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors resize-none text-sm"
                placeholder="例如：管理 10 年以上，快速維修，友善溝通..."
              ></textarea>
              <p class="text-xs text-text-secondary-light mt-1 text-right">{{ formData.description.length }}/200</p>
            </div>
          </div>
          <div :class="saveBarClass">
            <p v-if="accountDirty" class="text-xs text-amber-600 dark:text-amber-400 mr-auto">有未儲存的變更</p>
            <button type="button" :disabled="isSaving || !accountDirty" :class="saveButtonClass" @click="handleSave">
              <span class="material-symbols-outlined text-[18px]" :class="{ 'animate-spin': isSaving }" aria-hidden="true">{{ isSaving ? 'progress_activity' : 'save' }}</span>
              {{ isSaving ? '儲存中...' : '儲存帳戶資料' }}
            </button>
          </div>
        </section>

        <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-800">
          <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-4">
            <span class="material-symbols-outlined mr-2 text-red-500">shield</span>
            帳號安全
          </h2>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div v-if="!authStore.impersonatingLandlord">
              <button
                v-if="canResetPassword"
                type="button"
                :disabled="sendingReset"
                class="w-full py-2 px-4 border border-gray-200 dark:border-gray-700 rounded-lg text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-left flex items-center disabled:opacity-50"
                @click="sendResetEmail"
              >
                <span class="material-symbols-outlined text-[18px] mr-2" aria-hidden="true">lock_reset</span>
                {{ sendingReset ? '寄送中...' : '寄送重設密碼信' }}
              </button>
              <p v-else class="text-xs text-text-secondary-light py-2">您使用 Google 登入，密碼請至 Google 帳戶管理。</p>
            </div>
            <button
              @click="handleLogout"
              class="w-full py-2 px-4 border border-red-100 dark:border-red-900/30 bg-red-50 dark:bg-red-900/10 rounded-lg text-sm font-medium text-red-600 hover:bg-red-100 dark:hover:bg-red-900/20 transition-colors text-left flex items-center"
            >
              <span class="material-symbols-outlined text-[18px] mr-2" aria-hidden="true">logout</span>
              登出裝置
            </button>
          </div>
        </section>
    </div>

    <!-- ===== 收款與帳單 ===== -->
    <div v-if="activeTab === 'billing'" id="settings-panel-billing" role="tabpanel" aria-labelledby="settings-tab-billing" class="space-y-6">
        <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-800">
          <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-4">
            <span class="material-symbols-outlined mr-2 text-green-500">account_balance</span>
            預設收款帳戶
            <span class="ml-2 text-xs font-normal text-text-secondary-light bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">顯示於帳單與收據</span>
          </h2>
          <div class="space-y-4">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div class="md:col-span-1">
                <label for="settings-bank" class="block text-sm font-medium text-text-secondary-light mb-1">銀行代碼</label>
                <input
                  id="settings-bank"
                  v-model="formData.bankCode"
                  type="text"
                  maxlength="3"
                  autocomplete="off"
                  class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                  placeholder="822"
                >
              </div>
              <div class="md:col-span-2">
                <label for="settings-bank-account" class="block text-sm font-medium text-text-secondary-light mb-1">銀行帳號</label>
                <input
                  id="settings-bank-account"
                  v-model="formData.bankAccount"
                  type="text"
                  autocomplete="off"
                  class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                  placeholder="請輸入帳號"
                >
              </div>
            </div>
            <div>
              <label for="settings-bank-name" class="block text-sm font-medium text-text-secondary-light mb-1">戶名</label>
              <input
                id="settings-bank-name"
                v-model="formData.bankAccountName"
                type="text"
                autocomplete="name"
                class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-text-primary-light dark:text-text-primary-dark transition-colors"
                placeholder="預設為您的姓名"
              >
            </div>
          </div>
        </section>

        <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gray-100 dark:border-gray-800">
          <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-4">
            <span class="material-symbols-outlined mr-2 text-gold-500">event_repeat</span>
            每月帳單週期
          </h2>
          <div>
            <div class="space-y-4">

              <div class="flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px] text-blue-400 shrink-0">electric_meter</span>
                <span class="text-sm text-text-secondary-light w-20 shrink-0">抄表完成</span>
                <span class="text-xs text-gray-400">月底前完成（無固定設定）</span>
              </div>

              <div class="flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px] text-gold-500 shrink-0">receipt_long</span>
                <span class="text-sm text-text-secondary-light w-20 shrink-0">發送帳單</span>
                <span class="text-sm text-text-secondary-light">每月</span>
                <input
                  v-model.number="formData.billSendDay"
                  type="number" min="1" max="28"
                  class="w-16 px-3 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-center font-bold text-text-primary-light dark:text-text-primary-dark transition-colors"
                >
                <span class="text-sm text-text-secondary-light">號發送</span>
              </div>

              <div class="flex items-center gap-2">
                <span class="material-symbols-outlined text-[18px] text-green-500 shrink-0">payments</span>
                <span class="text-sm text-text-secondary-light w-20 shrink-0">繳費截止</span>
                <span class="text-sm text-text-secondary-light">每月</span>
                <input
                  v-model.number="formData.paymentDay"
                  type="number" min="1" max="28"
                  class="w-16 px-3 py-1.5 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-gold-500 outline-none text-center font-bold text-text-primary-light dark:text-text-primary-dark transition-colors"
                >
                <span class="text-sm text-text-secondary-light">號前</span>
              </div>

              <!-- 視覺化時間軸預覽 -->
              <div class="mt-2 p-3 bg-surface-light dark:bg-surface-dark rounded-xl text-xs text-text-secondary-light">
                <p class="font-medium text-text-primary-light dark:text-text-primary-dark mb-2">本月流程預覽</p>
                <div class="flex items-center gap-1 flex-wrap">
                  <span class="px-2 py-0.5 bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 rounded font-medium">月底 抄電表</span>
                  <span class="text-gray-300">→</span>
                  <span class="px-2 py-0.5 bg-gold-100 dark:bg-gold-900/30 text-gold-700 dark:text-gold-300 rounded font-medium">{{ formData.billSendDay }} 號 發帳單</span>
                  <span class="text-gray-300">→</span>
                  <span class="px-2 py-0.5 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 rounded font-medium">{{ formData.paymentDay }} 號 截止繳費</span>
                  <span v-if="formData.paymentDay > formData.billSendDay" class="text-gray-400 ml-1">
                    （租客有 {{ formData.paymentDay - formData.billSendDay }} 天繳款）
                  </span>
                  <span v-else class="text-red-400 ml-1">⚠ 截止日應晚於發送日</span>
                </div>
              </div>
            </div>
          </div>
          <div :class="saveBarClass">
            <p v-if="billingDirty" class="text-xs text-amber-600 dark:text-amber-400 mr-auto">有未儲存的變更</p>
            <button type="button" :disabled="isSaving || !billingDirty" :class="saveButtonClass" @click="handleSave">
              <span class="material-symbols-outlined text-[18px]" :class="{ 'animate-spin': isSaving }" aria-hidden="true">{{ isSaving ? 'progress_activity' : 'save' }}</span>
              {{ isSaving ? '儲存中...' : '儲存收款與帳單設定' }}
            </button>
          </div>
        </section>
    </div>

    <!-- ===== LINE：先設定 Bot，才能綁定個人通知 ===== -->
    <div v-if="activeTab === 'line'" id="settings-panel-line" role="tabpanel" aria-labelledby="settings-tab-line" class="flex flex-col gap-6">
    <!-- LINE 個人通知綁定 -->
    <section class="order-last bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-blue-200 dark:border-blue-800">
      <div class="flex items-start justify-between mb-1">
        <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center">
          <svg class="w-5 h-5 mr-2 text-[#06C755]" viewBox="0 0 24 24" fill="currentColor"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.105.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>
          LINE 房東管理與通知
          <span :class="ownerLineBound.bound ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'"
            class="ml-2 text-xs font-normal px-2 py-0.5 rounded-full">
            {{ ownerLineBound.bound ? '已綁定' : '未綁定' }}
          </span>
        </h2>
      </div>

      <!-- 說明提示：明確區分與 Bot 設定的差異 -->
      <div class="mt-2 mb-5 flex gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-100 dark:border-blue-800">
        <span class="material-symbols-outlined text-blue-500 text-[20px] shrink-0 mt-0.5">info</span>
        <p v-if="landlordManagementBotId" class="text-sm text-blue-700 dark:text-blue-300">
          加入平台共用的 <a :href="`https://line.me/R/ti/p/${encodeURIComponent(landlordManagementBotId)}`" target="_blank" rel="noopener noreferrer" class="font-bold underline">房東管理頻道 {{ landlordManagementBotId }}</a>，綁定後即可查詢物業狀態和接收房東通知。
        </p>
        <p v-else class="text-sm text-blue-700 dark:text-blue-300">
          這裡綁定的是<strong>你自己的 LINE 帳號</strong>，讓系統能主動通知你（例如：租客繳費截圖上傳）。<br>
          與上方「LINE Bot 整合設定」不同，Bot 設定是租客與你溝通的管道；請先完成 Bot 設定再綁定。
        </p>
      </div>

      <!-- 已綁定狀態 -->
      <div v-if="ownerLineBound.bound" class="flex items-center justify-between p-4 bg-green-50 dark:bg-green-900/10 rounded-xl border border-green-100 dark:border-green-800">
        <div class="flex items-center gap-3">
          <div class="w-10 h-10 rounded-full bg-[#06C755] flex items-center justify-center">
            <span class="material-symbols-outlined text-white text-[20px]">person</span>
          </div>
          <div>
            <p class="font-bold text-text-primary-light dark:text-text-primary-dark text-sm">{{ ownerLineBound.displayName }}</p>
            <p class="text-xs text-green-600 dark:text-green-400">LINE 通知已啟用</p>
          </div>
        </div>
        <button @click="unbindLandlordLine" :disabled="!ownerLineStatusLoaded" class="px-3 py-1.5 text-xs text-red-600 border border-red-200 rounded-lg hover:bg-red-50 transition-colors disabled:opacity-50">
          解除綁定
        </button>
      </div>

      <!-- 未綁定：產生綁定碼 -->
      <div v-else class="space-y-4">
        <!-- 無綁定碼時 -->
        <div v-if="!landlordBindingCode">
          <button @click="generateLandlordBindingCode" :disabled="generatingCode || !ownerLineStatusLoaded"
            class="flex items-center gap-2 px-5 py-2.5 bg-[#06C755] hover:bg-[#05a848] text-white font-bold rounded-xl transition-colors disabled:opacity-50">
            <span v-if="generatingCode" class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[18px]">link</span>
            {{ generatingCode ? '產生中...' : '產生綁定碼' }}
          </button>
        </div>

        <!-- 綁定碼顯示 -->
        <div v-else class="space-y-3">
          <div class="p-4 bg-gray-50 dark:bg-gray-800 rounded-xl border-2 border-dashed border-[#06C755]/40 text-center space-y-2">
            <p class="text-xs text-text-secondary-light">請在 LINE 傳送以下綁定碼給{{ landlordManagementBotId ? '平台房東管理頻道' : '你的租屋小幫手 Bot' }}</p>
            <div class="flex flex-wrap items-center justify-center gap-3">
              <span class="min-w-0 break-all font-mono font-extrabold text-text-primary-light dark:text-text-primary-dark" :class="landlordManagementBotId ? 'text-lg' : 'text-4xl tracking-[0.3em]'">
                {{ landlordBindingCode }}
              </span>
              <button @click="copyBindingCode" class="p-2 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors" title="複製">
                <span class="material-symbols-outlined text-[20px] text-gray-500">content_copy</span>
              </button>
            </div>
            <p class="text-xs" :class="bindingCodeSecondsLeft > 60 ? 'text-gray-400' : 'text-red-500 font-bold'">
              有效時間：{{ Math.floor(bindingCodeSecondsLeft / 60) }}:{{ String(bindingCodeSecondsLeft % 60).padStart(2, '0') }}
            </p>
          </div>
          <ol class="text-sm text-text-secondary-light space-y-1.5 list-none">
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">1</span>
              打開 LINE，找到{{ landlordManagementBotId ? '平台房東管理頻道' : '你的「租屋小幫手」Bot' }}
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">2</span>
              複製並傳送上方綁定碼
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">3</span>
              Bot 回覆「綁定成功」後重新整理此頁面
            </li>
          </ol>
          <button @click="cancelBindingCode"
            class="text-xs text-gray-400 hover:text-gray-600 underline">
            取消
          </button>
        </div>
      </div>
    </section>

    <!-- LINE Bot 設定 (full-width section) -->
    <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-[#06C755]/30 dark:border-[#06C755]/20">
      <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-1">
        <svg class="w-5 h-5 mr-2 text-[#06C755]" viewBox="0 0 24 24" fill="currentColor"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63h2.386c.349 0 .63.285.63.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.105.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.627-.63.349 0 .631.285.631.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.281.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>
        LINE Bot 整合設定
        <span
          :class="lineConfig.isEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'"
          class="ml-2 text-xs font-normal px-2 py-0.5 rounded-full"
        >
          {{ lineConfig.isEnabled ? '已啟用' : '未設定' }}
        </span>
      </h2>
      <p class="text-sm text-text-secondary-light mb-5">讓租客透過 LINE 直接傳訊給你，回覆訊息也會透過 LINE Bot 發送。</p>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">

        <!-- Left: credentials form -->
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-text-secondary-light mb-1">Channel Secret</label>
            <input
              v-model="lineConfig.channelSecret"
              type="password"
              class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-[#06C755] outline-none font-mono text-sm"
              placeholder="從 LINE Developers Console 取得"
              autocomplete="off"
            />
          </div>
          <div>
            <label class="block text-sm font-medium text-text-secondary-light mb-1">Channel Access Token（長期）</label>
            <input
              v-model="lineConfig.channelAccessToken"
              type="password"
              class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-[#06C755] outline-none font-mono text-sm"
              placeholder="從 LINE Developers Console 取得"
              autocomplete="off"
            />
          </div>

          <!-- LINE Bot Basic ID -->
          <div>
            <label class="block text-sm font-medium text-text-secondary-light mb-1">LINE Bot Basic ID（供租客掃碼加入）</label>
            <input
              v-model="lineConfig.lineBotId"
              type="text"
              class="w-full px-4 py-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-[#06C755] outline-none text-sm"
              placeholder="例如：@Rxxxxxxx（LINE Developers Console → Basic settings → Basic ID）"
            />
            <p class="text-xs text-text-secondary-light mt-1">填入後租客的「聯繫房東」頁面會顯示 QR Code 讓租客掃碼加入 Bot</p>
          </div>

          <!-- Webhook URL (read-only) -->
          <div>
            <label class="block text-sm font-medium text-text-secondary-light mb-1">Webhook URL（填入 LINE Developers Console）</label>
            <div class="flex gap-2">
              <input
                :value="webhookUrl"
                readonly
                class="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg font-mono text-xs text-gray-600 dark:text-gray-400 cursor-text"
              />
              <button
                @click="copyWebhookUrl"
                class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 text-sm flex-shrink-0"
                title="複製"
              >
                <span class="material-symbols-outlined text-[18px]">content_copy</span>
              </button>
            </div>
          </div>

          <!-- Your UID (read-only, needed for LINE_LANDLORD_ID) -->
          <div>
            <label class="block text-sm font-medium text-text-secondary-light mb-1">你的 Firebase UID</label>
            <div class="flex gap-2">
              <input
                :value="authStore.effectiveUid"
                readonly
                class="flex-1 px-4 py-2 bg-gray-100 dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-lg font-mono text-xs text-gray-600 dark:text-gray-400"
              />
              <button
                @click="copyUid"
                class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 text-sm flex-shrink-0"
                title="複製"
              >
                <span class="material-symbols-outlined text-[18px]">content_copy</span>
              </button>
            </div>
          </div>

          <button
            @click="saveLineConfig"
            :disabled="isSavingLine"
            class="w-full py-2.5 bg-[#06C755] hover:bg-[#05a848] text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <span v-if="isSavingLine" class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[18px]">save</span>
            {{ isSavingLine ? '儲存中...' : '儲存 LINE 設定' }}
          </button>
        </div>

        <!-- Right: setup guide -->
        <div class="bg-gray-50 dark:bg-gray-800/50 rounded-xl p-5 space-y-3 text-sm">
          <p class="font-bold text-text-primary-light dark:text-text-primary-dark">設定步驟</p>
          <ol class="space-y-2 text-text-secondary-light list-none">
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">1</span>
              前往 <a href="https://developers.line.biz/" target="_blank" class="text-[#06C755] underline">LINE Developers Console</a>，建立 Messaging API channel
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">2</span>
              複製 <strong>Channel secret</strong> 與 <strong>Channel access token（長期）</strong> 填入左側
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">3</span>
              在 LINE Developers Console 的 Messaging API 設定頁，將上方 Webhook URL 貼入並啟用
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">4</span>
              部署 Firebase Functions：<code class="bg-gray-200 dark:bg-gray-700 px-1.5 py-0.5 rounded text-xs">firebase deploy --only functions</code>
            </li>
            <li class="flex gap-2">
              <span class="flex-shrink-0 w-5 h-5 bg-[#06C755] text-white rounded-full text-[11px] font-bold flex items-center justify-center">5</span>
              讓租客掃描你的 LINE Bot QR Code 加好友，之後他們傳訊就會出現在訊息中心
            </li>
          </ol>
          <div class="pt-2 border-t border-gray-200 dark:border-gray-700 text-xs text-gray-400">
            本地測試需使用 ngrok 等工具將 localhost:5001 暴露到公網，再填入 LINE Webhook URL
          </div>
        </div>
      </div>

      <!-- 圖文選單 -->
      <div class="mt-6 pt-6 border-t border-gray-100 dark:border-gray-800">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
          <div>
            <h3 class="font-bold text-text-primary-light dark:text-text-primary-dark flex items-center gap-2">
              <span class="material-symbols-outlined text-[18px] text-[#06C755]" aria-hidden="true">grid_view</span>
              圖文選單（Rich Menu）
            </h3>
            <p v-if="landlordManagementBotId" class="text-sm text-text-secondary-light mt-0.5">
              建立租客與未綁定者的圖文選單。租客完成綁定後會自動切換選單。
            </p>
            <p v-else class="text-sm text-text-secondary-light mt-0.5">
              依身分顯示房東、租客或未綁定選單。建立後會更新已綁定帳號，新綁定者自動切換；查詢看摘要，完整操作進網頁。
            </p>
          </div>
          <span class="text-xs px-2 py-1 rounded-full font-medium shrink-0"
            :class="richMenuReady ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'">
            {{ richMenuReady ? '已啟用' : '未建立' }}
          </span>
        </div>

        <div class="flex flex-wrap gap-2 mb-3" aria-label="圖文選單預覽身分">
          <button v-for="option in richMenuRoles" :key="option.value" type="button"
            :aria-pressed="richMenuRole === option.value" @click="richMenuRole = option.value"
            class="px-3 py-2 rounded-lg text-xs font-bold border transition-colors"
            :class="richMenuRole === option.value ? 'bg-ink-800 text-white border-ink-800' : 'border-ink-100 dark:border-ink-700 text-ink-500 dark:text-ink-300'">
            {{ option.label }}
          </button>
        </div>
        <div class="grid grid-cols-3 max-w-md mb-4 border border-gold-500/25 rounded-2xl overflow-hidden">
          <div v-for="b in richMenuPreview" :key="b.title"
            class="flex flex-col items-center justify-center gap-2 py-5 bg-[#FFFCF5] dark:bg-ink-800 border border-gold-500/10 first:bg-ink-800 first:text-white">
            <span class="material-symbols-outlined text-2xl text-gold-500" aria-hidden="true">{{ b.icon }}</span>
            <span class="text-[11px] font-bold">{{ b.title }}</span>
            <span class="text-[9px] text-gold-600 dark:text-gold-400">{{ b.sub }}</span>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <button @click="setupRichMenu" :disabled="richMenuBusy || !lineConfig.isEnabled"
            class="px-4 py-2 bg-[#06C755] hover:bg-[#05a848] text-white text-sm font-bold rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50">
            <span class="material-symbols-outlined text-[18px]" :class="richMenuBusy ? 'animate-spin' : ''" aria-hidden="true">
              {{ richMenuBusy ? 'progress_activity' : 'add_to_home_screen' }}
            </span>
            {{ richMenuBusy ? '處理中…' : (richMenuReady ? '重新產生選單' : '建立圖文選單') }}
          </button>
          <button v-if="richMenuReady" @click="removeRichMenu" :disabled="richMenuBusy"
            class="px-4 py-2 border border-red-200 dark:border-red-900 text-red-500 text-sm font-medium rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors disabled:opacity-50">
            移除選單
          </button>
        </div>
        <p v-if="!lineConfig.isEnabled" class="text-xs text-amber-600 dark:text-amber-400 mt-2">
          請先完成上方 LINE Bot 設定（Channel secret／access token）才能建立圖文選單。
        </p>
      </div>
    </section>
    </div>

    <!-- ===== 簽名與點交 ===== -->
    <div v-if="activeTab === 'documents'" id="settings-panel-documents" role="tabpanel" aria-labelledby="settings-tab-documents" class="flex flex-col gap-6">
    <!-- ===== 點交物品主檔 ===== -->
    <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gold-200 dark:border-gold-800/40">
      <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-1">
        <span class="material-symbols-outlined text-[20px] text-gold-500 mr-2">checklist</span>
        點交物品主檔
      </h2>
      <p class="text-sm text-text-secondary-light mb-4">設定常見配備與賠償基準單價；新增租客入住點交時會自動帶入此清單，可再逐筆調整。</p>

      <div class="space-y-2">
        <div v-for="(item, i) in catalog" :key="i" class="flex gap-2 items-center">
          <input v-model="item.name" type="text" placeholder="品項名稱"
            class="flex-1 px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-sm outline-none focus:ring-2 focus:ring-gold-500" />
          <div class="relative w-36 shrink-0">
            <span class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">NT$</span>
            <input v-model.number="item.unitPrice" type="number" min="0" placeholder="單價"
              class="w-full pl-10 pr-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-sm outline-none focus:ring-2 focus:ring-gold-500" />
          </div>
          <button @click="catalog.splice(i, 1)" class="text-red-400 hover:text-red-600 shrink-0 p-1" aria-label="移除品項">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 mt-3">
        <button @click="addCatalogItem"
          class="px-3 py-2 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-sm text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors">
          <span class="material-symbols-outlined text-[16px]">add</span>新增品項
        </button>
        <button @click="resetCatalogDefault"
          class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
          套用預設清單
        </button>
      </div>

      <button
        @click="saveCatalog"
        :disabled="isSavingCatalog"
        class="w-full mt-4 py-2.5 bg-gold-500 hover:bg-gold-600 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
      >
        <span v-if="isSavingCatalog" class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
        <span v-else class="material-symbols-outlined text-[18px]">save</span>
        {{ isSavingCatalog ? '儲存中...' : '儲存物品主檔' }}
      </button>
    </section>

    <!-- ===== 屋況檢查項 ===== -->
    <section class="bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gold-200 dark:border-gold-800/40">
      <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-1">
        <span class="material-symbols-outlined text-[20px] text-gold-500 mr-2">roofing</span>
        屋況檢查項
      </h2>
      <p class="text-sm text-text-secondary-light mb-4">
        牆面、地板、門窗這類沒有單價的項目。點交時一樣要逐項確認並可拍照存證，但不會進入退租賠償計算。
      </p>

      <div class="space-y-2">
        <div v-for="(name, i) in conditionCatalog" :key="i" class="flex gap-2 items-center">
          <input
            :value="name"
            @input="conditionCatalog[i] = ($event.target as HTMLInputElement).value"
            type="text" placeholder="檢查項名稱" :aria-label="`第 ${i + 1} 項檢查項`"
            class="flex-1 px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg bg-white dark:bg-gray-700 text-sm outline-none focus:ring-2 focus:ring-gold-500" />
          <button @click="conditionCatalog.splice(i, 1)" class="text-red-400 hover:text-red-600 shrink-0 p-1" aria-label="移除檢查項">
            <span class="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 mt-3">
        <button @click="conditionCatalog.push('')"
          class="px-3 py-2 border border-dashed border-gray-300 dark:border-gray-600 rounded-lg text-sm text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors">
          <span class="material-symbols-outlined text-[16px]">add</span>新增檢查項
        </button>
        <button @click="conditionCatalog = [...DEFAULT_CONDITION_CATALOG]"
          class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
          套用預設清單
        </button>
      </div>

      <button
        @click="saveConditionCatalog"
        :disabled="isSavingConditions"
        class="w-full mt-4 py-2.5 bg-gold-500 hover:bg-gold-600 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
      >
        <span v-if="isSavingConditions" class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
        <span v-else class="material-symbols-outlined text-[18px]">save</span>
        {{ isSavingConditions ? '儲存中...' : '儲存屋況檢查項' }}
      </button>
    </section>

    <!-- ===== 我的簽名 / 印章 ===== -->
    <section class="order-first bg-white dark:bg-card-dark rounded-2xl p-6 shadow-sm border border-gold-200 dark:border-gold-800/40">
      <h2 class="text-lg font-bold text-text-primary-light dark:text-text-primary-dark flex items-center mb-1">
        <span class="material-symbols-outlined text-[20px] text-gold-500 mr-2">draw</span>
        我的簽名 / 印章
      </h2>
      <p class="text-sm text-text-secondary-light mb-4">存一次後，合約、押金收據、退租點交等單據的「出租人」欄可帶入此簽名 / 印章，不必每次重簽。簽名會以 PIN 碼加密儲存，套用時輸入一次即可，關閉分頁後失效。</p>

      <div class="flex flex-col sm:flex-row gap-5 items-start">
        <div class="shrink-0">
          <div class="w-56 h-28 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-800/40 flex items-center justify-center overflow-hidden">
            <img v-if="signatureImage" :src="signatureImage" alt="目前簽名" class="max-w-full max-h-full object-contain" />
            <span v-else-if="signatureVault.hasVault.value" class="text-xs text-amber-600 flex items-center gap-1">
              <span class="material-symbols-outlined text-[14px]" aria-hidden="true">lock</span>
              已加密儲存（套用時輸入 PIN 取出）
            </span>
            <span v-else class="text-xs text-text-secondary-light">尚未設定簽名 / 印章</span>
          </div>
        </div>
        <div class="flex-1 space-y-2 w-full">
          <div class="flex flex-wrap gap-2">
            <button @click="showSignPad = true"
              class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors">
              <span class="material-symbols-outlined text-[16px]">draw</span>手寫簽名
            </button>
            <label class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-1.5 transition-colors cursor-pointer">
              <span class="material-symbols-outlined text-[16px]">upload</span>上傳印章圖
              <input type="file" accept="image/*" class="hidden" @change="onSealUpload" />
            </label>
            <button v-if="signatureImage" @click="signatureImage = ''"
              class="px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center gap-1.5 transition-colors">
              <span class="material-symbols-outlined text-[16px]">close</span>清除
            </button>
          </div>
          <p class="text-xs text-text-secondary-light">手寫適合簽名；上傳適合既有印章圖（會自動縮圖）。此為擷取圖檔之簽名，非《電子簽章法》之數位簽章。</p>
          <button
            @click="saveSignature"
            :disabled="isSavingSignature"
            class="w-full mt-1 py-2.5 bg-gold-500 hover:bg-gold-600 text-white font-bold rounded-lg flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <span v-if="isSavingSignature" class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span>
            <span v-else class="material-symbols-outlined text-[18px]">save</span>
            {{ isSavingSignature ? '儲存中...' : '儲存簽名 / 印章' }}
          </button>
        </div>
      </div>
    </section>
    </div>

    <Signature v-model:visible="showSignPad" @confirm="onSignConfirm" />

    <!-- 簽名加密 PIN -->
    <div v-if="showPinDialog" class="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="showPinDialog = false"></div>
      <div role="dialog" aria-modal="true" aria-labelledby="settings-pin-title"
        class="relative bg-white dark:bg-card-dark rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
        <div>
          <h3 id="settings-pin-title" class="font-bold text-text-primary-light dark:text-text-primary-dark">設定簽名 PIN 碼</h3>
          <p class="text-xs text-text-secondary-light mt-1">
            簽名將以此 PIN 加密後儲存，日後套用到合約或收據時需輸入一次。
            <b>忘記 PIN 只能重新簽名</b>，系統無法還原。
          </p>
        </div>
        <input v-model="signaturePin" type="password" inputmode="numeric" autocomplete="off" maxlength="8"
          placeholder="4~8 位數字" class="form-input text-center text-lg tracking-[0.4em] font-mono"
          @keydown.enter="confirmSaveSignature" />
        <p v-if="signaturePinError" class="text-xs text-red-500">{{ signaturePinError }}</p>
        <div class="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-lg p-2.5">
          <span class="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">info</span>
          <span>PIN 阻止的是簽名被下載或蓋到其他單據；租客簽署時本來就會看到該份文件上的簽名。</span>
        </div>
        <div class="flex gap-2">
          <button type="button" @click="showPinDialog = false"
            class="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-600 text-sm text-gray-500 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">取消</button>
          <button type="button" @click="confirmSaveSignature" :disabled="isSavingSignature"
            class="flex-1 py-2.5 rounded-xl bg-gold-500 text-white text-sm font-bold hover:bg-gold-600 transition-colors disabled:opacity-50">
            {{ isSavingSignature ? '儲存中…' : '加密並儲存' }}
          </button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import ServicePageHeading from '../../components/ServicePageHeading.vue';
import { ref, computed, watchEffect, onMounted, onUnmounted, defineAsyncComponent } from 'vue';
import lineMenuItems from '../../../functions/line/menu-items.json';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '../../stores/auth';
import { useToastStore } from '../../stores/toast';
import { doc, updateDoc, getDoc, setDoc } from 'firebase/firestore';
import { sendPasswordResetEmail } from 'firebase/auth';
import { db, functions, auth } from '../../firebase/config';
import { httpsCallable } from 'firebase/functions';
import { DEFAULT_CATALOG, type CatalogItem } from '../../utils/inventory';
import { DEFAULT_CONDITION_CATALOG } from '../../utils/inspection';
import { fileToResizedDataUrl } from '../../utils/signature';
import { useSignatureVault } from '../../composables/useSignatureVault';
import { isValidPin } from '../../utils/signatureVault';
import Signature from '../../components/Signature.vue';

const authStore = useAuthStore();
const toast = useToastStore();
const isSaving = ref(false);

// ── 我的簽名 / 印章（settings/{landlordId}.signatureImage） ──
const signatureImage = ref('');
const showSignPad = ref(false);
const isSavingSignature = ref(false);
const signatureVault = useSignatureVault();
const onSignConfirm = (img: string) => { signatureImage.value = img; };
const onSealUpload = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    signatureImage.value = await fileToResizedDataUrl(file);
  } catch (err) {
    console.error('Seal upload error:', err);
    toast.error('印章圖讀取失敗，請換一張');
  } finally {
    (e.target as HTMLInputElement).value = '';
  }
};
// 簽名一律加密儲存：明文 dataURL 只要被任何路徑讀到就等於外流，
// 故存檔前必須設定 PIN，並同時清除舊的明文欄位。
const showPinDialog = ref(false);
const signaturePin = ref('');
const signaturePinError = ref('');
const openSignaturePin = () => { signaturePin.value = ''; signaturePinError.value = ''; showPinDialog.value = true; };

const saveSignature = async () => {
  if (!authStore.user) return;
  // 清除簽名不需要 PIN
  if (!signatureImage.value) {
    isSavingSignature.value = true;
    try {
      await signatureVault.remove(authStore.effectiveUid);
      toast.success('已清除簽名 / 印章');
    } catch (e) {
      console.error('Signature save error:', e);
      toast.error('儲存失敗，請稍後再試');
    } finally {
      isSavingSignature.value = false;
    }
    return;
  }
  openSignaturePin();
};

const confirmSaveSignature = async () => {
  if (!isValidPin(signaturePin.value)) { signaturePinError.value = 'PIN 碼須為 4~8 位數字'; return; }
  isSavingSignature.value = true;
  try {
    await signatureVault.save(authStore.effectiveUid, signatureImage.value, signaturePin.value);
    showPinDialog.value = false;
    toast.success('簽名 / 印章已加密儲存');
  } catch (e) {
    console.error('Signature save error:', e);
    signaturePinError.value = '儲存失敗，請稍後再試';
  } finally {
    isSavingSignature.value = false;
  }
};

// ── 點交物品主檔（settings/{landlordId}.inventoryCatalog） ──
const catalog = ref<CatalogItem[]>(DEFAULT_CATALOG.map(c => ({ ...c })));
const isSavingCatalog = ref(false);
const addCatalogItem = () => catalog.value.push({ name: '', unitPrice: 0 });
const resetCatalogDefault = () => { catalog.value = DEFAULT_CATALOG.map(c => ({ ...c })); };
const saveCatalog = async () => {
  if (!authStore.user) return;
  const cleaned = catalog.value
    .map(c => ({ name: (c.name || '').trim(), unitPrice: Number(c.unitPrice) || 0 }))
    .filter(c => c.name);
  isSavingCatalog.value = true;
  try {
    await setDoc(doc(db, 'settings', authStore.effectiveUid), { inventoryCatalog: cleaned }, { merge: true });
    catalog.value = cleaned;
    toast.success('物品主檔已儲存');
  } catch (e) {
    console.error('Catalog save error:', e);
    toast.error('儲存失敗，請稍後再試');
  } finally {
    isSavingCatalog.value = false;
  }
};

// ── 屋況檢查項（settings/{landlordId}.conditionCatalog） ──
const conditionCatalog = ref<string[]>([...DEFAULT_CONDITION_CATALOG]);
const isSavingConditions = ref(false);
const saveConditionCatalog = async () => {
  if (!authStore.user) return;
  const cleaned = conditionCatalog.value.map(n => (n || '').trim()).filter(Boolean);
  isSavingConditions.value = true;
  try {
    await setDoc(doc(db, 'settings', authStore.effectiveUid), { conditionCatalog: cleaned }, { merge: true });
    conditionCatalog.value = cleaned;
    toast.success('屋況檢查項已儲存');
  } catch (e) {
    console.error('Condition catalog save error:', e);
    toast.error('儲存失敗，請稍後再試');
  } finally {
    isSavingConditions.value = false;
  }
};

// 表單資料介面
interface SettingsForm {
  name: string;
  phone: string;
  idNumber: string;
  address: string;
  description: string;
  bankCode: string;
  bankAccount: string;
  bankAccountName: string;
  billSendDay: number;
  paymentDay: number;
}

const emptyForm = (): SettingsForm => ({
  name: '', phone: '', idNumber: '', address: '', description: '',
  bankCode: '', bankAccount: '', bankAccountName: '',
  billSendDay: 1, paymentDay: 12,
});
const formData = ref<SettingsForm>(emptyForm());
/** 最後一次載入／儲存的內容，用來判斷各分頁是否有未儲存的變更 */
const savedForm = ref<SettingsForm>(emptyForm());

// 當 userProfile 載入完成時，同步資料到表單
watchEffect(() => {
  if (authStore.userProfile) {
    const p = authStore.userProfile;
    const loaded: SettingsForm = {
      name: p.name || '',
      phone: p.phone || '',
      idNumber: p.idNumber || '',
      address: p.address || '',
      description: p.description || '',
      bankCode: p.bankInfo?.code || '',
      bankAccount: p.bankInfo?.account || '',
      bankAccountName: p.bankInfo?.name || p.name || '',
      billSendDay: p.settings?.billSendDay ?? 1,
      paymentDay: p.settings?.paymentDay ?? 12,
    };
    savedForm.value = loaded;
    formData.value = { ...loaded };
  }
});

const changed = (keys: (keyof SettingsForm)[]) => keys.some(k => formData.value[k] !== savedForm.value[k]);
const accountDirty = computed(() => changed(['name', 'phone', 'idNumber', 'address', 'description']));
const billingDirty = computed(() => changed(['bankCode', 'bankAccount', 'bankAccountName', 'billSendDay', 'paymentDay']));

// ── 分頁（記在網址，重新整理或從操作說明連過來都能停在同一頁） ──
const DataImport = defineAsyncComponent(() => import('./DataImport.vue'));
type SettingsTab = 'account' | 'billing' | 'line' | 'documents' | 'import';
const tabs: { id: SettingsTab; label: string; icon: string; dirty?: typeof accountDirty }[] = [
  { id: 'account', label: '帳戶', icon: 'person', dirty: accountDirty },
  { id: 'billing', label: '收款與帳單', icon: 'account_balance', dirty: billingDirty },
  { id: 'line', label: 'LINE', icon: 'chat' },
  { id: 'documents', label: '簽名與點交', icon: 'draw' },
  { id: 'import', label: '資料匯入中心', icon: 'upload_file' },
];
const route = useRoute();
const router = useRouter();
const activeTab = computed<SettingsTab>(() =>
  tabs.some(t => t.id === route.query.tab) ? route.query.tab as SettingsTab : 'account');
const selectTab = (id: SettingsTab) => router.replace({ query: { ...route.query, tab: id } });

const saveBarClass = 'mt-6 pt-4 border-t border-gray-100 dark:border-gray-800 flex flex-wrap items-center justify-end gap-3';
const saveButtonClass = 'px-5 py-2.5 bg-gold-500 hover:bg-gold-600 text-white font-bold rounded-lg flex items-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

// ── 重設密碼：只有 Email/密碼登入的帳號有密碼可重設 ──
const sendingReset = ref(false);
const canResetPassword = computed(() =>
  !!authStore.user?.email && !!authStore.user?.providerData?.some(p => p.providerId === 'password'));
const sendResetEmail = async () => {
  const email = authStore.user?.email;
  if (!email) return;
  sendingReset.value = true;
  try {
    await sendPasswordResetEmail(auth, email);
    toast.success(`已寄送重設密碼信至 ${email}`);
  } catch (e) {
    console.error('Password reset error:', e);
    toast.error('寄送失敗，請稍後再試');
  } finally {
    sendingReset.value = false;
  }
};

const handleSave = async () => {
  if (!authStore.user) return;
  
  isSaving.value = true;
  try {
    const userRef = doc(db, 'users', authStore.effectiveUid);
    
    // 建構要更新的資料結構
    const updateData = {
      name: formData.value.name,
      phone: formData.value.phone,
      idNumber: formData.value.idNumber,
      address: formData.value.address,
      description: formData.value.description,
      bankInfo: {
        code: formData.value.bankCode,
        account: formData.value.bankAccount,
        name: formData.value.bankAccountName
      },
      updatedAt: new Date().toISOString()
    };
    const settings = { billSendDay: formData.value.billSendDay, paymentDay: formData.value.paymentDay };

    // settings 以欄位路徑更新，不整包覆蓋，避免清掉 settings 底下其他欄位
    await updateDoc(userRef, {
      ...updateData,
      'settings.billSendDay': settings.billSendDay,
      'settings.paymentDay': settings.paymentDay,
    });

    // 同步公開資料到 public_profiles（供找房頁顯示房東名稱與簡介）
    const { setDoc: sd } = await import('firebase/firestore');
    await sd(doc(db, 'public_profiles', authStore.effectiveUid), {
      displayName: formData.value.name,
      name: formData.value.name,
      description: formData.value.description,
    }, { merge: true });

    // 更新本地 Store 的 userProfile
    if (authStore.userProfile) {
      Object.assign(authStore.userProfile, updateData, {
        settings: { ...(authStore.userProfile.settings || {}), ...settings },
      });
    }
    savedForm.value = { ...formData.value };

    toast.success('設定已儲存成功！');
  } catch (error) {
    console.error('儲存失敗:', error);
    toast.error('儲存失敗，請稍後再試。');
  } finally {
    isSaving.value = false;
  }
};

const handleLogout = () => {
  if (confirm('確定要登出嗎？')) {
    authStore.logout();
  }
};

// =============================================
// LINE 個人通知綁定
// =============================================
const ownerLineBound = ref({ bound: false, displayName: '' });
const landlordManagementBotId = ref('');
const ownerLineStatusLoaded = ref(false);
const manageLandlordLine = httpsCallable<{ action: string }, { botId: string; bound: boolean; displayName: string; code: string; expiresAt: number }>(functions, 'landlordLineBinding');
const landlordBindingCode = ref('');
const bindingCodeSecondsLeft = ref(0);
const generatingCode = ref(false);
let bindingTimer: ReturnType<typeof setInterval> | null = null;

const generateLandlordBindingCode = async () => {
  if (!authStore.user) return;
  generatingCode.value = true;
  try {
    if (landlordManagementBotId.value) {
      const { data } = await manageLandlordLine({ action: 'createCode' });
      landlordBindingCode.value = data.code;
      bindingCodeSecondsLeft.value = Math.ceil((data.expiresAt - Date.now()) / 1000);
    } else {
      const code = String(Math.floor(100000 + Math.random() * 900000));
      const { Timestamp } = await import('firebase/firestore');
      await setDoc(doc(db, 'line_bindings', code), {
        uid: authStore.effectiveUid,
        type: 'landlord',
        expiresAt: Timestamp.fromMillis(Date.now() + 600_000),
      });
      landlordBindingCode.value = code;
      bindingCodeSecondsLeft.value = 600;
    }
    if (bindingTimer) clearInterval(bindingTimer);
    bindingTimer = setInterval(() => {
      bindingCodeSecondsLeft.value--;
      if (bindingCodeSecondsLeft.value <= 0) {
        clearInterval(bindingTimer!);
        landlordBindingCode.value = '';
      }
    }, 1000);
  } catch (e) {
    console.error(e);
    toast.error('產生綁定碼失敗，請稍後再試');
  } finally {
    generatingCode.value = false;
  }
};

const cancelBindingCode = () => {
  landlordBindingCode.value = '';
  if (bindingTimer) { clearInterval(bindingTimer); bindingTimer = null; }
};

const copyBindingCode = () => {
  navigator.clipboard.writeText(landlordBindingCode.value)
    .then(() => toast.success('綁定碼已複製'))
    .catch(() => toast.warning('複製失敗，請手動複製'));
};

const unbindLandlordLine = async () => {
  if (!confirm('確定要解除 LINE 通知綁定嗎？')) return;
  try {
    if (landlordManagementBotId.value) await manageLandlordLine({ action: 'unbind' });
    else await setDoc(doc(db, 'line_configs', authStore.effectiveUid), {
      ownerLineUserId: null,
      ownerLineDisplayName: null,
    }, { merge: true });
    ownerLineBound.value = { bound: false, displayName: '' };
    toast.success('已解除 LINE 通知綁定');
  } catch (e) {
    toast.error('解除失敗，請稍後再試');
  }
};

onUnmounted(() => { if (bindingTimer) clearInterval(bindingTimer); });

// =============================================
// LINE Bot Config
// =============================================
const FIREBASE_PROJECT_ID = 'rental-system-7675e';
const FUNCTIONS_REGION = 'asia-east1';

const lineConfig = ref({
  channelSecret: '',
  channelAccessToken: '',
  lineBotId: '',   // LINE Bot Basic ID，例如 @Rxxxxxx
  isEnabled: false,
});
const isSavingLine = ref(false);

// 圖文選單（實際版面由 Cloud Function 產圖，這裡只是同一份內容的預覽）
const availableRichMenuRoles = [
  { value: 'tenant', label: '租客選單' },
  { value: 'landlord', label: '房東選單' },
  { value: 'unbound', label: '未綁定引導' },
] as const;
const richMenuRoles = computed(() => availableRichMenuRoles.filter(option => !landlordManagementBotId.value || option.value !== 'landlord'));
const richMenuRole = ref<'tenant' | 'landlord' | 'unbound'>('tenant');
const richMenuPreview = computed(() => lineMenuItems[richMenuRole.value]);
const richMenuReady = ref(false);
const richMenuBusy = ref(false);

const setupRichMenu = async () => {
  richMenuBusy.value = true;
  try {
    const result = await httpsCallable<unknown, { pending: number; cleanupPending: number }>(functions, 'setupLineRichMenu')({});
    richMenuReady.value = true;
    if (result.data.pending) toast.warning(`選單已建立，${result.data.pending} 個帳號會在下次傳訊時重試切換`);
    else toast.success('三種角色選單已建立，已綁定帳號已更新');
    if (result.data.cleanupPending) toast.warning('部分舊選單未清除，請至 LINE 後台移除');
  } catch (e: any) {
    console.error('建立圖文選單失敗:', e);
    toast.error(e?.message || '建立失敗，請確認 LINE 設定是否正確');
  } finally {
    richMenuBusy.value = false;
  }
};

const removeRichMenu = async () => {
  richMenuBusy.value = true;
  try {
    await httpsCallable(functions, 'removeLineRichMenu')({});
    richMenuReady.value = false;
    toast.success('已移除圖文選單');
  } catch (e: any) {
    console.error('移除圖文選單失敗:', e);
    toast.error(e?.message || '移除失敗，請稍後再試');
  } finally {
    richMenuBusy.value = false;
  }
};

// 每位房東的 Webhook URL 帶有自己的 ?lid= 參數
const webhookUrl = computed(() =>
  `https://${FUNCTIONS_REGION}-${FIREBASE_PROJECT_ID}.cloudfunctions.net/lineWebhook?lid=${authStore.effectiveUid}`
);

onMounted(async () => {
  if (authStore.user?.uid === authStore.effectiveUid) {
    void manageLandlordLine({ action: 'status' }).then(({ data }) => {
      landlordManagementBotId.value = data.botId;
      if (data.botId && richMenuRole.value === 'landlord') richMenuRole.value = 'tenant';
      if (data.botId) ownerLineBound.value = { bound: data.bound, displayName: data.displayName };
      ownerLineStatusLoaded.value = true;
    }).catch(error => console.warn('Cannot read landlord LINE binding:', error));
  }
  try {
    const [lineSnap, userSnap, settingsSnap] = await Promise.all([
      getDoc(doc(db, 'line_configs', authStore.effectiveUid)),
      getDoc(doc(db, 'users', authStore.effectiveUid)),
      getDoc(doc(db, 'settings', authStore.effectiveUid)),
    ]);
    const savedCatalog = settingsSnap.exists() ? (settingsSnap.data().inventoryCatalog as CatalogItem[]) : null;
    catalog.value = Array.isArray(savedCatalog) && savedCatalog.length > 0
      ? savedCatalog.map(c => ({ name: c.name, unitPrice: Number(c.unitPrice) || 0 }))
      : DEFAULT_CATALOG.map(c => ({ ...c }));
    const savedConditions = settingsSnap.exists() ? (settingsSnap.data().conditionCatalog as string[]) : null;
    conditionCatalog.value = Array.isArray(savedConditions) && savedConditions.length > 0
      ? [...savedConditions]
      : [...DEFAULT_CONDITION_CATALOG];
    await signatureVault.load(authStore.effectiveUid);
    // 加密後明文欄位為空，若本工作階段已解鎖則直接顯示，否則呈現「已加密」狀態
    signatureImage.value = (settingsSnap.exists() ? (settingsSnap.data().signatureImage || '') : '')
      || signatureVault.unlockedSignature.value;
    if (lineSnap.exists()) {
      const data = lineSnap.data();
      lineConfig.value.isEnabled = !!(data.channelSecret && data.channelAccessToken);
      richMenuReady.value = !!data.richMenuId;
      if (!landlordManagementBotId.value && data.ownerLineUserId) {
        ownerLineBound.value = { bound: true, displayName: data.ownerLineDisplayName || 'LINE 用戶' };
      }
    }
    if (userSnap.exists()) {
      lineConfig.value.lineBotId = userSnap.data().lineBotId || '';
    }
  } catch (e) {
    console.warn('Cannot read LINE config:', e);
  }
});

const saveLineConfig = async () => {
  if (!authStore.user) return;
  if (!lineConfig.value.channelSecret.trim() || !lineConfig.value.channelAccessToken.trim()) {
    toast.warning('請填入 Channel Secret 和 Channel Access Token');
    return;
  }
  isSavingLine.value = true;
  try {
    const savePromises: Promise<any>[] = [
      // 每位房東寫入自己的 line_configs/{uid}
      setDoc(doc(db, 'line_configs', authStore.effectiveUid), {
        channelSecret: lineConfig.value.channelSecret.trim(),
        channelAccessToken: lineConfig.value.channelAccessToken.trim(),
        updatedAt: new Date().toISOString(),
      }, { merge: true }),
    ];
    // lineBotId 存到 users/{uid}（租客可讀）及 public_profiles/{uid}（未登入訪客可讀）
    if (lineConfig.value.lineBotId.trim()) {
      const { updateDoc: upd, setDoc: sd } = await import('firebase/firestore');
      const botId = lineConfig.value.lineBotId.trim();
      savePromises.push(upd(doc(db, 'users', authStore.effectiveUid), { lineBotId: botId }));
      savePromises.push(sd(doc(db, 'public_profiles', authStore.effectiveUid), { lineBotId: botId }, { merge: true }));
    }
    await Promise.all(savePromises);
    lineConfig.value.isEnabled = true;
    lineConfig.value.channelSecret = '';
    lineConfig.value.channelAccessToken = '';
    toast.success('LINE Bot 設定已儲存！請確認 Webhook URL 已填入 LINE Developers Console');
  } catch (e) {
    console.error('LINE config save error:', e);
    toast.error('儲存失敗，請稍後再試');
  } finally {
    isSavingLine.value = false;
  }
};

const copyWebhookUrl = () => {
  navigator.clipboard.writeText(webhookUrl.value).then(() => {
    toast.success('Webhook URL 已複製');
  }).catch(() => {
    toast.warning('複製失敗，請手動複製');
  });
};

const copyUid = () => {
  const uid = authStore.effectiveUid || '';
  navigator.clipboard.writeText(uid).then(() => {
    toast.success('UID 已複製');
  }).catch(() => {
    toast.warning('複製失敗，請手動複製');
  });
};
</script>
