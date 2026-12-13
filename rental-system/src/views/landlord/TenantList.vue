<template>
  <div class="service-page max-w-7xl mx-auto space-y-6" @click="closeDropdown">

    <!-- Header -->
    <div class="service-page__header flex flex-col md:flex-row md:items-center justify-between gap-4">
      <ServicePageHeading title="租客與租約" description="查看房間與租客資料，安排到期租約及續約事項。" role="landlord" :links="[{ label: '電子合約', to: '/landlord/contract' }, { label: '帳務管理', to: '/landlord/financials' }]" />
      <div class="flex gap-3 flex-wrap">
        <TenantImportModal
          :landlordId="authStore.effectiveUid"
          :availableRooms="availableRooms"
          :paymentDay="authStore.userProfile?.settings?.paymentDay"
          @imported="fetchRooms"
        />
        <button
          @click="openNewTenantModal()"
          class="px-4 py-2 bg-gold-500 text-white rounded-lg shadow-sm hover:bg-gold-600 transition-colors text-sm font-medium flex items-center"
        >
          <span class="material-symbols-outlined text-[18px] mr-2">person_add</span>手動新增租客
        </button>
      </div>
    </div>

    <!-- 待確認：線上填表 -->
    <div v-if="pendingInvites.length" class="bg-amber-50 dark:bg-amber-900/15 border border-amber-200 dark:border-amber-800 rounded-2xl p-4 md:p-5">
      <div class="flex items-center gap-2 mb-3">
        <span class="material-symbols-outlined text-amber-500">how_to_reg</span>
        <h2 class="font-bold text-amber-800 dark:text-amber-300">待確認的線上填表（{{ pendingInvites.length }}）</h2>
      </div>
      <div class="space-y-2">
        <div v-for="inv in pendingInvites" :key="inv.id"
          class="flex flex-col sm:flex-row sm:items-center gap-3 bg-white dark:bg-card-dark rounded-xl px-4 py-3 border border-amber-100 dark:border-amber-900/40">
          <div class="flex-1 min-w-0">
            <p class="font-bold text-text-primary-light dark:text-text-primary-dark">
              {{ inv.submission?.name || '—' }}
              <span class="font-normal text-text-secondary-light text-sm">· {{ inv.submission?.phone || '' }}</span>
            </p>
            <p class="text-xs text-text-secondary-light mt-0.5 truncate">
              證件 {{ inv.submission?.idNumber || '—' }} ・ {{ inv.submission?.email || '無 Email' }}
            </p>
          </div>
          <div class="flex gap-2 shrink-0">
            <button @click="dismissInvite(inv)"
              class="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-sm text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
              忽略
            </button>
            <button @click="approveInvite(inv)"
              class="px-4 py-1.5 rounded-lg bg-gold-500 text-white text-sm font-bold hover:bg-gold-600 transition-colors flex items-center gap-1.5">
              <span class="material-symbols-outlined text-[16px]">check</span>核可建檔
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Stats -->
    <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
      <button
        type="button"
        @click="statModal = 'total'"
        aria-label="查看在租租客名單"
        class="p-4 bg-white dark:bg-card-dark rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm flex items-center justify-between text-left cursor-pointer hover:bg-blue-50/50 dark:hover:bg-blue-900/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      >
        <div>
          <p class="text-sm text-text-secondary-light">在租人數</p>
          <p class="text-2xl font-bold text-text-primary-light dark:text-text-primary-dark mt-1">{{ stats.total }} 人</p>
        </div>
        <div class="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center text-blue-600">
          <span class="material-symbols-outlined">group</span>
        </div>
      </button>
      <button
        type="button"
        @click="statModal = 'expiring'"
        aria-label="查看即將到期租客名單"
        class="p-4 bg-white dark:bg-card-dark rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm flex items-center justify-between text-left cursor-pointer hover:bg-orange-50/50 dark:hover:bg-orange-900/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      >
        <div>
          <p class="text-sm text-text-secondary-light">即將到期 (60天內)</p>
          <p class="text-2xl font-bold text-orange-600 mt-1">{{ stats.expiring }} 人</p>
        </div>
        <div class="w-10 h-10 rounded-full bg-orange-50 dark:bg-orange-900/20 flex items-center justify-center text-orange-600">
          <span class="material-symbols-outlined">alarm</span>
        </div>
      </button>
      <button
        type="button"
        @click="statModal = 'overdue'"
        aria-label="查看逾期欠費租客名單"
        class="p-4 bg-white dark:bg-card-dark rounded-xl border border-gray-100 dark:border-gray-800 shadow-sm flex items-center justify-between text-left cursor-pointer hover:bg-red-50/50 dark:hover:bg-red-900/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
      >
        <div>
          <p class="text-sm text-text-secondary-light">逾期欠費</p>
          <p class="text-2xl font-bold text-red-600 mt-1">{{ stats.overdue }} 人</p>
        </div>
        <div class="w-10 h-10 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center text-red-600">
          <span class="material-symbols-outlined">gpp_bad</span>
        </div>
      </button>
    </div>

    <TenantStatModal
      v-if="statModal"
      :category="statModal"
      :tenants="statTenants[statModal]"
      @close="statModal = null"
      @select="onStatSelect"
    />

    <!-- 登入帳號概況 -->
    <div class="bg-white dark:bg-card-dark rounded-xl px-4 py-3 shadow-sm border border-gray-100 dark:border-gray-800 flex flex-wrap items-center gap-x-4 gap-y-2">
      <span class="text-sm font-bold text-text-primary-light dark:text-text-primary-dark flex items-center gap-1.5">
        <span class="material-symbols-outlined text-[18px] text-ink-400" aria-hidden="true">key</span>登入帳號
      </span>
      <span v-if="accountSummary.loading > 0" class="text-xs text-text-secondary-light">查詢中…</span>
      <template v-else>
        <span v-if="accountSummary.active" class="text-xs font-medium text-green-700 dark:text-green-300">
          已啟用 {{ accountSummary.active }}
        </span>
        <span v-if="accountSummary.pending" class="text-xs font-medium text-amber-700 dark:text-amber-300">
          已建立未登入 {{ accountSummary.pending }}
        </span>
        <span v-if="accountSummary.none" class="text-xs font-medium text-ink-400">
          未建立 {{ accountSummary.none }}
        </span>
        <span v-if="accountSummary.disabled" class="text-xs font-medium text-red-600">
          已停用 {{ accountSummary.disabled }}
        </span>
        <span v-if="accountSummary.orphan" class="text-xs font-medium text-red-600" title="租客資料指向已刪除的登入帳號">
          帳號已不存在 {{ accountSummary.orphan }}
        </span>
      </template>
      <button
        v-if="hasTestData"
        @click="purgeRequest = { scope: 'test', confirmWord: '清除測試資料', title: '清除所有測試資料' }"
        class="ml-auto text-xs text-red-600 hover:underline flex items-center gap-1"
      >
        <span class="material-symbols-outlined text-[14px]" aria-hidden="true">delete_sweep</span>
        清除測試資料
      </button>
      <button
        @click="loadAccountStatuses" :disabled="isLoadingAccounts"
        class="text-xs text-gold-600 hover:underline disabled:opacity-50 flex items-center gap-1"
        :class="{ 'ml-auto': !hasTestData }"
      >
        <span class="material-symbols-outlined text-[14px]" :class="{ 'animate-spin': isLoadingAccounts }" aria-hidden="true">refresh</span>
        重新查詢
      </button>
    </div>

    <!-- Filter bar -->
    <div class="bg-white dark:bg-card-dark rounded-xl p-4 shadow-sm border border-gray-100 dark:border-gray-800 flex flex-col md:flex-row gap-4 items-center justify-between">
      <div class="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
        <button
          v-for="filter in filters"
          :key="filter.value"
          @click="currentFilter = filter.value"
          class="px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors"
          :class="currentFilter === filter.value ? 'bg-gray-900 text-white dark:bg-white dark:text-gray-900' : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-400'"
        >{{ filter.label }}</button>
      </div>
      <div class="relative w-full md:w-64">
        <span class="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-[20px]">search</span>
        <input
          v-model="rawSearch"
          type="text"
          placeholder="搜尋姓名、房號或電話..."
          class="w-full pl-10 pr-4 py-2 bg-gray-50 dark:bg-gray-800/50 border border-gray-200 dark:border-gray-700 rounded-lg text-sm focus:ring-2 focus:ring-primary focus:border-transparent outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
        >
      </div>
    </div>

    <!-- Table -->
    <div class="bg-white dark:bg-card-dark rounded-2xl border border-gray-100 dark:border-gray-800 shadow-sm overflow-visible">
      <div class="overflow-x-auto min-h-[400px]">
        <table class="w-full min-w-[760px] text-sm text-left whitespace-nowrap">
          <thead class="text-xs text-text-secondary-light uppercase bg-gray-50 dark:bg-gray-800/50 border-b border-gray-100 dark:border-gray-700">
            <tr>
              <th class="px-6 py-4 font-semibold">租客資訊</th>
              <th class="px-6 py-4 font-semibold">承租房源</th>
              <th class="px-6 py-4 font-semibold">租賃期間</th>
              <th class="px-6 py-4 font-semibold">繳費狀態</th>
              <th class="px-6 py-4 font-semibold">入住款項</th>
              <th class="px-6 py-4 font-semibold">操作</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-gray-100 dark:divide-gray-800">
            <tr
              v-for="tenant in pagedTenants"
              :key="tenant.id"
              class="hover:bg-blue-50/40 dark:hover:bg-gray-800/50 transition-colors"
              :class="{ 'opacity-55': tenant.isHistorical }"
              role="button"
              tabindex="0"
              @click="openDrawer(tenant)"
              @keydown.enter="openDrawer(tenant)"
              @keydown.space.prevent="openDrawer(tenant)"
            >
              <td class="px-6 py-4">
                <div class="flex items-center">
                  <div
                    class="w-10 h-10 rounded-full flex-shrink-0 flex items-center justify-center font-bold mr-3"
                    :class="tenant.isOnlineUser ? 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300' : 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-200'"
                  >{{ tenant.name[0] }}</div>
                  <div>
                    <div class="flex items-center gap-2">
                      <p class="font-bold text-text-primary-light dark:text-text-primary-dark">{{ tenant.name }}</p>
                      <span
                        v-if="!tenant.isHistorical"
                        class="text-[10px] px-1.5 py-0.5 rounded-full font-medium inline-flex items-center gap-0.5"
                        :class="ACCOUNT_BADGE[accountStateOf(tenant, accountStatuses).key]"
                        :title="accountTooltip(tenant)"
                      >
                        {{ accountStateOf(tenant, accountStatuses).label }}
                        <span
                          v-if="accountStateOf(tenant, accountStatuses).lastSignInDate"
                          class="opacity-70"
                        >· {{ accountStateOf(tenant, accountStatuses).lastSignInDate }}</span>
                      </span>
                      <span
                        v-if="!tenant.isHistorical && accountStateOf(tenant, accountStatuses).lineBound"
                        class="text-[#06C755]" title="已綁定 LINE"
                      >
                        <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>
                        <span class="sr-only">已綁定 LINE</span>
                      </span>
                      <span class="text-[10px] px-1.5 py-0.5 rounded-full font-medium" :class="LIFECYCLE_BADGE[tenantLifecycle(tenant).key]">{{ tenantLifecycle(tenant).label }}</span>
                    </div>
                    <p class="text-xs text-text-secondary-light mt-0.5">{{ tenant.phone }}</p>
                  </div>
                </div>
              </td>
              <td class="px-6 py-4">
                <div class="flex items-center">
                  <span class="material-symbols-outlined text-gray-400 mr-2 text-[18px]">meeting_room</span>
                  <span :class="{'text-gray-400 italic': !tenant.moveOutSummary?.room && (!tenant.room || tenant.room === '尚未設定')}">
                    {{ tenant.isHistorical ? (tenant.moveOutSummary?.room || '—') : (tenant.room || '尚未設定') }}
                  </span>
                </div>
              </td>
              <td class="px-6 py-4">
                <template v-if="tenant.isHistorical">
                  <div class="text-xs text-gray-400 space-y-1">
                    <p>{{ tenant.moveOutSummary?.leaseStart || '—' }} ~ {{ tenant.moveOutSummary?.leaseEnd || '—' }}</p>
                    <p class="text-gray-500">退租：{{ tenant.moveOutSummary?.moveOutDate || '—' }}</p>
                  </div>
                </template>
                <template v-else>
                  <div v-if="tenant.leaseStart && tenant.leaseEnd" class="text-xs space-y-1">
                    <p><span class="text-text-secondary-light w-6 inline-block">起:</span> {{ tenant.leaseStart }}</p>
                    <p><span class="text-text-secondary-light w-6 inline-block">迄:</span> {{ tenant.leaseEnd }}</p>
                    <p v-if="tenant.pendingRenewal" class="text-green-600 dark:text-green-400">
                      <span class="w-6 inline-block">續:</span>{{ tenant.pendingRenewal.startDate }} ~ {{ tenant.pendingRenewal.endDate }}
                    </p>
                  </div>
                  <div v-else class="text-xs text-gray-400 italic">租約未設定</div>
                  <span
                    v-if="isExpiringSoon(tenant.leaseEnd)"
                    class="mt-1 inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium"
                    :class="tenant.pendingRenewal ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'"
                  >即將到期：剩餘{{ remainingDays(tenant.leaseEnd) }}日{{ tenant.pendingRenewal ? '（已續約）' : '' }}</span>
                </template>
              </td>
              <td class="px-6 py-4">
                <span
                  class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium"
                  :class="paymentStatusStyles[tenant.paymentStatus]"
                >
                  <span class="w-1.5 h-1.5 rounded-full mr-2" :class="paymentDotStyles[tenant.paymentStatus]"></span>
                  {{ paymentStatusLabels[tenant.paymentStatus] }}
                </span>
              </td>
              <td class="px-6 py-4" @click.stop>
                <span
                  v-if="tenant.contractId"
                  class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  :class="getDepositBadgeClass(tenant)"
                  @click="openDrawerTab(tenant, 'deposits')"
                >
                  <span class="material-symbols-outlined text-[14px]">payments</span>
                  {{ getDepositLabel(tenant) }}
                </span>
                <span v-else class="text-xs text-gray-400">—</span>
              </td>
              <!-- 操作：阻止 row click，只保留 ⋮ 更多選單 -->
              <td class="px-6 py-4" @click.stop>
                <div class="relative flex items-center">
                  <button
                    @click.stop="toggleMenu(tenant.id)"
                    :aria-label="`${tenant.name} 更多選項`"
                    class="p-2 text-gray-400 hover:text-gray-700 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                  >
                    <span class="material-symbols-outlined text-[22px]" aria-hidden="true">more_vert</span>
                  </button>
                  <div
                    v-if="activeMenuId === tenant.id"
                    class="absolute right-0 top-10 bg-white dark:bg-card-dark border border-gray-200 dark:border-gray-700 rounded-xl shadow-xl z-50 py-1 w-40 overflow-hidden"
                  >
                    <button
                      @click.stop="openDrawerTab(tenant, 'info'); closeDropdown()"
                      class="w-full text-left px-4 py-2.5 text-sm text-text-primary-light dark:text-text-primary-dark hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2"
                    >
                      <span class="material-symbols-outlined text-[16px]">edit</span>編輯資料
                    </button>
                    <button
                      @click.stop="openDrawerTab(tenant, 'bills'); closeDropdown()"
                      class="w-full text-left px-4 py-2.5 text-sm text-text-primary-light dark:text-text-primary-dark hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2"
                    >
                      <span class="material-symbols-outlined text-[16px]">receipt_long</span>帳單紀錄
                    </button>
                    <button
                      v-if="tenant.contractId"
                      @click.stop="openDrawerTab(tenant, 'deposits'); closeDropdown()"
                      class="w-full text-left px-4 py-2.5 text-sm text-text-primary-light dark:text-text-primary-dark hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center gap-2"
                    >
                      <span class="material-symbols-outlined text-[16px]">payments</span>入住押金
                    </button>
                    <button
                      @click.stop="sendBillReminder(tenant); closeDropdown()"
                      :disabled="sendingReminderId === tenant.id"
                      class="w-full text-left px-4 py-2.5 text-sm text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center gap-2 disabled:opacity-50"
                    >
                      <span class="material-symbols-outlined text-[16px]">send</span>
                      {{ sendingReminderId === tenant.id ? '發送中...' : '傳送帳單提醒' }}
                    </button>
                  </div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="loading" class="p-12 text-center text-text-secondary-light"><p>載入中...</p></div>
      <div v-else-if="filteredTenants.length === 0" class="p-12 text-center text-text-secondary-light">
        <span class="material-symbols-outlined text-4xl mb-2 text-gray-300">person_off</span>
        <p>找不到符合條件的租客</p>
      </div>

      <div v-if="totalTenantPages > 1" class="flex items-center justify-between px-4 py-3 border-t border-gray-100 dark:border-gray-700">
        <span class="text-xs text-gray-500">第 {{ tenantPage }} / {{ totalTenantPages }} 頁，共 {{ filteredTenants.length }} 筆</span>
        <div class="flex gap-1">
          <button @click="tenantPage--" :disabled="tenantPage === 1"
            class="px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700">上一頁</button>
          <button v-for="p in totalTenantPages" :key="p" @click="tenantPage = p"
            class="px-2.5 py-1 text-xs rounded-lg border transition-colors"
            :class="p === tenantPage ? 'bg-gold-500 text-white border-gold-500' : 'border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-700'">{{ p }}</button>
          <button @click="tenantPage++" :disabled="tenantPage === totalTenantPages"
            class="px-2.5 py-1 text-xs rounded-lg border border-gray-200 dark:border-gray-700 disabled:opacity-40 hover:bg-gray-50 dark:hover:bg-gray-700">下一頁</button>
        </div>
      </div>
    </div>

    <RebillRentModal
      :show="!!rebillState"
      :tenant-name="rebillState?.tenantName || ''"
      :items="rebillState?.rows || []"
      :busy="rebillBusy"
      @confirm="applyRebill"
      @skip="rebillState = null"
    />

    <PurgeConfirmModal
      :request="purgeRequest"
      @close="purgeRequest = null"
      @done="onPurged"
    />

    <TenantCredentialModal
      :credential="createdCredential"
      :activation-link="activationLink"
      :link-error="activationError"
      :expire-days="activationExpireDays"
      :generating="activationPending"
      @close="closeCredentialModal"
    />

    <!-- ===== 新增租客 Modal (只用於手動新增) ===== -->
    <div v-if="showModal" class="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-black/60 backdrop-blur-sm" @click="showModal = false"></div>
      <div class="relative bg-white dark:bg-card-dark rounded-2xl w-full max-w-lg shadow-2xl flex flex-col max-h-[90vh]">
        <div class="p-6 border-b border-gray-100 dark:border-gray-700 flex justify-between items-center">
          <h2 class="text-xl font-bold text-text-primary-light dark:text-text-primary-dark">新增租客</h2>
          <button @click="showModal = false" class="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>
        <div class="p-6 overflow-y-auto space-y-4">
          <div v-if="!authStore.user" class="p-3 bg-red-100 text-red-700 text-sm rounded-lg mb-4">系統錯誤：無法識別房東身分，請重新登入。</div>
          <div class="grid grid-cols-2 gap-4">
            <div>
              <label for="modal-name" class="block text-sm font-medium text-text-secondary-light mb-1">姓名</label>
              <input id="modal-name" v-model="form.name" type="text" class="form-input" placeholder="租客姓名" autocomplete="name">
            </div>
            <div>
              <label for="modal-room" class="block text-sm font-medium text-text-secondary-light mb-1">承租房源</label>
              <select id="modal-room" v-model="form.room" @change="onRoomSelect" class="form-input" autocomplete="off">
                <option value="" disabled>請選擇房源</option>
                <option v-for="room in vacantRooms" :key="room.id" :value="room.name">{{ room.name }} ({{ room.price }}元)</option>
                <option v-if="form.room && !isRoomInList(form.room)" :value="form.room">{{ form.room }} (未知房源)</option>
              </select>
              <p v-if="vacantRooms.length === 0" class="text-xs text-orange-500 mt-1">目前沒有閒置房源</p>
            </div>
          </div>
          <div>
            <label for="modal-phone" class="block text-sm font-medium text-text-secondary-light mb-1">聯絡電話</label>
            <input id="modal-phone" v-model="form.phone" type="tel" class="form-input" placeholder="0912-345-678" autocomplete="tel">
          </div>
          <div>
            <label for="modal-email" class="block text-sm font-medium text-text-secondary-light mb-1">電子郵件 (選填)</label>
            <input id="modal-email" v-model="form.email" type="email" class="form-input" placeholder="tenant@example.com" autocomplete="email">
          </div>
          <div class="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
            <p class="text-xs font-bold text-blue-700 dark:text-blue-300 mb-2 flex items-center gap-1">
              <span class="material-symbols-outlined text-[15px]">key</span>
              租客登入帳號（選填）
            </p>
            <label for="modal-id-number" class="block text-sm font-medium text-text-secondary-light mb-1">身分證號碼</label>
            <input id="modal-id-number" v-model="form.idNumber" type="text" class="form-input font-mono uppercase" placeholder="A123456789"
              autocomplete="off" spellcheck="false"
              @input="form.idNumber = (form.idNumber || '').toUpperCase()">
            <p class="text-xs text-blue-600 dark:text-blue-400 mt-2">填寫後系統將自動建立帳號，租客可用「手機號碼 + 身分證號」登入</p>
          </div>
          <div class="border-t border-gray-100 dark:border-gray-800 pt-2">
            <p class="text-xs font-bold text-text-secondary-light uppercase mb-3">租約設定</p>
            <div class="grid grid-cols-2 gap-4">
              <div>
                <label for="modal-lease-start" class="block text-sm font-medium text-text-secondary-light mb-1">起租日</label>
                <input id="modal-lease-start" v-model="form.leaseStart" type="date" class="form-input" autocomplete="off">
              </div>
              <div>
                <label for="modal-lease-duration" class="block text-sm font-medium text-text-secondary-light mb-1">租期（年）</label>
                <select id="modal-lease-duration" v-model.number="form.leaseDuration" class="form-input" autocomplete="off">
                  <option :value="0.5">0.5 年（6 個月）</option>
                  <option :value="1">1 年</option>
                  <option :value="1.5">1.5 年</option>
                  <option :value="2">2 年</option>
                  <option :value="3">3 年</option>
                </select>
              </div>
            </div>
            <div class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light bg-gray-50 dark:bg-gray-800/50 rounded-lg px-3 py-2">
              <span class="material-symbols-outlined text-[16px]">event</span>
              到期日：<span class="font-semibold text-text-primary-light dark:text-text-primary-dark">{{ form.leaseEnd || '—' }}</span>
              <span class="ml-auto text-xs">(住滿 {{ Math.round((form.leaseDuration || 1) * 365) }} 天)</span>
            </div>
            <div class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light bg-blue-50 dark:bg-blue-900/10 rounded-lg px-3 py-2 border border-blue-100 dark:border-blue-900/30">
              <span class="material-symbols-outlined text-[16px] text-blue-400">event_available</span>
              繳費截止日：每月 <span class="font-semibold text-blue-700 dark:text-blue-300">{{ authStore.userProfile?.settings?.paymentDay ?? 5 }}</span> 號（依房東設定）
            </div>
            <RentSubsidyFields v-model="form.rentSubsidy" id-prefix="modal" />
            <label class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light">
              <input id="modal-is-test" v-model="form.isTest" type="checkbox" class="rounded">
              這是測試資料（可由「清除測試資料」一次移除）
            </label>
            <div class="grid grid-cols-2 gap-4 mt-3">
              <div>
                <label for="modal-rent" class="block text-sm font-medium text-text-secondary-light mb-1">每月租金 (NT$)</label>
                <input id="modal-rent" v-model.number="form.rent" type="number" class="form-input" placeholder="自動帶入房源價格" autocomplete="off">
              </div>
              <div>
                <label for="modal-deposit-months" class="block text-sm font-medium text-text-secondary-light mb-1">押金月數</label>
                <select id="modal-deposit-months" v-model.number="form.depositMonths" class="form-input" autocomplete="off">
                  <option :value="1">1 個月</option>
                  <option :value="2">2 個月（慣例）</option>
                  <option :value="3">3 個月</option>
                </select>
              </div>
            </div>
            <div class="mt-3">
              <label for="modal-payment-frequency" class="block text-sm font-medium text-text-secondary-light mb-1">繳費方式</label>
              <select id="modal-payment-frequency" v-model="form.paymentFrequency" class="form-input" autocomplete="off">
                <option value="monthly">月繳（每月一期）</option>
                <option value="quarterly">季繳（每季一期，金額 ×3）</option>
                <option value="semiannual">半年繳（每半年一期，金額 ×6）</option>
                <option value="yearly">年繳（每年一期，金額 ×12）</option>
              </select>
            </div>
            <div v-if="form.rent && form.rent > 0" class="mt-3 p-3 bg-amber-50 dark:bg-amber-900/20 rounded-xl border border-amber-200 dark:border-amber-700 text-sm">
              <p class="font-semibold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1">
                <span class="material-symbols-outlined text-[16px]">payments</span>入住應收款項
              </p>
              <div class="space-y-1 text-amber-700 dark:text-amber-400">
                <div class="flex justify-between" v-for="n in (form.depositMonths || 2)" :key="n">
                  <span>押金（第 {{ n }} 個月）</span>
                  <span class="font-medium">NT$ {{ (form.rent || 0).toLocaleString() }}</span>
                </div>
                <div class="flex justify-between border-t border-amber-200 dark:border-amber-700 pt-1 mt-1">
                  <span>首月租金</span>
                  <span class="font-medium">NT$ {{ (form.rent || 0).toLocaleString() }}</span>
                </div>
                <div class="flex justify-between font-bold text-amber-900 dark:text-amber-200 pt-1">
                  <span>合計應收</span>
                  <span>NT$ {{ (((form.depositMonths || 2) + 1) * (form.rent || 0)).toLocaleString() }}</span>
                </div>
              </div>
            </div>
          </div>
          <div class="border-t border-gray-100 dark:border-gray-800 pt-2">
            <p class="text-xs font-bold text-text-secondary-light uppercase mb-3">其他資訊</p>
            <div class="space-y-3">
              <div>
                <label for="modal-occupants" class="block text-sm font-medium text-text-secondary-light mb-1">居住人數</label>
                <input id="modal-occupants" v-model.number="form.occupants" type="number" min="1" step="1" class="form-input" autocomplete="off">
                <p class="text-xs text-text-secondary-light mt-1">水費以「每人」計算時使用，預設 1 人。</p>
              </div>
              <div>
                <label for="modal-emergency" class="block text-sm font-medium text-text-secondary-light mb-1">緊急聯絡人</label>
                <input id="modal-emergency" v-model="form.emergencyContact" type="text" class="form-input" placeholder="姓名 - 關係 - 電話" autocomplete="off">
              </div>
              <div>
                <label for="modal-note" class="block text-sm font-medium text-text-secondary-light mb-1">備註</label>
                <textarea id="modal-note" v-model="form.note" class="form-input min-h-[80px]" placeholder="例如：養一隻貓、習慣晚歸…"></textarea>
              </div>
            </div>
          </div>
        </div>
        <div class="p-6 border-t border-gray-100 dark:border-gray-700 flex justify-end gap-3">
          <button @click="showModal = false" class="px-5 py-2 rounded-xl text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 font-medium transition-colors">取消</button>
          <button @click="saveTenant" :disabled="isSaving" class="px-5 py-2 rounded-xl bg-gold-500 text-white font-bold shadow-lg shadow-gold-500/30 hover:bg-gold-600 transition-colors disabled:opacity-50">
            {{ isSaving ? '處理中…' : '新增租客' }}
          </button>
        </div>
      </div>
    </div>

    <!-- ===== 租客詳情 Drawer ===== -->
    <Transition name="drawer-slide">
      <div v-if="showDrawer" class="fixed inset-0 z-[150] flex justify-end">
        <div class="absolute inset-0 bg-black/50 backdrop-blur-sm" @click="closeDrawer"></div>

        <div class="drawer-panel relative bg-white dark:bg-card-dark w-full max-w-[500px] flex flex-col h-full shadow-2xl">

          <!-- Drawer Header -->
          <div class="flex items-center gap-4 px-6 py-5 border-b border-gray-100 dark:border-gray-800 shrink-0">
            <div
              class="w-12 h-12 rounded-full flex-shrink-0 flex items-center justify-center font-bold text-lg"
              :class="drawerTenant?.isOnlineUser ? 'bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-300' : 'bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-200'"
            >{{ drawerTenant?.name?.[0] }}</div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <h2 class="font-bold text-lg text-text-primary-light dark:text-text-primary-dark truncate">{{ drawerTenant?.name }}</h2>
                <span v-if="drawerTenant?.isHistorical" class="bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400 text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0">歷史租客</span>
                <span
                  v-else
                  class="text-[10px] px-2 py-0.5 rounded-full font-medium shrink-0"
                  :class="ACCOUNT_BADGE[accountStateOf(drawerTenant || {}, accountStatuses).key]"
                  :title="drawerTenant ? accountTooltip(drawerTenant) : ''"
                >{{ accountStateOf(drawerTenant || {}, accountStatuses).label }}</span>
                <span v-if="!drawerTenant?.isHistorical"
                  class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium"
                  :class="paymentStatusStyles[drawerPayStatus]"
                >{{ paymentStatusLabels[drawerPayStatus] }}</span>
              </div>
              <p class="text-sm text-text-secondary-light truncate">
                {{ drawerTenant?.isHistorical ? (drawerTenant.moveOutSummary?.room || '已退租') : (drawerTenant?.room || '未設定房源') }}
                · {{ drawerTenant?.phone }}
              </p>
            </div>
            <button @click="closeDrawer" aria-label="關閉" class="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0">
              <span class="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>

          <!-- Tabs -->
          <div class="flex border-b border-gray-100 dark:border-gray-800 px-2 shrink-0">
            <button
              v-for="tab in drawerTabs"
              :key="tab.value"
              @click="switchDrawerTab(tab.value)"
              class="px-4 py-3 text-sm font-medium border-b-2 transition-colors relative top-[1px]"
              :class="drawerTab === tab.value ? 'border-primary text-primary' : 'border-transparent text-text-secondary-light hover:text-gray-600 dark:hover:text-gray-300'"
            >{{ tab.label }}</button>
          </div>

          <!-- Tab Content -->
          <div class="flex-1 overflow-y-auto">

            <!-- Tab: 基本資料 -->
            <div v-if="drawerTab === 'info'" class="p-6 space-y-5">

              <!-- View mode -->
              <template v-if="!drawerEditing">
                <!-- 租客資訊 -->
                <div class="space-y-3">
                  <p class="text-xs font-bold text-text-secondary-light uppercase">租客資訊</p>
                  <div class="grid grid-cols-2 gap-3 text-sm">
                    <div class="bg-surface-light dark:bg-surface-dark rounded-xl p-3">
                      <p class="text-text-secondary-light text-xs mb-1">聯絡電話</p>
                      <p class="font-medium">{{ drawerTenant?.phone || '—' }}</p>
                    </div>
                    <div class="bg-surface-light dark:bg-surface-dark rounded-xl p-3">
                      <p class="text-text-secondary-light text-xs mb-1">電子郵件</p>
                      <p class="font-medium truncate">{{ drawerTenant?.email || '—' }}</p>
                    </div>
                    <div class="bg-surface-light dark:bg-surface-dark rounded-xl p-3 col-span-2">
                      <p class="text-text-secondary-light text-xs mb-1">緊急聯絡人</p>
                      <p class="font-medium">{{ drawerTenant?.emergencyContact || '—' }}</p>
                    </div>
                  </div>
                </div>

                <!-- 歷史租客：退租摘要 -->
                <div v-if="drawerTenant?.isHistorical" class="space-y-3">
                  <p class="text-xs font-bold text-text-secondary-light uppercase">退租摘要</p>
                  <div class="bg-surface-light dark:bg-surface-dark rounded-xl p-4 space-y-3 text-sm">
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">承租房間</span>
                      <span class="font-medium">{{ drawerTenant.moveOutSummary?.room || '—' }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">租約期間</span>
                      <span class="font-medium text-right">{{ drawerTenant.moveOutSummary?.leaseStart || '—' }} ~ {{ drawerTenant.moveOutSummary?.leaseEnd || '—' }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">退租日期</span>
                      <span class="font-semibold">{{ drawerTenant.moveOutSummary?.moveOutDate || '—' }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">退租原因</span>
                      <span>{{
                        drawerTenant.moveOutSummary?.moveOutReason === 'expired' ? '到期退租'
                        : drawerTenant.moveOutSummary?.moveOutReason === 'early' ? '提前退租' : '其他'
                      }}</span>
                    </div>
                    <div class="flex justify-between pt-2 border-t border-gray-200 dark:border-gray-700 font-semibold">
                      <span>退還押金</span>
                      <span class="text-gold-700 dark:text-gold-400">
                        NT$ {{ (drawerTenant.moveOutSummary?.depositRefund ?? 0).toLocaleString() }}
                      </span>
                    </div>
                  </div>
                </div>

                <!-- 在租租客：合約資訊 -->
                <div v-else class="space-y-3">
                  <p class="text-xs font-bold text-text-secondary-light uppercase">租約資訊</p>
                  <div class="bg-surface-light dark:bg-surface-dark rounded-xl p-4 space-y-3 text-sm">
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">承租房源</span>
                      <span class="font-medium">{{ drawerTenant?.room || '未設定' }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">租期</span>
                      <span class="font-medium">{{ drawerTenant?.leaseStart || '—' }} ~ {{ drawerTenant?.leaseEnd || '—' }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">每月租金</span>
                      <span class="font-semibold text-text-primary-light dark:text-text-primary-dark">NT$ {{ (drawerTenant?.rent || 0).toLocaleString() }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">繳費方式</span>
                      <span class="font-medium">{{ ({ monthly: '月繳', quarterly: '季繳', semiannual: '半年繳', yearly: '年繳' } as Record<string, string>)[drawerTenant?.paymentFrequency || 'monthly'] }}</span>
                    </div>
                    <div class="flex justify-between">
                      <span class="text-text-secondary-light">繳費截止日</span>
                      <span class="font-medium">每月 {{ authStore.userProfile?.settings?.paymentDay ?? 5 }} 號</span>
                    </div>
                  </div>
                  <div v-if="drawerTenant?.contractId && validDate(drawerTenant.leaseStart) && validDate(drawerTenant.leaseEnd)
                    && drawerTenant.leaseStart < drawerTenant.leaseEnd"
                    class="border-b border-border-light pb-3 dark:border-border-dark">
                    <div v-if="!editingEarlyMoveOut" class="flex items-center justify-between gap-3 text-sm">
                      <span v-if="drawerEarlyMoveOut">協議提前退租日 <strong>{{ drawerEarlyMoveOut }}</strong></span>
                      <button type="button" class="btn-secondary shrink-0" @click="editEarlyMoveOut">
                        {{ drawerEarlyMoveOut ? '修改退租日' : '設定提前退租日' }}
                      </button>
                    </div>
                    <form v-else class="space-y-2" @submit.prevent="saveEarlyMoveOut(earlyMoveOutInput)">
                      <label for="agreed-moveout-date" class="block text-sm font-medium">協議提前退租日</label>
                      <input id="agreed-moveout-date" v-model="earlyMoveOutInput" type="date" required
                        :min="drawerTenant.leaseStart" :max="addDays(drawerTenant.leaseEnd, -1)"
                        :disabled="savingEarlyMoveOut" aria-describedby="agreed-moveout-help"
                        class="form-input dark:[color-scheme:dark]" />
                      <p id="agreed-moveout-help" class="text-sm text-text-secondary-light dark:text-text-secondary-dark">
                        月繳租金計至這一天。已開帳單及非月繳的末期租金請在帳務管理核對，退租當天仍須辦理退租。
                      </p>
                      <div class="flex flex-wrap gap-2">
                        <button type="submit" class="btn-primary disabled:opacity-50" :disabled="savingEarlyMoveOut">
                          {{ savingEarlyMoveOut ? '處理中…' : '儲存日期' }}
                        </button>
                        <button type="button" class="btn-secondary disabled:opacity-50" :disabled="savingEarlyMoveOut"
                          @click="editingEarlyMoveOut = false">取消</button>
                        <button v-if="drawerTenant.earlyMoveOut" type="button" class="btn-secondary disabled:opacity-50"
                          :disabled="savingEarlyMoveOut" @click="saveEarlyMoveOut('')">移除退租日</button>
                      </div>
                    </form>
                  </div>
                  <span
                    v-if="!drawerEarlyMoveOut && isExpiringSoon(drawerTenant?.leaseEnd || '')"
                    class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium"
                    :class="drawerTenant?.pendingRenewal ? 'bg-green-100 text-green-700' : 'bg-orange-100 text-orange-700'"
                  >
                    <span class="material-symbols-outlined text-[14px]">alarm</span>
                    租約即將到期：剩餘 {{ remainingDays(drawerTenant?.leaseEnd || '') }} 天{{ drawerTenant?.pendingRenewal ? '（已續約）' : '' }}
                  </span>

                  <!-- 續約回覆狀態 -->
                  <div v-if="drawerTenant?.renewalStatus" class="flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium"
                    :class="{
                      'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300': drawerTenant.renewalStatus === 'pending',
                      'bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300': drawerTenant.renewalStatus === 'confirmed',
                      'bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300': drawerTenant.renewalStatus === 'declined',
                    }">
                    <span class="material-symbols-outlined text-[14px]">
                      {{ drawerTenant.renewalStatus === 'confirmed' ? 'check_circle' : drawerTenant.renewalStatus === 'declined' ? 'cancel' : 'schedule' }}
                    </span>
                    {{
                      drawerTenant.renewalStatus === 'confirmed' ? '租客已確認續租'
                      : drawerTenant.renewalStatus === 'declined' ? '租客表示不續租'
                      : '待租客回覆是否續租'
                    }}
                  </div>

                  <!-- 已排程的下一期租約 -->
                  <div v-if="drawerTenant?.pendingRenewal" class="flex items-start gap-2 text-xs px-3 py-1.5 rounded-lg font-medium bg-green-50 text-green-700 dark:bg-green-900/20 dark:text-green-300">
                    <span class="material-symbols-outlined text-[14px] mt-px" aria-hidden="true">event_available</span>
                    <span>已續約：下一期 {{ drawerTenant.pendingRenewal.startDate }} ~ {{ drawerTenant.pendingRenewal.endDate }}（目前租期到期後自動接續）</span>
                  </div>

                  <!-- 房東不續約註記 -->
                  <div v-if="drawerTenant?.landlordRenewalDecision === 'not_renewing'" class="flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg font-medium bg-red-50 text-red-700 dark:bg-red-900/20 dark:text-red-300">
                    <span class="material-symbols-outlined text-[14px]" aria-hidden="true">do_not_disturb_on</span>
                    房東已標記不續約，租約到期後退租
                  </div>

                  <!-- 續約 / 不續約操作 -->
                  <div v-if="drawerTenant?.contractId && !drawerEarlyMoveOut" class="grid grid-cols-2 gap-2">
                    <button @click="openRenewModal(drawerTenant)"
                      class="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold transition-colors"
                      :class="drawerTenant.renewalStatus === 'confirmed'
                        ? 'bg-green-600 text-white hover:bg-green-700'
                        : 'bg-gold-500 text-white hover:bg-gold-600'">
                      <span class="material-symbols-outlined text-[18px]" aria-hidden="true">autorenew</span>
                      {{ drawerTenant.pendingRenewal ? '調整續約' : '一鍵續約' }}
                    </button>
                    <button v-if="drawerTenant.landlordRenewalDecision === 'not_renewing'"
                      @click="setLandlordRenewalDecision(drawerTenant, null)"
                      class="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold border border-border-light dark:border-border-dark text-text-secondary-light dark:text-text-secondary-dark hover:bg-surface-light dark:hover:bg-surface-dark transition-colors">
                      <span class="material-symbols-outlined text-[18px]" aria-hidden="true">undo</span>
                      取消不續約
                    </button>
                    <button v-else
                      @click="setLandlordRenewalDecision(drawerTenant, 'not_renewing')"
                      class="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-bold border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
                      <span class="material-symbols-outlined text-[18px]" aria-hidden="true">do_not_disturb_on</span>
                      標記不續約
                    </button>
                  </div>
                </div>

                <!-- 備註 -->
                <div v-if="drawerTenant?.note" class="space-y-2">
                  <p class="text-xs font-bold text-text-secondary-light uppercase">備註</p>
                  <p class="text-sm text-text-secondary-light bg-surface-light dark:bg-surface-dark rounded-xl p-3">{{ drawerTenant.note }}</p>
                </div>

                <!-- ── 歷史租客操作 ── -->
                <template v-if="drawerTenant?.isHistorical">
                  <button
                    @click="printMoveOutSummary(drawerTenant!)"
                    :disabled="isPrintingSettlement"
                    class="w-full py-2.5 rounded-xl text-sm font-bold bg-gold-500 text-white hover:bg-gold-600 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span class="material-symbols-outlined text-[18px]" :class="{ 'animate-spin': isPrintingSettlement }">{{ isPrintingSettlement ? 'sync' : 'print' }}</span>
                    {{ isPrintingSettlement ? '產生中…' : '列印退租結清單' }}
                  </button>
                  <button
                    @click="downloadTenantArchive(drawerTenant!)"
                    :disabled="isDownloading"
                    class="w-full py-2.5 border border-blue-200 dark:border-blue-700 rounded-xl text-sm font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span class="material-symbols-outlined text-[18px]">{{ isDownloading ? 'sync' : 'download' }}</span>
                    {{ isDownloading ? '產生中...' : '打包下載備份（Excel + PDF）' }}
                  </button>
                  <button
                    @click="deleteTenant(drawerTenant!)"
                    :disabled="isDeleting"
                    class="w-full py-2.5 border border-red-200 dark:border-red-800 rounded-xl text-sm font-medium text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <span class="material-symbols-outlined text-[18px]">person_remove</span>
                    {{ isDeleting ? '刪除中...' : '永久刪除租客資料' }}
                  </button>
                </template>

                <!-- ── 在租租客操作 ── -->
                <template v-else>
                  <button
                    v-if="drawerTenant?.onboarding?.status === 'in_progress'"
                    @click="continueOnboarding(drawerTenant!)"
                    class="w-full py-2.5 rounded-xl bg-gold-500 text-white text-sm font-bold hover:bg-gold-600 flex items-center justify-center gap-2 transition-colors"
                  >
                    <span class="material-symbols-outlined text-[18px]">play_arrow</span>繼續上線（第 {{ drawerTenant.onboarding.step }} 步）
                  </button>
                  <button
                    v-if="drawerTenant?.uid && drawerTenant?.idNumber && !drawerTenant?.isHistorical"
                    @click="resendActivationLink(drawerTenant!)"
                    :disabled="isCreatingAccount"
                    class="w-full py-2.5 border border-gold-200 dark:border-gold-700 rounded-xl text-sm font-medium text-gold-700 dark:text-gold-300 hover:bg-gold-50 dark:hover:bg-gold-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    title="產生一次性啟用連結，傳給租客即可完成首次登入"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">link</span>
                    {{ isCreatingAccount ? '產生中…' : '產生啟用連結' }}
                  </button>
                  <button
                    v-if="drawerTenant?.uid && !drawerTenant?.isHistorical"
                    @click="doResetPassword(drawerTenant!)"
                    :disabled="isAccountBusy"
                    class="w-full py-2.5 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    title="把密碼重設回證件號碼"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">lock_reset</span>
                    重設密碼為證件號碼
                  </button>
                  <button
                    v-if="drawerTenant?.uid && !drawerTenant?.isHistorical"
                    @click="toggleDisabled(drawerTenant!)"
                    :disabled="isAccountBusy"
                    class="w-full py-2.5 border rounded-xl text-sm font-medium flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    :class="drawerAccountState.key === 'disabled'
                      ? 'border-green-200 dark:border-green-700 text-green-700 dark:text-green-300 hover:bg-green-50 dark:hover:bg-green-900/20'
                      : 'border-gray-200 dark:border-gray-700 text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800'"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">
                      {{ drawerAccountState.key === 'disabled' ? 'lock_open' : 'block' }}
                    </span>
                    {{ drawerAccountState.key === 'disabled' ? '恢復帳號' : '停用帳號' }}
                  </button>
                  <button
                    v-if="canCreateAccount(drawerTenant)"
                    @click="createAccountForTenant(drawerTenant!)"
                    :disabled="isCreatingAccount"
                    class="w-full py-2.5 border border-purple-200 dark:border-purple-700 rounded-xl text-sm font-medium text-purple-600 dark:text-purple-300 hover:bg-purple-50 dark:hover:bg-purple-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    title="以手機號碼為帳號、證件號碼為密碼建立登入帳號"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">key</span>
                    {{ isCreatingAccount ? '建立中…' : '建立租客登入帳號' }}
                  </button>
                  <button
                    @click="enterDrawerEdit"
                    class="w-full py-2.5 border border-gray-200 dark:border-gray-700 rounded-xl text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center gap-2 transition-colors"
                  >
                    <span class="material-symbols-outlined text-[18px]">edit</span>編輯租客資料與合約
                  </button>
                  <button
                    @click="openInspectionSession('movein')"
                    :disabled="isOpeningInspection"
                    class="w-full py-2.5 border border-gold-200 dark:border-gold-700 rounded-xl text-sm font-medium text-gold-700 dark:text-gold-300 hover:bg-gold-50 dark:hover:bg-gold-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    title="房東選項目 → 遞給租客逐項確認 → 二次確認 → 雙方簽名"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">handshake</span>
                    {{ isOpeningInspection ? '準備中…' : (drawerTenant?.moveInInspection ? '重新點交 / 查看紀錄' : '入住點交') }}
                  </button>
                  <button
                    v-if="drawerTenant?.room"
                    @click="openInspectionSession('moveout')"
                    :disabled="isOpeningInspection"
                    class="w-full py-2.5 border border-red-200 dark:border-red-700 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    title="以入住點交為基準逐項比對；辦理退租前先做這一步"
                  >
                    <span class="material-symbols-outlined text-[18px]" aria-hidden="true">fact_check</span>
                    退租點交
                  </button>
                  <button
                    v-if="drawerTenant?.room"
                    @click="openMoveOutWizard"
                    class="w-full py-2.5 border border-red-200 dark:border-red-700 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center justify-center gap-2 transition-colors"
                  >
                    <span class="material-symbols-outlined text-[18px]">exit_to_app</span>辦理退租
                  </button>
                  <button
                    v-if="drawerTenant?.room"
                    @click="unbindRoom(drawerTenant!)"
                    :disabled="isUnbinding"
                    class="w-full py-2 rounded-xl text-xs font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <span class="material-symbols-outlined text-[15px]">link_off</span>
                    {{ isUnbinding ? '處理中…' : '緊急解除房間綁定（不走退租流程）' }}
                  </button>
                  <button
                    @click="deleteTenant(drawerTenant!)"
                    :disabled="isDeleting || !!drawerTenant?.room"
                    class="w-full py-2.5 border border-red-200 dark:border-red-800 rounded-xl text-sm font-medium text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                    :title="drawerTenant?.room ? '請先辦理退租或解除房間綁定' : ''"
                  >
                    <span class="material-symbols-outlined text-[18px]">person_remove</span>
                    {{ isDeleting ? '刪除中...' : '刪除租客資料' }}
                  </button>
                </template>
              </template>

              <!-- Edit mode -->
              <template v-else>
                <div class="flex items-center justify-between mb-2">
                  <p class="font-semibold text-text-primary-light dark:text-text-primary-dark">編輯租客與合約</p>
                  <button @click="drawerEditing = false" class="text-sm text-text-secondary-light hover:text-gray-700 dark:hover:text-gray-300">取消</button>
                </div>

                <div class="grid grid-cols-2 gap-4">
                  <div>
                    <label for="drawer-name" class="block text-sm font-medium text-text-secondary-light mb-1">姓名</label>
                    <input id="drawer-name" v-model="form.name" type="text" class="form-input" autocomplete="name">
                  </div>
                  <div>
                    <label for="drawer-room" class="block text-sm font-medium text-text-secondary-light mb-1">承租房源</label>
                    <select id="drawer-room" v-model="form.room" @change="onRoomSelect" class="form-input" autocomplete="off">
                      <option value="" disabled>請選擇房源</option>
                      <option v-if="currentEditingRoom" :value="currentEditingRoom.name">{{ currentEditingRoom.name }} (目前承租)</option>
                      <option v-for="room in vacantRooms" :key="room.id" :value="room.name">{{ room.name }} ({{ room.price }}元)</option>
                      <option v-if="form.room && !isRoomInList(form.room)" :value="form.room">{{ form.room }} (未知房源)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label for="drawer-phone" class="block text-sm font-medium text-text-secondary-light mb-1">聯絡電話</label>
                  <input id="drawer-phone" v-model="form.phone" type="tel" class="form-input" autocomplete="tel">
                </div>
                <div>
                  <label for="drawer-email" class="block text-sm font-medium text-text-secondary-light mb-1">電子郵件 (選填)</label>
                  <input id="drawer-email" v-model="form.email" type="email" class="form-input" autocomplete="email">
                </div>
                <div class="p-4 bg-blue-50 dark:bg-blue-900/20 rounded-xl border border-blue-200 dark:border-blue-800">
                  <p class="text-xs font-bold text-blue-700 dark:text-blue-300 mb-2 flex items-center gap-1">
                    <span class="material-symbols-outlined text-[15px]">key</span>
                    租客登入帳號
                  </p>
                  <label for="drawer-id-number" class="block text-sm font-medium text-text-secondary-light mb-1">身分證號碼</label>
                  <input id="drawer-id-number" v-model="form.idNumber" type="text" class="form-input font-mono uppercase" placeholder="A123456789"
                    autocomplete="off" spellcheck="false"
                    @input="form.idNumber = (form.idNumber || '').toUpperCase()">
                  <p class="text-xs text-blue-600 dark:text-blue-400 mt-2">租客以「手機號碼 + 身分證號」登入。改號碼後登入密碼不會跟著變，請回「基本資料」按一次「重設密碼為證件號碼」。</p>
                </div>
                <div class="border-t border-gray-100 dark:border-gray-800 pt-2">
                  <p class="text-xs font-bold text-text-secondary-light uppercase mb-3">租約設定</p>
                  <div class="grid grid-cols-2 gap-4">
                    <div>
                      <label for="drawer-lease-start" class="block text-sm font-medium text-text-secondary-light mb-1">起租日</label>
                      <input id="drawer-lease-start" v-model="form.leaseStart" type="date" class="form-input" autocomplete="off">
                    </div>
                    <div>
                      <label for="drawer-lease-duration" class="block text-sm font-medium text-text-secondary-light mb-1">租期（年）</label>
                      <select id="drawer-lease-duration" v-model.number="form.leaseDuration" class="form-input" autocomplete="off">
                        <option :value="0.5">0.5 年</option>
                        <option :value="1">1 年</option>
                        <option :value="1.5">1.5 年</option>
                        <option :value="2">2 年</option>
                        <option :value="3">3 年</option>
                      </select>
                    </div>
                  </div>
                  <div class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light bg-gray-50 dark:bg-gray-800/50 rounded-lg px-3 py-2">
                    <span class="material-symbols-outlined text-[16px]">event</span>
                    到期日：<span class="font-semibold text-text-primary-light dark:text-text-primary-dark">{{ form.leaseEnd || '—' }}</span>
                  </div>
                  <div class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light bg-blue-50 dark:bg-blue-900/10 rounded-lg px-3 py-2 border border-blue-100 dark:border-blue-900/30">
                    <span class="material-symbols-outlined text-[16px] text-blue-400">event_available</span>
                    繳費截止日：每月 <span class="font-semibold text-blue-700 dark:text-blue-300">{{ authStore.userProfile?.settings?.paymentDay ?? 5 }}</span> 號（依房東設定）
                  </div>
                  <RentSubsidyFields v-model="form.rentSubsidy" id-prefix="drawer" />
                  <label class="mt-3 flex items-center gap-2 text-sm text-text-secondary-light">
                    <input id="drawer-is-test" v-model="form.isTest" type="checkbox" class="rounded">
                    這是測試資料（可由「清除測試資料」一次移除）
                  </label>
                  <div class="grid grid-cols-2 gap-4 mt-3">
                    <div>
                      <label for="drawer-rent" class="block text-sm font-medium text-text-secondary-light mb-1">每月租金 (NT$)</label>
                      <input id="drawer-rent" v-model.number="form.rent" type="number" class="form-input" autocomplete="off">
                    </div>
                    <div>
                      <label for="drawer-deposit-months" class="block text-sm font-medium text-text-secondary-light mb-1">押金月數</label>
                      <select id="drawer-deposit-months" v-model.number="form.depositMonths" class="form-input" autocomplete="off">
                        <option :value="1">1 個月</option>
                        <option :value="2">2 個月（慣例）</option>
                        <option :value="3">3 個月</option>
                      </select>
                    </div>
                  </div>
                  <div class="mt-3">
                    <label for="drawer-payment-frequency" class="block text-sm font-medium text-text-secondary-light mb-1">繳費方式</label>
                    <select id="drawer-payment-frequency" v-model="form.paymentFrequency" class="form-input" autocomplete="off">
                      <option value="monthly">月繳（每月一期）</option>
                      <option value="quarterly">季繳（每季一期，金額 ×3）</option>
                      <option value="semiannual">半年繳（每半年一期，金額 ×6）</option>
                      <option value="yearly">年繳（每年一期，金額 ×12）</option>
                    </select>
                  </div>
                </div>
                <div class="border-t border-gray-100 dark:border-gray-800 pt-2">
                  <p class="text-xs font-bold text-text-secondary-light uppercase mb-3">其他資訊</p>
                  <div class="space-y-3">
                    <div>
                      <label for="drawer-occupants" class="block text-sm font-medium text-text-secondary-light mb-1">居住人數</label>
                      <input id="drawer-occupants" v-model.number="form.occupants" type="number" min="1" step="1" class="form-input" autocomplete="off">
                      <p class="text-xs text-text-secondary-light mt-1">水費以「每人」計算時使用，預設 1 人。</p>
                    </div>
                    <div>
                      <label for="drawer-emergency" class="block text-sm font-medium text-text-secondary-light mb-1">緊急聯絡人</label>
                      <input id="drawer-emergency" v-model="form.emergencyContact" type="text" class="form-input" placeholder="姓名 - 關係 - 電話" autocomplete="off">
                    </div>
                    <div>
                      <label for="drawer-note" class="block text-sm font-medium text-text-secondary-light mb-1">備註</label>
                      <textarea id="drawer-note" v-model="form.note" class="form-input min-h-[80px]"></textarea>
                    </div>
                  </div>
                </div>

                <div class="flex gap-3 pt-2 sticky bottom-0 bg-white dark:bg-card-dark pb-2">
                  <button @click="drawerEditing = false" class="flex-1 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">取消</button>
                  <button @click="saveTenant" :disabled="isSaving" class="flex-1 py-2.5 rounded-xl bg-gold-500 text-white text-sm font-bold shadow-md hover:bg-gold-600 transition-colors disabled:opacity-50">
                    {{ isSaving ? '處理中…' : '儲存並同步合約' }}
                  </button>
                </div>
              </template>
            </div>

            <!-- Tab: 帳單紀錄 -->
            <div v-if="drawerTab === 'bills'" class="p-4 space-y-3">
              <div v-if="(drawerTenant?.credit || 0) > 0"
                class="flex items-center gap-2 px-4 py-3 rounded-xl bg-blue-50 dark:bg-blue-900/20 border border-blue-100 dark:border-blue-800 text-sm text-blue-700 dark:text-blue-300">
                <span class="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">savings</span>
                預收餘額 NT$ {{ (drawerTenant?.credit || 0).toLocaleString() }}，下次生成帳單時自動沖抵
              </div>
              <details v-if="creditLogRows.length" class="rounded-xl border border-gray-100 dark:border-gray-800 text-sm">
                <summary class="cursor-pointer px-4 py-3 font-medium text-text-primary-light dark:text-text-primary-dark">
                  預收餘額明細（{{ creditLogRows.length }} 筆）
                </summary>
                <ul class="divide-y divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
                  <li v-for="(row, i) in creditLogRows" :key="i" class="flex items-start justify-between gap-3 px-4 py-2.5">
                    <div class="min-w-0">
                      <p class="text-text-primary-light dark:text-text-primary-dark">
                        {{ row.date }}
                        <span class="ml-1 text-xs" :class="row.amount < 0 ? 'text-blue-600 dark:text-blue-300' : 'text-green-600 dark:text-green-400'">
                          {{ row.amount < 0 ? '扣除' : '存入' }}
                        </span>
                      </p>
                      <p v-if="row.note" class="text-xs text-text-secondary-light break-words">{{ row.note }}</p>
                    </div>
                    <span class="shrink-0 font-bold tabular-nums"
                      :class="row.amount < 0 ? 'text-blue-600 dark:text-blue-300' : 'text-green-600 dark:text-green-400'">
                      {{ row.amount < 0 ? '−' : '+' }}{{ Math.abs(row.amount).toLocaleString() }}
                    </span>
                  </li>
                </ul>
              </details>
              <div v-if="drawerBillsLoading" class="py-12 text-center text-text-secondary-light">
                <span class="material-symbols-outlined animate-spin text-3xl mb-2">sync</span>
                <p class="text-sm">載入帳單中...</p>
              </div>
              <div v-else-if="drawerBills.length === 0" class="py-12 text-center text-text-secondary-light">
                <span class="material-symbols-outlined text-4xl text-gray-300 mb-2">receipt_long</span>
                <p class="text-sm">目前沒有帳單記錄</p>
              </div>
              <div v-else>
                <div
                  v-for="bill in drawerBills"
                  :key="bill.id"
                  class="flex items-center justify-between p-4 rounded-xl border transition-colors"
                  :class="bill.status === 'completed' ? 'border-green-100 dark:border-green-900/30 bg-green-50/50 dark:bg-green-900/10' : bill.status === 'overdue' ? 'border-red-100 dark:border-red-900/30 bg-red-50/50 dark:bg-red-900/10' : 'border-gray-100 dark:border-gray-800 bg-surface-light dark:bg-surface-dark'"
                >
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-semibold text-sm text-text-primary-light dark:text-text-primary-dark">{{ bill.monthStr }}</span>
                      <span class="text-xs px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-300">{{ bill.category }}</span>
                    </div>
                    <div class="flex items-center gap-3 mt-1 flex-wrap">
                      <span class="text-xs text-text-secondary-light">NT$ {{ bill.amount.toLocaleString() }}</span>
                      <span v-if="isPartial(bill)" class="text-xs font-medium text-orange-600">
                        已收 {{ collectedOf(bill).toLocaleString() }}・尚欠 {{ (bill.amount - collectedOf(bill)).toLocaleString() }}
                      </span>
                      <span v-if="bill.dueDate" class="text-xs text-text-secondary-light">截止 {{ bill.dueDate }}</span>
                      <span v-if="bill.status === 'completed' && billLateDays(bill) > 0"
                        class="inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300 font-medium">
                        <span class="material-symbols-outlined text-[13px]" aria-hidden="true">schedule</span>遲繳 {{ billLateDays(bill) }} 天
                      </span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 shrink-0">
                    <span
                      class="text-xs px-2 py-1 rounded-full font-medium"
                      :class="bill.status === 'completed' ? 'bg-green-100 text-green-700' : bill.status === 'overdue' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'"
                    >{{ bill.status === 'completed' ? '已收款' : isPartial(bill) ? '部分收款' : bill.status === 'overdue' ? '已逾期' : '待收款' }}</span>
                    <button
                      v-if="bill.status !== 'completed'"
                      @click="markDrawerBillPaid(bill)"
                      :disabled="markingBillId === bill.id"
                      class="text-xs px-3 py-1.5 bg-gold-500 text-white rounded-lg hover:bg-gold-600 disabled:opacity-50 transition-colors font-medium"
                    >{{ markingBillId === bill.id ? '處理中' : isPartial(bill) ? '收餘款' : '標記已收' }}</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab: 入住押金 -->
            <div v-if="drawerTab === 'deposits'" class="p-6 space-y-3">
              <div v-if="!drawerTenant?.contractId" class="py-12 text-center text-text-secondary-light">
                <span class="material-symbols-outlined text-4xl text-gray-300 mb-2">description</span>
                <p class="text-sm">尚未建立合約</p>
              </div>
              <div v-else-if="depositItems.length === 0" class="py-12 text-center text-text-secondary-light">
                <span class="material-symbols-outlined text-4xl text-gray-300 mb-2">payments</span>
                <p class="text-sm">無押金/入住款項記錄</p>
              </div>
              <template v-else>
                <div
                  v-for="(item, idx) in depositItems"
                  :key="idx"
                  class="flex items-center justify-between p-4 rounded-xl border transition-colors"
                  :class="item.status === 'paid' ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800' : 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700'"
                >
                  <div>
                    <p class="font-semibold text-sm text-text-primary-light dark:text-text-primary-dark">{{ item.label }}</p>
                    <p class="text-xs text-text-secondary-light">NT$ {{ item.amount.toLocaleString() }}</p>
                    <p v-if="item.paidAt" class="text-xs text-green-600 dark:text-green-400 mt-0.5">{{ item.paidAt }}</p>
                  </div>
                  <div>
                    <span v-if="item.status === 'paid'" class="flex items-center gap-1 text-green-700 dark:text-green-400 text-sm font-bold">
                      <span class="material-symbols-outlined text-[18px]">check_circle</span>已收款
                    </span>
                    <button
                      v-else
                      @click="markDepositPaid(idx)"
                      :disabled="isMarkingPaid"
                      class="px-3 py-1.5 bg-gold-500 hover:bg-gold-600 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1"
                    >
                      <span class="material-symbols-outlined text-[14px]">payments</span>標記已收
                    </button>
                  </div>
                </div>
                <div class="border-t border-gray-100 dark:border-gray-700 pt-3 flex justify-between text-sm font-bold">
                  <span class="text-text-secondary-light">應收總計</span>
                  <span>NT$ {{ depositItems.reduce((s, i) => s + i.amount, 0).toLocaleString() }}</span>
                </div>
                <div class="flex justify-between text-sm font-bold text-green-600">
                  <span>已收金額</span>
                  <span>NT$ {{ depositItems.filter(i => i.status === 'paid').reduce((s, i) => s + i.amount, 0).toLocaleString() }}</span>
                </div>
              </template>
            </div>

          </div>
        </div>
      </div>
    </Transition>

    <!-- Move-out Wizard -->
    <MoveOutWizard
      v-if="showMoveOutWizard && drawerTenant"
      :tenant="drawerTenant"
      :landlord-id="authStore.effectiveUid"
      @close="showMoveOutWizard = false"
      @completed="onMoveOutCompleted"
    />

    <!-- 清除電表歷史確認 Modal -->
    <Teleport to="body">
      <div v-if="showClearMeterModal" class="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div class="bg-white dark:bg-card-dark rounded-2xl w-full max-w-sm shadow-2xl p-6 space-y-4">
          <div class="flex items-start gap-3">
            <span class="material-symbols-outlined text-amber-500 text-2xl shrink-0 mt-0.5">cloud_off</span>
            <div>
              <h3 class="font-bold text-text-primary-light dark:text-text-primary-dark">清除雲端電表歷史？</h3>
              <p class="text-sm text-text-secondary-light mt-1">
                備份已下載。是否清除 <strong>{{ pendingClearTenant?.moveOutSummary?.room }}</strong> 在租期間的電表紀錄？
              </p>
              <p class="text-xs text-blue-600 dark:text-blue-400 mt-2">
                最後度數（{{ pendingClearTenant?.moveOutSummary?.moveOutDate?.slice(0,7) }}）已儲存為下個租客電費基準，不受影響。
              </p>
            </div>
          </div>
          <div class="flex gap-3 pt-2">
            <button @click="showClearMeterModal = false; pendingClearTenant = null"
              class="flex-1 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
              保留雲端資料
            </button>
            <button @click="clearMeterReadings" :disabled="isClearingMeter"
              class="flex-1 py-2 rounded-xl bg-amber-500 text-white text-sm font-bold hover:bg-amber-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5">
              <span v-if="isClearingMeter" class="material-symbols-outlined animate-spin text-[15px]">sync</span>
              {{ isClearingMeter ? '清除中...' : '清除電表歷史' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

    <!-- 一鍵續約 Modal -->
    <Teleport to="body">
      <div v-if="showRenewModal" class="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <div class="bg-white dark:bg-card-dark rounded-2xl w-full max-w-md shadow-2xl p-6 space-y-4">
          <div class="flex items-start gap-3">
            <span class="material-symbols-outlined text-gold-500 text-2xl shrink-0 mt-0.5">autorenew</span>
            <div>
              <h3 class="font-bold text-text-primary-light dark:text-text-primary-dark">續約 — {{ renewingTenant?.name }}</h3>
              <p class="text-sm text-text-secondary-light mt-1">
                {{ renewingTenant?.room }}・原到期日 {{ renewingTenant?.leaseEnd || '—' }}
              </p>
            </div>
          </div>

          <div class="space-y-3">
            <div>
              <label for="renew-start" class="block text-xs font-bold text-text-secondary-light mb-1">新起租日</label>
              <input id="renew-start" v-model="renewForm.startDate" type="date"
                class="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-ink-800 text-sm focus-visible:ring-2 focus-visible:ring-gold-400 outline-none" />
            </div>
            <div>
              <label for="renew-duration" class="block text-xs font-bold text-text-secondary-light mb-1">續約年限</label>
              <select id="renew-duration" v-model.number="renewForm.duration"
                class="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-ink-800 text-sm focus-visible:ring-2 focus-visible:ring-gold-400 outline-none">
                <option :value="1">1 年</option>
                <option :value="2">2 年</option>
                <option :value="0.5">半年</option>
              </select>
            </div>
            <div>
              <label for="renew-end" class="block text-xs font-bold text-text-secondary-light mb-1">新到期日（可調整）</label>
              <input id="renew-end" v-model="renewForm.endDate" type="date"
                class="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-ink-800 text-sm focus-visible:ring-2 focus-visible:ring-gold-400 outline-none" />
            </div>
            <div>
              <label for="renew-rent" class="block text-xs font-bold text-text-secondary-light mb-1">月租金</label>
              <input id="renew-rent" v-model.number="renewForm.rent" type="number" min="0"
                class="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-ink-800 text-sm focus-visible:ring-2 focus-visible:ring-gold-400 outline-none" />
            </div>
          </div>

          <p class="text-xs text-blue-600 dark:text-blue-400 flex items-start gap-1">
            <span class="material-symbols-outlined text-[15px] shrink-0" aria-hidden="true">info</span>
            確認後將安排下一期租約、以 LINE 通知租客，並前往簽署；目前租期結束後才會接續。
          </p>

          <div class="flex gap-3 pt-1">
            <button @click="showRenewModal = false; renewingTenant = null"
              class="flex-1 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-sm font-medium text-text-secondary-light hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
              取消
            </button>
            <button @click="confirmRenew" :disabled="isRenewing"
              class="flex-1 py-2 rounded-xl bg-gold-500 text-white text-sm font-bold hover:bg-gold-600 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5">
              <span v-if="isRenewing" class="material-symbols-outlined animate-spin text-[15px]">sync</span>
              {{ isRenewing ? '處理中…' : '確認續約' }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>

  </div>
</template>

<script setup lang="ts">
import ServicePageHeading from '../../components/ServicePageHeading.vue';
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { useRouter } from 'vue-router';
import { promotePendingRenewal } from '../../services/leaseService';
import { taipeiToday } from '../../utils/roomLease';
import { auth, db, functions } from '../../firebase/config';
import { httpsCallable } from 'firebase/functions';
import { useAuthStore } from '../../stores/auth';
import { roomMonthlyRent } from '../../utils/room';
import TenantCredentialModal from '../../components/TenantCredentialModal.vue';
import PurgeConfirmModal, { type PurgeRequest } from '../../components/tenants/PurgeConfirmModal.vue';
import { seedItems, createInspection, findOpenInspection } from '../../services/inspectionService';
import { useToastStore } from '../../stores/toast';
import MoveOutWizard from '../../components/MoveOutWizard.vue';
import type { InspectionItem } from '../../utils/inventory';
import { tenantLifecycle, LIFECYCLE_BADGE, type OnboardingState } from '../../utils/onboarding';
import TenantImportModal from '../../components/TenantImportModal.vue';
import TenantStatModal, { type TenantStatCategory } from '../../components/tenants/TenantStatModal.vue';
import { printHtmlPdf } from '../../utils/contractRender';
import { isPendingSignature } from '../../utils/signedContract';
import { buildContractPayload } from '../../utils/contractPayload';
import { amountToChineseCapital } from '../../utils/chineseAmount';
import moveoutSummaryTemplate from '../../templates/moveoutSummary.html?raw';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  where,
  getDocs,
  orderBy,
  limit,
  deleteField,
  writeBatch,
  runTransaction,
  arrayUnion,
  increment,
} from 'firebase/firestore';
import RentSubsidyFields from '../../components/tenants/RentSubsidyFields.vue';
import { agreedMoveOutDate, validDate, validEarlyMoveOutDate, type EarlyMoveOut } from '../../utils/meter/billing';
import RebillRentModal, { type RebillRow } from '../../components/tenants/RebillRentModal.vue';
import {
  collectedOf, isPartial, outstandingOf, paymentUpdate, paymentEntry, planRebills, type RebillItem, type PaymentEntry,
} from '../../utils/financials/payments';
import { addMonths, isMonthCovered } from '../../utils/meter/billing';
import type { RentSubsidy } from '../../types/index';
import {
  accountStateOf, summarizeAccounts, ACCOUNT_BADGE,
  type AccountStatus,
} from '../../utils/tenantAccount';

// --- Type Definitions ---
interface DepositItem {
  label: string;
  amount: number;
  status: 'unpaid' | 'paid';
  paidAt?: string;
}

interface Tenant {
  id: string;
  name: string;
  room: string;
  phone: string;
  email?: string;
  leaseStart: string;
  leaseEnd: string;
  leaseDuration?: number;
  rent?: number;
  depositMonths?: number;
  paymentStatus: 'normal' | 'overdue' | 'unpaid' | 'pending' | 'nobill';
  emergencyContact?: string;
  /** 居住人數（水費每人計費），預設 1 */
  occupants?: number;
  note?: string;
  idNumber?: string;
  landlordId?: string;
  isOnlineUser?: boolean;
  isHistorical?: boolean;
  uid?: string;
  contractId?: string;
  earlyMoveOut?: EarlyMoveOut;
  deposits?: DepositItem[];
  paymentFrequency?: 'monthly' | 'quarterly' | 'semiannual' | 'yearly';
  renewalStatus?: 'pending' | 'confirmed' | 'declined' | null;
  pendingRenewal?: { startDate: string; endDate: string; rent: number } | null;
  landlordRenewalDecision?: 'not_renewing' | null;
  moveOutSummary?: any;
  moveInInspection?: { inspectedAt?: any; items?: InspectionItem[] };
  onboarding?: OnboardingState;
  /** 政府租金補貼；公益出租人資格的事實來源 */
  rentSubsidy?: RentSubsidy;
  /** 測試資料標記；衍生資料不帶旗標，清除時靠關聯反查 */
  isTest?: boolean;
  /** 預收餘額（溢繳），下次生成帳單時自動沖抵 */
  credit?: number;
  /** 預收餘額異動：正數存入、負數沖抵 */
  creditLog?: PaymentEntry[];
  createdAt?: any;
}

interface Room {
  id: string;
  name: string;
  status: string;
  price: number;
}

interface DrawerBill {
  id: string;
  date: string;
  monthStr: string;
  category: string;
  amount: number;
  /** 部分付款的已收金額 */
  paidAmount?: number;
  status: 'completed' | 'pending' | 'overdue' | 'waiting_confirmation';
  dueDate?: string;
  paidAt?: string;
  paymentDate?: string;
}

// --- State ---
const authStore = useAuthStore();
const toast = useToastStore();
const router = useRouter();
const tenants = ref<Tenant[]>([]);
const availableRooms = ref<Room[]>([]);
const loading = ref(true);
const isSaving = ref(false);
const billStatusMap = ref<Record<string, 'normal' | 'unpaid' | 'overdue'>>({});
// 帳單狀態查回來之前不判定「本月未出帳」，否則一載入全部租客都閃一下黃色
const billStatusLoaded = ref(false);
const sendingReminderId = ref<string | null>(null);

// --- Subscription Handlers ---
let unsubscribeTenants: any = null;
let unsubscribeUsers: any = null;
let unsubscribeInvites: any = null;

// 待確認：租客已透過邀請連結填表（status='submitted'）
const pendingInvites = ref<any[]>([]);

// --- Date Helpers ---
const todayStr = taipeiToday;

const calcLeaseEnd = (start: string, durationYears: number): string => {
  if (!start || !durationYears) return '';
  const d = new Date(start);
  const totalDays = Math.round(durationYears * 365);
  d.setDate(d.getDate() + totalDays - 1);
  return d.toISOString().split('T')[0] as string;
};

// --- Filters & Search ---
const currentFilter = ref('all');
const rawSearch = ref('');
const searchQuery = ref('');
let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(rawSearch, (val) => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { searchQuery.value = val; }, 300);
});

const filters = [
  { label: '全部租客', value: 'all' },
  { label: '繳費正常', value: 'normal' },
  { label: '逾期/欠費', value: 'issue' },
  { label: '待確認續約', value: 'renewal' },
  { label: '歷史租客', value: 'historical' },
];

const paymentStatusLabels: any = {
  normal: '繳費正常',
  unpaid: '本期未繳',
  overdue: '逾期欠費',
  pending: '未設定租約',
  nobill: '本月未出帳'
};

const paymentStatusStyles: any = {
  normal: 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300',
  unpaid: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300',
  overdue: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  pending: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
  nobill: 'bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300'
};

const paymentDotStyles: any = {
  normal: 'bg-green-500',
  nobill: 'bg-amber-400',
  unpaid: 'bg-yellow-500',
  overdue: 'bg-red-500',
  pending: 'bg-gray-400'
};

// --- Firestore Integration ---

// --- 單一租客帳單 LINE 提醒 ---
const sendBillReminder = async (tenant: Tenant) => {
  if (!tenant.uid) {
    toast.warning('此租客尚未綁定系統帳號，無法發送 LINE 通知');
    return;
  }
  sendingReminderId.value = tenant.id;
  try {
    const fn = httpsCallable(functions, 'sendLineBillNotifications');
    const result: any = await fn({ tenantId: tenant.uid });
    if (result.data?.sent > 0) {
      toast.success(`已發送帳單提醒給 ${tenant.name}`);
    } else {
      toast.info(result.data?.message || `${tenant.name} 目前沒有未繳帳單`);
    }
  } catch (e: any) {
    toast.error(e.message || '發送失敗，請確認 LINE Bot 設定');
  } finally {
    sendingReminderId.value = null;
  }
};

// 建立 tenantDocId -> 繳費狀態對照表。
// 欠款不分月份：上個月沒繳清的，這個月照樣要顯示欠費，不能因為本月已繳就變成正常。
const refreshBillStatuses = async () => {
  const uid = authStore.effectiveUid;
  const today = new Date().toISOString().split('T')[0] as string;
  const currentMonth = today.slice(0, 7);
  try {
    const [recentSnap, openSnap] = await Promise.all([
      // 本月帳單，以及可能涵蓋本月的季繳／年繳租金單
      getDocs(query(
        collection(db, 'bills'),
        where('landlordId', '==', uid),
        where('date', '>=', `${addMonths(currentMonth, -11)}-01`),
        where('date', '<=', `${currentMonth}-31`),
        where('type', '==', 'income')
      )),
      // 所有月份的未繳
      getDocs(query(
        collection(db, 'bills'),
        where('landlordId', '==', uid),
        where('type', '==', 'income'),
        where('status', 'in', ['pending', 'overdue', 'waiting_confirmation'])
      )),
    ]);
    const map: Record<string, 'normal' | 'unpaid' | 'overdue'> = {};
    recentSnap.forEach(d => {
      const data = d.data();
      const tid = data.relatedTenantDocId as string;
      if (!tid) return;
      const thisMonth = String(data.date || '').startsWith(currentMonth);
      const covers = data.category === '租金收入' && isMonthCovered([data], currentMonth);
      if (thisMonth || covers) map[tid] = 'normal';
    });
    openSnap.forEach(d => {
      const data = d.data();
      const tid = data.relatedTenantDocId as string;
      if (!tid) return;
      if (outstandingOf({ type: 'income', amount: data.amount, status: data.status, paidAmount: data.paidAmount }) <= 0) return;
      if (data.status === 'overdue' || (data.dueDate && data.dueDate < today)) {
        map[tid] = 'overdue';
      } else if (map[tid] !== 'overdue') {
        map[tid] = 'unpaid';
      }
    });
    billStatusMap.value = map;
    billStatusLoaded.value = true;
  } catch (e) {
    console.warn('Bill status fetch error:', e);
  }
};

// 讀取房源列表 (用於下拉選單)
const fetchRooms = async () => {
  if (!authStore.user) return;
  const q = query(collection(db, 'rooms'), where('landlordId', '==', authStore.effectiveUid));
  const snap = await getDocs(q);
  availableRooms.value = snap.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  } as Room));
};

const startListeners = () => {
  if (unsubscribeTenants) return;

  const uid = authStore.effectiveUid;
  const myCode = authStore.userProfile?.landlordCode;

  fetchRooms();
  // 非阻斷：查不回只是徽章停在「查詢中」，不影響租客列表本身
  loadAccountStatuses();

  const qTenants = query(collection(db, 'tenants'), where('landlordId', '==', uid));
  let tenantSnapshotVersion = 0;
  unsubscribeTenants = onSnapshot(qTenants, async (snapshot) => {
    const version = ++tenantSnapshotVersion;
    const manualTenants = await Promise.all(snapshot.docs.map(async (d) => {
      const tenantData = { id: d.id, ...d.data() } as Tenant;
      if (tenantData.contractId) {
        try {
          const contractSnap = await getDoc(doc(db, 'contracts', tenantData.contractId));
          if (contractSnap.exists()) {
            const cd = contractSnap.data();
            tenantData.deposits = cd.deposits || [];
            tenantData.renewalStatus = cd.renewalStatus || null;
            tenantData.pendingRenewal = cd.pendingRenewal || null;
            tenantData.landlordRenewalDecision = cd.landlordRenewalDecision || null;
            // 到期惰性接續：目前租期已走完且有排程的下一期 → 升為正式租期
            await maybePromotePendingRenewal(tenantData);
          }
        } catch (e) {
          // 合約不存在或無權讀取時略過，避免單筆讀取錯誤中斷整個監聽
          console.warn('讀取合約失敗（略過）:', tenantData.contractId, e);
        }
      }
      return tenantData;
    }));
    if (version === tenantSnapshotVersion) updateCombinedList(manualTenants, onlineUsers.value);
  });

  if (myCode) {
    const qUsers = query(collection(db, 'users'), where('boundLandlordCode', '==', myCode));
    unsubscribeUsers = onSnapshot(qUsers, (snapshot) => {
      const users = snapshot.docs.map(d => {
        const data = d.data();
        return {
          id: d.id,
          uid: d.id,
          name: data.name || '未命名用戶',
          phone: data.phone || '',
          email: data.email || '',
          room: '尚未設定',
          leaseStart: '',
          leaseEnd: '',
          paymentStatus: 'pending',
          isOnlineUser: true
        } as Tenant;
      });
      onlineUsers.value = users;
    });
  }

  // 待確認的線上填表
  const qInvites = query(
    collection(db, 'onboarding_invites'),
    where('landlordId', '==', uid),
    where('status', '==', 'submitted'),
  );
  unsubscribeInvites = onSnapshot(qInvites, (snapshot) => {
    pendingInvites.value = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  }, (e) => console.warn('讀取待確認填表失敗:', e));
};

onMounted(() => {
  if (!authStore.user) return;
  if (authStore.userProfile) {
    startListeners();
  } else {
    const stop = watch(() => authStore.userProfile, (profile) => {
      if (profile) { stop(); startListeners(); }
    });
  }
});

const manualTenantsList = ref<Tenant[]>([]);
const onlineUsers = ref<Tenant[]>([]);

const updateCombinedList = (manual: Tenant[], online: Tenant[]) => {
  manualTenantsList.value = manual;
  const manualPhones = new Set(manual.map(t => t.phone).filter(Boolean));
  const manualUids = new Set(manual.map(t => t.uid).filter(Boolean));
  const uniqueOnline = online.filter(u => !manualPhones.has(u.phone) && !manualUids.has(u.uid));
  tenants.value = [...manual, ...uniqueOnline];
  loading.value = false;
  refreshBillStatuses();
};

watch([manualTenantsList, onlineUsers], ([newManual, newOnline]) => {
  const manualPhones = new Set(newManual.map(t => t.phone));
  const uniqueOnline = newOnline.filter(u => !manualPhones.has(u.phone));
  tenants.value = [...newManual, ...uniqueOnline];
  refreshBillStatuses();
});


onUnmounted(() => {
  if (unsubscribeTenants) unsubscribeTenants();
  if (unsubscribeUsers) unsubscribeUsers();
  if (unsubscribeInvites) unsubscribeInvites();
});

// --- Save Tenant (handles both new & edit) ---
const saveTenant = async () => {
  if (!authStore.user) return;
  if (!form.value.name) { toast.warning('請填寫完整資料'); return; }
  if (!form.value.room) { toast.warning('請選擇房源'); return; }

  isSaving.value = true;
  // 繳費方式改了要回頭檢查既有租金單：季繳改月繳時，已開出的季繳單不會自己變
  const before = isEditing.value && form.value.id ? tenants.value.find(t => t.id === form.value.id) : undefined;

  try {
    const tenantData: any = {
      ...form.value,
      occupants: Math.max(1, Math.floor(Number(form.value.occupants) || 1)),
      landlordId: authStore.effectiveUid,
      updatedAt: serverTimestamp()
    };

    const isOnlineProfile = tenantData.isOnlineUser;
    const targetUid = tenantData.uid;

    delete tenantData.isOnlineUser;
    delete tenantData.id;
    delete tenantData.uid;
    delete tenantData.earlyMoveOut;

    // 1. 處理 Tenants Collection
    if (isEditing.value && form.value.id) {
      if (isOnlineProfile) {
        const existQ = query(
          collection(db, 'tenants'),
          where('uid', '==', targetUid),
          where('landlordId', '==', authStore.effectiveUid)
        );
        const existSnap = await getDocs(existQ);
        if (existSnap.empty) {
          const newDoc = await addDoc(collection(db, 'tenants'), {
            ...tenantData, uid: targetUid, createdAt: serverTimestamp(), paymentStatus: 'normal',
          });
          form.value.id = newDoc.id;
          toast.success('已建立租客檔案');
        } else {
          const existId = existSnap.docs[0]!.id;
          form.value.id = existId;
          await updateDoc(doc(db, 'tenants', existId), tenantData);
        }
      } else {
        await updateDoc(doc(db, 'tenants', form.value.id), tenantData);
      }
    } else {
      const dupQ = query(
        collection(db, 'tenants'),
        where('phone', '==', form.value.phone),
        where('landlordId', '==', authStore.effectiveUid)
      );
      const dupSnap = await getDocs(dupQ);
      if (!dupSnap.empty) {
        toast.warning('此電話號碼的租客已存在，請直接編輯該筆資料');
        isSaving.value = false;
        return;
      }
      const newDoc = await addDoc(collection(db, 'tenants'), {
        ...tenantData, createdAt: serverTimestamp(), paymentStatus: 'normal',
      });
      form.value.id = newDoc.id;
    }

    // 2. 處理 Rooms Collection
    const selectedRoom = availableRooms.value.find(r => r.name === form.value.room);
    if (selectedRoom) {
      await updateDoc(doc(db, 'rooms', selectedRoom.id), {
        status: 'occupied',
        tenantName: form.value.name,
        leaseEnd: form.value.leaseEnd,
      });
    }

    // 3. 處理 Contracts Collection
    {
      const tenantDocId = form.value.id!;
      const contractsRef = collection(db, 'contracts');

      const activeBy = (field: string, value: string) => getDocs(query(contractsRef,
        where('landlordId', '==', authStore.effectiveUid), where(field, '==', value), where('status', '==', 'active')));
      // 綁帳號前建立的合約沒有 tenantId，只查 tenantId 會漏掉而重複建立有效合約
      let contractSnap = targetUid ? await activeBy('tenantId', targetUid) : null;
      if (!contractSnap || contractSnap.empty) contractSnap = await activeBy('tenantDocId', tenantDocId);

      const rent = form.value.rent || 0;
      const depositMonths = form.value.depositMonths || 2;

      const buildDeposits = (existingDeposits?: DepositItem[]): DepositItem[] => {
        const items: DepositItem[] = [];
        for (let n = 1; n <= depositMonths; n++) {
          const existing = existingDeposits?.find(d => d.label === `押金（第 ${n} 個月）`);
          items.push(existing ?? { label: `押金（第 ${n} 個月）`, amount: rent, status: 'unpaid' });
        }
        const firstRent = existingDeposits?.find(d => d.label === '首月租金');
        items.push(firstRent ?? { label: '首月租金', amount: rent, status: 'unpaid' });
        return items;
      };

      const contractData: any = {
        landlordId: authStore.effectiveUid,
        tenantDocId,
        tenantName: form.value.name,
        roomNumber: form.value.room,
        rent,
        depositMonths,
        startDate: form.value.leaseStart,
        endDate: form.value.leaseEnd,
        paymentDay: authStore.userProfile?.settings?.paymentDay ?? 5,
        status: 'active',
        updatedAt: serverTimestamp()
      };
      if (targetUid) contractData.tenantId = targetUid;

      let contractId: string;
      if (!contractSnap.empty) {
        const contractDoc = contractSnap.docs[0]!;
        contractId = contractDoc.id;
        contractData.deposits = buildDeposits(contractDoc.data().deposits as DepositItem[] | undefined);
        await updateDoc(doc(db, 'contracts', contractId), contractData);
      } else {
        contractData.deposits = buildDeposits();
        contractData.createdAt = serverTimestamp();
        const newContract = await addDoc(contractsRef, contractData);
        contractId = newContract.id;
      }

      await updateDoc(doc(db, 'tenants', tenantDocId), { contractId });
    }

    await fetchRooms();

    // 新增租客且有填身分證號 → 建立登入帳號
    if (!isEditing.value && form.value.idNumber && form.value.phone && form.value.id) {
      try {
        const createAccount = httpsCallable(functions, 'createTenantAccount');
        await createAccount({
          phone: form.value.phone,
          idNumber: form.value.idNumber,
          tenantDocId: form.value.id,
          name: form.value.name,
        });
        createdCredential.value = { phone: form.value.phone, idNumber: form.value.idNumber };
        if (form.value.id) await requestActivationLink(form.value.id);
      } catch (e: any) {
        toast.warning('租客已新增，但建立登入帳號失敗：' + (e.message || '請稍後重試'));
      }
    } else {
      toast.success(isEditing.value ? '租客資料已更新' : '租客已新增');
    }

    showModal.value = false;
    drawerEditing.value = false;

    if (before && form.value.id &&
        (before.paymentFrequency || 'monthly') !== (form.value.paymentFrequency || 'monthly')) {
      checkRebill(form.value.id, form.value.name, {
        paymentFrequency: form.value.paymentFrequency,
        rent: Number(form.value.rent) || 0,
      });
    }

    // 若在 drawer 編輯模式，回到 view 模式並刷新 drawer tenant
    if (showDrawer.value && drawerTenant.value) {
      // onSnapshot 會自動更新 tenants.value，drawer tenant 會在下一 tick 反映
    }

  } catch (error) {
    console.error('Error saving tenant:', error);
    toast.error('儲存失敗: ' + error);
  } finally {
    isSaving.value = false;
  }
};

// --- Computed & Helpers ---
const tenantsWithStatus = computed(() => {
  const map = billStatusMap.value;
  return tenants.value.map(t => {
    const billStatus = map[t.id];
    if (billStatus) return { ...t, paymentStatus: billStatus };
    // 沒有帳單不等於繳費正常：文件上的 paymentStatus 是建檔時寫死的 'normal'，之後從未更新。
    // 本月沒出帳（例如非月繳又沒填起租日）必須看得出來，不能顯示成綠色的「繳費正常」
    if (billStatusLoaded.value && !t.isHistorical && t.paymentStatus !== 'pending') {
      return { ...t, paymentStatus: 'nobill' as const };
    }
    return t;
  });
});

/** 抽屜標題的繳費狀態，與列表同一套判定 */
const drawerPayStatus = computed(() =>
  tenantsWithStatus.value.find(t => t.id === drawerTenant.value?.id)?.paymentStatus
  || drawerTenant.value?.paymentStatus || 'pending');

// --- 改繳費方式後重新出帳（規則實作於 src/utils/financials/payments.ts 的 planRebills） ---
const rebillState = ref<{
  tenantDocId: string; tenantName: string; plans: RebillItem<any>[]; rows: RebillRow[];
} | null>(null);
const rebillBusy = ref(false);

const checkRebill = async (
  tenantDocId: string, tenantName: string, billing: { paymentFrequency?: string; rent?: number },
) => {
  try {
    const snap = await getDocs(query(
      collection(db, 'bills'),
      where('landlordId', '==', authStore.effectiveUid),
      where('relatedTenantDocId', '==', tenantDocId),
      where('type', '==', 'income'),
      orderBy('date', 'desc'),
      limit(24)
    ));
    const rentBills = snap.docs
      .map(d => ({ id: d.id, ...d.data() } as any))
      .filter(b => b.category === '租金收入');
    const plans = planRebills(billing, rentBills, new Date().toISOString().slice(0, 7));
    if (plans.length === 0) return;
    rebillState.value = {
      tenantDocId, tenantName, plans,
      rows: plans.map(p => ({
        id: p.bill.id,
        oldDescription: p.bill.description || p.bill.date || '租金',
        oldAmount: Number(p.bill.amount) || 0,
        description: p.description,
        amount: p.amount,
        collected: p.collected,
        settles: p.settles,
        excess: p.excess,
      })),
    };
  } catch (e) {
    console.warn('檢查租金單失敗:', e);
  }
};

const applyRebill = async (ids: string[]) => {
  const st = rebillState.value;
  if (!st) return;
  rebillBusy.value = true;
  try {
    const today = new Date().toISOString().split('T')[0]!;
    const batch = writeBatch(db);
    let excess = 0;
    for (const p of st.plans.filter(x => ids.includes(x.bill.id))) {
      const b = p.bill;
      const rec: any = { modifiedAt: new Date().toISOString(), data: { ...b } };
      delete rec.data.history; delete rec.data.id;
      batch.update(doc(db, 'bills', b.id), {
        amount: p.amount,
        description: p.description,
        coverFrom: p.coverFrom,
        coverTo: p.coverTo,
        ...(p.settles ? { status: 'completed', paidAmount: p.amount, paidAt: today } : {}),
        history: [rec, ...(b.history || [])],
        updatedAt: serverTimestamp(),
      });
      excess += p.excess;
    }
    // 已收的錢超過改完後的金額：多的是租客的，轉成預收餘額
    if (excess > 0) {
      batch.update(doc(db, 'tenants', st.tenantDocId), {
        credit: increment(excess),
        creditLog: arrayUnion(paymentEntry(excess, today, 'manual', '改繳費方式，已收超過新帳單金額')),
      });
    }
    await batch.commit();
    toast.success(`已更新 ${ids.length} 張租金單`);
    rebillState.value = null;
    refreshBillStatuses();
  } catch (e) {
    console.error('更新租金單失敗:', e);
    toast.error('更新帳單失敗，請稍後再試');
  } finally {
    rebillBusy.value = false;
  }
};

const statTenants = computed<Record<TenantStatCategory, Tenant[]>>(() => {
  const activeTenants = tenantsWithStatus.value.filter(t => !t.isHistorical && t.paymentStatus !== 'pending');
  return {
    total: activeTenants,
    expiring: activeTenants.filter(t => isExpiringSoon(t.leaseEnd)),
    overdue: activeTenants.filter(t => t.paymentStatus === 'overdue')
  };
});

const stats = computed(() => ({
  total: statTenants.value.total.length,
  expiring: statTenants.value.expiring.length,
  overdue: statTenants.value.overdue.length
}));

const statModal = ref<TenantStatCategory | null>(null);

const onStatSelect = (id: string) => {
  const tenant = tenantsWithStatus.value.find(t => t.id === id);
  statModal.value = null;
  if (tenant) openDrawer(tenant);
};

const filteredTenants = computed(() => {
  return tenantsWithStatus.value.filter(t => {
    const q = searchQuery.value.toLowerCase();
    const matchSearch = t.name.toLowerCase().includes(q) ||
                        t.room.toLowerCase().includes(q) ||
                        t.phone.includes(q);
    if (!matchSearch) return false;
    if (currentFilter.value === 'historical') return !!t.isHistorical;
    if (t.isHistorical) return false; // 歷史租客只在 historical 分頁顯示
    if (currentFilter.value === 'all') return true;
    if (currentFilter.value === 'normal') return t.paymentStatus === 'normal';
    if (currentFilter.value === 'issue') return ['overdue', 'unpaid', 'pending', 'nobill'].includes(t.paymentStatus);
    if (currentFilter.value === 'renewal') return t.renewalStatus === 'pending';
    return true;
  });
});

// --- 分頁 ---
const TENANT_PAGE_SIZE = 15;
const tenantPage = ref(1);
watch([searchQuery, currentFilter], () => { tenantPage.value = 1; });
const totalTenantPages = computed(() => Math.ceil(filteredTenants.value.length / TENANT_PAGE_SIZE));
const pagedTenants = computed(() => {
  const start = (tenantPage.value - 1) * TENANT_PAGE_SIZE;
  return filteredTenants.value.slice(start, start + TENANT_PAGE_SIZE);
});

const isExpiringSoon = (dateStr: string) => {
  if (!dateStr) return false;
  const diffDays = remainingDays(dateStr);
  return diffDays > 0 && diffDays <= 60;
};

const remainingDays = (dateStr: string) => {
  if (!dateStr) return 0;
  const today = new Date();
  const targetDate = new Date(dateStr);
  return Math.ceil((targetDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

// --- New Tenant Modal ---
const showModal = ref(false);
const isEditing = ref(false);
const form = ref<Partial<Tenant>>({
  name: '', room: '', phone: '', email: '', idNumber: '',
  leaseStart: todayStr(), leaseEnd: calcLeaseEnd(todayStr(), 1),
  rentSubsidy: { hasSubsidy: false, from: '', to: '', docNo: '' }, isTest: false,
  leaseDuration: 1, rent: 0, depositMonths: 2, occupants: 1,
  paymentStatus: 'normal', emergencyContact: '', note: ''
});

// 建立帳號後顯示給房東的登入憑證
const createdCredential = ref<{ phone: string; idNumber: string } | null>(null);
const activationLink = ref('');
const purgeRequest = ref<PurgeRequest | null>(null);
const isAccountBusy = ref(false);

const hasTestData = computed(() => tenants.value.some(t => t.isTest));

const drawerAccountState = computed(() =>
  accountStateOf(drawerTenant.value || {}, accountStatuses.value)
);

const onPurged = async () => {
  closeDrawer();
  await loadAccountStatuses();
};

/** 重設回證件號碼，房東不必傳新密碼給租客，租客也不必記 */
const doResetPassword = async (tenant: Tenant) => {
  if (!tenant.uid) return;
  if (!tenant.idNumber) { toast.warning('此租客沒有證件號碼，無法重設'); return; }
  isAccountBusy.value = true;
  try {
    const fn = httpsCallable(functions, 'resetTenantPassword');
    await fn({ uid: tenant.uid, newPassword: tenant.idNumber });
    toast.success('密碼已重設為證件號碼');
  } catch (e: any) {
    toast.error(e?.message || '重設失敗');
  } finally {
    isAccountBusy.value = false;
  }
};

/** 停用不刪任何資料，只是讓租客登不進來；退租時用這個而非刪除 */
const toggleDisabled = async (tenant: Tenant) => {
  if (!tenant.uid) return;
  const next = drawerAccountState.value.key !== 'disabled';
  isAccountBusy.value = true;
  try {
    const fn = httpsCallable(functions, 'setTenantAccountDisabled');
    await fn({ uid: tenant.uid, disabled: next });
    toast.success(next ? '帳號已停用' : '帳號已恢復');
    await loadAccountStatuses();
  } catch (e: any) {
    toast.error(e?.message || '操作失敗');
  } finally {
    isAccountBusy.value = false;
  }
};
const activationError = ref('');
const activationExpireDays = ref(7);
const activationPending = ref(false);
const isOpeningInspection = ref(false);

/**
 * 開啟雙方點交：有未完成的就接回去，否則開新的一筆。
 * 品項優先沿用同一間房上次的點交，其次是既有的 moveInInspection，最後才用主檔。
 */
const openInspectionSession = async (type: 'movein' | 'moveout' = 'movein') => {
  const t = drawerTenant.value;
  if (!t) return;
  isOpeningInspection.value = true;
  try {
    const open = await findOpenInspection(authStore.effectiveUid, t.id, type);
    if (open) {
      router.push({ name: 'InspectionSession', params: { inspectionId: open.id } });
      return;
    }
    const ctx = {
      landlordId: authStore.effectiveUid,
      tenantDocId: t.id,
      tenantId: t.uid || '',
      tenantName: t.name || '',
      roomId: availableRooms.value.find(r => r.name === t.room)?.id || '',
      roomName: t.room || '',
      type,
      legacyItems: t.moveInInspection?.items || [],
    };
    const seed = await seedItems(ctx);
    const id = await createInspection(ctx, seed.items);
    router.push({
      name: 'InspectionSession',
      params: { inspectionId: id },
      query: { from: seed.sourceLabel },
    });
  } catch (e: any) {
    toast.error(e?.message || '無法開啟點交');
  } finally {
    isOpeningInspection.value = false;
  }
};

const closeCredentialModal = () => {
  createdCredential.value = null;
  activationLink.value = '';
  activationError.value = '';
};

// 憑證 Modal 是 z-[110]、抽屜是 z-[150]，Modal 會被壓在抽屜底下——
// 手機的抽屜滿版，等於完全看不到剛產生的連結。抽屜此時已無事可做，一併收起。
watch(createdCredential, (c) => {
  if (c && showDrawer.value) closeDrawer();
});

/**
 * 產生一次性啟用連結。
 *
 * 失敗時不擋住整個流程——帳號已經建好了，房東仍可退而用帳密告知租客，
 * 所以只把錯誤顯示在 Modal 裡。
 */
const requestActivationLink = async (tenantDocId: string) => {
  activationLink.value = '';
  activationError.value = '';
  activationPending.value = true;
  try {
    const fn = httpsCallable(functions, 'createActivationLink');
    const res: any = await fn({ tenantDocId, origin: window.location.origin });
    activationLink.value = res.data?.url || '';
    activationExpireDays.value = res.data?.expireDays ?? 7;
  } catch (e: any) {
    const code = String(e?.code || '');
    activationError.value = code.includes('failed-precondition')
      ? '此租客缺少證件號碼，無法產生啟用連結（連結需以證件號碼驗證身分）'
      : '產生啟用連結失敗，可改用下方帳號密碼告知租客';
  } finally {
    activationPending.value = false;
  }
};

/** 為已有帳號的租客重新產生連結；舊的未使用連結會在伺服端一併作廢 */
const resendActivationLink = async (tenant: Tenant) => {
  isCreatingAccount.value = true;
  try {
    createdCredential.value = { phone: tenant.phone || '', idNumber: tenant.idNumber || '' };
    await requestActivationLink(tenant.id);
  } finally {
    isCreatingAccount.value = false;
  }
};

watch(
  [() => form.value.leaseStart, () => form.value.leaseDuration],
  ([start, duration]) => {
    if (start && duration) form.value.leaseEnd = calcLeaseEnd(start, duration);
  }
);

const vacantRooms = computed(() => availableRooms.value.filter(r => r.status === 'vacant'));
const currentEditingRoom = computed(() => {
  if (!form.value.room) return null;
  return availableRooms.value.find(r => r.name === form.value.room);
});
const isRoomInList = (roomName: string) => availableRooms.value.some(r => r.name === roomName);
const onRoomSelect = () => {
  const r = availableRooms.value.find(room => room.name === form.value.room);
  if (r) form.value.rent = roomMonthlyRent(r);
};

const openNewTenantModal = () => {
  fetchRooms();
  isEditing.value = false;
  const today = todayStr();
  form.value = {
    name: '', room: '', phone: '', email: '',
    leaseStart: today, leaseEnd: calcLeaseEnd(today, 1),
    rentSubsidy: { hasSubsidy: false, from: '', to: '', docNo: '' }, isTest: false,
    leaseDuration: 1, rent: 0, depositMonths: 2,
    paymentFrequency: 'monthly', occupants: 1,
    paymentStatus: 'normal', emergencyContact: '', note: ''
  };
  showModal.value = true;
};

// --- Drawer State ---
const showDrawer = ref(false);
const drawerTenant = ref<Tenant | null>(null);
const drawerEarlyMoveOut = computed(() => drawerTenant.value ? agreedMoveOutDate(drawerTenant.value) : '');
const editingEarlyMoveOut = ref(false);
const earlyMoveOutInput = ref('');
const savingEarlyMoveOut = ref(false);

const editEarlyMoveOut = () => {
  earlyMoveOutInput.value = drawerEarlyMoveOut.value;
  editingEarlyMoveOut.value = true;
};

const saveEarlyMoveOut = async (date: string) => {
  const tenant = drawerTenant.value;
  if (!tenant?.contractId || savingEarlyMoveOut.value) return;
  savingEarlyMoveOut.value = true;
  try {
    const tenantRef = doc(db, 'tenants', tenant.id);
    const contractId = tenant.contractId;
    const agreement = await runTransaction(db, async tx => {
      const current = (await tx.get(tenantRef)).data();
      if (!current || current.isHistorical || current.landlordId !== authStore.effectiveUid
        || current.contractId !== contractId || current.leaseStart !== tenant.leaseStart
        || current.leaseEnd !== tenant.leaseEnd) {
        throw new Error('租約資料已變更，請重新開啟租客資料');
      }
      let earlyMoveOut: EarlyMoveOut | undefined;
      if (date) {
        const contract = (await tx.get(doc(db, 'contracts', contractId))).data();
        if (!contract || contract.status !== 'active' || contract.tenantDocId !== tenant.id
          || contract.landlordId !== authStore.effectiveUid
          || contract.startDate !== tenant.leaseStart || contract.endDate !== tenant.leaseEnd) {
          throw new Error('請先確認租客綁定的有效租約及租期');
        }
        if (contract.pendingRenewal) throw new Error('此租約已有排程續約，請先取消續約');
        if (!validEarlyMoveOutDate(date, tenant)) throw new Error('退租日須在起租日至原到期日前一天之間');
        earlyMoveOut = { date, contractId, leaseStart: tenant.leaseStart, leaseEnd: tenant.leaseEnd };
      }
      tx.update(tenantRef, { earlyMoveOut: earlyMoveOut ?? deleteField(), updatedAt: serverTimestamp() });
      return earlyMoveOut;
    });
    if (drawerTenant.value?.id === tenant.id) {
      drawerTenant.value.earlyMoveOut = agreement;
      editingEarlyMoveOut.value = false;
    }
    toast.success(date ? '已儲存協議提前退租日' : '已移除協議提前退租日');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : '無法更新提前退租日，請稍後再試');
  } finally {
    savingEarlyMoveOut.value = false;
  }
};
// 新到舊；舊資料可能沒有明細
const creditLogRows = computed(() => [...(drawerTenant.value?.creditLog ?? [])]
  .filter(r => Number.isFinite(Number(r?.amount)) && Number(r.amount) !== 0)
  .map(r => ({ ...r, amount: Number(r.amount) }))
  .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.at || '').localeCompare(a.at || '')));
// drawerTenant 是開啟抽屜當下的淺複本，不會隨 onSnapshot 更新。
// 例如「解除房間綁定」後 Firestore 的 room 已清空、列表也更新了，抽屜內卻
// 仍是舊房號，導致「刪除租客」被 `!!drawerTenant?.room` 擋住，必須關閉再開。
// 此處以 id 對回最新資料，讓抽屜內容與列表保持一致。
watch(tenants, (list) => {
  const current = drawerTenant.value;
  if (!current) return;
  const fresh = list.find(t => t.id === current.id);
  if (fresh) drawerTenant.value = { ...fresh };
});
const drawerTab = ref<'info' | 'bills' | 'deposits'>('info');
const drawerEditing = ref(false);
const drawerBills = ref<DrawerBill[]>([]);
const drawerBillsLoading = ref(false);
const markingBillId = ref<string | null>(null);

const drawerTabs = [
  { label: '基本資料', value: 'info' },
  { label: '帳單紀錄', value: 'bills' },
  { label: '入住押金', value: 'deposits' },
];

const openDrawer = (tenant: Tenant) => {
  drawerTenant.value = { ...tenant };
  editingEarlyMoveOut.value = false;
  drawerTab.value = 'info';
  drawerEditing.value = false;
  showDrawer.value = true;
  fetchRooms();
};

const openDrawerTab = (tenant: Tenant, tab: 'info' | 'bills' | 'deposits') => {
  drawerTenant.value = { ...tenant };
  editingEarlyMoveOut.value = false;
  drawerTab.value = tab;
  drawerEditing.value = false;
  showDrawer.value = true;
  fetchRooms();
  if (tab === 'bills') fetchDrawerBills();
  if (tab === 'deposits') loadDepositItems(tenant);
};

const switchDrawerTab = (tab: string) => {
  drawerTab.value = tab as any;
  if (tab === 'bills' && drawerBills.value.length === 0) fetchDrawerBills();
  if (tab === 'deposits' && drawerTenant.value) loadDepositItems(drawerTenant.value);
};

const closeDrawer = () => {
  showDrawer.value = false;
  drawerEditing.value = false;
};

const enterDrawerEdit = () => {
  if (!drawerTenant.value) return;
  isEditing.value = true;
  form.value = JSON.parse(JSON.stringify(drawerTenant.value));
  if (!form.value.rent && form.value.room) {
    const r = availableRooms.value.find(room => room.name === form.value.room);
    if (r) form.value.rent = roomMonthlyRent(r);
  }
  drawerEditing.value = true;
};

// --- Drawer Bills ---
// 遲繳天數：實際收款日（paidAt 優先，相容舊資料 paymentDate）晚於截止日的天數
const billLateDays = (bill: DrawerBill): number => {
  const paid = bill.paidAt || bill.paymentDate;
  if (!paid || !bill.dueDate) return 0;
  const diff = Math.floor((new Date(paid).getTime() - new Date(bill.dueDate).getTime()) / 86400000);
  return diff > 0 ? diff : 0;
};

// ── 一鍵續約 ──────────────────────────────────────────────
const showRenewModal = ref(false);
const renewingTenant = ref<Tenant | null>(null);
const isRenewing = ref(false);
const renewForm = ref({ startDate: '', duration: 1, endDate: '', rent: 0 });

const addDays = (dateStr: string, days: number): string => {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0] as string;
};
const calcRenewEnd = (start: string, years: number): string => {
  if (!start || !years) return '';
  const d = new Date(start);
  const y = Math.floor(years);
  const m = Math.round((years - y) * 12);
  d.setFullYear(d.getFullYear() + y);
  d.setMonth(d.getMonth() + m);
  d.setDate(d.getDate() - 1);
  return d.toISOString().split('T')[0] as string;
};

const openRenewModal = (tenant: Tenant) => {
  if (!tenant.contractId) { toast.warning('此租客尚未建立租約，無法續約'); return; }
  renewingTenant.value = tenant;
  const oldEnd = tenant.leaseEnd || todayStr();
  const newStart = addDays(oldEnd, 1);
  renewForm.value = {
    startDate: newStart,
    duration: 1,
    endDate: calcRenewEnd(newStart, 1),
    rent: tenant.rent || 0,
  };
  showRenewModal.value = true;
};

// 起租日 / 續約年限變動時自動重算到期日（房東仍可手動覆寫）
watch(() => [renewForm.value.startDate, renewForm.value.duration], () => {
  renewForm.value.endDate = calcRenewEnd(renewForm.value.startDate, Number(renewForm.value.duration));
});

const confirmRenew = async () => {
  const tenant = renewingTenant.value;
  if (!tenant?.contractId) return;
  if (!renewForm.value.startDate || !renewForm.value.endDate) { toast.warning('請填寫完整租期'); return; }
  if (new Date(renewForm.value.endDate) <= new Date(renewForm.value.startDate)) { toast.warning('到期日需晚於起租日'); return; }
  isRenewing.value = true;
  try {
    const newRent = Number(renewForm.value.rent) || 0;
    // 排程續約：保留目前租期，新租期存為「下一期」，到期再自動接續
    const next = { startDate: renewForm.value.startDate, endDate: renewForm.value.endDate, rent: newRent };
    const contractRef = doc(db, 'contracts', tenant.contractId);
    await runTransaction(db, async tx => {
      const current = (await tx.get(doc(db, 'tenants', tenant.id))).data();
      if (!current || current.isHistorical || current.contractId !== contractRef.id || current.leaseEnd !== tenant.leaseEnd) {
        throw new Error('租約資料已變更，請重新開啟租客資料');
      }
      if (agreedMoveOutDate(current)) throw new Error('請先移除協議提前退租日，再排程續約');
      tx.update(contractRef, {
        status: 'active',
        pendingRenewal: next,
        lastRenewedAt: serverTimestamp(),
        renewalStatus: deleteField(),
        renewalNote: deleteField(),
        renewalRespondedAt: deleteField(),
        landlordRenewalDecision: deleteField(),
        updatedAt: serverTimestamp(),
      });
    });
    // 通知租客（非致命）
    try {
      const notify = httpsCallable(functions, 'notifyTenantRenewal');
      await notify({ contractId: tenant.contractId });
    } catch (e) {
      console.warn('notifyTenantRenewal failed', e);
    }
    const cid = tenant.contractId;
    toast.success('續約完成，目前租期將維持到期滿後自動接續，即將前往簽署新合約');
    showRenewModal.value = false;
    renewingTenant.value = null;
    closeDrawer();
    router.push({ name: 'Contract', query: { renew: cid } });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '續約失敗，請稍後再試');
  } finally {
    isRenewing.value = false;
  }
};

// 到期惰性接續：目前租期已走完且有排程的下一期 → 升為正式租期（冪等，升級後清除 pending）
const maybePromotePendingRenewal = async (tenantData: Tenant) => {
  const pr = tenantData.pendingRenewal;
  if (!pr?.startDate || !tenantData.contractId) return;
  // 必須「目前租期已走完」且「已到新期起租日」才接續，確保舊租約走完整期
  if (tenantData.leaseEnd && todayStr() <= tenantData.leaseEnd) return;
  if (todayStr() < pr.startDate) return;
  try {
    const result = await promotePendingRenewal(tenantData.contractId);
    if (result.promoted) {
      tenantData.leaseStart = result.startDate!;
      tenantData.leaseEnd = result.endDate!;
      tenantData.rent = result.rent!;
      tenantData.pendingRenewal = null;
    }
  } catch (e) {
    console.warn('promote pendingRenewal failed', e);
  }
};

// 房東標記不續約 / 取消標記
const setLandlordRenewalDecision = async (tenant: Tenant | null, decision: 'not_renewing' | null) => {
  if (!tenant?.contractId) { toast.warning('此租客尚未建立租約'); return; }
  try {
    await updateDoc(doc(db, 'contracts', tenant.contractId), {
      landlordRenewalDecision: decision ?? deleteField(),
      updatedAt: serverTimestamp(),
    });
    tenant.landlordRenewalDecision = decision;
    if (drawerTenant.value && drawerTenant.value.id === tenant.id) {
      drawerTenant.value.landlordRenewalDecision = decision;
    }
    toast.success(decision === 'not_renewing' ? '已標記不續約，租約到期後可進行退租' : '已取消不續約標記');
  } catch (e) {
    toast.error('操作失敗，請稍後再試');
  }
};

const fetchDrawerBills = async () => {
  if (!drawerTenant.value) return;
  drawerBillsLoading.value = true;
  drawerBills.value = [];
  try {
    const tid = drawerTenant.value.id;
    const uid = authStore.effectiveUid;
    // 必須帶 landlordId 條件，否則 Firestore 安全規則 list 評估會失敗
    const snap = await getDocs(query(
      collection(db, 'bills'),
      where('landlordId', '==', uid),
      where('relatedTenantDocId', '==', tid),
      where('type', '==', 'income'),
      orderBy('date', 'desc'),
      limit(20)
    ));
    drawerBills.value = snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        date: data.date,
        monthStr: data.date ? data.date.slice(0, 7).replace('-', '年 ') + '月' : '—',
        category: data.category || '—',
        amount: Number(data.amount) || 0,
        paidAmount: Number(data.paidAmount) || 0,
        status: data.status || 'pending',
        dueDate: data.dueDate || '',
        paidAt: data.paidAt || '',
        paymentDate: data.paymentDate || ''
      } as DrawerBill;
    });
  } catch (e) {
    console.warn('Drawer bills fetch error:', e);
  } finally {
    drawerBillsLoading.value = false;
  }
};

const markDrawerBillPaid = async (bill: DrawerBill) => {
  markingBillId.value = bill.id;
  try {
    const today = new Date().toISOString().split('T')[0]!;
    // 繳過一部分的只收剩下的，收款紀錄才對得起來
    const remaining = bill.amount - collectedOf(bill);
    await updateDoc(doc(db, 'bills', bill.id), {
      ...paymentUpdate({ ...bill, type: 'income' }, remaining, today, today),
      paymentDate: today,
      payments: arrayUnion(paymentEntry(remaining, today, 'manual')),
      updatedAt: serverTimestamp()
    });
    bill.status = 'completed';
    bill.paidAt = today;
    bill.paidAmount = bill.amount;
    toast.success('已標記收款完成');
    refreshBillStatuses();
  } catch {
    toast.error('更新失敗，請稍後再試');
  } finally {
    markingBillId.value = null;
  }
};

// --- Dropdown ---
const activeMenuId = ref<string | null>(null);
const toggleMenu = (id: string) => {
  activeMenuId.value = activeMenuId.value === id ? null : id;
};
const closeDropdown = () => { activeMenuId.value = null; };

// --- Deposit Logic (used in drawer deposits tab) ---
const depositItems = ref<DepositItem[]>([]);
const isMarkingPaid = ref(false);
const FIRST_RENT_LABEL = '首月租金';

const loadDepositItems = async (tenant: Tenant) => {
  depositItems.value = [];
  if (tenant.contractId) {
    const snap = await getDoc(doc(db, 'contracts', tenant.contractId));
    if (snap.exists()) depositItems.value = (snap.data().deposits as DepositItem[]) || [];
  } else {
    depositItems.value = tenant.deposits || [];
  }
};

const markDepositPaid = async (idx: number) => {
  if (!drawerTenant.value?.contractId) return;
  isMarkingPaid.value = true;
  try {
    const tenant = drawerTenant.value;
    const item = depositItems.value[idx]!;
    const todayDate = new Date().toISOString().split('T')[0]!;
    const nowLabel = new Date().toLocaleDateString('zh-TW');
    depositItems.value[idx] = { ...item, status: 'paid', paidAt: nowLabel };
    const isFirstRent = item.label === FIRST_RENT_LABEL;
    if (isFirstRent) {
      // 首月租金轉預收餘額：出帳時沖抵按日計的首月租金，多的留給下一期；不另記收入，避免重複
      const batch = writeBatch(db);
      batch.update(doc(db, 'contracts', tenant.contractId!), { deposits: depositItems.value });
      batch.update(doc(db, 'tenants', tenant.id), {
        credit: increment(item.amount),
        creditLog: arrayUnion(paymentEntry(item.amount, todayDate, 'manual', '首月租金轉預收')),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'contracts', tenant.contractId!), { deposits: depositItems.value });
      await addDoc(collection(db, 'bills'), {
        landlordId: authStore.effectiveUid,
        tenantId: tenant.uid || null,
        relatedTenantDocId: tenant.id,
        relatedContractId: tenant.contractId,
        date: todayDate,
        type: 'income',
        category: '入住款項',
        target: `${tenant.room} ${tenant.name}`,
        description: item.label,
        amount: item.amount,
        status: 'completed',
        dueDate: todayDate,
        history: [],
        createdAt: serverTimestamp(),
      });
    }
    // 立即更新列表中的 deposits，不等 onSnapshot 重新載入 contracts
    const newDeposits = [...depositItems.value];
    const listIdx = tenants.value.findIndex(t => t.id === tenant.id);
    if (listIdx !== -1) {
      tenants.value[listIdx] = { ...tenants.value[listIdx]!, deposits: newDeposits };
    }
    if (drawerTenant.value?.id === tenant.id) {
      drawerTenant.value = { ...drawerTenant.value, deposits: newDeposits };
    }
    toast.success(isFirstRent
      ? `已收首月租金 NT$ ${item.amount.toLocaleString()}，轉入預收餘額，出帳時自動沖抵`
      : `已標記「${item.label}」收款完成`);
  } catch {
    toast.error('更新失敗，請稍後再試');
  } finally {
    isMarkingPaid.value = false;
  }
};

// --- Phase C: 打包下載 & 清除電表 ---
const isDownloading = ref(false);
const showClearMeterModal = ref(false);
const isClearingMeter = ref(false);
const pendingClearTenant = ref<Tenant | null>(null);

const apiBase = import.meta.env.VITE_API_BASE;

/** 呼叫 generatePdf Cloud Function 並觸發瀏覽器下載 */
const callGeneratePdf = async (payload: Record<string, any>, filename: string) => {
  const token = await auth.currentUser?.getIdToken();
  if (!token || !apiBase) throw new Error('無法取得 token 或 API base');
  const res = await fetch(`${apiBase}/generatePdf`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`PDF 產生失敗 (${res.status}): ${text}`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

// 蒐集退租結清單資料（合約/收據共用的本地組裝資料來源；伺服端 fallback 也共用）
const buildMoveOutSummaryData = async (tenant: Tenant) => {
  const summary: any = tenant.moveOutSummary || {};
  const reasonLabel: Record<string, string> = { expired: '到期退租', early: '提前退租', other: '其他' };
  // moveOutRecords 為完整結算來源；讀取失敗（規則未載入/索引）時退回 moveOutSummary，結清單仍可印
  let m: any = null;
  try {
    const snap = await getDocs(query(
      collection(db, 'moveOutRecords'),
      where('tenantDocId', '==', tenant.id),
      orderBy('createdAt', 'desc'),
      limit(1),
    ));
    if (!snap.empty) m = snap.docs[0]!.data();
  } catch (e) {
    console.warn('讀取 moveOutRecords 失敗，改用 moveOutSummary：', e);
  }
  const fmtAmt = (v: any) => (v != null && v !== '') ? `NT$ ${Number(v).toLocaleString()}` : '—';
  const refundRaw = Number(m?.depositRefund ?? summary.depositRefund ?? 0) || 0;
  const deductionsHtml = (Array.isArray(m?.deductions) && m.deductions.length > 0)
    ? m.deductions.map((d: any) =>
        `<tr><td class="k neg">扣款：${d.label}</td><td class="v neg">－ ${fmtAmt(d.amount)}</td></tr>`,
      ).join('')
    : '';
  const today = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    tenantName: tenant.name,
    phone: tenant.phone || '',
    room: summary.room || tenant.room || '',
    leaseStart: summary.leaseStart || '',
    leaseEnd: summary.leaseEnd || '',
    moveOutDate: summary.moveOutDate || '',
    moveOutReason: reasonLabel[summary.moveOutReason] || summary.moveOutReason || '',
    depositPaid: fmtAmt(m?.depositPaid ?? summary.depositPaid),
    electricitySettlement: fmtAmt(m?.electricitySettlement),
    waterSettlement: fmtAmt(m?.waterSettlement),
    deductionsHtml,
    depositRefund: fmtAmt(m?.depositRefund ?? summary.depositRefund),
    refundWords: refundRaw > 0 ? amountToChineseCapital(refundRaw) : '',
    notes: m?.notes || '',
    today,
    settlementNo: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`,
  };
};

const isPrintingSettlement = ref(false);
// 單張退租結清單：本地組裝列印另存 PDF；失敗退回伺服端 generatePdf
const printMoveOutSummary = async (tenant: Tenant) => {
  isPrintingSettlement.value = true;
  try {
    const data = await buildMoveOutSummaryData(tenant);
    try {
      await printHtmlPdf(moveoutSummaryTemplate, data, `退租結清單_${tenant.name}`);
      toast.success('已開啟列印視窗，請選「另存為 PDF」');
    } catch (e) {
      console.warn('本地結清單組裝失敗，改用伺服端 generatePdf:', e);
      await callGeneratePdf({ templateType: 'MoveOutSummary', ...data }, `${tenant.name}_退租結清單.pdf`);
      toast.success('退租結清單 PDF 已下載');
    }
  } catch (e) {
    console.error('printMoveOutSummary error:', e);
    toast.error('產生退租結清單失敗，請稍後再試');
  } finally {
    isPrintingSettlement.value = false;
  }
};

const downloadTenantArchive = async (tenant: Tenant) => {
  isDownloading.value = true;
  try {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const summary = tenant.moveOutSummary || {};
    const room: string = summary.room || tenant.room || '';
    const leaseStartMonth: string = (summary.leaseStart || tenant.leaseStart || '').slice(0, 7);
    const moveOutMonth: string = (summary.moveOutDate || new Date().toISOString().slice(0, 10)).slice(0, 7);
    const moveOutDateStr = (summary.moveOutDate || new Date().toISOString().slice(0, 10)).replace(/-/g, '');

    // ── Sheet 1: 基本資料 ──
    const ws1 = XLSX.utils.aoa_to_sheet([
      ['項目', '內容'],
      ['姓名', tenant.name],
      ['電話', tenant.phone || ''],
      ['電子郵件', tenant.email || ''],
      ['緊急聯絡人', (tenant as any).emergencyContact || ''],
      ['備註', (tenant as any).note || ''],
    ]);
    XLSX.utils.book_append_sheet(wb, ws1, '基本資料');

    // ── Sheet 2: 退租摘要（從 moveOutRecords 抓完整版）──
    const moveOutSnap = await getDocs(query(
      collection(db, 'moveOutRecords'),
      where('tenantDocId', '==', tenant.id),
      orderBy('createdAt', 'desc'),
      limit(1),
    ));
    const reasonLabel: Record<string, string> = { expired: '到期退租', early: '提前退租', other: '其他' };
    const summaryRows: any[][] = [['項目', '內容']];
    summaryRows.push(['承租房間', summary.room || '']);
    summaryRows.push(['起租日', summary.leaseStart || '']);
    summaryRows.push(['合約到期日', summary.leaseEnd || '']);
    summaryRows.push(['實際退租日', summary.moveOutDate || '']);
    summaryRows.push(['退租原因', reasonLabel[summary.moveOutReason] || summary.moveOutReason || '']);
    let moveOutData: any = null;
    if (!moveOutSnap.empty) {
      moveOutData = moveOutSnap.docs[0]!.data();
      summaryRows.push(['押金合計', moveOutData.depositPaid ?? '']);
      summaryRows.push(['電費結清', moveOutData.electricitySettlement ?? '']);
      summaryRows.push(['水費結清', moveOutData.waterSettlement ?? '']);
      if (Array.isArray(moveOutData.deductions) && moveOutData.deductions.length > 0) {
        moveOutData.deductions.forEach((d: any) => summaryRows.push([`扣款：${d.label}`, d.amount]));
      }
      summaryRows.push(['退還押金', moveOutData.depositRefund ?? '']);
      summaryRows.push(['備註', moveOutData.notes || '']);
    } else {
      summaryRows.push(['退還押金', summary.depositRefund ?? '']);
    }
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summaryRows), '退租摘要');

    // ── Sheet 3: 帳單紀錄 ──
    const billsSnap = await getDocs(query(
      collection(db, 'bills'),
      where('landlordId', '==', authStore.effectiveUid),
      where('relatedTenantDocId', '==', tenant.id),
      orderBy('date', 'asc'),
    ));
    const billRows = billsSnap.docs.map(d => {
      const b = d.data();
      const statusMap: any = { completed: '已收款', pending: '待收款', overdue: '已逾期' };
      return [b.date || '', b.category || '', b.description || '', b.amount || 0, statusMap[b.status] || b.status || ''];
    });
    XLSX.utils.book_append_sheet(wb,
      XLSX.utils.aoa_to_sheet([['日期', '類別', '說明', '金額', '狀態'], ...billRows]),
      '帳單紀錄');

    // ── Sheet 4: 電表歷史 ──
    if (room && leaseStartMonth) {
      const meterSnap = await getDocs(query(
        collection(db, 'meter_readings'),
        where('landlordId', '==', authStore.effectiveUid),
        where('roomName', '==', room),
        where('yearMonth', '>=', leaseStartMonth),
        where('yearMonth', '<=', moveOutMonth),
        orderBy('yearMonth', 'asc'),
      ));
      const meterRows = meterSnap.docs.map(d => {
        const m = d.data();
        const modeLabel: any = { fixed: '固定費率', tiered: '累進費率', bill_share: '帳單分攤' };
        return [m.yearMonth || '', m.lastReading ?? '', m.currentReading ?? '', m.usage ?? '', m.cost ?? '', modeLabel[m.mode] || m.mode || ''];
      });
      XLSX.utils.book_append_sheet(wb,
        XLSX.utils.aoa_to_sheet([['計費年月', '上期度數', '本期度數', '用電度數', '電費', '計費模式'], ...meterRows]),
        '電表歷史');
    }

    // ── 下載 Excel ──
    XLSX.writeFile(wb, `${tenant.name}_退租紀錄_${moveOutDateStr}.xlsx`);
    toast.success('Excel 備份已下載，正在產生 PDF…');

    // ── 退租結清單 PDF ──
    const today = new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: '2-digit', day: '2-digit' });
    const fmtAmt = (v: any) => (v != null && v !== '') ? `NT$ ${Number(v).toLocaleString()}` : '—';
    const deductionsHtml = (Array.isArray(moveOutData?.deductions) && moveOutData.deductions.length > 0)
      ? moveOutData.deductions.map((d: any) =>
          `<tr><td class="label deduct" style="padding:9px 12px;border-bottom:1px solid #e8edf5;color:#c0392b;">扣款：${d.label}</td><td class="amount deduct" style="text-align:right;padding:9px 12px;border-bottom:1px solid #e8edf5;font-weight:700;color:#c0392b;">－ ${fmtAmt(d.amount)}</td></tr>`
        ).join('')
      : '';

    await callGeneratePdf({
      templateType: 'MoveOutSummary',
      tenantName: tenant.name,
      phone: tenant.phone || '',
      room: summary.room || '',
      leaseStart: summary.leaseStart || '',
      leaseEnd: summary.leaseEnd || '',
      moveOutDate: summary.moveOutDate || '',
      moveOutReason: reasonLabel[summary.moveOutReason] || summary.moveOutReason || '',
      depositPaid: fmtAmt(moveOutData?.depositPaid ?? summary.depositPaid),
      electricitySettlement: fmtAmt(moveOutData?.electricitySettlement),
      waterSettlement: fmtAmt(moveOutData?.waterSettlement),
      deductionsHtml,
      depositRefund: fmtAmt(moveOutData?.depositRefund ?? summary.depositRefund),
      notes: moveOutData?.notes || '',
      today,
    }, `${tenant.name}_退租結清單_${moveOutDateStr}.pdf`);
    toast.success('退租結清單 PDF 已下載');

    // ── 合約 PDF（從 signed_contracts 撈原始表單資料重新產生）──
    try {
      const contractQ = query(
        collection(db, 'signed_contracts'),
        where('landlordUid', '==', authStore.effectiveUid),
        where('tenant', '==', tenant.name),
        orderBy('signedAt', 'desc'),
        limit(5),
      );
      const contractSnap = await getDocs(contractQ);
      // 遠端簽約尚未雙方簽完的合約不算數
      const contractDoc = contractSnap.docs.find(d => !isPendingSignature(d.data()));
      if (contractDoc) {
        const cd = contractDoc.data();
        await callGeneratePdf(buildContractPayload(cd), `${tenant.name}_租賃合約_${moveOutDateStr}.pdf`);
        toast.success('合約 PDF 已下載');
      }
    } catch (e) {
      console.warn('合約 PDF 下載失敗（非致命）:', e);
    }

    // 提示是否清除電表
    if (room && leaseStartMonth) {
      pendingClearTenant.value = tenant;
      showClearMeterModal.value = true;
    }
  } catch (e) {
    console.error('downloadTenantArchive error:', e);
    toast.error('下載失敗，請稍後再試');
  } finally {
    isDownloading.value = false;
  }
};

const clearMeterReadings = async () => {
  const tenant = pendingClearTenant.value;
  if (!tenant) return;
  isClearingMeter.value = true;
  try {
    const { writeBatch: wb } = await import('firebase/firestore');
    const summary = tenant.moveOutSummary || {};
    const room: string = summary.room || tenant.room || '';
    const leaseStartMonth: string = (summary.leaseStart || tenant.leaseStart || '').slice(0, 7);
    const moveOutMonth: string = (summary.moveOutDate || '').slice(0, 7);

    const meterSnap = await getDocs(query(
      collection(db, 'meter_readings'),
      where('landlordId', '==', authStore.effectiveUid),
      where('roomName', '==', room),
      where('yearMonth', '>=', leaseStartMonth),
      where('yearMonth', '<=', moveOutMonth),
    ));

    const BATCH_LIMIT = 400;
    let batch = wb(db);
    let count = 0;
    for (const d of meterSnap.docs) {
      batch.delete(d.ref);
      count++;
      if (count >= BATCH_LIMIT) { await batch.commit(); batch = wb(db); count = 0; }
    }
    if (count > 0) await batch.commit();

    toast.success(`已清除 ${meterSnap.size} 筆電表歷史（房間最終度數保留為下個租客基準）`);
    showClearMeterModal.value = false;
    pendingClearTenant.value = null;
  } catch (e) {
    console.error('clearMeterReadings error:', e);
    toast.error('清除失敗，請稍後再試');
  } finally {
    isClearingMeter.value = false;
  }
};

// --- Move-out Wizard ---
const showMoveOutWizard = ref(false);
const openMoveOutWizard = () => { showMoveOutWizard.value = true; };

const continueOnboarding = (t: Tenant) => { router.push({ name: 'OnboardingMode', params: { tenantId: t.id } }); };

// 待確認：核可線上填表 → 建立租客（onboarding step1，待補房源/簽約）；或忽略
const approveInvite = async (inv: any) => {
  const s = inv.submission || {};
  try {
    const docRef = await addDoc(collection(db, 'tenants'), {
      name: s.name || '', phone: s.phone || '', idNumber: s.idNumber || '',
      email: s.email || '', emergencyContact: s.emergencyContact || '',
      landlordId: authStore.effectiveUid, paymentStatus: 'normal',
      createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      onboarding: { status: 'in_progress', step: 1, skipped: [], draft: {}, updatedAt: serverTimestamp() },
    });
    await updateDoc(doc(db, 'onboarding_invites', inv.id), {
      status: 'confirmed', tenantDocId: docRef.id, confirmedAt: serverTimestamp(),
    });
    toast.success(`已建立租客「${s.name || ''}」，可從「繼續上線」補房源並簽約`);
  } catch (e) {
    console.error('核可建檔失敗:', e);
    toast.error('核可失敗，請稍後再試');
  }
};
const dismissInvite = async (inv: any) => {
  try {
    await updateDoc(doc(db, 'onboarding_invites', inv.id), { status: 'dismissed' });
  } catch (e) {
    console.error('忽略失敗:', e);
  }
};
const onMoveOutCompleted = () => {
  showMoveOutWizard.value = false;
  closeDrawer();
};

// --- Unbind Room ---
const isUnbinding = ref(false);
const unbindRoom = async (tenant: Tenant) => {
  if (!tenant.room) return;
  if (!confirm(`確定要解除「${tenant.name}」與房間「${tenant.room}」的綁定嗎？\n此操作將把房間狀態改回空房，並停用目前合約。`)) return;
  isUnbinding.value = true;
  try {
    // 清除租客文件的房間資訊
    await updateDoc(doc(db, 'tenants', tenant.id), {
      room: '',
      leaseStart: '',
      leaseEnd: '',
      leaseDuration: 0,
      rent: 0,
      updatedAt: serverTimestamp(),
    });

    // 將房間狀態改回空房
    const boundRoom = availableRooms.value.find(r => r.name === tenant.room);
    if (boundRoom) {
      await updateDoc(doc(db, 'rooms', boundRoom.id), {
        status: 'vacant',
        tenantName: '',
        leaseEnd: '',
      });
    }

    // 將合約標記為 inactive
    if (tenant.contractId) {
      await updateDoc(doc(db, 'contracts', tenant.contractId), {
        status: 'inactive',
        updatedAt: serverTimestamp(),
      });
    }

    toast.success('已解除房間綁定');
    drawerEditing.value = false;
    // drawerTenant 由 tenants 的 watch 依 id 同步回最新資料
    await fetchRooms();
  } catch (e) {
    console.error('unbindRoom error:', e);
    toast.error('解除綁定失敗，請稍後再試');
  } finally {
    isUnbinding.value = false;
  }
};

// 為既有租客補建登入帳號。精靈建檔與早期資料都沒有帳號，
// 而 saveTenant 只在「新增」時建立，編輯既有租客不會補。
// --- 帳號狀態（登入紀錄只有 Firebase Auth 有，必須經 CF 取回）---
// null = 尚未查回；查回後才分得出「沒帳號」與「帳號已被刪除」
const accountStatuses = ref<Record<string, AccountStatus> | null>(null);
const isLoadingAccounts = ref(false);

const loadAccountStatuses = async () => {
  if (!authStore.user) return;
  isLoadingAccounts.value = true;
  try {
    const fn = httpsCallable(functions, 'getTenantAccountStatus');
    const res: any = await fn({});
    accountStatuses.value = res.data?.statuses ?? {};
  } catch (e) {
    console.error('load account statuses error:', e);
    // 查不到就維持 loading 樣式，不要謊報成「未建立帳號」
  } finally {
    isLoadingAccounts.value = false;
  }
};

const accountSummary = computed(() => summarizeAccounts(
  tenants.value.filter(t => !t.isHistorical),
  accountStatuses.value,
));

const accountTooltip = (t: Tenant) => {
  const s = accountStateOf(t, accountStatuses.value);
  const parts = [s.label];
  if (s.lastSignInDate) parts.push(`最後登入 ${s.lastSignInDate}`);
  if (s.key === 'orphan') parts.push('租客資料仍指向已刪除的登入帳號，請重新建立');
  if (s.lineBound) parts.push('已綁定 LINE');
  return parts.join('\n');
};

const isCreatingAccount = ref(false);
const canCreateAccount = (t: Tenant | null) =>
  !!t && !t.uid && !!t.phone && !!t.idNumber;

const createAccountForTenant = async (tenant: Tenant) => {
  if (!tenant.phone || !tenant.idNumber) {
    toast.warning('需要手機號碼與證件號碼才能建立帳號，請先補齊租客資料');
    return;
  }
  isCreatingAccount.value = true;
  try {
    const createAccount = httpsCallable(functions, 'createTenantAccount');
    await createAccount({
      phone: tenant.phone,
      idNumber: tenant.idNumber,
      tenantDocId: tenant.id,
      name: tenant.name,
    });
    createdCredential.value = { phone: tenant.phone, idNumber: tenant.idNumber };
    await requestActivationLink(tenant.id);
    await loadAccountStatuses();
  } catch (e: any) {
    toast.error('建立登入帳號失敗：' + (e?.message || '請稍後重試'));
  } finally {
    isCreatingAccount.value = false;
  }
};

// --- Delete Tenant ---
const isDeleting = ref(false);
const deleteTenant = async (tenant: Tenant) => {
  if (tenant.room) {
    toast.warning('請先解除房間綁定，再刪除租客');
    return;
  }
  if (!confirm(`確定要刪除租客「${tenant.name}」的所有資料嗎？\n此操作無法復原。`)) return;
  isDeleting.value = true;
  try {
    await deleteDoc(doc(db, 'tenants', tenant.id));
    toast.success('已刪除租客資料');
    closeDrawer();
  } catch (e) {
    console.error('deleteTenant error:', e);
    toast.error('刪除失敗，請稍後再試');
  } finally {
    isDeleting.value = false;
  }
};

const getDepositLabel = (tenant: Tenant): string => {
  const deps = tenant.deposits || [];
  const paid = deps.filter(d => d.status === 'paid').length;
  if (paid === deps.length && deps.length > 0) return '全部已收';
  if (paid === 0) return '待收款';
  return `${paid}/${deps.length} 已收`;
};

const getDepositBadgeClass = (tenant: Tenant): string => {
  const deps = tenant.deposits || [];
  const paid = deps.filter(d => d.status === 'paid').length;
  if (paid === deps.length && deps.length > 0) return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300';
  if (paid === 0) return 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300';
  return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
};
</script>

<style scoped>
.drawer-slide-enter-active,
.drawer-slide-leave-active {
  transition: opacity 0.2s ease;
}
.drawer-slide-enter-active .drawer-panel,
.drawer-slide-leave-active .drawer-panel {
  transition: transform 0.25s cubic-bezier(0.32, 0.72, 0, 1);
}
.drawer-slide-enter-from,
.drawer-slide-leave-to {
  opacity: 0;
}
.drawer-slide-enter-from .drawer-panel,
.drawer-slide-leave-to .drawer-panel {
  transform: translateX(100%);
}
</style>
