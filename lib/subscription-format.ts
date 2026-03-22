import { BillingCycle } from "@/lib/subscription-types";

export function formatCurrency(amount: number, currency = "USD") {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2,
    }).format(amount);
  }
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

export function formatDate(value: string | null) {
  if (!value) {
    return null;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parseDate(value));
}

export function formatBillingCycle(billingCycle: BillingCycle) {
  if (billingCycle === "one_time") {
    return "One-time";
  }

  return billingCycle;
}
