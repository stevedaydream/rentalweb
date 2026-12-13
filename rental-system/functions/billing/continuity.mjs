import { agreedMoveOutDate, validDate } from './rules.mjs'

export function continuesMonthlyRent(contract, tenant) {
  const next = contract.pendingRenewal
  if ((tenant.paymentFrequency || 'monthly') !== 'monthly'
    || !validDate(contract.startDate) || !validDate(contract.endDate)
    || contract.startDate > contract.endDate || !next
    || !validDate(next.startDate) || !validDate(next.endDate) || next.endDate < next.startDate
    || typeof contract.rent !== 'number' || contract.rent <= 0
    || tenant.rent !== contract.rent || next.rent !== contract.rent) return false
  const tomorrow = new Date(`${contract.endDate}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  return next.startDate === tomorrow.toISOString().slice(0, 10)
}

export function continuityStart(contract) {
  return validDate(contract.rentContinuityStart) && contract.rentContinuityStart <= contract.startDate
    ? contract.rentContinuityStart : contract.startDate
}

const nextDay = date => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
const positiveRent = v => typeof v === 'number' && Number.isFinite(v) && v > 0

// 租客目前綁定、且起訖與租客資料一致的有效合約；任何關聯不一致都回 null
function linkedContract(tenant, contracts, landlordId) {
  const contract = contracts.find(c => c.id === tenant.contractId)
  if (!contract || contract.status !== 'active' || contract.landlordId !== landlordId
    || tenant.landlordId !== landlordId || contract.tenantDocId !== tenant.id
    || (contract.roomId && tenant.roomId && contract.roomId !== tenant.roomId)
    || contract.startDate !== tenant.leaseStart || contract.endDate !== tenant.leaseEnd
    || !validDate(contract.startDate) || !validDate(contract.endDate)
    || contract.startDate > contract.endDate) return null
  return contract
}

// 電費歸屬只看「人是否持續住在房內」，與租金是否調整無關：
// 起日回溯到續約前的原始入住日，迄日延伸到已排定且無縫接續的下一期。
export function occupancyLease(tenant, contracts, landlordId) {
  const contract = linkedContract(tenant, contracts, landlordId)
  if (!contract) return tenant
  const start = validDate(contract.occupancyStart) && contract.occupancyStart <= contract.startDate
    ? contract.occupancyStart : continuityStart(contract)
  const next = contract.pendingRenewal
  const end = next && validDate(next.startDate) && validDate(next.endDate) && next.endDate >= next.startDate
    && next.startDate === nextDay(contract.endDate) ? next.endDate : tenant.leaseEnd
  return { ...tenant, leaseStart: start, leaseEnd: end }
}

// 月繳的無縫「調租」續約：回傳換約日與前後租金，供當期按日拆段合併計租。
// 續約前（待續約）與續約後（已接續，靠 previousEndDate／previousRent）兩種時點都能辨識；
// 已接續但缺少 previousRent（舊資料）時回傳 missingPreviousRent，由出帳提醒人工處理。
export function rentChangeRenewal(tenant, contracts, landlordId) {
  if ((tenant.paymentFrequency || 'monthly') !== 'monthly') return null
  const contract = linkedContract(tenant, contracts, landlordId)
  if (!contract || !positiveRent(contract.rent) || tenant.rent !== contract.rent) return null
  const next = contract.pendingRenewal
  if (!agreedMoveOutDate(tenant) && next && validDate(next.startDate) && validDate(next.endDate) && next.endDate >= next.startDate
    && next.startDate === nextDay(contract.endDate) && positiveRent(next.rent) && next.rent !== contract.rent) {
    return { boundary: next.startDate, oldStart: contract.startDate, oldRent: contract.rent,
      newRent: next.rent, newEnd: next.endDate }
  }
  if (validDate(contract.previousEndDate) && nextDay(contract.previousEndDate) === contract.startDate
    && !validDate(contract.rentContinuityStart)) {
    if (!positiveRent(contract.previousRent)) return { boundary: contract.startDate, missingPreviousRent: true }
    if (contract.previousRent === contract.rent) return null
    return { boundary: contract.startDate, oldStart: '', oldRent: contract.previousRent,
      newRent: contract.rent, newEnd: contract.endDate }
  }
  return null
}

export function effectiveRentLease(tenant, contracts, landlordId) {
  if ((tenant.paymentFrequency || 'monthly') !== 'monthly') return tenant
  const contract = contracts.find(c => c.id === tenant.contractId)
  if (!contract || contract.status !== 'active' || contract.landlordId !== landlordId
    || tenant.landlordId !== landlordId || contract.tenantDocId !== tenant.id
    || (contract.roomId && tenant.roomId && contract.roomId !== tenant.roomId)
    || contract.startDate !== tenant.leaseStart || contract.endDate !== tenant.leaseEnd
    || contract.rent !== tenant.rent || !validDate(contract.startDate) || !validDate(contract.endDate)
    || contract.startDate > contract.endDate) return tenant
  return { ...tenant, leaseStart: continuityStart(contract),
    leaseEnd: continuesMonthlyRent(contract, tenant) ? contract.pendingRenewal.endDate : tenant.leaseEnd }
}
