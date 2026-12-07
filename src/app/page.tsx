import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import Workspace from "./workspace";
import Landing from "./landing";

export default function WorkspacePage({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  return <Suspense fallback={<main className="auth-shell"><div className="auth-card"><h1>Проверяем вашу сессию…</h1></div></main>}><AuthenticatedWorkspace searchParams={searchParams} /></Suspense>;
}

async function AuthenticatedWorkspace({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return <Workspace initialUser={null} />;
  const token = (await cookies()).get("sf_access_token")?.value;
  if (!token) {
    const { invite } = await searchParams;
    if (invite) redirect(`/login?invite=${encodeURIComponent(invite)}`);
    return <Landing />;
  }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error } = await supabase.auth.getUser(decodeURIComponent(token));
  if (error || !user) redirect("/login?next=%2F");
  return <Workspace initialUser={user as User} />;
}
