import Decimal from 'decimal.js';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function toDecimal(value: string | number | Decimal | undefined | null): Decimal {
  if (value === undefined || value === null || value === '') {
    return new Decimal(0);
  }
  try {
    return new Decimal(value);
  } catch {
    return new Decimal(0);
  }
}

export function formatINR(value: string | number | Decimal): string {
  const dec = toDecimal(value);
  return inrFormatter.format(dec.toNumber());
}

export function addAmount(a: string | number | Decimal, b: string | number | Decimal): string {
  return toDecimal(a).plus(toDecimal(b)).toFixed(2);
}

export function subtractAmount(a: string | number | Decimal, b: string | number | Decimal): string {
  return toDecimal(a).minus(toDecimal(b)).toFixed(2);
}

export function isValidPositiveAmount(value: string): boolean {
  try {
    const d = new Decimal(value);
    return d.isFinite() && d.greaterThan(0);
  } catch {
    return false;
  }
}
