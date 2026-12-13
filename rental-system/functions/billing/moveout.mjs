import { addMonths, agreedMoveOutDate, proratedRent, validEarlyMoveOutDate } from './rules.mjs'

const DAY_MS = 86400000
const depositAmount = item => Math.max(0, Number(item.amount) || 0)

export const paidMoveOutDeposits = deposits =>
  deposits.filter(item => item.label !== '首月租金' && item.status === 'paid')

export const moveOutDepositTotal = deposits =>
  paidMoveOutDeposits(deposits).reduce((total, item) => total + depositAmount(item), 0)

export function agreedMoveOutDeduction(lease, actualDate, deposits, depositMonths) {
  if (!agreedMoveOutDate(lease) || !validEarlyMoveOutDate(actualDate, lease)) return null

  const entries = deposits.filter(item => item.label !== '首月租金')
  const firstMonth = entries.find(item => /^押金[（(]第\s*1\s*個月[）)]$/.test(item.label))
  const monthlyDeposit = Math.round(firstMonth ? depositAmount(firstMonth)
    : entries.reduce((total, item) => total + depositAmount(item), 0)
      / (depositMonths > 0 ? depositMonths : entries.length || 1))
  const from = new Date(Date.parse(actualDate) + DAY_MS).toISOString().slice(0, 10)
  const to = lease.leaseEnd
  const days = (Date.parse(to) - Date.parse(actualDate)) / DAY_MS
  const prorated = addMonths(from.slice(0, 7), 1) < to.slice(0, 7)
    ? monthlyDeposit
    : proratedRent(monthlyDeposit, from, to).amount
  return {
    kind: 'agreedEarlyMoveOut',
    label: '協議提前退租扣款',
    from, to, days, monthlyDeposit,
    amount: Math.min(monthlyDeposit, prorated, moveOutDepositTotal(deposits)),
  }
}

export const moveOutRefund = (deposit, credit, electricity, water, deductions) =>
  Math.max(0, deposit + credit - electricity - water - deductions.reduce((total, item) => total + item.amount, 0))

export const matchesAgreedMoveOutDeduction = (deductions, expected) => {
  const rows = deductions.filter(item => item.kind === 'agreedEarlyMoveOut')
  return expected
    ? rows.length === 1 && Object.entries(expected).every(([key, value]) => rows[0][key] === value)
    : rows.length === 0
}
