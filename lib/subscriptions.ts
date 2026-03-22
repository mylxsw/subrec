import {
  BillingCycle,
  DashboardData,
  Subscription,
  SubscriptionInput,
} from "@/lib/subscription-types";
import { convertToUsd } from "@/lib/fx-rates";
import { requireTenantContext, type TenantContext } from "@/lib/tenant";
import type { SupabaseClient } from "@supabase/supabase-js";

const cycleToMonthlyFactor: Record<BillingCycle, number> = {
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
  weekly: 52 / 12,
  one_time: 0,
};

type SubscriptionRow = {
  id: string;
  tenant_id: string;
  name: string;
  vendor: string;
  category: string;
  plan: string;
  amount: number | string;
  balance: number | string | null;
  currency: string;
  billing_cycle: BillingCycle;
  renewal_date: string | null;
  start_date: string;
  status: Subscription["status"];
  payment_method: string;
  notes: string | null;
};

export type SubscriptionAccessContext = {
  supabase: SupabaseClient;
  tenant: {
    id: string;
    name: string;
    slug: string | null;
  };
  user: {
    id: string;
    email: string;
  };
  createdByUserId: string | null;
};

function normalizeAmount(amount: number) {
  return Number(amount.toFixed(2));
}

function toMonthlySpend(amount: number, billingCycle: BillingCycle) {
  return normalizeAmount(amount * cycleToMonthlyFactor[billingCycle]);
}

function hydrateSubscription(subscription: SubscriptionInput & { id: string }): Subscription {
  const monthlySpend =
    subscription.billingCycle === "one_time"
      ? 0
      : toMonthlySpend(subscription.amount, subscription.billingCycle);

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
    balance: row.balance === null ? null : Number(row.balance),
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
    balance: input.balance === null ? null : normalizeAmount(input.balance),
    currency: input.currency,
    billing_cycle: input.billingCycle,
    renewal_date: input.renewalDate,
    start_date: input.startDate,
    status: input.status,
    payment_method: input.paymentMethod,
    notes: input.notes,
  };
}

function toSubscriptionAccessContext(context: TenantContext): SubscriptionAccessContext {
  return {
    supabase: context.supabase,
    tenant: context.tenant,
    user: context.user,
    createdByUserId: context.user.id,
  };
}

export async function listSubscriptionsForContext(
  context: SubscriptionAccessContext,
): Promise<Subscription[]> {
  const { data, error } = await context.supabase
    .from("subscriptions")
    .select("*")
    .eq("tenant_id", context.tenant.id)
    .order("renewal_date", { ascending: true, nullsFirst: false });

  if (error) {
    throw new Error(`Failed to load subscriptions: ${error.message}`);
  }

  return ((data ?? []) as SubscriptionRow[]).map(mapRowToSubscription);
}

export async function listSubscriptions() {
  const context = await requireTenantContext();
  return listSubscriptionsForContext(toSubscriptionAccessContext(context));
}

export async function getSubscriptionForContext(
  context: SubscriptionAccessContext,
  id: string,
): Promise<Subscription | null> {
  const { data, error } = await context.supabase
    .from("subscriptions")
    .select("*")
    .eq("id", id)
    .eq("tenant_id", context.tenant.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load subscription: ${error.message}`);
  }

  return data ? mapRowToSubscription(data as SubscriptionRow) : null;
}

function parseDate(value: string) {
  return new Date(`${value}T00:00:00Z`);
}

function diffInDays(from: Date, to: Date) {
  const day = 1000 * 60 * 60 * 24;
  return Math.ceil((to.getTime() - from.getTime()) / day);
}

export async function getDashboardDataForContext(
  context: SubscriptionAccessContext,
): Promise<DashboardData> {
  const subscriptions = await listSubscriptionsForContext(context);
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
    if (subscription.status === "cancelled" || subscription.billingCycle === "one_time") {
      return false;
    }

    if (!subscription.renewalDate) {
      return false;
    }

    const days = diffInDays(today, parseDate(subscription.renewalDate));
    return days >= 0 && days <= 30;
  });

  const recurringSubscriptions = subscriptions.filter(
    (subscription) =>
      subscription.status !== "cancelled" && subscription.billingCycle !== "one_time",
  );
  const oneTimeSubscriptions = subscriptions.filter(
    (subscription) =>
      subscription.status !== "cancelled" && subscription.billingCycle === "one_time",
  );
  const activeCurrencies = [
    ...new Set(
      recurringSubscriptions.map((subscription) => subscription.currency),
    ),
  ];
  const isEstimated = activeCurrencies.length > 1;
  const summaryCurrency =
    recurringSubscriptions.length > 0 || oneTimeSubscriptions.length > 0 ? "USD" : null;
  const monthlySpend = recurringSubscriptions.length
    ? normalizeAmount(
        recurringSubscriptions.reduce(
          (total, subscription) => total + subscription.monthlySpendUsd,
          0,
        ),
      )
    : null;
  const annualSpend = monthlySpend === null ? null : normalizeAmount(monthlySpend * 12);
  const oneTimeSpend = oneTimeSubscriptions.length
    ? normalizeAmount(
        oneTimeSubscriptions.reduce(
          (total, subscription) =>
            total + convertToUsd(subscription.amount, subscription.currency),
          0,
        ),
      )
    : null;
  const categoryMap = new Map<string, number>();

  for (const subscription of recurringSubscriptions) {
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
      id: context.tenant.id,
      name: context.tenant.name,
    },
    user: context.user,
    subscriptions,
    summary: {
      activeCount: activeSubscriptions.length,
      trialCount: trialSubscriptions.length,
      pausedCount: pausedSubscriptions.length,
      monthlySpend,
      annualSpend,
      oneTimeSpend,
      summaryCurrency,
      isEstimated,
      renewingSoonCount: upcomingRenewals.length,
    },
    upcomingRenewals,
    categoryBreakdown,
  };
}

export async function getDashboardData(): Promise<DashboardData> {
  const context = await requireTenantContext();
  return getDashboardDataForContext(toSubscriptionAccessContext(context));
}

export async function createSubscriptionForContext(
  context: SubscriptionAccessContext,
  input: SubscriptionInput,
) {
  const payload = {
    tenant_id: context.tenant.id,
    ...toRowInput(input),
    ...(context.createdByUserId ? { created_by: context.createdByUserId } : {}),
  };
  const { data, error } = await context.supabase
    .from("subscriptions")
    .insert(payload)
    .select("*")
    .single();

  if (error) {
    throw new Error(`Failed to create subscription: ${error.message}`);
  }

  return mapRowToSubscription(data as SubscriptionRow);
}

export async function createSubscription(input: SubscriptionInput) {
  const context = await requireTenantContext();
  return createSubscriptionForContext(toSubscriptionAccessContext(context), input);
}

export async function updateSubscriptionForContext(
  context: SubscriptionAccessContext,
  id: string,
  input: SubscriptionInput,
) {
  const { data, error, count } = await context.supabase
    .from("subscriptions")
    .update(toRowInput(input), { count: "exact" })
    .select("*")
    .eq("id", id)
    .eq("tenant_id", context.tenant.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to update subscription: ${error.message}`);
  }

  if (!count || !data) {
    throw new Error(`Subscription ${id} was not found.`);
  }

  return mapRowToSubscription(data as SubscriptionRow);
}

export async function updateSubscription(id: string, input: SubscriptionInput) {
  const context = await requireTenantContext();
  return updateSubscriptionForContext(toSubscriptionAccessContext(context), id, input);
}

export async function deleteSubscriptionForContext(
  context: SubscriptionAccessContext,
  id: string,
) {
  const { data, error, count } = await context.supabase
    .from("subscriptions")
    .delete({ count: "exact" })
    .select("*")
    .eq("id", id)
    .eq("tenant_id", context.tenant.id)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to delete subscription: ${error.message}`);
  }

  if (!count || !data) {
    throw new Error(`Subscription ${id} was not found.`);
  }

  return mapRowToSubscription(data as SubscriptionRow);
}

export async function deleteSubscription(id: string) {
  const context = await requireTenantContext();
  return deleteSubscriptionForContext(toSubscriptionAccessContext(context), id);
}
