import {
  BillingCycle,
  DashboardData,
  Subscription,
  SubscriptionInput,
} from "@/lib/subscription-types";
import { convertToUsd } from "@/lib/fx-rates";
import { requireTenantContext } from "@/lib/tenant";

const cycleToMonthlyFactor: Record<BillingCycle, number> = {
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
  weekly: 52 / 12,
};

type SubscriptionRow = {
  id: string;
  tenant_id: string;
  name: string;
  vendor: string;
  category: string;
  plan: string;
  amount: number | string;
  currency: string;
  billing_cycle: BillingCycle;
  renewal_date: string;
  start_date: string;
  status: Subscription["status"];
  payment_method: string;
  notes: string | null;
};

function normalizeAmount(amount: number) {
  return Number(amount.toFixed(2));
}

function toMonthlySpend(amount: number, billingCycle: BillingCycle) {
  return normalizeAmount(amount * cycleToMonthlyFactor[billingCycle]);
}

function hydrateSubscription(subscription: SubscriptionInput & { id: string }): Subscription {
  const monthlySpend = toMonthlySpend(subscription.amount, subscription.billingCycle);

  return {
    ...subscription,
    monthlySpend,
    monthlySpendUsd: convertToUsd(monthlySpend, subscription.currency),
    annualSpend: normalizeAmount(monthlySpend * 12),
  };
}

function mapRowToSubscription(row: SubscriptionRow): Subscription {
  return hydrateSubscription({
    id: row.id,
    name: row.name,
    vendor: row.vendor,
    category: row.category,
    plan: row.plan,
    amount: Number(row.amount),
    currency: row.currency,
    billingCycle: row.billing_cycle,
    renewalDate: row.renewal_date,
    startDate: row.start_date,
    status: row.status,
    paymentMethod: row.payment_method,
    notes: row.notes ?? "",
  });
}

function toRowInput(input: SubscriptionInput) {
  return {
    name: input.name,
    vendor: input.vendor,
    category: input.category,
    plan: input.plan,
    amount: normalizeAmount(input.amount),
    currency: input.currency,
    billing_cycle: input.billingCycle,
    renewal_date: input.renewalDate,
    start_date: input.startDate,
    status: input.status,
    payment_method: input.paymentMethod,
    notes: input.notes,
  };
}

async function readSubscriptions() {
  const context = await requireTenantContext();
  const { supabase, tenant } = context;
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("tenant_id", tenant.id)
    .order("renewal_date", { ascending: true });

  if (error) {
    throw new Error(`Failed to load subscriptions: ${error.message}`);
  }

  return {
    context,
    tenant,
    subscriptions: ((data ?? []) as SubscriptionRow[]).map(mapRowToSubscription),
  };
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function diffInDays(from: Date, to: Date) {
  const day = 1000 * 60 * 60 * 24;
  return Math.ceil((to.getTime() - from.getTime()) / day);
}

export async function getDashboardData(): Promise<DashboardData> {
  const { context, tenant, subscriptions } = await readSubscriptions();

  const today = new Date();
  const activeSubscriptions = subscriptions.filter(
    (subscription) => subscription.status === "active",
  );
  const trialSubscriptions = subscriptions.filter(
    (subscription) => subscription.status === "trial",
  );
  const pausedSubscriptions = subscriptions.filter(
    (subscription) => subscription.status === "paused",
  );
  const upcomingRenewals = subscriptions.filter((subscription) => {
    if (subscription.status === "cancelled") {
      return false;
    }

    const days = diffInDays(today, parseDate(subscription.renewalDate));
    return days >= 0 && days <= 30;
  });

  const activeCurrencies = [
    ...new Set(
      subscriptions
        .filter((subscription) => subscription.status !== "cancelled")
        .map((subscription) => subscription.currency),
    ),
  ];
  const billableSubscriptions = subscriptions.filter(
    (subscription) => subscription.status !== "cancelled",
  );
  const isEstimated = activeCurrencies.length > 1;
  const summaryCurrency = billableSubscriptions.length > 0 ? "USD" : null;
  const monthlySpend = billableSubscriptions.length
    ? normalizeAmount(
        billableSubscriptions.reduce(
          (total, subscription) => total + subscription.monthlySpendUsd,
          0,
        ),
      )
    : null;
  const annualSpend = monthlySpend === null ? null : normalizeAmount(monthlySpend * 12);
  const categoryMap = new Map<string, number>();

  for (const subscription of billableSubscriptions) {
    if (subscription.status === "cancelled") {
      continue;
    }

    categoryMap.set(
      subscription.category,
      normalizeAmount(
        (categoryMap.get(subscription.category) ?? 0) + subscription.monthlySpendUsd,
      ),
    );
  }

  const categoryBreakdown = [...categoryMap.entries()]
    .map(([category, monthly]) => ({
      category,
      monthlySpend: normalizeAmount(monthly),
      annualSpend: normalizeAmount(monthly * 12),
    }))
    .sort((left, right) => right.monthlySpend - left.monthlySpend);

  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
    },
    user: context.user,
    subscriptions,
    summary: {
      activeCount: activeSubscriptions.length,
      trialCount: trialSubscriptions.length,
      pausedCount: pausedSubscriptions.length,
      monthlySpend,
      annualSpend,
      summaryCurrency,
      isEstimated,
      renewingSoonCount: upcomingRenewals.length,
    },
    upcomingRenewals,
    categoryBreakdown,
  };
}

export async function createSubscription(input: SubscriptionInput) {
  const { supabase, tenant, user } = await requireTenantContext();
  const { error } = await supabase.from("subscriptions").insert({
    tenant_id: tenant.id,
    created_by: user.id,
    ...toRowInput(input),
  });

  if (error) {
    throw new Error(`Failed to create subscription: ${error.message}`);
  }
}

export async function updateSubscription(id: string, input: SubscriptionInput) {
  const { supabase, tenant } = await requireTenantContext();
  const { error, count } = await supabase
    .from("subscriptions")
    .update(toRowInput(input), { count: "exact" })
    .eq("id", id)
    .eq("tenant_id", tenant.id);

  if (error) {
    throw new Error(`Failed to update subscription: ${error.message}`);
  }

  if (!count) {
    throw new Error(`Subscription ${id} was not found.`);
  }
}

export async function deleteSubscription(id: string) {
  const { supabase, tenant } = await requireTenantContext();
  const { error, count } = await supabase
    .from("subscriptions")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("tenant_id", tenant.id);

  if (error) {
    throw new Error(`Failed to delete subscription: ${error.message}`);
  }

  if (!count) {
    throw new Error(`Subscription ${id} was not found.`);
  }
}
