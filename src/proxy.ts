import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";

export async function proxy(request: NextRequest) {
  const token = request.cookies.get("sf_access_token")?.value;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.next();
  const isPublic = request.nextUrl.pathname === "/login" || request.nextUrl.pathname.startsWith("/invite/accept");
  if (!token) {
    if (isPublic) return NextResponse.next();
    const login = new URL("/login", request.url);
    login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(login);
  }
  let accessToken = token;
  try { accessToken = decodeURIComponent(token); } catch { accessToken = ""; }
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${accessToken}` } } });
  let sessionValid = false;
  try { const { data, error } = await supabase.auth.getUser(accessToken); sessionValid = !error && Boolean(data.user); } catch { sessionValid = false; }
  if (sessionValid) return NextResponse.next();
  if (isPublic) { const response = NextResponse.next(); response.cookies.delete("sf_access_token"); return response; }
  const login = new URL("/login", request.url);
  login.searchParams.set("next", `${request.nextUrl.pathname}${request.nextUrl.search}`);
  const response = NextResponse.redirect(login);
  response.cookies.delete("sf_access_token");
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
