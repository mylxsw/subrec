import { SubscriptionDashboard } from "@/app/components/subscription-dashboard";
import { getDashboardData } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

export default async function Home() {
  const result = await loadDashboard();

  if ("error" in result) {
    return <DashboardLoadError error={result.error} />;
  }

  return <SubscriptionDashboard dashboard={result.dashboard} />;
}

async function loadDashboard() {
  try {
    const dashboard = await getDashboardData();
    return { dashboard };
  } catch (error) {
    return { error };
  }
}

function DashboardLoadError({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Unknown error";

  const title = message.includes("Missing required environment variable")
    ? "Supabase environment is not configured"
    : message.includes("No tenant membership found")
      ? "Workspace membership was not resolved"
      : message.includes("linked tenant record was not found")
        ? "Workspace tenant record is missing"
      : "Dashboard failed to load";

  const detail = message.includes("Missing required environment variable")
    ? "Create `.env.local` with your Supabase URL and publishable key, then restart the Next.js server."
    : message.includes("No tenant membership found")
      ? "The user signed in successfully, but no tenant membership was returned for the current auth user. Verify the `tenant_memberships.user_id` matches the authenticated Supabase user id."
      : message.includes("linked tenant record was not found")
        ? "A tenant membership row exists, but the referenced tenant row could not be loaded. Verify the `tenant_memberships.tenant_id` value points to a real row in `tenants`."
      : message;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-4xl items-center px-4 py-8 sm:px-6 lg:px-8">
      <section className="w-full rounded-[2rem] border border-border bg-surface-strong p-8 shadow-[var(--shadow)]">
        <div className="inline-flex rounded-full border border-border bg-white/60 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-muted">
          Setup required
        </div>
        <h1 className="mt-6 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {title}
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">{detail}</p>
        <div className="mt-8 rounded-[1.5rem] border border-border bg-white/75 p-5">
          <p className="text-sm font-semibold text-foreground">Quick recovery path</p>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-muted">
            <li>1. Add Supabase env vars to `app/.env.local`.</li>
            <li>2. Run the SQL in `app/supabase/schema.sql` on your Supabase project.</li>
            <li>3. Verify `tenants` and `tenant_memberships` reference the same authenticated user and tenant ids.</li>
          </ul>
        </div>
      </section>
    </main>
  );
}
