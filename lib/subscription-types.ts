export type BillingCycle =
  | "monthly"
  | "yearly"
  | "quarterly"
  | "weekly"
  | "one_time";
export type SubscriptionStatus = "active" | "trial" | "paused" | "cancelled";

export type SubscriptionInput = {
  name: string;
  vendor: string;
  category: string;
  plan: string;
  amount: number;
  balance: number | null;
  currency: string;
  billingCycle: BillingCycle;
  renewalDate: string | null;
  startDate: string;
  status: SubscriptionStatus;
  paymentMethod: string;
  notes: string;
};

export type Subscription = SubscriptionInput & {
  id: string;
  monthlySpend: number;
  monthlySpendUsd: number;
  annualSpend: number;
};

export type DashboardData = {
  tenant: {
    id: string;
    name: string;
  };
  user: {
    id: string;
    email: string;
  };
  subscriptions: Subscription[];
  summary: {
    activeCount: number;
    trialCount: number;
    pausedCount: number;
    monthlySpend: number | null;
    annualSpend: number | null;
    oneTimeSpend: number | null;
    summaryCurrency: string | null;
    isEstimated: boolean;
    renewingSoonCount: number;
  };
  upcomingRenewals: Subscription[];
  categoryBreakdown: Array<{
    category: string;
    monthlySpend: number;
    annualSpend: number;
  }>;
};
