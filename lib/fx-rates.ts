const usdRates: Record<string, number> = {
  USD: 1,
  EUR: 1.09,
  GBP: 1.28,
  CNY: 0.14,
  JPY: 0.0067,
  AUD: 0.65,
  CAD: 0.74,
  HKD: 0.128,
  SGD: 0.74,
  NZD: 0.6,
  CHF: 1.13,
  INR: 0.012,
};

function normalizeAmount(amount: number) {
  return Number(amount.toFixed(2));
}

export function convertToUsd(amount: number, currency: string) {
  const normalizedCurrency = currency.trim().toUpperCase();
  const rate = usdRates[normalizedCurrency] ?? usdRates.USD;

  return normalizeAmount(amount * rate);
}
