import Link from "next/link";
import { login, signup } from "./actions";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    message?: string;
    next?: string;
  }>;
}) {
  const { message, next } = await searchParams;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-4 py-8 sm:px-6 lg:px-8">
      <section className="grid w-full gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[2rem] border border-border bg-surface-strong p-8 shadow-[var(--shadow)]">
          <div className="inline-flex rounded-full border border-border bg-white/60 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-muted">
            Supabase-backed MVP
          </div>
          <h1 className="mt-6 max-w-2xl text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            Give every household a subscription system of record.
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted sm:text-lg">
            Sign in to a tenant-scoped workspace for manual subscription entry today, with
            OCR, assistant capture, and richer analytics attaching to the same foundation next.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <FeatureCard
              title="Tenant-isolated"
              body="Each signed-in user operates inside a workspace enforced by database policies."
            />
            <FeatureCard
              title="Auth-ready"
              body="Email and password auth unlocks real user sessions instead of local demo storage."
            />
            <FeatureCard
              title="AI-native path"
              body="Future ingestion and assistant actions can target the same subscription records."
            />
          </div>
        </div>

        <div className="rounded-[2rem] border border-border bg-white/85 p-8 shadow-[var(--shadow)] backdrop-blur">
          <p className="text-xs font-semibold uppercase tracking-[0.24em] text-muted">
            Workspace access
          </p>
          <h2 className="mt-3 text-2xl font-semibold text-foreground">Sign in or create an account</h2>
          <p className="mt-3 text-sm leading-6 text-muted">
            Use the same credentials for your workspace. New signups automatically receive an owner
            tenant through the Supabase bootstrap SQL.
          </p>

          {message ? (
            <div className="mt-6 rounded-3xl border border-border bg-surface px-4 py-3 text-sm text-foreground">
              {message}
            </div>
          ) : null}

          <form className="mt-6 space-y-4">
            <input type="hidden" name="next" value={next && next.startsWith("/") ? next : "/"} />
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              <span>Email</span>
              <input
                required
                type="email"
                name="email"
                className="rounded-2xl border border-border bg-white px-4 py-3 outline-none transition focus:border-accent"
                placeholder="founder@subrec.app"
              />
            </label>

            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              <span>Password</span>
              <input
                required
                type="password"
                name="password"
                minLength={8}
                className="rounded-2xl border border-border bg-white px-4 py-3 outline-none transition focus:border-accent"
                placeholder="At least 8 characters"
              />
            </label>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                formAction={login}
                className="rounded-full bg-[#14213d] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0f1a30]"
              >
                Sign in
              </button>
              <button
                formAction={signup}
                className="rounded-full border border-border px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-surface"
              >
                Create account
              </button>
            </div>
          </form>

          <p className="mt-6 text-sm leading-6 text-muted">
            Need environment setup first? Follow the steps in{" "}
            <Link href="https://supabase.com/docs/guides/getting-started/tutorials/with-nextjs">
              the Supabase Next.js guide
            </Link>{" "}
            and run the SQL in <code>supabase/schema.sql</code>.
          </p>
        </div>
      </section>
    </main>
  );
}

function FeatureCard({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <article className="rounded-[1.5rem] border border-border bg-white/75 p-5">
      <h3 className="text-lg font-semibold text-foreground">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
    </article>
  );
}
