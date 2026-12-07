"use client";

import { useEffect, useState } from "react";
import { getSupabase } from "@/lib/supabase";

export default function AcceptInvitationPage() {
  const [message, setMessage] = useState("Checking invitation…");
  const [error, setError] = useState("");
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token"); const client = getSupabase();
    if (!token || !client) { queueMicrotask(() => { setMessage(""); setError(token ? "Supabase is not configured." : "This invitation link is missing its token."); }); return; }
    let disposed = false;
    void client.auth.getSession().then(({ data: { session } }) => {
      if (disposed) return;
      if (!session) { setMessage("Sign in or create the invited email account to continue."); return; }
      return client.rpc("accept_invitation", { invitation_token: token }).then(({ data: organizationId, error: rpcError }) => {
        if (disposed) return;
        if (rpcError) { setError(rpcError.message); setMessage(""); return; }
        window.location.replace(`/?org=${encodeURIComponent(organizationId)}`);
      });
    }).catch(reason => { if (!disposed) { setError(reason instanceof Error ? reason.message : "Unable to verify your session."); setMessage(""); } });
    return () => { disposed = true; };
  }, []);
  const token = typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") ?? "";
  return <main className="auth-shell"><section className="auth-card"><div className="eyebrow">ПРИГЛАШЕНИЕ В РАБОЧЕЕ ПРОСТРАНСТВО</div><h1>Присоединиться к команде</h1>{message && <p className="auth-help">{message}</p>}{error && <p className="auth-error" role="alert">{error}</p>}{token && message && <a className="button primary" href={`/login?next=${encodeURIComponent(`/?invite=${token}`)}`}>Продолжить вход</a>}</section></main>;
}
