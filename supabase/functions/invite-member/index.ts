import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: cors });
  const url = Deno.env.get("SUPABASE_URL"); const anonKey = Deno.env.get("SUPABASE_ANON_KEY"); const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"); const siteUrl = Deno.env.get("APP_SITE_URL");
  if (!url || !anonKey || !serviceKey || !siteUrl) return Response.json({ error: "Invitation service is not configured" }, { status: 503, headers: cors });
  const bearer = request.headers.get("Authorization"); if (!bearer?.startsWith("Bearer ")) return Response.json({ error: "Authentication required" }, { status: 401, headers: cors });
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: bearer } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await caller.auth.getUser();
  if (authError || !user?.email) return Response.json({ error: "Session expired" }, { status: 401, headers: cors });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const input = await request.json().catch(() => null) as { organizationId?: string; email?: string; role?: "admin" | "agent" } | null;
  const email = input?.email?.trim().toLowerCase(); const role = input?.role === "admin" ? "admin" : "agent";
  if (!input?.organizationId || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return Response.json({ error: "Valid organization and email are required" }, { status: 400, headers: cors });
  const { data: membership } = await admin.from("organization_members").select("role").eq("organization_id", input.organizationId).eq("user_id", user.id).maybeSingle();
  if (membership?.role !== "admin") return Response.json({ error: "Administrator permission required" }, { status: 403, headers: cors });
  const rawToken = `${crypto.randomUUID()}${crypto.randomUUID().replaceAll("-", "")}`;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawToken));
  const tokenHash = [...new Uint8Array(hash)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const { error: insertError } = await admin.from("invitations").upsert({ organization_id: input.organizationId, email, role, token_hash: tokenHash, invited_by: user.id, expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), accepted_at: null }, { onConflict: "organization_id,email" });
  if (insertError) return Response.json({ error: insertError.message }, { status: 400, headers: cors });
  const redirectTo = `${siteUrl.replace(/\/$/, "")}/invite/accept?token=${encodeURIComponent(rawToken)}`;
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (inviteError) {
    // Existing confirmed accounts cannot be re-invited through inviteUserByEmail.
    // Generate a one-time magic link and deliver it through the configured mail API.
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email, options: { redirectTo } });
    if (linkError) return Response.json({ error: linkError.message }, { status: 502, headers: cors });
    const resendKey = Deno.env.get("RESEND_API_KEY"); const from = Deno.env.get("INVITE_FROM_EMAIL");
    if (!resendKey || !from) return Response.json({ error: "This email already has an account. Configure RESEND_API_KEY and INVITE_FROM_EMAIL to deliver existing-user invitations." }, { status: 503, headers: cors });
    const mail = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to: [email], subject: "You’ve been invited to SupportFlow", html: `<p>You have been invited to join a SupportFlow workspace.</p><p><a href="${linkData.properties.action_link}">Accept invitation</a></p><p>This invitation expires in seven days and can only be used once.</p>` }) });
    if (!mail.ok) return Response.json({ error: `Invitation email delivery failed (${mail.status}).` }, { status: 502, headers: cors });
  }
  return Response.json({ success: true, expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() }, { headers: cors });
});
