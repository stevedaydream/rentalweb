import test from 'node:test'
import assert from 'node:assert/strict'
import { buildPlan, tenantRoom, paidThroughCoverage } from './planner.mjs'
import { shouldGenerateBill, shouldGenerateRent, publicMeterShare, rentCoverage, rentPeriodDates, proratedRent } from './rules.mjs'
import { agreedMoveOutDeduction, matchesAgreedMoveOutDeduction, moveOutRefund } from './moveout.mjs'

const renewalFixture = () => {
  const input = fixture()
  input.month = '2026-10'
  input.readings = []
  Object.assign(input.tenants[0], { landlordId: 'owner', contractId: 'contract-a', room: '502',
    leaseStart: '2025-10-24', leaseEnd: '2026-10-23', rent: 5500, credit: 0 })
  input.contracts = [{ id: 'contract-a', landlordId: 'owner', tenantDocId: 'lease-a', roomId: 'room-a',
    status: 'active', startDate: '2025-10-24', endDate: '2026-10-23', rent: 5500,
    pendingRenewal: { startDate: '2026-10-24', endDate: '2027-10-23', rent: 5500 } }]
  return input
}

test('502 同租金無縫續約在接續前後皆收完整月租，已有帳單不重複收費', () => {
  const input = renewalFixture()
  const before = buildPlan(input).plans[0].bills[0]
  assert.equal(before.amount, 5500)
  assert.equal(before.prorated, undefined)
  Object.assign(input.tenants[0], { leaseStart: '2026-10-24', leaseEnd: '2027-10-23' })
  Object.assign(input.contracts[0], { startDate: '2026-10-24', endDate: '2027-10-23',
    rentContinuityStart: '2025-10-24', pendingRenewal: undefined })
  const after = buildPlan(input).plans[0].bills[0]
  assert.equal(after.amount, 5500)
  assert.equal(after.prorated, undefined)
  assert.equal(after.id, before.id)
  input.bills = [before]
  assert.equal(buildPlan(input).plans.length, 0)
})

test('502 續約後，跨越續約日的抄表電費開給同一租客', () => {
  const input = renewalFixture()
  input.month = '2026-11'
  Object.assign(input.tenants[0], { leaseStart: '2026-10-24', leaseEnd: '2027-10-23' })
  Object.assign(input.contracts[0], { startDate: '2026-10-24', endDate: '2027-10-23',
    rentContinuityStart: '2025-10-24', previousEndDate: '2026-10-23', pendingRenewal: undefined })
  input.readings = [{ id: 'reading-502', roomId: 'room-a', roomName: '502', periodStart: '2026-10-10',
    periodEnd: '2026-11-12', usage: 120, cost: 600 }]
  const bill = buildPlan(input).plans[0].bills.find(b => b.category === '電費')
  assert.equal(bill.amount, 600)
  assert.equal(bill.leaseStart, '2026-10-24')
  // 漲租續約沒有租金接續起日，仍以 occupancyStart 認定持續入住
  input.contracts[0].rentContinuityStart = undefined
  assert.equal(buildPlan(input).plans.some(p => p.bills.some(b => b.category === '電費')), false)
  input.contracts[0].occupancyStart = '2025-10-24'
  assert.equal(buildPlan(input).plans[0].bills.some(b => b.category === '電費'), true)
})

test('調租續約落在本期中間，舊新租金按日拆段合併成一張', () => {
  const input = renewalFixture()
  input.contracts[0].pendingRenewal.rent = 6000
  // 續約生效前出帳
  const before = buildPlan(input).plans[0].bills[0]
  assert.equal(before.amount, 5877) // 5500÷31×12 ＋ 6000÷31×8 ＋ 6000÷30×11
  assert.match(before.description, /2026-10-12～2026-10-23 以 5500 計＋2026-10-24～2026-11-11 以 6000 計/)
  assert.deepEqual(before.prorated.rentChange, { boundary: '2026-10-24', oldRent: 5500, newRent: 6000 })
  // 續約生效後：同一期不重複開，下期收新租金整月
  Object.assign(input.tenants[0], { leaseStart: '2026-10-24', leaseEnd: '2027-10-23', rent: 6000 })
  Object.assign(input.contracts[0], { startDate: '2026-10-24', endDate: '2027-10-23', rent: 6000,
    previousEndDate: '2026-10-23', previousRent: 5500, pendingRenewal: undefined })
  input.bills = [before]
  assert.equal(buildPlan(input).plans.length, 0)
  input.month = '2026-11'
  assert.equal(buildPlan(input).plans[0].bills[0].amount, 6000)
  // 生效後才出該期：同樣拆段合併
  input.month = '2026-10'
  input.bills = []
  assert.equal(buildPlan(input).plans[0].bills[0].amount, 5877)
  // 舊資料缺少續約前租金：只收新租金段並提醒人工補開
  delete input.contracts[0].previousRent
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills[0].amount, 3748)
  assert.match(plan.warnings.join(), /未記錄續約前租金.*2026-10-12～2026-10-23 請人工補開/)
})

test('已排定無縫續約時，抄表迄日超過現約到期日仍開電費', () => {
  const input = renewalFixture()
  input.readings = [{ id: 'reading-cross', roomId: 'room-a', roomName: '502', periodStart: '2026-09-15',
    periodEnd: '2026-10-31', usage: 100, cost: 500 }]
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.some(b => b.category === '電費'), true)
  input.contracts[0].pendingRenewal.startDate = '2026-11-01'
  assert.equal(buildPlan(input).plans.some(p => p.bills.some(b => b.category === '電費')), false)
})

test('租期間斷、關聯錯誤或無效待續約不延伸舊約計費', () => {
  const cases = [
    c => { c.pendingRenewal.startDate = '2026-10-25' },
    c => { c.pendingRenewal.endDate = '2027-02-30' },
    c => { c.tenantDocId = 'another-tenant' },
    c => { c.landlordId = 'another-owner' },
    c => { c.roomId = 'another-room' },
    c => { c.status = 'cancelled' },
    c => { c.startDate = '2025-10-25' },
  ]
  for (const change of cases) {
    const input = renewalFixture()
    change(input.contracts[0])
    const bill = buildPlan(input).plans[0].bills[0]
    assert.equal(bill.amount, 2129)
    assert.equal(bill.prorated.to, '2026-10-23')
  }
})

test('沒有連續租期證據的新約仍按日計租，無效連續起日不採用', () => {
  for (const rentContinuityStart of [undefined, '2025-02-30', '2026-11-01']) {
    const input = renewalFixture()
    Object.assign(input.tenants[0], { leaseStart: '2026-10-24', leaseEnd: '2027-10-23' })
    Object.assign(input.contracts[0], { startDate: '2026-10-24', endDate: '2027-10-23',
      pendingRenewal: undefined, rentContinuityStart })
    const bill = buildPlan(input).plans[0].bills[0]
    assert.equal(bill.amount, 3436)
    assert.equal(bill.prorated.from, '2026-10-24')
    assert.equal(bill.prorated.to, '2026-11-11')
  }
})

test('無縫續約不改變非月繳的跨租期限制', () => {
  const input = renewalFixture()
  input.tenants[0].paymentFrequency = 'quarterly'
  assert.equal(buildPlan(input).plans.length, 0)
  assert.match(buildPlan(input).warnings.join(), /超出租約終月/)
})

export const fixture = () => ({
  landlordId: 'owner', month: '2026-09', settings: { paymentDay: 12 },
  tenants: [{ id: 'lease-a', name: '甲', roomId: 'room-a', room: '101', uid: 'user-a',
    leaseStart: '2026-01-01', leaseEnd: '2026-12-31', rent: 7000, credit: 7500 }],
  rooms: [{ id: 'room-a', name: '101', subGroupId: 'floor-a' }],
  groups: [{ id: 'group-a', subGroups: [{ id: 'floor-a' }] }], publicMeters: [], bills: [],
  readings: [{ id: 'reading-a', roomId: 'room-a', roomName: '101', periodStart: '2026-08-01',
    periodEnd: '2026-09-01', usage: 200, cost: 1000 }],
})

test('協議提前退租按跨月週期計租，退租日計入，後續停開租金', () => {
  const input = fixture()
  input.readings = []
  const tenant = input.tenants[0]
  tenant.contractId = 'lease-a'
  tenant.earlyMoveOut = { date: '2026-10-04', contractId: 'lease-a', leaseStart: tenant.leaseStart, leaseEnd: tenant.leaseEnd }
  const last = buildPlan(input).plans[0].bills[0]
  assert.equal(last.prorated.from, '2026-09-12')
  assert.equal(last.prorated.to, '2026-10-04')
  assert.equal(last.amount, Math.round(7000 * (19 / 30 + 4 / 31)))
  assert.equal(tenant.leaseEnd, '2026-12-31')
  input.bills = [{ ...last, amount: 7000, prorated: undefined, status: 'completed' }]
  const existing = buildPlan(input)
  assert.deepEqual(existing.plans, [])
  assert.match(existing.warnings.join(), /既有租金帳單或已繳紀錄可能與應收期間不同/)
  input.month = '2026-10'
  assert.deepEqual(buildPlan(input).plans, [])
  tenant.contractId = 'another-lease'
  assert.equal(buildPlan(input).plans[0].bills[0].amount, 7000)
})

test('提前退租時非月繳的末期不足整期會提醒手動結算', () => {
  const input = fixture()
  input.month = '2026-10'
  input.readings = []
  const tenant = input.tenants[0]
  tenant.contractId = 'lease-a'
  tenant.paymentFrequency = 'quarterly'
  tenant.earlyMoveOut = { date: '2026-12-20', contractId: 'lease-a', leaseStart: tenant.leaseStart, leaseEnd: tenant.leaseEnd }
  const plan = buildPlan(input)
  assert.deepEqual(plan.plans, [])
  assert.match(plan.warnings.join(), /超過協議退租日 2026-12-20/)
})

test('協議退租按各月日數扣原約定押金，財損與水電分開計入退款', () => {
  const lease = { contractId: 'a', leaseStart: '2025-02-11', leaseEnd: '2026-02-10', rent: 12000,
    earlyMoveOut: { contractId: 'a', leaseStart: '2025-02-11', leaseEnd: '2026-02-10', date: '2026-01-24' } }
  const deposits = [
    { label: '押金（第 1 個月）', amount: 9000, status: 'paid' },
    { label: '押金（第 2 個月）', amount: 9000, status: 'paid' },
    { label: '首月租金', amount: 9000, status: 'paid' },
  ]
  const actual = agreedMoveOutDeduction(lease, '2026-01-25', deposits, 2)
  assert.equal(actual.from, '2026-01-26')
  assert.equal(actual.days, 16)
  assert.equal(actual.monthlyDeposit, 9000)
  assert.equal(actual.amount, Math.round(9000 * (6 / 31 + 10 / 28)))
  assert.equal(moveOutRefund(18000, 0, 500, 100, [actual, { amount: 300 }]), 12144)
  assert.equal(agreedMoveOutDeduction(lease, '2025-12-01', deposits, 2).amount, 9000)
  assert.equal(agreedMoveOutDeduction(lease, '2026-02-10', deposits, 2), null)
  assert.equal(agreedMoveOutDeduction(lease, '2026-01-25', [{ label: '押金', amount: 600, status: 'paid' },
    { label: '押金（第 1 個月）', amount: 9000, status: 'unpaid' }], 2).amount, 600)
  assert.equal(matchesAgreedMoveOutDeduction([actual], actual), true)
  assert.equal(matchesAgreedMoveOutDeduction([actual, actual], actual), false)
})

test('已接續調租且同一期提前退租時保留舊租金段，只縮短新租金段', () => {
  const input = renewalFixture()
  Object.assign(input.tenants[0], { leaseStart: '2026-10-24', leaseEnd: '2027-10-23', rent: 6000,
    earlyMoveOut: { date: '2026-10-26', contractId: 'contract-a', leaseStart: '2026-10-24', leaseEnd: '2027-10-23' } })
  Object.assign(input.contracts[0], { startDate: '2026-10-24', endDate: '2027-10-23', rent: 6000,
    previousEndDate: '2026-10-23', previousRent: 5500, pendingRenewal: undefined })
  const bill = buildPlan(input).plans[0].bills[0]
  assert.equal(bill.prorated.to, '2026-10-26')
  assert.equal(bill.amount, Math.round((5500 * 12 + 6000 * 3) / 31))
})

test('rent and electricity use a single credit balance in priority order', () => {
  const plan = buildPlan(fixture()).plans[0]
  assert.equal(plan.creditUsed, 7500)
  assert.deepEqual(plan.bills.map(b => b.creditApplied), [7000, 500])
  assert.equal(plan.bills[1].groupId, 'group-a')
})
test('future lease never bills monthly, quarterly, semiannual or yearly', () => {
  for (const paymentFrequency of ['monthly', 'quarterly', 'semiannual', 'yearly']) {
    assert.equal(shouldGenerateBill({ leaseStart: '2026-12-01', paymentFrequency }, '2025-12'), false)
    assert.equal(shouldGenerateRent({ leaseStart: '2026-12-01', paymentFrequency }, '2025-12', [{ date: '2025-01-01' }]), false)
  }
})
test('backdated quarterly bill cannot overlap a future monthly bill', () => {
  const input = fixture()
  input.tenants[0].paymentFrequency = 'quarterly'
  input.bills = [{ id: 'oct', relatedTenantDocId: 'lease-a', type: 'income', category: '租金收入', date: '2026-10-01' }]
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.some(b => b.category === '租金收入'), false)
  assert.match(plan.skipped.join(), /重疊/)
})
test('cross-lease cycle is blocked; monthly lease ending mid-period is prorated by day', () => {
  const input = fixture()
  input.tenants[0].leaseEnd = '2026-09-15'
  let plan = buildPlan(input)
  // 繳費日 12 號：本期 09/12～10/11，租到 09/15 共 4 日，7000÷30×4
  const rent = plan.plans[0].bills[0]
  assert.equal(rent.amount, 933)
  assert.match(rent.description, /按日計 2026-09-12～2026-09-15 共 4 日/)
  assert.match(plan.warnings.join(), /按日計/)
  input.tenants[0].paymentFrequency = 'quarterly'
  plan = buildPlan(input)
  assert.match(plan.warnings.join(), /超出租約終月/)
  assert.equal(plan.plans[0].bills.some(b => b.category === '租金收入'), false)
})
test('room ID wins over a renamed room; duplicate legacy names cannot select a tenant', () => {
  const rooms = [{ id: 'a', name: '101' }, { id: 'b', name: '101' }]
  assert.equal(tenantRoom({ room: '101' }, rooms), null)
  assert.equal(tenantRoom({ roomId: 'b', room: 'old-name' }, rooms).id, 'b')
  assert.equal(tenantRoom({ roomId: 'deleted', room: '101' }, rooms), null)
})
test('a reading crossing a tenant change is held for manual resolution', () => {
  const input = fixture()
  input.tenants[0].leaseStart = '2026-08-15'
  input.tenants.push({ ...input.tenants[0], id: 'old', uid: 'old-user', isHistorical: true,
    leaseStart: '2026-01-01', leaseEnd: '2026-08-14' })
  const plan = buildPlan(input)
  assert.equal(plan.plans.flatMap(p => p.bills).some(b => b.category === '電費'), false)
  assert.match(plan.warnings.join(), /跨租客/)
})
test('an old room reading is billed to its historical lease, not the current occupant', () => {
  const input = fixture()
  input.tenants[0].leaseStart = '2026-09-02'
  input.tenants.push({ ...input.tenants[0], id: 'old', uid: 'old-user', isHistorical: true,
    leaseStart: '2026-01-01', leaseEnd: '2026-09-01' })
  const bill = buildPlan(input).plans.flatMap(p => p.bills).find(b => b.category === '電費')
  assert.equal(bill.relatedTenantDocId, 'old')
})
test('all non-overlapping public readings are billed; shares plus landlord amounts conserve cost', () => {
  const input = fixture()
  input.rooms.push({ id: 'vacant-1', name: '102', subGroupId: 'floor-a' }, { id: 'vacant-2', name: '103', subGroupId: 'floor-a' })
  input.publicMeters = [{ id: 'public-a', name: '公共表', subGroupId: 'floor-a', groupId: 'group-a' }]
  input.readings = [
    { id: 'p1', meterType: 'public', roomId: 'public-a', periodStart: '2026-08-31', periodEnd: '2026-09-15', usage: 20, cost: 101 },
    { id: 'p2', meterType: 'public', roomId: 'public-a', periodStart: '2026-09-15', periodEnd: '2026-09-30', usage: 20, cost: 100 },
  ]
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.filter(b => b.category === '公共電費').length, 2)
  for (const a of plan.allocations) assert.equal(a.share + a.vacantAmount + a.roundingRemainder, a.total)
  assert.equal(publicMeterShare(101, 3), 33)
})
test('move-out snapshots restore old occupancy and stop at the actual move-out date', () => {
  const input = fixture()
  input.tenants[0] = { ...input.tenants[0], isHistorical: true, room: '', roomId: '', leaseStart: '', leaseEnd: '',
    moveOutSummary: { room: '101', leaseStart: '2026-01-01', leaseEnd: '2026-12-31', moveOutDate: '2026-09-01' } }
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.length, 1)
  assert.equal(plan.plans[0].bills[0].category, '電費')
  input.readings[0].periodEnd = '2026-09-15'
  assert.equal(buildPlan(input).plans.length, 0)
})
test('overlapping readings are never double billed', () => {
  const input = fixture()
  input.readings.push({ ...input.readings[0], id: 'duplicate' })
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.length, 1)
  assert.match(plan.warnings.join(), /期間重疊/)
})
test('old usage IDs deduplicate without a date cutoff', () => {
  const input = fixture()
  input.bills = [{ id: 'ancient', date: '2024-01-01', relatedUsageId: 'reading-a' }]
  assert.equal(buildPlan(input).plans[0].bills.length, 1)
})
test('explicit tenant document identity takes precedence over a shared login', () => {
  const input = fixture()
  input.bills = [{ id: 'other', relatedTenantDocId: 'other-lease', tenantId: 'user-a',
    type: 'income', category: '租金收入', date: '2026-09-01' }]
  assert.equal(buildPlan(input).plans[0].bills[0].category, '租金收入')
})
test('invalid coverage cannot silently become a one-month legacy bill', () => {
  assert.equal(rentCoverage({ date: '2026-09-01', coverFrom: '2026-10', coverTo: '2026-09' }), null)
  assert.equal(shouldGenerateRent({}, '2026-09', [{ coverFrom: '2026-09' }]), false)
})
test('payment deadline clamps to February end and honors the target landlord profile', () => {
  const input = fixture()
  input.month = '2026-02'
  input.settings.paymentDay = 31
  assert.equal(buildPlan(input).plans[0].bills[0].dueDate, '2026-02-28')
})
test('preview hash changes when money or lease terms change', () => {
  const input = fixture()
  const original = buildPlan(input).plans[0].version
  input.tenants[0].credit = 0
  assert.notEqual(buildPlan(input).plans[0].version, original)
})
test('fixed water fee is billed with rent, per person, for the same coverage', () => {
  const input = fixture()
  input.tenants[0].credit = 0
  input.tenants[0].occupants = 2
  input.tenants[0].paymentFrequency = 'quarterly'
  input.tenants[0].leaseStart = '2026-03-01'
  input.rooms[0].propertyId = 'prop-a'
  input.properties = [{ id: 'prop-a', name: '甲棟', waterSettings: { mode: 'fixed', basis: 'person', fixedAmount: 100 } }]
  const bills = buildPlan(input).plans[0].bills
  const water = bills.find(b => b.category === '水費')
  assert.equal(water.amount, 600)
  assert.equal(water.coverFrom, '2026-09')
  assert.equal(water.coverTo, '2026-11')
  assert.equal(water.propertyId, 'prop-a')
  assert.deepEqual(bills.map(b => b.category), ['租金收入', '水費', '電費'])
})
test('credit is applied to water right after rent', () => {
  const input = fixture()
  input.tenants[0].credit = 7050
  input.rooms[0].propertyId = 'prop-a'
  input.properties = [{ id: 'prop-a', waterSettings: { mode: 'fixed', basis: 'room', fixedAmount: 100 } }]
  const plan = buildPlan(input).plans[0]
  assert.deepEqual(plan.bills.map(b => b.creditApplied), [7000, 50, 0])
})
test('no water bill when rent is not billed, when the room pays independently, or when landlord pays', () => {
  const input = fixture()
  input.rooms[0].propertyId = 'prop-a'
  input.properties = [{ id: 'prop-a', waterSettings: { mode: 'fixed', fixedAmount: 100 } }]
  input.bills = [{ id: 'sep', relatedTenantDocId: 'lease-a', type: 'income', category: '租金收入', date: '2026-09-01' }]
  assert.equal(buildPlan(input).plans.flatMap(p => p.bills).some(b => b.category === '水費'), false)
  input.bills = []
  input.rooms[0].waterMode = 'independent'
  assert.equal(buildPlan(input).plans[0].bills.some(b => b.category === '水費'), false)
  input.rooms[0].waterMode = ''
  input.properties[0].waterSettings = { mode: 'landlord' }
  assert.equal(buildPlan(input).plans[0].bills.some(b => b.category === '水費'), false)
})
test('unset water mode warns instead of guessing; legacy tenant-pays template counts as unset', () => {
  const input = fixture()
  input.templateFeeWater = 'tenant'
  const plan = buildPlan(input)
  assert.equal(plan.plans[0].bills.some(b => b.category === '水費'), false)
  assert.match(plan.warnings.join(), /尚未設定水費方式/)
  input.templateFeeWater = 'landlord'
  assert.doesNotMatch(buildPlan(input).warnings.join(), /水費/)
})
test('fixed water without an amount warns and a rerun does not duplicate the water bill', () => {
  const input = fixture()
  input.rooms[0].propertyId = 'prop-a'
  input.properties = [{ id: 'prop-a', name: '甲棟', waterSettings: { mode: 'fixed', fixedAmount: 0 } }]
  assert.match(buildPlan(input).warnings.join(), /未設定金額/)
  input.properties[0].waterSettings.fixedAmount = 100
  const water = buildPlan(input).plans[0].bills.find(b => b.category === '水費')
  input.bills = [{ id: water.id }]
  assert.equal(buildPlan(input).plans[0].bills.some(b => b.category === '水費'), false)
})
test('imported rentPaidThrough prevents re-billing covered months and continues afterwards', () => {
  const input = fixture()
  input.readings = []
  input.tenants[0].credit = 0
  input.tenants[0].rentPaidThrough = '2026-09'
  let plan = buildPlan(input)
  assert.equal(plan.plans.length, 0)
  assert.match(plan.skipped.join(), /重疊/)
  input.month = '2026-10'
  plan = buildPlan(input)
  assert.equal(plan.plans[0].bills[0].coverFrom, '2026-10')
})
test('quarterly tenant paid through mid-cycle resumes after the paid quarter', () => {
  const input = fixture()
  input.readings = []
  input.tenants[0].credit = 0
  input.tenants[0].paymentFrequency = 'quarterly'
  input.tenants[0].leaseStart = '2026-07-01'
  input.tenants[0].rentPaidThrough = '2026-09'
  input.month = '2026-09'
  assert.equal(buildPlan(input).plans.length, 0)
  input.month = '2026-10'
  const bill = buildPlan(input).plans[0].bills[0]
  assert.deepEqual([bill.coverFrom, bill.coverTo], ['2026-10', '2026-12'])
})
test('invalid rentPaidThrough is ignored', () => {
  assert.equal(paidThroughCoverage({ id: 'x', rentPaidThrough: '2026/9' }), null)
  assert.deepEqual(paidThroughCoverage({ id: 'x', leaseStart: '2026-12-01', rentPaidThrough: '2026-09' }).coverFrom, '2026-09')
})
test('rent period runs from payment day to the day before next payment day', () => {
  assert.deepEqual(rentPeriodDates('2026-10', 12), { from: '2026-10-12', to: '2026-11-11' })
  assert.deepEqual(rentPeriodDates('2026-02', 1), { from: '2026-02-01', to: '2026-02-28' })
  assert.deepEqual(rentPeriodDates('2026-01', 31), { from: '2026-01-31', to: '2026-02-27' })
})
test('prorated rent splits by calendar month and uses each month days', () => {
  const one = proratedRent(6200, '2026-10-12', '2026-10-23')
  assert.equal(one.days, 12)
  assert.equal(one.amount, 2400)
  const two = proratedRent(6000, '2026-10-12', '2026-11-05')
  assert.deepEqual(two.segments.map(g => [g.from, g.to, g.days, g.daysInMonth]),
    [['2026-10-12', '2026-10-31', 20, 31], ['2026-11-01', '2026-11-05', 5, 30]])
  assert.equal(two.amount, Math.round(6000 * 20 / 31 + 6000 * 5 / 30))
})
test('move-out inside the billing period prorates the last rent; full period stays whole', () => {
  const input = fixture()
  input.month = '2026-10'
  input.readings = []
  input.tenants[0].leaseEnd = '2026-10-23'
  const rent = buildPlan(input).plans[0].bills.find(b => b.category === '租金收入')
  assert.equal(rent.amount, Math.round(7000 * 12 / 31))
  assert.equal(rent.prorated.days, 12)
  input.tenants[0].leaseEnd = '2026-11-11'
  assert.equal(buildPlan(input).plans[0].bills.find(b => b.category === '租金收入').amount, 7000)
})
test('lease ending before the period starts bills no rent', () => {
  const input = fixture()
  input.month = '2026-10'
  input.readings = []
  input.tenants[0].leaseEnd = '2026-10-05'
  const plan = buildPlan(input)
  assert.equal(plan.plans.flatMap(p => p.bills).some(b => b.category === '租金收入'), false)
  assert.match(plan.skipped.join(), /早於本期計費起日/)
})
test('first month is prorated from lease start to the day before the next payment day', () => {
  const input = fixture()
  input.month = '2026-10'
  input.readings = []
  input.tenants[0] = { ...input.tenants[0], leaseStart: '2026-10-24', leaseEnd: '2027-10-23', credit: 0 }
  const plan = buildPlan(input)
  const rent = plan.plans[0].bills.find(b => b.category === '租金收入')
  assert.deepEqual(rent.prorated.segments.map(g => [g.from, g.to, g.days, g.daysInMonth]),
    [['2026-10-24', '2026-10-31', 8, 31], ['2026-11-01', '2026-11-11', 11, 30]])
  assert.equal(rent.amount, Math.round(7000 * 8 / 31 + 7000 * 11 / 30))
  assert.match(plan.warnings.join(), /2026-10-24 起租/)
  // 首月租金已轉預收：沖抵按日計的首月，多的留著
  input.tenants[0].credit = 7000
  const p2 = buildPlan(input).plans[0]
  assert.equal(p2.bills[0].creditApplied, rent.amount)
  assert.equal(p2.creditBefore - p2.creditUsed, 7000 - rent.amount)
})

test('作廢後補單保留原件並使用新的穩定識別碼，不會重複補單', () => {
  const input = fixture()
  const original = buildPlan(input).plans.flatMap(p => p.bills)
  input.bills = original.map(b => ({ ...b, status: 'cancelled', originalAmount: b.amount, amount: 0 }))
  const replacement = buildPlan(input).plans.flatMap(p => p.bills)
  assert.equal(replacement.length, original.length)
  assert.ok(replacement.every(b => !original.some(o => o.id === b.id)))
  assert.deepEqual(replacement.map(b => b.id), buildPlan(input).plans.flatMap(p => p.bills).map(b => b.id))
  input.bills.push(...replacement)
  assert.equal(buildPlan(input).plans.flatMap(p => p.bills).length, 0)
})
