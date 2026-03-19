# Subrec MVP

Manual-entry subscription management MVP built with Next.js.

## What is included

- Supabase-backed subscription storage with row-level security
- tenant bootstrap for each new signed-up user
- manual create, edit, and delete flow
- dashboard metrics for monthly burn, annualized commitment, and renewals in the next 30 days
- email/password authentication for workspace access

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Create `.env.local` from `.env.example` and provide:

```bash
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

Then run the bootstrap SQL in `supabase/schema.sql` inside your Supabase project.

## First usable customer flow

1. Visit `/login`.
2. Create an account with email and password.
3. The `handle_new_user` trigger creates a tenant and owner membership automatically.
4. Add subscriptions from the dashboard, then use search and status filters to inspect the ledger.

## Troubleshooting

- If the home page says Supabase is not configured, add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to `.env.local` and restart the server.
- If sign-in works but the dashboard says workspace bootstrap is incomplete, run `supabase/schema.sql` and create a fresh account so the signup trigger can provision the tenant membership.
- Auth redirects preserve the original destination via the `next` query parameter, so protected routes return to the requested page after login.

## Product decisions in this slice

- Persistence now runs through Supabase so the MVP can validate with real user accounts and tenant isolation.
- Currency is fixed to USD for now.
- AI ingestion and assistant workflows should write into the same subscription shape before new tables or services are introduced.
