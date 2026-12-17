import Decimal from 'decimal.js';
import { toDecimal } from './currency';

export interface LoanCalculationInput {
  principal: string;
  fee: string;
  feeMode: 'deducted' | 'separate';
  annualRate: string;
  tenureMonths: number;
}

export interface LoanCalculationResult {
  netReceived: Decimal;
  monthlyEmi: Decimal;
  totalInterest: Decimal;
  totalPayable: Decimal;
}

export function calculateLoanSummary(input: LoanCalculationInput): LoanCalculationResult {
  const P = toDecimal(input.principal);
  const fee = toDecimal(input.fee);
  const n = Math.max(1, Math.floor(input.tenureMonths || 1));
  const annual = toDecimal(input.annualRate);

  const netReceived =
    input.feeMode === 'deducted'
      ? Decimal.max(0, P.minus(fee))
      : P;

  if (P.lessThanOrEqualTo(0)) {
    return {
      netReceived: new Decimal(0),
      monthlyEmi: new Decimal(0),
      totalInterest: new Decimal(0),
      totalPayable: new Decimal(0),
    };
  }

  const r = annual.div(12).div(100);
  let monthlyEmi: Decimal;

  if (r.isZero()) {
    monthlyEmi = P.div(n);
  } else {
    const onePlusR = r.plus(1);
    const factor = onePlusR.pow(n);
    monthlyEmi = P.times(r).times(factor).div(factor.minus(1));
  }

  const totalPayable = monthlyEmi.times(n);
  const totalInterest = Decimal.max(0, totalPayable.minus(P));

  return {
    netReceived,
    monthlyEmi,
    totalInterest,
    totalPayable,
  };
}
