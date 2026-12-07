import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = (await Promise.all([
  readFile(new URL("../supabase/migrations/202612070001_initial.sql", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/202612070002_onboarding_invites_security.sql", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/202612070003_import_ids.sql", import.meta.url), "utf8"),
  readFile(new URL("../supabase/migrations/202612070004_member_access_and_audit.sql", import.meta.url), "utf8"),
])).join("\n").toLowerCase();

test("all tenant data tables enable RLS", () => {
  for (const table of ["profiles", "organizations", "organization_members", "customers", "tickets", "ticket_messages", "ticket_events", "invitations"]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  }
});

test("ticket and customer policies scope reads and writes to organization membership", () => {
  assert.match(migration, /on public\.tickets for select to authenticated using\(public\.is_org_member\(organization_id\)\)/);
  assert.match(migration, /on public\.customers for select to authenticated using\(public\.is_org_member\(organization_id\)\)/);
  assert.match(migration, /assigned_to is not null and not exists[\s\S]*organization_id=org_id and user_id=assigned_to/);
});

test("audit writes are trigger-only and invitation acceptance is email-, expiry-, and one-use-bound", () => {
  assert.match(migration, /revoke insert, update, delete on public\.ticket_events from authenticated/);
  assert.match(migration, /invite\.expires_at <= now\(\)/);
  assert.match(migration, /invite\.accepted_at is not null/);
  assert.match(migration, /lower\(invite\.email\) <> lower\(auth\.jwt\(\)->>'email'\)/);
  assert.match(migration, /token_digest := encode\(extensions\.digest\(invitation_token,'sha256'\),'hex'\)/);
});

test("imports have a unique tenant source key and ticket tenant identity is immutable", () => {
  assert.match(migration, /unique \(organization_id,source_id\)/);
  assert.match(migration, /grant update \(subject,status,priority,assignee_id,customer_id,category\) on public\.tickets to authenticated/);
});

test("team membership cannot be created from the client and removals are admin checked", () => {
  assert.match(migration, /drop policy if exists "admins manage members"/);
  assert.match(migration, /grant update \(role\) on public\.organization_members to authenticated/);
  assert.match(migration, /remove_org_member\(org_id uuid, member_id uuid\)[\s\S]*security definer/);
  assert.match(migration, /if not public\.is_org_admin\(org_id\) then raise exception 'administrator permission required'/);
});

test("ticket subject, category, and customer edits are audited", () => {
  assert.match(migration, /old\.subject is distinct from new\.subject/);
  assert.match(migration, /old\.category is distinct from new\.category/);
  assert.match(migration, /old\.customer_id is distinct from new\.customer_id/);
});

test("messages cannot spoof another author", () => {
  assert.match(migration, /create policy "members create messages"[\s\S]*author_id=auth\.uid\(\)/);
});

test("new users must complete onboarding while existing profiles are preserved", () => {
  assert.match(migration, /onboarding_completed boolean not null default true/);
  assert.match(migration, /full_name,onboarding_completed\) values\(new\.id,new\.email,[\s\S]*false\)/);
  assert.match(migration, /function public\.finish_onboarding\(\)/);
});
