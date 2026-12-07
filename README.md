# SupportFlow

SupportFlow is a multi-user customer support workspace built with Next.js App Router, TypeScript, Supabase Auth, PostgreSQL, RLS, and Realtime. Existing screens and styling are retained; ticket, customer, team, profile, organization, dashboard, and analytics data are loaded from the authenticated organization. Browser demo records and `localStorage` are not used after sign-in.

## Local setup

Requirements: Node.js 22+, npm, and a Supabase project.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. A Supabase publishable key can be used in place of the anon key. These are public client credentials. **Never** set a service role key in a `NEXT_PUBLIC_*` variable or browser code.

Apply all database migrations:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

The migrations create tenant-scoped tables and policies, backfill profiles/workspaces for existing Auth users, add onboarding and transactional ticket/invitation RPCs, and add idempotent import keys. New registrations receive a profile, organization, and admin membership through an Auth trigger, then confirm their profile and workspace name on the first signed-in visit.

In Supabase **Authentication → URL Configuration**, allow `http://localhost:3000`, your production origin, and the `/invite/accept` callback path. Turn on email confirmation and configure SMTP for production. Password recovery returns to the app and accepts a new password.

## Invitations

Invite delivery is handled by the Edge Function. The function verifies the caller’s JWT and admin membership, stores only a SHA-256 token digest, and sets a seven-day expiration. The database RPC checks the signed-in email, expiration, and one-time use before adding membership. It also prevents removing or demoting the final organization admin.

Deploy the function and set its server-side environment:

```bash
npx supabase functions deploy invite-member
npx supabase secrets set APP_SITE_URL=https://your-app.example.com
```

Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` inside the Edge Function runtime. For new email addresses, configure Supabase Auth SMTP. Inviting an existing confirmed Auth user uses a one-time magic link delivered through Resend; set `RESEND_API_KEY` and `INVITE_FROM_EMAIL` as Edge Function secrets for that path. None of these secrets belong in `.env.local` or client code.

## Data and authorization

`src/lib/data.ts` is the typed data layer. It resolves an organization from the signed-in user’s membership; the organization ID supplied to a mutation is also checked by RLS and tenant-aware foreign keys. The `src/proxy.ts` Next.js proxy verifies the access token server-side with Supabase Auth and clears invalid session cookies. Database requests use the user’s Auth session and anon/publishable key, so RLS remains in force.

Tickets, customers, member profiles, ticket messages, ticket events, and customer/organization settings are tenant scoped. Ticket status, priority, and assignee changes are audited by a database trigger. Realtime changes to tickets, messages, customers, profiles, and membership refresh the active workspace. Admin-only role and organization changes are checked by database policies, not only UI state.

## Importing the old MVP

Export tickets from the existing MVP before replacing its local version. On the Tickets page choose **Import CSV** and select the MVP export (`ID, Subject, Customer, Status, Priority, Assignee`). Each imported row is upserted by `(organization_id, source_id)`; customer identities use a stable generated import email, so retrying after partial failure does not duplicate records. The MVP CSV did not contain message history, customer emails, companies, or plans; these cannot be reconstructed from that file. Historical messages must be exported separately if they exist elsewhere.

The current app no longer seeds fake tickets or customers after sign-in. Empty organizations display empty states and can be populated through the UI or import.

## Checks

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

`npm test` covers CSV edge cases and checks key RLS/migration invariants. The database integration test is `supabase/tests/rls_and_ticket_crud.test.sql`; run it against a local Supabase stack with Docker:

```bash
npx supabase start
npx supabase db reset
npx supabase test db
```

## Before production

Apply migrations to the target project, deploy `invite-member`, configure Auth SMTP and (if inviting existing Auth users) Resend secrets, allow the callback URLs, and run the database integration test against a disposable project. Review the exported CSV before import; imports are additive/upsert-based and intentionally do not delete existing workspace rows.
