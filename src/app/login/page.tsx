"use client";

import { useEffect, useState } from "react";
import { LifeBuoy } from "lucide-react";
import { getSupabase, writeSessionCookie } from "@/lib/supabase";

type Mode = "login" | "signup" | "reset" | "recover";
function safeNext(value: string | null) { return value?.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/"; }

export default function LoginPage() {
  const [mode, setMode] = useState<Mode>("login"); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  useEffect(() => {
    const client = getSupabase(); if (!client) return;
    const params = new URLSearchParams(window.location.search); const recovery = params.get("type") === "recovery" || window.location.hash.includes("type=recovery");
    if (params.get("mode") === "signup") queueMicrotask(() => setMode("signup"));
    if (recovery) queueMicrotask(() => setMode("recover"));
    void client.auth.getSession().then(({ data: { session } }) => {
      writeSessionCookie(session?.access_token ?? null, session?.expires_at);
      if (session && !recovery) window.location.replace(safeNext(params.get("next")));
    }).catch(reason => setError(reason instanceof Error ? reason.message : "Не удалось восстановить сессию."));
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      writeSessionCookie(session?.access_token ?? null, session?.expires_at);
      if (event === "SIGNED_IN" && session && !recovery) window.location.replace(safeNext(new URLSearchParams(window.location.search).get("next")));
      if (event === "PASSWORD_RECOVERY") setMode("recover");
    });
    return () => subscription.unsubscribe();
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const client = getSupabase(); if (!client) { setError("Supabase не настроен."); setBusy(false); return; }
    const values = new FormData(event.currentTarget); const enteredEmail = String(values.get("email") ?? "").trim(); const email = mode === "login" && enteredEmail.toLowerCase() === "user" ? "user@demo.supportflow.local" : enteredEmail; const password = String(values.get("password") ?? "");
    try {
      const params = new URLSearchParams(window.location.search); const next = safeNext(params.get("next"));
      if (mode === "signup") {
        const confirmationUrl = `${window.location.origin}/login?next=${encodeURIComponent(next)}`;
        const { data, error: authError } = await client.auth.signUp({ email, password, options: { emailRedirectTo: confirmationUrl, data: { full_name: String(values.get("name") ?? "").trim(), organization_name: String(values.get("organization") ?? "").trim() || "Моё рабочее пространство" } } });
        if (authError) throw authError;
        if (data.session) { writeSessionCookie(data.session.access_token, data.session.expires_at); window.location.replace(next); return; }
        setMessage("Проверьте почту, чтобы подтвердить адрес и завершить создание рабочего пространства.");
      } else if (mode === "reset") {
        const redirectTo = `${window.location.origin}/login?type=recovery`;
        const { error: authError } = await client.auth.resetPasswordForEmail(email, { redirectTo }); if (authError) throw authError;
        setMessage("Если аккаунт существует, инструкции по сбросу пароля отправлены на почту.");
      } else if (mode === "recover") {
        const { error: authError } = await client.auth.updateUser({ password }); if (authError) throw authError;
        setMode("login"); setMessage("Пароль успешно обновлён.");
      } else {
        const { data, error: authError } = await client.auth.signInWithPassword({ email, password }); if (authError) throw authError;
        if (!data.session) throw new Error("Вход выполнен без активной сессии.");
        writeSessionCookie(data.session.access_token, data.session.expires_at); window.location.replace(next);
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось выполнить вход."); }
    finally { setBusy(false); }
  }

  return <main className="auth-shell"><div className="auth-brand"><span className="brand-mark"><LifeBuoy size={19} /></span>support<span className="brand-light">flow</span></div><section className="auth-card"><div className="eyebrow">{mode === "signup" ? "НАЧАЛО РАБОТЫ" : mode === "reset" || mode === "recover" ? "ВОССТАНОВЛЕНИЕ ДОСТУПА" : "С ВОЗВРАЩЕНИЕМ!"}</div><h1>{mode === "signup" ? "Создайте рабочее пространство" : mode === "recover" ? "Установите новый пароль" : mode === "reset" ? "Сброс пароля" : "Войти в SupportFlow"}</h1><p className="auth-help">{mode === "signup" ? "Создайте общую службу поддержки для своей команды." : mode === "recover" ? "Установите новый пароль для своего аккаунта." : mode === "reset" ? "Мы отправим вам безопасную ссылку для сброса пароля." : "Продолжите работу вместе с командой."}</p>{mode === "login" && <div className="demo-login-hint"><strong>Демо-доступ</strong><span>Логин: <b>user</b></span><span>Пароль: <b>supportflow</b></span></div>}<form onSubmit={submit} className="auth-form">{mode === "signup" && <><label>Ваше имя<input name="name" autoComplete="name" required /></label><label>Название рабочего пространства<input name="organization" placeholder="Acme Support" /></label></>}{mode !== "recover" && <label>{mode === "login" ? "Электронная почта или логин" : "Электронная почта"}<input type={mode === "login" ? "text" : "email"} name="email" autoComplete={mode === "login" ? "username" : "email"} placeholder={mode === "login" ? "user или email@example.com" : undefined} required /></label>}{mode !== "reset" && <label>Пароль<input type="password" name="password" minLength={8} autoComplete={mode === "signup" || mode === "recover" ? "new-password" : "current-password"} required /></label>}<button className="button primary" disabled={busy}>{busy ? "Подождите…" : mode === "signup" ? "Создать аккаунт" : mode === "recover" ? "Обновить пароль" : mode === "reset" ? "Отправить ссылку" : "Войти"}</button></form>{error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-success" role="status">{message}</p>}<div className="auth-links">{mode === "login" && <button onClick={() => setMode("reset")}>Забыли пароль?</button>}{mode === "login" ? <button onClick={() => setMode("signup")}>Создать аккаунт</button> : <button onClick={() => { setMode("login"); setMessage(""); setError(""); }}>Вернуться ко входу</button>}</div></section></main>;
}
