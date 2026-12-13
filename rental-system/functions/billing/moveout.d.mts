import type { BillingTenant, EarlyMoveOut } from './rules.mjs'

interface Deposit {
  label: string
  amount: number
  status: string
}

interface AgreementDeduction {
  kind: 'agreedEarlyMoveOut'
  label: string
  from: string
  to: string
  days: number
  monthlyDeposit: number
  amount: number
}

export function paidMoveOutDeposits<T extends Deposit>(deposits: T[]): T[]
export function moveOutDepositTotal(deposits: Deposit[]): number
export function agreedMoveOutDeduction(
  lease: BillingTenant & { contractId?: string; earlyMoveOut?: EarlyMoveOut },
  actualDate: string,
  deposits: Deposit[],
  depositMonths?: number,
): AgreementDeduction | null
export function moveOutRefund(deposit: number, credit: number, electricity: number, water: number, deductions: { amount: number }[]): number
export function matchesAgreedMoveOutDeduction(
  deductions: { amount: number; kind?: string }[], expected: AgreementDeduction | null,
): boolean
