"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import {
  deleteSubscriptionAction,
  signOutAction,
  upsertSubscriptionAction,
} from "@/app/actions";
import { ActionState, idleActionState } from "@/lib/action-state";
import {
  formatBillingCycle,
  formatCurrency,
  formatDate,
} from "@/lib/subscription-format";
import {
  BillingCycle,
  DashboardData,
  Subscription,
  SubscriptionStatus,
} from "@/lib/subscription-types";
import { SubmitButton } from "./submit-button";

const billingCycles: BillingCycle[] = [
  "monthly",
  "yearly",
  "quarterly",
  "weekly",
  "one_time",
];
const statuses: SubscriptionStatus[] = ["active", "trial", "paused", "cancelled"];
const currencyOptions = [
  { code: "USD", label: "US Dollar" },
  { code: "CNY", label: "Chinese Yuan" },
  { code: "EUR", label: "Euro" },
  { code: "GBP", label: "British Pound" },
  { code: "JPY", label: "Japanese Yen" },
  { code: "AUD", label: "Australian Dollar" },
  { code: "CAD", label: "Canadian Dollar" },
  { code: "HKD", label: "Hong Kong Dollar" },
  { code: "SGD", label: "Singapore Dollar" },
] as const;
const historyStorageKey = "subrec-entry-history-v1";

type HistoryField = "vendor" | "category" | "plan" | "paymentMethod";
type HistoryCollections = Record<HistoryField, string[]>;
type SpendView = "monthly" | "annual";
type PaymentTypeTab = "subscriptions" | "one_time";
type FormValues = {
  name: string;
  vendor: string;
  category: string;
  plan: string;
  amount: string;
  balance: string;
  currency: string;
  billingCycle: BillingCycle;
  renewalDate: string;
  startDate: string;
  status: SubscriptionStatus;
  paymentMethod: string;
  notes: string;
};

function todayInputValue() {
  const today = new Date();
  const offset = today.getTimezoneOffset();
  return new Date(today.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function createInitialFormValues(selected: Subscription | null): FormValues {
  const today = todayInputValue();

  return {
    name: selected?.name ?? "",
    vendor: selected?.vendor ?? "",
    category: selected?.category ?? "",
    plan: selected?.plan ?? "",
    amount: selected ? String(selected.amount) : "",
    balance: selected?.balance === null || selected?.balance === undefined ? "" : String(selected.balance),
    currency: selected?.currency ?? "USD",
    billingCycle: selected?.billingCycle ?? "monthly",
    renewalDate: selected?.renewalDate ?? today,
    startDate: selected?.startDate ?? today,
    status: selected?.status ?? "active",
    paymentMethod: selected?.paymentMethod ?? "",
    notes: selected?.notes ?? "",
  };
}

function isOneTimeBillingCycle(billingCycle: BillingCycle) {
  return billingCycle === "one_time";
}

function billingCycleLabel(billingCycle: BillingCycle) {
  return billingCycle === "one_time" ? "一次性 / One-time" : formatBillingCycle(billingCycle);
}

function emptyHistory(): HistoryCollections {
  return {
    vendor: [],
    category: [],
    plan: [],
    paymentMethod: [],
  };
}

function dedupeValues(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const rawValue of values) {
    const value = rawValue.trim();

    if (!value) {
      continue;
    }

    const key = value.toLowerCase();

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(value);
  }

  return result;
}

function mergeHistory(base: HistoryCollections, extra: HistoryCollections): HistoryCollections {
  return {
    vendor: dedupeValues([...extra.vendor, ...base.vendor]),
    category: dedupeValues([...extra.category, ...base.category]),
    plan: dedupeValues([...extra.plan, ...base.plan]),
    paymentMethod: dedupeValues([...extra.paymentMethod, ...base.paymentMethod]),
  };
}

function deriveHistoryFromSubscriptions(subscriptions: Subscription[]): HistoryCollections {
  return {
    vendor: dedupeValues(subscriptions.map((subscription) => subscription.vendor)),
    category: dedupeValues(subscriptions.map((subscription) => subscription.category)),
    plan: dedupeValues(subscriptions.map((subscription) => subscription.plan)),
    paymentMethod: dedupeValues(
      subscriptions.map((subscription) => subscription.paymentMethod),
    ),
  };
}

function readStoredHistory(): HistoryCollections {
  if (typeof window === "undefined") {
    return emptyHistory();
  }

  try {
    const rawValue = window.localStorage.getItem(historyStorageKey);

    if (!rawValue) {
      return emptyHistory();
    }

    const parsed = JSON.parse(rawValue) as Partial<HistoryCollections>;
    return mergeHistory(emptyHistory(), {
      vendor: Array.isArray(parsed.vendor) ? parsed.vendor : [],
      category: Array.isArray(parsed.category) ? parsed.category : [],
      plan: Array.isArray(parsed.plan) ? parsed.plan : [],
      paymentMethod: Array.isArray(parsed.paymentMethod) ? parsed.paymentMethod : [],
    });
  } catch {
    return emptyHistory();
  }
}

function writeStoredHistory(history: HistoryCollections) {
  if (typeof window === "undefined") {
    return;
  }

  window.localStorage.setItem(historyStorageKey, JSON.stringify(history));
}

function InputShell({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2">
      <div className="space-y-1">
        <span className="text-sm font-medium text-foreground">{label}</span>
        {description ? <p className="text-xs leading-5 text-muted">{description}</p> : null}
      </div>
      {children}
    </label>
  );
}

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-[1.75rem] border border-white/70 bg-white/72 p-5 shadow-[0_18px_48px_rgba(15,23,42,0.08)] backdrop-blur-xl ${className}`.trim()}
    >
      {children}
    </section>
  );
}

function Pill({
  label,
  tone,
}: {
  label: string;
  tone: "success" | "warning" | "muted";
}) {
  const toneClass =
    tone === "success"
      ? "bg-emerald-100 text-emerald-800"
      : tone === "warning"
        ? "bg-amber-100 text-amber-800"
        : "bg-slate-200 text-slate-700";

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${toneClass}`}>
      {label}
    </span>
  );
}

export function SubscriptionDashboard({
  dashboard,
}: {
  dashboard: DashboardData;
}) {
  const [selected, setSelected] = useState<Subscription | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<SubscriptionStatus | "all">("all");
  const [formKey, setFormKey] = useState(0);
  const [spendView, setSpendView] = useState<SpendView>("monthly");
  const [paymentTypeTab, setPaymentTypeTab] =
    useState<PaymentTypeTab>("subscriptions");

  const historyOptions = useMemo(
    () => deriveHistoryFromSubscriptions(dashboard.subscriptions),
    [dashboard.subscriptions],
  );
  const renewalTone = dashboard.summary.renewingSoonCount > 0 ? "warning" : "muted";
  const hasMixedCurrencies = dashboard.summary.isEstimated;
  const highestMonthly = useMemo(
    () =>
      [...dashboard.subscriptions].sort(
        (left, right) => right.monthlySpend - left.monthlySpend,
      )[0] ?? null,
    [dashboard.subscriptions],
  );
  const topCategory = dashboard.categoryBreakdown[0] ?? null;
  const spendValue =
    spendView === "monthly" ? dashboard.summary.monthlySpend : dashboard.summary.annualSpend;
  const spendLabel = spendView === "monthly" ? "Monthly burn" : "Annualized commitment";
  const spendHelper = hasMixedCurrencies
    ? "Approx. USD based on static FX rates because the ledger mixes currencies."
    : "USD total derived from the current ledger.";
  const oneTimeHelper =
    dashboard.summary.oneTimeSpend === null
      ? "No one-time charges recorded."
      : hasMixedCurrencies
        ? "Approx. USD captured separately from recurring totals."
        : "Captured separately from recurring totals.";
  const categoryValueLabel =
    spendView === "monthly"
      ? topCategory
        ? formatCurrency(topCategory.monthlySpend, "USD")
        : null
      : topCategory
        ? formatCurrency(topCategory.annualSpend, "USD")
        : null;
  const filteredSubscriptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return dashboard.subscriptions.filter((subscription) => {
      if (statusFilter !== "all" && subscription.status !== statusFilter) {
        return false;
      }

      if (!normalizedQuery) {
        return true;
      }

      return [
        subscription.name,
        subscription.vendor,
        subscription.category,
        subscription.plan,
        subscription.paymentMethod,
      ].some((value) => value.toLowerCase().includes(normalizedQuery));
    });
  }, [dashboard.subscriptions, query, statusFilter]);
  const filteredLedgerSubscriptions = useMemo(
    () =>
      filteredSubscriptions.filter((subscription) =>
        paymentTypeTab === "subscriptions"
          ? subscription.billingCycle !== "one_time"
          : subscription.billingCycle === "one_time",
      ),
    [filteredSubscriptions, paymentTypeTab],
  );
  const filteredRenewals = useMemo(() => {
    const renewalIds = new Set(dashboard.upcomingRenewals.map((item) => item.id));
    return filteredSubscriptions.filter((subscription) => renewalIds.has(subscription.id));
  }, [dashboard.upcomingRenewals, filteredSubscriptions]);
  const tabSubscriptions = useMemo(
    () =>
      dashboard.subscriptions.filter((subscription) =>
        paymentTypeTab === "subscriptions"
          ? subscription.billingCycle !== "one_time"
          : subscription.billingCycle === "one_time",
      ),
    [dashboard.subscriptions, paymentTypeTab],
  );
  const statusCounts = useMemo(
    () =>
      statuses.reduce<Record<SubscriptionStatus, number>>((counts, status) => {
        counts[status] = tabSubscriptions.filter(
          (subscription) => subscription.status === status,
        ).length;
        return counts;
      }, {} as Record<SubscriptionStatus, number>),
    [tabSubscriptions],
  );

  function handleSaved(result: ActionState) {
    if (result.status !== "success") {
      return;
    }

    setSelected(null);
    setFormKey((current) => current + 1);
  }

  return (
    <main className="min-h-screen px-4 py-4 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-2rem)] w-full max-w-[1500px] flex-col overflow-hidden rounded-[2.25rem] border border-white/65 bg-[linear-gradient(180deg,rgba(251,249,245,0.96),rgba(244,240,233,0.9))] shadow-[0_30px_100px_rgba(15,23,42,0.12)] backdrop-blur-xl">
        <header className="flex items-center justify-between border-b border-black/5 px-5 py-4 sm:px-6">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
              <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
              <span className="h-3 w-3 rounded-full bg-[#28c840]" />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.28em] text-muted">
                Subrec Desk
              </p>
              <p className="text-sm text-foreground">{dashboard.tenant.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-sm text-muted">
            <span className="hidden rounded-full bg-white/80 px-3 py-1.5 sm:inline-flex">
              {dashboard.user.email}
            </span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-full border border-border bg-white/80 px-4 py-2 font-medium text-foreground transition hover:bg-white"
              >
                Sign out
              </button>
            </form>
          </div>
        </header>

        <div className="grid flex-1 gap-4 p-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="flex flex-col gap-4">
            <Panel className="bg-[linear-gradient(180deg,rgba(15,23,42,0.92),rgba(29,39,62,0.88))] text-white">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-white/60">
                Workspace pulse
              </p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight">
                Manual intake that feels like a desktop command center.
              </h1>
              <p className="mt-3 text-sm leading-6 text-white/74">
                Capture subscriptions quickly, keep the ledger clean, and stay honest
                about analytics when multiple currencies enter the system.
              </p>

              <div className="mt-5 inline-flex rounded-full border border-white/12 bg-white/8 p-1">
                {(["monthly", "annual"] as SpendView[]).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setSpendView(view)}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                      spendView === view
                        ? "bg-white text-slate-900"
                        : "text-white/68 hover:text-white"
                    }`}
                  >
                    {view === "monthly" ? "Monthly" : "Annual"}
                  </button>
                ))}
              </div>

              <div className="mt-6 grid gap-3">
                <MetricTile
                  label={spendLabel}
                  value={
                    spendValue !== null && dashboard.summary.summaryCurrency
                      ? formatCurrency(
                          spendValue,
                          dashboard.summary.summaryCurrency,
                        )
                      : "No active spend"
                  }
                  helper={spendHelper}
                />
                <MetricTile
                  label="FX confidence"
                  value={hasMixedCurrencies ? "Approx. USD" : "Exact USD"}
                  helper="Mixed-currency ledgers use static rates; single-currency ledgers stay deterministic."
                />
                <MetricTile
                  label="Renewing in 30 days"
                  value={String(dashboard.summary.renewingSoonCount)}
                  helper="Immediate review queue."
                />
                <MetricTile
                  label="One-time charges"
                  value={
                    dashboard.summary.oneTimeSpend !== null &&
                    dashboard.summary.summaryCurrency
                      ? formatCurrency(
                          dashboard.summary.oneTimeSpend,
                          dashboard.summary.summaryCurrency,
                        )
                      : "No one-time spend"
                  }
                  helper={oneTimeHelper}
                />
              </div>
            </Panel>

            <Panel>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
                    Status mix
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-foreground">
                    Portfolio state
                  </h2>
                </div>
                <Pill label={`${dashboard.subscriptions.length} records`} tone="muted" />
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                <Pill label={`${dashboard.summary.activeCount} active`} tone="success" />
                <Pill
                  label={`${dashboard.summary.trialCount} in trial`}
                  tone={dashboard.summary.trialCount > 0 ? "warning" : "muted"}
                />
                <Pill
                  label={`${dashboard.summary.pausedCount} paused`}
                  tone={dashboard.summary.pausedCount > 0 ? "muted" : "success"}
                />
              </div>

              <div className="mt-5 space-y-3">
                <CompactInsight
                  label="Largest monthly line"
                  value={
                    highestMonthly
                      ? `${highestMonthly.name} at ${formatCurrency(
                          highestMonthly.monthlySpend,
                          highestMonthly.currency,
                        )}`
                      : "Add records to surface the biggest cost."
                  }
                />
                <CompactInsight
                  label="Top category"
                  value={
                    topCategory && categoryValueLabel
                      ? `${topCategory.category} at ${categoryValueLabel} ${
                          hasMixedCurrencies ? "approx. USD" : "USD"
                        }`
                      : "Add active subscriptions to surface the leading category."
                  }
                />
              </div>

              <div className="mt-5 space-y-2">
                {dashboard.categoryBreakdown.slice(0, 4).map((category) => {
                  const amount =
                    spendView === "monthly" ? category.monthlySpend : category.annualSpend;

                  return (
                    <div
                      key={category.category}
                      className="flex items-center justify-between rounded-[1.25rem] border border-border bg-white/85 px-4 py-3"
                    >
                      <span className="text-sm font-medium text-foreground">
                        {category.category}
                      </span>
                      <span className="text-sm font-semibold text-foreground">
                        {formatCurrency(amount, "USD")}
                        {hasMixedCurrencies ? " approx." : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            </Panel>

            <Panel className="flex-1">
              <div className="mb-4 flex items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
                    Renewal queue
                  </p>
                  <h2 className="mt-2 text-xl font-semibold text-foreground">
                    Next 30 days
                  </h2>
                </div>
                <Pill label={`${filteredRenewals.length} upcoming`} tone={renewalTone} />
              </div>

              <div className="space-y-3">
                {filteredRenewals.length === 0 ? (
                  <EmptyState text="No renewals scheduled in the next 30 days." />
                ) : (
                  filteredRenewals.slice(0, 6).map((subscription) => (
                    <div
                      key={subscription.id}
                      className="rounded-[1.35rem] border border-border bg-white/85 px-4 py-3"
                    >
                      <p className="font-semibold text-foreground">{subscription.name}</p>
                      <p className="mt-1 text-sm text-muted">
                        {subscription.vendor}
                        {subscription.renewalDate
                          ? ` · ${formatDate(subscription.renewalDate)}`
                          : ""}
                      </p>
                      <p className="mt-2 text-sm font-medium text-foreground">
                        {formatCurrency(subscription.amount, subscription.currency)}{" "}
                        {subscription.billingCycle === "one_time"
                          ? "one-time"
                          : `/ ${formatBillingCycle(subscription.billingCycle)}`}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </Panel>
          </aside>

          <section className="flex min-h-0 flex-col gap-4">
            <Panel>
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
                    Subscription intake
                  </p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
                    {selected ? `Editing ${selected.name}` : "Create a new subscription"}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                    Vendor, category, plan, and payment method learn from prior entries.
                    Start dates default to today; renewal is optional for one-time charges.
                  </p>
                </div>

                {selected ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(null);
                      setFormKey((current) => current + 1);
                    }}
                    className="rounded-full border border-border bg-white px-4 py-2 text-sm font-medium text-foreground transition hover:bg-[#f7f5f1]"
                  >
                    Cancel edit
                  </button>
                ) : null}
              </div>

              <div className="mt-6">
                <SubscriptionForm
                  key={`${selected?.id ?? "new"}-${formKey}`}
                  historyOptions={historyOptions}
                  onSaved={handleSaved}
                  selected={selected}
                />
              </div>
            </Panel>

            <Panel className="min-h-0 flex-1">
              <div className="flex flex-col gap-4 border-b border-black/5 pb-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.22em] text-muted">
                    Ledger
                  </p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground">
                    {paymentTypeTab === "subscriptions"
                      ? "Subscription records"
                      : "One-time payment history"}
                  </h2>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
                    {paymentTypeTab === "subscriptions"
                      ? "This is the source of truth for future OCR capture, AI chat, and reporting."
                      : "Historical one-time charges stay separate from recurring analytics while remaining searchable."}
                  </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <div className="inline-flex rounded-full border border-border bg-[#f1ece2] p-1">
                      {([
                        ["subscriptions", "订阅"],
                        ["one_time", "一次性付款"],
                      ] as const).map(([tab, label]) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setPaymentTypeTab(tab)}
                          className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                            paymentTypeTab === tab
                              ? "bg-white text-slate-900 shadow-[0_8px_24px_rgba(15,23,42,0.08)]"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <InputShell
                    label={
                      paymentTypeTab === "subscriptions"
                        ? "Search subscriptions"
                        : "Search one-time payments"
                    }
                  >
                    <input
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
                      placeholder="Vendor, category, plan, or payment method"
                    />
                  </InputShell>

                  <InputShell label="Filter by status">
                    <select
                      value={statusFilter}
                      onChange={(event) =>
                        setStatusFilter(event.target.value as SubscriptionStatus | "all")
                      }
                      className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
                    >
                      <option value="all">all statuses</option>
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status} ({statusCounts[status]})
                        </option>
                      ))}
                    </select>
                  </InputShell>
                </div>
              </div>

              <div className="mt-5 min-h-0 overflow-hidden rounded-[1.6rem] border border-border">
                {paymentTypeTab === "subscriptions" ? (
                  <div className="hidden grid-cols-[1.8fr_0.9fr_0.9fr_1fr_1fr_0.7fr] gap-4 bg-[#182033] px-5 py-4 text-xs font-semibold uppercase tracking-[0.2em] text-white/72 xl:grid">
                    <span>Subscription</span>
                    <span>Status</span>
                    <span>Renewal</span>
                    <span>Billing</span>
                    <span>{spendView === "monthly" ? "Monthly equiv." : "Annualized"}</span>
                    <span>Actions</span>
                  </div>
                ) : (
                  <div className="hidden grid-cols-[1.8fr_0.9fr_0.9fr_1fr_1fr_0.7fr] gap-4 bg-[#182033] px-5 py-4 text-xs font-semibold uppercase tracking-[0.2em] text-white/72 xl:grid">
                    <span>Payment</span>
                    <span>Status</span>
                    <span>Paid at</span>
                    <span>Amount</span>
                    <span>Balance</span>
                    <span>Actions</span>
                  </div>
                )}

                <div className="divide-y divide-border bg-white/88">
                  {dashboard.subscriptions.length === 0 ? (
                    <div className="p-6">
                      <EmptyState text="No subscriptions yet. Use the intake form to create the first record." />
                    </div>
                  ) : filteredLedgerSubscriptions.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        text={
                          paymentTypeTab === "subscriptions"
                            ? "No subscriptions match the current search and status filters."
                            : "No one-time payments match the current search and status filters."
                        }
                      />
                    </div>
                  ) : (
                    filteredLedgerSubscriptions.map((subscription) => (
                      <div
                        key={subscription.id}
                        className={`grid gap-4 px-5 py-5 xl:items-center ${
                          paymentTypeTab === "subscriptions"
                            ? "xl:grid-cols-[1.8fr_0.9fr_0.9fr_1fr_1fr_0.7fr]"
                            : "xl:grid-cols-[1.8fr_0.9fr_0.9fr_1fr_1fr_0.7fr]"
                        }`}
                      >
                        <div>
                          <p className="font-semibold text-foreground">{subscription.name}</p>
                          <p className="mt-1 text-sm text-muted">
                            {subscription.vendor} · {subscription.plan} ·{" "}
                            {subscription.paymentMethod}
                          </p>
                          <p className="mt-2 text-xs uppercase tracking-[0.18em] text-muted">
                            {subscription.category}
                          </p>
                          {subscription.billingCycle === "one_time" ? (
                            <div className="mt-2">
                              <Pill label="One-time" tone="warning" />
                            </div>
                          ) : null}
                          {subscription.balance !== null ? (
                            <p className="mt-2 text-sm text-muted">
                              Balance:{" "}
                              {formatCurrency(subscription.balance, subscription.currency)}
                            </p>
                          ) : null}
                        </div>
                        <div>
                          <Pill
                            label={subscription.status}
                            tone={
                              subscription.status === "active"
                                ? "success"
                                : subscription.status === "trial"
                                  ? "warning"
                                  : "muted"
                            }
                          />
                        </div>
                        {paymentTypeTab === "subscriptions" ? (
                          <>
                            <div className="text-sm text-foreground">
                              {subscription.renewalDate
                                ? formatDate(subscription.renewalDate)
                                : "No renewal"}
                            </div>
                            <div className="text-sm text-foreground">
                              {formatCurrency(subscription.amount, subscription.currency)}{" "}
                              / {formatBillingCycle(subscription.billingCycle)}
                            </div>
                            <div className="text-sm font-semibold text-foreground">
                              {spendView === "monthly"
                                ? formatCurrency(
                                    subscription.monthlySpend,
                                    subscription.currency,
                                  )
                                : formatCurrency(
                                    subscription.annualSpend,
                                    subscription.currency,
                                  )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="text-sm text-foreground">
                              {formatDate(subscription.startDate)}
                            </div>
                            <div className="text-sm font-medium text-foreground">
                              {formatCurrency(subscription.amount, subscription.currency)}
                            </div>
                            <div className="text-sm text-foreground">
                              {subscription.balance !== null
                                ? formatCurrency(
                                    subscription.balance,
                                    subscription.currency,
                                  )
                                : "No balance"}
                            </div>
                          </>
                        )}
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setSelected(subscription)}
                            className="text-sm font-semibold text-foreground transition hover:text-accent-strong"
                          >
                            Edit
                          </button>
                          <DeleteSubscriptionButton id={subscription.id} />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </Panel>
          </section>
        </div>
      </div>
    </main>
  );
}

function SubscriptionForm({
  historyOptions,
  onSaved,
  selected,
}: {
  historyOptions: HistoryCollections;
  onSaved: (result: ActionState) => void;
  selected: Subscription | null;
}) {
  const [state, formAction] = useActionState(upsertSubscriptionAction, idleActionState);
  const [localHistory, setLocalHistory] = useState<HistoryCollections>(emptyHistory);
  const [formValues, setFormValues] = useState<FormValues>(() =>
    createInitialFormValues(selected),
  );

  useEffect(() => {
    queueMicrotask(() => {
      setLocalHistory(readStoredHistory());
    });
  }, []);

  useEffect(() => {
    if (state.status === "success") {
      const nextHistory = mergeHistory(localHistory, {
        vendor: [formValues.vendor],
        category: [formValues.category],
        plan: [formValues.plan],
        paymentMethod: [formValues.paymentMethod],
      });
      queueMicrotask(() => {
        setLocalHistory(nextHistory);
      });
      writeStoredHistory(nextHistory);
    }

    onSaved(state);
  }, [formValues, localHistory, onSaved, state]);

  const suggestions = useMemo(
    () => mergeHistory(historyOptions, localHistory),
    [historyOptions, localHistory],
  );

  function updateField<Key extends keyof FormValues>(key: Key, value: FormValues[Key]) {
    setFormValues((current) => ({
      ...current,
      [key]: value,
    }));
  }

  return (
    <form action={formAction} className="space-y-6">
      {selected ? <input type="hidden" name="id" value={selected.id} /> : null}

      <div className="grid gap-4 xl:grid-cols-2">
        <InputShell
          label="Subscription name"
          description="Human-readable label shown in the ledger."
        >
          <input
            required
            name="name"
            value={formValues.name}
            onChange={(event) => updateField("name", event.target.value)}
            className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
            placeholder="ChatGPT Team"
          />
        </InputShell>

        <HistoryInput
          description="Manual entry with quick recall from prior values."
          label="Vendor"
          name="vendor"
          options={suggestions.vendor}
          placeholder="OpenAI"
          value={formValues.vendor}
          onChange={(value) => updateField("vendor", value)}
        />

        <HistoryInput
          label="Category"
          name="category"
          options={suggestions.category}
          placeholder="AI tooling"
          value={formValues.category}
          onChange={(value) => updateField("category", value)}
        />

        <HistoryInput
          label="Plan"
          name="plan"
          options={suggestions.plan}
          placeholder="Team"
          value={formValues.plan}
          onChange={(value) => updateField("plan", value)}
        />

        <InputShell
          label="Amount"
          description="Currency defaults to USD and is stored per subscription."
        >
          <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3">
            <select
              required
              name="currency"
              value={formValues.currency}
              onChange={(event) => updateField("currency", event.target.value)}
              className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
            >
              {currencyOptions.map((currency) => (
                <option key={currency.code} value={currency.code}>
                  {currency.code}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min="0"
              step="0.01"
              name="amount"
              value={formValues.amount}
              onChange={(event) => updateField("amount", event.target.value)}
              className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
              placeholder="25"
            />
          </div>
          <p className="text-xs text-muted">
            {currencyOptions.find((currency) => currency.code === formValues.currency)?.label ??
              "Stored currency"}
          </p>
        </InputShell>

        {isOneTimeBillingCycle(formValues.billingCycle) ? (
          <InputShell
            label="Remaining balance"
            description="Optional for prepaid or partially consumed one-time charges."
          >
            <input
              type="number"
              min="0"
              step="0.01"
              name="balance"
              value={formValues.balance}
              onChange={(event) => updateField("balance", event.target.value)}
              className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
              placeholder="120"
            />
          </InputShell>
        ) : null}

        <InputShell label="Billing cycle">
          <select
            required
            name="billingCycle"
            value={formValues.billingCycle}
            onChange={(event) =>
              updateField("billingCycle", event.target.value as BillingCycle)
            }
            className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
          >
            {billingCycles.map((billingCycle) => (
              <option key={billingCycle} value={billingCycle}>
                {billingCycleLabel(billingCycle)}
              </option>
            ))}
          </select>
        </InputShell>

        {isOneTimeBillingCycle(formValues.billingCycle) ? null : (
          <InputShell label="Renewal date">
            <input
              required
              type="date"
              name="renewalDate"
              value={formValues.renewalDate}
              onChange={(event) => updateField("renewalDate", event.target.value)}
              className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
            />
          </InputShell>
        )}

        <InputShell label="Start date">
          <input
            required
            type="date"
            name="startDate"
            value={formValues.startDate}
            onChange={(event) => updateField("startDate", event.target.value)}
            className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
          />
        </InputShell>

        <InputShell label="Status">
          <select
            required
            name="status"
            value={formValues.status}
            onChange={(event) =>
              updateField("status", event.target.value as SubscriptionStatus)
            }
            className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
          >
            {statuses.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </InputShell>

        <HistoryInput
          label="Payment method"
          name="paymentMethod"
          options={suggestions.paymentMethod}
          placeholder="Visa ending 1142"
          value={formValues.paymentMethod}
          onChange={(value) => updateField("paymentMethod", value)}
        />
      </div>

      <InputShell
        label="Notes"
        description="Optional context for ownership, seat count, or cancellation rules."
      >
        <textarea
          name="notes"
          value={formValues.notes}
          onChange={(event) => updateField("notes", event.target.value)}
          rows={4}
          className="rounded-[1.6rem] border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
          placeholder="Seat count, cancellation terms, owner, or escalation context."
        />
      </InputShell>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          idleLabel={selected ? "Save subscription" : "Create subscription"}
          pendingLabel={selected ? "Saving..." : "Creating..."}
        />
        <p className="text-sm text-muted">
          Suggestions combine existing ledger values and local device history.
        </p>
      </div>

      {state.status !== "idle" ? (
        <ActionNotice status={state.status} message={state.message} />
      ) : null}
    </form>
  );
}

function HistoryInput({
  description,
  label,
  name,
  onChange,
  options,
  placeholder,
  value,
}: {
  description?: string;
  label: string;
  name: HistoryField;
  onChange: (value: string) => void;
  options: string[];
  placeholder: string;
  value: string;
}) {
  const listId = `${name}-history-list`;

  return (
    <InputShell label={label} description={description}>
      <div className="space-y-3">
        <input
          required
          name={name}
          list={listId}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="rounded-2xl border border-border bg-white/86 px-4 py-3 outline-none transition focus:border-accent"
          placeholder={placeholder}
        />
        <datalist id={listId}>
          {options.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>

        {options.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {options.slice(0, 5).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onChange(option)}
                className="rounded-full border border-border bg-[#f7f5f1] px-3 py-1 text-xs font-medium text-foreground transition hover:bg-white"
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </InputShell>
  );
}

function DeleteSubscriptionButton({ id }: { id: string }) {
  const [state, formAction] = useActionState(deleteSubscriptionAction, idleActionState);

  return (
    <form action={formAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        className="text-sm font-semibold text-[#ad2e24] transition hover:text-[#861e16]"
      >
        Delete
      </button>
      {state.status === "error" ? (
        <span className="text-xs text-[#ad2e24]">{state.message}</span>
      ) : null}
    </form>
  );
}

function MetricTile({
  helper,
  label,
  value,
}: {
  helper: string;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-[1.45rem] border border-white/10 bg-white/8 p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/58">
        {label}
      </p>
      <p className="mt-3 text-2xl font-semibold text-white">{value}</p>
      <p className="mt-2 text-sm leading-6 text-white/66">{helper}</p>
    </div>
  );
}

function CompactInsight({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-[1.35rem] border border-border bg-[#f7f4ef] px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
      <p className="mt-2 text-sm leading-6 text-foreground">{value}</p>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-[1.5rem] border border-dashed border-border bg-white/60 px-4 py-6 text-sm text-muted">
      {text}
    </div>
  );
}

function ActionNotice({
  status,
  message,
}: {
  status: ActionState["status"];
  message: string;
}) {
  const toneClass =
    status === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : "border-[#f0c5c1] bg-[#fff2f0] text-[#8a2119]";

  return (
    <div className={`rounded-[1.4rem] border px-4 py-3 text-sm ${toneClass}`}>
      {message}
    </div>
  );
}
