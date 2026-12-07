"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDown, ArrowUpRight, Bell, Menu, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Clock3, Inbox, LayoutDashboard, LifeBuoy, MoreHorizontal, Plus, Search, Send, Settings, SlidersHorizontal, Sparkles, Tag, Users, X, Pencil, MessageSquare, UserRound, CalendarDays } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { getSupabase, writeSessionCookie } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import { data, type Workspace } from "@/lib/data";
import { parseMvpCsv } from "@/lib/csv.mjs";

type Status = "Open" | "In progress" | "Waiting" | "Resolved";
type Priority = "Urgent" | "High" | "Normal" | "Low";
type Person = { id: string; name: string; email: string; role: string; color: string; initials: string };
type Customer = { id: string; name: string; email: string; company: string; color: string; initials: string; plan: string; createdAt: string };
type Comment = { id: string; author: string; body: string; time: string; internal?: boolean };
type Ticket = { id: string; displayId: string; subject: string; customer: string; assignee: string; status: Status; priority: Priority; category: string; created: string; updated: string; createdAt: string; updatedAt: string; comments: Comment[]; events: { id: string; event_type: string; created_at: string; old_value: unknown; new_value: unknown }[] };
const DirectoryContext = createContext<{ team: Person[]; customers: Customer[] }>({ team: [], customers: [] });
const palette = ["#a78bfa", "#5eead4", "#f9a8d4", "#fbbf24", "#93c5fd", "#fb7185", "#86efac"];
function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() ?? "").join("") || "?"; }
function formatTime(value: string) { const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000)); return minutes < 1 ? "Только что" : minutes < 60 ? `${minutes} мин. назад` : minutes < 1440 ? `${Math.floor(minutes / 60)} ч. назад` : `${Math.floor(minutes / 1440)} дн. назад`; }
function toUiTicket(row: Awaited<ReturnType<typeof data.ticketList>>[number]): Ticket { return { id: row.id, displayId: row.source_id || `SF-${String(row.ticket_number).padStart(4,"0")}`, subject: row.subject, customer: row.customer_id, assignee: row.assignee_id ?? "", status: ({ open: "Open", in_progress: "In progress", waiting: "Waiting", resolved: "Resolved" } as const)[row.status], priority: row.priority[0].toUpperCase() + row.priority.slice(1) as Priority, category: row.category, created: formatTime(row.created_at), updated: formatTime(row.updated_at), createdAt: row.created_at, updatedAt: row.updated_at, comments: row.messages.map(message => ({ id: message.id, author: message.author?.full_name || (message.is_internal ? "Бывший участник команды" : row.customer.name), body: message.body, time: formatTime(message.created_at), internal: message.is_internal })), events: row.events } as Ticket; }
const statuses: Status[] = ["Open", "In progress", "Waiting", "Resolved"];
const priorities: Priority[] = ["Urgent", "High", "Normal", "Low"];
const nav = [{ name: "Overview", label: "Обзор", icon: LayoutDashboard }, { name: "Tickets", label: "Тикеты", icon: Inbox }, { name: "Customers", label: "Клиенты", icon: Users }, { name: "Team", label: "Команда", icon: UserRound }, { name: "Analytics", label: "Аналитика", icon: Activity }];

function Avatar({ initials, color, small = false }: { initials: string; color: string; small?: boolean }) { return <span className={`avatar ${small ? "avatar-sm" : ""}`} style={{ background: `${color}22`, color }}>{initials}</span>; }
function displayLabel(value: string) { const labels: Record<string, string> = { open: "Открыт", "in progress": "В работе", waiting: "Ожидает", resolved: "Решён", urgent: "Срочный", high: "Высокий", normal: "Обычный", low: "Низкий", admin: "Администратор", agent: "Специалист", account: "Учётная запись", billing: "Оплата", "how-to": "Инструкция", bug: "Ошибка", "feature request": "Запрос функции", integrations: "Интеграции", starter: "Начальный", pro: "Профессиональный", enterprise: "Корпоративный" }; return labels[value.trim().toLowerCase()] ?? value; }
function Badge({ children, kind }: { children: string; kind: string }) { return <span className={`badge ${kind.toLowerCase().replaceAll(" ", "-")}`}><i />{displayLabel(children)}</span>; }

export default function Workspace({ initialUser }: { initialUser: User | null }) {
  const [authUser, setAuthUser] = useState<User | null>(initialUser);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup" | "reset" | "recover">("login");
  const [authMessage, setAuthMessage] = useState("");
  const [authError, setAuthError] = useState("");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [dbError, setDbError] = useState("");
  const [directory, setDirectory] = useState<{ team: Person[]; customers: Customer[] }>({ team: [], customers: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const [asOf, setAsOf] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && `${window.location.search}${window.location.hash}`.includes("type=recovery")) queueMicrotask(() => setAuthMode("recover"));
    const supabase = getSupabase();
    if (!supabase) { queueMicrotask(() => setAuthReady(true)); return; }
    void supabase.auth.getSession().then(({ data: { session } }) => { writeSessionCookie(session?.access_token ?? null, session?.expires_at); return supabase.auth.getUser(); }).then(({ data }) => { setAuthUser(data.user); setAuthReady(true); }).catch(error => { writeSessionCookie(null); setAuthError(error instanceof Error ? error.message : "Не удалось проверить вашу сессию."); setAuthReady(true); });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => { writeSessionCookie(session?.access_token ?? null, session?.expires_at); setAuthUser(session?.user ?? null); });
    return () => subscription.unsubscribe();
  }, []);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [page, setPage] = useState("Overview");
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Все статусы");
  const [priorityFilter, setPriorityFilter] = useState("Все приоритеты");
  const [assigneeFilter, setAssigneeFilter] = useState("Все исполнители");
  const [sort, setSort] = useState<"updated" | "priority" | "subject">("updated");
  const [modal, setModal] = useState(false);
  const [toast, setToast] = useState("");
  const [reply, setReply] = useState("");
  const [internal, setInternal] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [teamSearch, setTeamSearch] = useState("");
  const [mobileNav, setMobileNav] = useState(false);
  const [mobileCustomerDrag, setMobileCustomerDrag] = useState<{ customerId: string; y: number } | null>(null);
  const [settings, setSettings] = useState({ name: "", email: "", emailNotifications: true, weeklyDigest: true, sound: false });
  const [newForm, setNewForm] = useState({ subject: "", customer: "", priority: "Normal" as Priority, category: "Account", description: "", internal: false });
  const [customerModal, setCustomerModal] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  useEffect(() => {
    if (!authUser) { queueMicrotask(() => { setTickets([]); setDirectory({ team: [], customers: [] }); setWorkspace(null); setHydrated(false); }); return; }
    let cancelled = false; queueMicrotask(() => { setDbError(""); });
    const supabase = getSupabase(); if (!supabase) return;
    void (async () => {
      try {
        const requestedOrg = new URLSearchParams(window.location.search).get("org");
        const currentWorkspace = await data.workspace(supabase, authUser.id, requestedOrg);
        if (cancelled) return;
        setWorkspace(currentWorkspace);
        if (!currentWorkspace) { setAsOf(Date.now()); setTickets([]); setDirectory({ team: [], customers: [] }); setSettings(s => ({ ...s, name: authUser.user_metadata.full_name ?? "", email: authUser.email ?? "" })); setHydrated(true); return; }
        if (!currentWorkspace.profile.onboarding_completed) { setSettings(s => ({ ...s, name: currentWorkspace.profile.full_name || authUser.user_metadata.full_name || "", email: authUser.email ?? "" })); setHydrated(true); return; }
        const [customerRows, ticketRows] = await Promise.all([data.customers(supabase, currentWorkspace.organizationId), data.ticketList(supabase, currentWorkspace.organizationId)]);
        if (cancelled) return;
        const teamRows = currentWorkspace.members.map((member, i) => ({ id: member.user_id, name: member.profile?.full_name || "Участник команды", email: member.profile?.email ?? "", role: member.role === "admin" ? "Admin" : "Agent", color: palette[i % palette.length], initials: initials(member.profile?.full_name || "Участник команды") }));
        const customerUi = customerRows.map((customer, i) => ({ id: customer.id, name: customer.name, email: customer.email, company: customer.company, plan: customer.plan, color: palette[i % palette.length], initials: initials(customer.name), createdAt: customer.created_at }));
        setDirectory({ team: teamRows, customers: customerUi }); setTickets(ticketRows.map(toUiTicket)); setAsOf(Date.now());
        const preferences = currentWorkspace.profile.preferences as { email_notifications?: boolean; weekly_digest?: boolean; sound?: boolean };
        setSettings({ name: currentWorkspace.profile.full_name, email: authUser.email ?? "", emailNotifications: preferences.email_notifications ?? true, weeklyDigest: preferences.weekly_digest ?? true, sound: preferences.sound ?? false });
        const defaultPriority = String((currentWorkspace.organizationSettings as { default_priority?: string }).default_priority ?? "normal");
        setNewForm(s => ({ ...s, customer: s.customer || customerRows[0]?.id || "", priority: s.customer ? s.priority : (({ urgent: "Urgent", high: "High", normal: "Normal", low: "Low" } as Record<string, Priority>)[defaultPriority] ?? "Normal") }));
        const sharedTicket = new URLSearchParams(window.location.search).get("ticket"); if (sharedTicket && ticketRows.some(ticket => ticket.id === sharedTicket)) setSelected(sharedTicket);
        setHydrated(true);
      } catch (error) { if (!cancelled) { setDbError(error instanceof Error ? error.message : "Не удалось загрузить данные рабочего пространства."); setHydrated(true); } }
    })();
    return () => { cancelled = true; };
  }, [authUser, reloadKey]);
  useEffect(() => {
    if (!authUser) return;
    const invitationToken = new URLSearchParams(window.location.search).get("invite"); const client = getSupabase();
    if (!invitationToken || !client) return;
    void client.rpc("accept_invitation", { invitation_token: invitationToken }).then(({ data: organizationId, error }) => {
      if (error) { setDbError(error.message); return; }
      window.location.replace(`/?org=${encodeURIComponent(organizationId)}`);
    });
  }, [authUser]);
  useEffect(() => {
    if (!workspace) return;
    const supabase = getSupabase(); if (!supabase) return;
    const channel = supabase.channel(`workspace:${workspace.organizationId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets", filter: `organization_id=eq.${workspace.organizationId}` }, (payload) => {
        if (payload.eventType !== "UPDATE") {
          setReloadKey(value => value + 1);
          return;
        }
        const row = payload.new as {
          id: string;
          subject: string;
          status: "open" | "in_progress" | "waiting" | "resolved";
          priority: "urgent" | "high" | "normal" | "low";
          assignee_id: string | null;
          customer_id: string;
          category: string;
          updated_at: string;
        };
        const statusMap = { open: "Open", in_progress: "In progress", waiting: "Waiting", resolved: "Resolved" } as const;
        setTickets(current => current.map(ticket => ticket.id !== row.id ? ticket : {
          ...ticket,
          subject: row.subject,
          status: statusMap[row.status],
          priority: (row.priority[0].toUpperCase() + row.priority.slice(1)) as Priority,
          assignee: row.assignee_id ?? "",
          customer: row.customer_id,
          category: row.category,
          updatedAt: row.updated_at,
          updated: formatTime(row.updated_at)
        }));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_messages", filter: `organization_id=eq.${workspace.organizationId}` }, () => setReloadKey(value => value + 1))
      .on("postgres_changes", { event: "*", schema: "public", table: "customers", filter: `organization_id=eq.${workspace.organizationId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          const deleted = payload.old as { id?: string };
          if (deleted.id) setDirectory(current => ({ ...current, customers: current.customers.filter(customer => customer.id !== deleted.id) }));
          return;
        }
        setReloadKey(value => value + 1);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "organization_members", filter: `organization_id=eq.${workspace.organizationId}` }, () => setReloadKey(value => value + 1))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles" }, () => setReloadKey(value => value + 1))
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [workspace]);
  useEffect(() => { if (toast) { const id = window.setTimeout(() => setToast(""), 2800); return () => window.clearTimeout(id); } }, [toast]);
  const { team, customers } = directory;
  const current = tickets.find(t => t.id === selected) ?? null;
  const filteredTickets = useMemo(() => tickets.filter(t => {
    const customer = customers.find(c => c.id === t.customer);
    const matches = `${t.displayId} ${t.customer} ${t.subject} ${customer?.name ?? ""} ${customer?.company ?? ""}`.toLowerCase().includes(search.toLowerCase());
    return matches && (statusFilter === "Все статусы" || t.status === statusFilter) && (priorityFilter === "Все приоритеты" || t.priority === priorityFilter) && (assigneeFilter === "Все исполнители" || t.assignee === assigneeFilter);
  }).sort((a, b) => sort === "subject" ? a.subject.localeCompare(b.subject) : sort === "priority" ? priorities.indexOf(a.priority) - priorities.indexOf(b.priority) : 0), [tickets, customers, search, statusFilter, priorityFilter, assigneeFilter, sort]);
  const openCount = tickets.filter(t => t.status === "Open" || t.status === "In progress").length;
  const customerTickets = customers.filter(c => `${c.name} ${c.email} ${c.company}`.toLowerCase().includes(customerSearch.toLowerCase()));
  const filteredTeam = team.filter(p => `${p.name} ${p.email} ${p.role}`.toLowerCase().includes(teamSearch.toLowerCase()));
  function notify(message: string) { setToast(message); }
  async function signOut() { const client = getSupabase(); if (!client) return; const { error } = await client.auth.signOut(); if (error) { setDbError(error.message); return; } writeSessionCookie(null); window.location.replace("/login"); }
  async function perform<T>(action: () => Promise<T>, success: string, done?: (value: T) => void) { try { const value = await action(); done?.(value); setReloadKey(k => k + 1); notify(success); } catch (error) { const message = error instanceof Error ? error.message : "Не удалось выполнить операцию."; setDbError(""); notify(message); } }
  function updateTicket(id: string, patch: Partial<Ticket>, message: string) {
    const supabase = getSupabase();
    if (!supabase) return;

    const previous = tickets.find(ticket => ticket.id === id);
    if (!previous) return;

    const dbPatch = {
      ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
      ...(patch.status !== undefined ? { status: ({ Open: "open", "In progress": "in_progress", Waiting: "waiting", Resolved: "resolved" } as const)[patch.status] } : {}),
      ...(patch.priority !== undefined ? { priority: patch.priority.toLowerCase() as "urgent" | "high" | "normal" | "low" } : {}),
      ...(patch.assignee !== undefined ? { assignee_id: patch.assignee || null } : {}),
      ...(patch.customer !== undefined ? { customer_id: patch.customer } : {}),
      ...(patch.category !== undefined ? { category: patch.category } : {})
    };

    const optimisticTime = new Date().toISOString();

    // Сразу обновляем интерфейс, не ожидая ответа сервера.
    setTickets(current => current.map(ticket => ticket.id !== id ? ticket : {
      ...ticket,
      ...patch,
      updatedAt: optimisticTime,
      updated: formatTime(optimisticTime)
    }));

    void (async () => {
      try {
        await data.updateTicket(supabase, id, dbPatch);
        notify(message);
      } catch (error) {
        // Если сервер отклонил изменение, возвращаем прежнее состояние.
        setTickets(current => current.map(ticket => ticket.id === id ? previous : ticket));
        const errorMessage = error instanceof Error
          ? error.message
          : "Не удалось выполнить операцию с базой данных.";
        setDbError(errorMessage);
        notify(`Не удалось сохранить: ${errorMessage}`);
      }
    })();
  }
  function createTicket(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!newForm.subject.trim()) {
      notify("Введите тему тикета");
      return;
    }
    if (!workspace) {
      notify("Рабочее пространство ещё не загружено");
      return;
    }
    if (!newForm.customer) {
      notify("Выберите клиента");
      return;
    }
    if (!authUser) {
      notify("Не удалось определить пользователя");
      return;
    }

    const supabase = getSupabase();
    if (!supabase) {
      notify("Нет подключения к Supabase");
      return;
    }

    const assignee =
      workspace.members.find(member => member.user_id === authUser.id)?.user_id ?? null;

    void perform(
      () => data.createTicket(supabase, workspace.organizationId, authUser.id, {
        subject: newForm.subject.trim(),
        customer_id: newForm.customer,
        assignee_id: assignee,
        priority: newForm.priority.toLowerCase() as "urgent" | "high" | "normal" | "low",
        category: newForm.category,
        description: newForm.description,
        internal: newForm.internal
      }),
      "Обращение создано",
      ticket => {
        setSelected(ticket.id);
        setModal(false);
        setNewForm({
          subject: "",
          customer: customers[0]?.id ?? "",
          priority: "Normal",
          category: "Account",
          description: "",
          internal: false
        });
      }
    );
  }

  function sendReply(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); if (!current || !reply.trim() || !workspace || !authUser) return; const supabase = getSupabase(); if (!supabase) return; void perform(() => data.addMessage(supabase, workspace.organizationId, current.id, authUser.id, reply, internal), internal ? "Внутренняя заметка добавлена" : "Ответ отправлен", () => setReply("")); }
  function createCustomer(input: { name: string; email: string; company: string; plan: string }) { const supabase = getSupabase(); if (!supabase || !workspace) return; void perform(() => data.createCustomer(supabase, workspace.organizationId, input), "Клиент добавлен"); }

  async function createCustomerFromTicket(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (customerSaving || !workspace) return;
    const supabase = getSupabase();
    if (!supabase) { notify("Нет подключения к Supabase"); return; }

    const values = new FormData(event.currentTarget);
    const input = {
      name: String(values.get("name") || "").trim(),
      email: String(values.get("email") || "").trim(),
      company: String(values.get("company") || "").trim(),
      plan: String(values.get("plan") || "Starter")
    };
    if (!input.name || !input.email) return;

    setCustomerSaving(true);
    try {
      const created = await data.createCustomer(supabase, workspace.organizationId, input);
      setDirectory(current => ({
        ...current,
        customers: [...current.customers, {
          id: created.id,
          name: created.name,
          email: created.email,
          company: created.company,
          plan: created.plan,
          color: palette[current.customers.length % palette.length],
          initials: initials(created.name),
          createdAt: created.created_at
        }]
      }));
      setNewForm(current => ({ ...current, customer: created.id }));
      setCustomerModal(false);
      setReloadKey(value => value + 1);
      notify("Клиент добавлен и выбран");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось создать клиента.";
      setDbError(message);
      notify("Не удалось добавить клиента");
    } finally {
      setCustomerSaving(false);
    }
  }
  function updateCustomer(id: string, input: { name?: string; email?: string; company?: string; plan?: string }) { const supabase = getSupabase(); if (!supabase) return; void perform(() => data.updateCustomer(supabase, id, input), "Данные клиента обновлены"); }
  async function deleteCustomer(id: string) {
    const supabase = getSupabase();
    if (!supabase || !workspace) return;
    try {
      await data.deleteCustomer(supabase, workspace.organizationId, id);
      setDirectory(current => ({ ...current, customers: current.customers.filter(customer => customer.id !== id) }));
      notify("Клиент удалён");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось удалить клиента.";
      notify(message);
    }
  }
  async function inviteMember(email: string, role: "admin" | "agent") { const supabase = getSupabase(); if (!supabase || !workspace) throw new Error("Рабочее пространство недоступно"); const { error } = await supabase.functions.invoke("invite-member", { body: { organizationId: workspace.organizationId, email, role } }); if (error) throw new Error(error.message); setReloadKey(k => k + 1); notify(`Invitation sent to ${email}`); }
  async function completeWorkspaceOnboarding(fullName: string, organizationName: string) { const supabase = getSupabase(); if (!supabase || !workspace || !authUser) throw new Error("Рабочее пространство недоступно"); await data.updateProfile(supabase, authUser.id, fullName); if (workspace.role === "admin") await data.updateOrganization(supabase, workspace.organizationId, organizationName, workspace.organizationSettings); await data.finishOnboarding(supabase); setReloadKey(k => k + 1); }
  function changeRole(userId: string, role: "admin" | "agent") { const supabase = getSupabase(); if (!supabase || !workspace) return; void perform(() => data.setMemberRole(supabase, workspace.organizationId, userId, role), "Роль участника обновлена"); }
  function removeMember(userId: string) { if (userId === authUser?.id || !window.confirm("Удалить этого участника из рабочего пространства?")) return; const supabase = getSupabase(); if (!supabase || !workspace) return; void perform(() => data.removeMember(supabase, workspace.organizationId, userId), "Участник команды удалён"); }
  function saveProfile() { const supabase = getSupabase(); if (!supabase || !authUser) return; void perform(() => data.updateProfile(supabase, authUser.id, settings.name, { email_notifications: settings.emailNotifications, weekly_digest: settings.weeklyDigest, sound: settings.sound }), "Профиль сохранён"); }
  function saveOrganization(name: string, defaultPriority: string, timezone: string) { const supabase = getSupabase(); if (!supabase || !workspace) return; void perform(() => data.updateOrganization(supabase, workspace.organizationId, name, { default_priority: defaultPriority.toLowerCase(), timezone }), "Настройки рабочего пространства сохранены"); }
  function downloadCsv() { const rows = [["ID", "Subject", "Customer", "Status", "Priority", "Assignee"], ...tickets.map(t => [t.displayId, t.subject, customers.find(c => c.id === t.customer)?.name ?? "", t.status, t.priority, team.find(p => p.id === t.assignee)?.name ?? ""])]; const csv = rows.map(r => r.map(value => { const safe = /^[\s]*[=+@-]/.test(value) ? `'${value}` : value; return `"${safe.replaceAll('"', '""')}"`; }).join(",")).join("\n"); const link = document.createElement("a"); link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); link.download = "supportflow-tickets.csv"; link.click(); URL.revokeObjectURL(link.href); notify("CSV export downloaded"); }
  async function importCsv(file: File) { if (!workspace || !authUser) return; try { const rows = parseMvpCsv(await file.text()); const supabase = getSupabase(); if (!supabase) throw new Error("Supabase is not configured."); const count = await data.importLegacyTickets(supabase, workspace.organizationId, authUser.id, rows); setReloadKey(k => k + 1); notify(`Imported or updated ${count} tickets`); } catch (error) { const message = error instanceof Error ? error.message : "CSV import failed."; setDbError(message); notify(`Import failed: ${message}`); } }

  if (!authReady) return <AuthShell><div className="auth-card auth-loading"><div className="loading-spinner" aria-hidden="true" /><h1>загружаем рабочее пространство</h1></div></AuthShell>;
  if (!getSupabase()) return <AuthShell><div className="auth-card"><div className="eyebrow">НАСТРОЙКА SUPPORTFLOW</div><h1>Подключите проект Supabase</h1><p className="auth-help">Добавьте URL проекта и публичный (anon) ключ в <code>.env.local</code>, then restart the app. Never add a service role key to this app.</p><pre>NEXT_PUBLIC_SUPABASE_URL=…{"\n"}NEXT_PUBLIC_SUPABASE_ANON_KEY=…</pre></div></AuthShell>;
  if (authUser && authMode === "recover") return <AuthShell><AuthPanel mode={authMode} setMode={setAuthMode} message={authMessage} setMessage={setAuthMessage} error={authError} setError={setAuthError} /></AuthShell>;
  if (!authUser) return <AuthShell><AuthPanel mode={authMode} setMode={setAuthMode} message={authMessage} setMessage={setAuthMessage} error={authError} setError={setAuthError} /></AuthShell>;
  if (workspace && workspace.userId !== authUser.id) return <AuthShell><div className="auth-card"><h1>Переключаем аккаунт…</h1></div></AuthShell>;
  if (!hydrated) return <AuthShell><div className="auth-card auth-loading"><div className="loading-spinner" aria-hidden="true" /><h1>загружаем организацию</h1>{dbError && <p className="auth-error">{dbError}</p>}</div></AuthShell>;
  if (dbError && !workspace) return <AuthShell><div className="auth-card"><div className="eyebrow">ОШИБКА БАЗЫ ДАННЫХ</div><h1>Не удалось загрузить рабочее пространство</h1><p className="auth-error" role="alert">{dbError}</p><button className="button primary" onClick={() => { setHydrated(false); setDbError(""); setReloadKey(k => k + 1); }}>Повторить</button></div></AuthShell>;
  if (!workspace) return <AuthShell><Onboarding user={authUser} onCreated={() => { setHydrated(false); setReloadKey(k => k + 1); }} /></AuthShell>;
  if (!workspace.profile.onboarding_completed) return <AuthShell><WorkspaceOnboarding fullName={settings.name} email={settings.email} organizationName={workspace.organizationName} canManage={workspace.role === "admin"} onComplete={completeWorkspaceOnboarding} /></AuthShell>;

  return <DirectoryContext.Provider value={directory}><div className={`app-shell ${mobileNav ? "mobile-nav-open" : ""}`}>
    <aside id="workspace-navigation" className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="brand"><span className="brand-mark"><LifeBuoy size={19} strokeWidth={2.3} /></span><span>support<span className="brand-light">flow</span></span><button className="icon-button sidebar-close" onClick={() => setMobileNav(false)}><X size={17} /></button></div>
      <button className="workspace"><span className="workspace-mark">{workspace.organizationName.slice(0,1).toUpperCase()}</span><span className="workspace-copy"><strong>{workspace.organizationName}</strong><small>{workspace.role === "admin" ? "Admin" : "Agent"}</small></span><ChevronDown size={15} /></button>
      <div className="nav-section"><div className="section-label">РАБОЧЕЕ ПРОСТРАНСТВО</div>{nav.map(item => { const Icon = item.icon; return <button
        key={item.name}
        className={`nav-link ${page === item.name ? "active" : ""}`}
        onDragOver={item.name === "Tickets" ? event => {
          event.preventDefault();
          event.currentTarget.classList.add("is-drop-target");
        } : undefined}
        onDragLeave={item.name === "Tickets" ? event => {
          event.currentTarget.classList.remove("is-drop-target");
        } : undefined}
        onDrop={item.name === "Tickets" ? event => {
          event.preventDefault();
          event.currentTarget.classList.remove("is-drop-target", "customer-drag-available");
          const customerId = event.dataTransfer.getData("application/x-supportflow-customer") || event.dataTransfer.getData("text/plain");
          if (!customerId) return;
          setPage("Tickets");
          setSelected(null);
          setNewForm(current => ({ ...current, customer: customerId }));
          setModal(true);
          setMobileNav(false);
        } : undefined}
        onClick={() => { setPage(item.name); setSelected(null); setMobileNav(false); }}
      ><Icon size={17} strokeWidth={1.8} /><span>{item.label}</span>{item.name === "Tickets" && <span className="nav-count">{openCount}</span>}</button>; })}</div>
      <div className="nav-section tools-section"><div className="section-label">ИНСТРУМЕНТЫ</div><button className={`nav-link ${page === "Settings" ? "active" : ""}`} onClick={() => { setPage("Settings"); setSelected(null); setMobileNav(false); }}><Settings size={17} /><span>Настройки</span></button></div>
      <div className="sidebar-bottom"><button className="profile-row" onClick={() => void signOut()} title="Выйти"><Avatar initials={(authUser?.user_metadata.full_name as string | undefined)?.slice(0, 2).toUpperCase() || authUser?.email?.slice(0, 2).toUpperCase() || "ME"} color="#a78bfa" small /><span className="profile-info"><strong>{(authUser?.user_metadata.full_name as string | undefined) || authUser?.email || "Account"}</strong><small>{authUser?.email}</small></span><MoreHorizontal size={18} /></button></div>
    </aside>
    {mobileCustomerDrag && <div className={`mobile-customer-drop-zone ${mobileCustomerDrag.y < 190 ? "is-active" : ""}`} aria-live="polite"><strong>＋ Создать тикет</strong><span>Отпустите, чтобы создать обращение с этим клиентом</span></div>}
    {mobileNav && <button className="scrim" aria-label="Закрыть меню" onClick={() => setMobileNav(false)} />}
    <main className="main-area">
      <header className="topbar mobile-appbar">
        <div className="topbar-left">
          <button className="icon-button mobile-menu" type="button" aria-label="Открыть меню навигации" aria-controls="workspace-navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(true)}><Menu size={20} /></button>
          <div className="breadcrumbs"><strong>{nav.find(item => item.name === page)?.label ?? (current ? "Обращение" : "Настройки")}</strong></div>
        </div>
      </header>
      {dbError && <div className="toast error-toast" role="alert">Ошибка базы данных: {dbError}<button onClick={() => { setDbError(""); setReloadKey(k => k + 1); }}>Повторить</button></div>}
      <div className="page-wrap">
        {current ? <TicketDetails ticket={current} onBack={() => setSelected(null)} onUpdate={updateTicket} onDelete={() => { const supabase = getSupabase(); if (supabase) void perform(() => data.deleteTicket(supabase, current.id), "Ticket deleted", () => setSelected(null)); }} onShowCustomer={() => { setCustomerSearch(customers.find(c => c.id === current.customer)?.name ?? ""); setPage("Customers"); setSelected(null); }} reply={reply} setReply={setReply} internal={internal} setInternal={setInternal} sendReply={sendReply} notify={notify} /> : page === "Overview" ? <Dashboard tickets={tickets} asOf={asOf} openCount={openCount} onPage={setPage} onSelect={setSelected} onCreateTicket={() => setModal(true)} onCreateCustomer={() => setCustomerModal(true)} userName={settings.name || authUser.email || "there"} /> : page === "Tickets" ? <TicketsPage tickets={filteredTickets} search={search} setSearch={setSearch} statusFilter={statusFilter} setStatusFilter={setStatusFilter} priorityFilter={priorityFilter} setPriorityFilter={setPriorityFilter} assigneeFilter={assigneeFilter} setAssigneeFilter={setAssigneeFilter} sort={sort} setSort={setSort} onCreate={() => setModal(true)} onSelect={setSelected} onUpdate={updateTicket} onExport={downloadCsv} onImport={importCsv} /> : page === "Customers" ? <CustomersPage workspaceId={workspace.organizationId} customers={customerTickets} tickets={tickets} search={customerSearch} setSearch={setCustomerSearch} onSelect={id => { setPage("Tickets"); setSearch(id); }} onCreate={createCustomer} onUpdate={updateCustomer} onDelete={deleteCustomer} mobileCustomerDrag={mobileCustomerDrag} setMobileCustomerDrag={setMobileCustomerDrag} onCreateTicket={customerId => { setNewForm(current => ({ ...current, customer: customerId, subject: "", description: "" })); setPage("Tickets"); setSelected(null); setModal(true); }} canManage={true} /> : page === "Team" ? <TeamPage people={filteredTeam} tickets={tickets} search={teamSearch} setSearch={setTeamSearch} canManage={workspace.role === "admin"} onInvite={inviteMember} onRoleChange={changeRole} onRemove={removeMember} currentUserId={authUser.id} /> : page === "Analytics" ? <AnalyticsPage tickets={tickets} asOf={asOf} /> : <SettingsPage settings={settings} setSettings={setSettings} onSaveProfile={saveProfile} organizationName={workspace.organizationName} organizationSettings={workspace.organizationSettings as { default_priority?: string; timezone?: string }} onSaveOrganization={saveOrganization} canManage={workspace.role === "admin"} role={workspace.role} />}
      </div>
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal(false)}><form className="create-modal" onSubmit={createTicket} onClick={e => e.stopPropagation()}><div className="modal-heading"><div><div className="eyebrow">НОВОЕ ОБРАЩЕНИЕ</div><h2>Создать тикет</h2></div><button type="button" className="icon-button" onClick={() => setModal(false)}><X size={18} /></button></div><label>Тема<input autoFocus required value={newForm.subject} onChange={e => setNewForm({ ...newForm, subject: e.target.value })} placeholder="С чем клиенту нужна помощь?" /></label><div className="form-split"><label>Клиент<select value={newForm.customer} onChange={e => { if (e.target.value === "__create_customer__") { setCustomerModal(true); return; } setNewForm({ ...newForm, customer: e.target.value }); }}><option value="__create_customer__">＋ Добавить нового клиента</option>{customers.map(c => <option key={c.id} value={c.id}>{c.name} · {c.company}</option>)}</select></label><label>Приоритет<select value={newForm.priority} onChange={e => setNewForm({ ...newForm, priority: e.target.value as Priority })}>{priorities.map(p => <option key={p} value={p}>{displayLabel(p)}</option>)}</select></label></div><label>Категория<select value={newForm.category} onChange={e => setNewForm({ ...newForm, category: e.target.value })}{...{}}>{["Account", "Billing", "How-to", "Bug", "Feature request", "Integrations"].map(c => <option key={c}>{c}</option>)}</select></label><label>Описание<textarea rows={4} value={newForm.description} onChange={e => setNewForm({ ...newForm, description: e.target.value })} placeholder="Добавьте первое сообщение…" /></label><label className="checkbox-label"><input type="checkbox" checked={newForm.internal} onChange={event => setNewForm({ ...newForm, internal: event.target.checked })} /> Сохранить описание как внутреннюю заметку</label><div className="modal-footer"><span><span className="kbd-hint">⌘</span> Нажмите Enter, чтобы создать</span><button type="button" className="button ghost" onClick={() => setModal(false)}>Отмена</button><button className="button primary"><Plus size={15} /> Создать тикет</button></div></form></div>}
    {customerModal && <div className="modal-backdrop" onClick={() => { if (!customerSaving) setCustomerModal(false); }}>
      <form className="create-modal" onSubmit={createCustomerFromTicket} onClick={event => event.stopPropagation()}>
        <div className="modal-heading">
          <div><div className="eyebrow">НОВЫЙ КЛИЕНТ</div><h2>Добавить клиента</h2></div>
          <button type="button" className="icon-button" disabled={customerSaving} onClick={() => setCustomerModal(false)}><X size={18} /></button>
        </div>
        <label>Имя<input name="name" required autoFocus placeholder="Имя клиента" /></label>
        <label>Электронная почта<input name="email" type="email" required placeholder="name@example.com" /></label>
        <label>Компания<input name="company" placeholder="Название компании" /></label>
        <label>Тариф<select name="plan" defaultValue="Starter"><option value="Starter">Начальный</option><option value="Pro">Профессиональный</option><option value="Enterprise">Корпоративный</option></select></label>
        <div className="modal-footer">
          <button type="button" className="button ghost" disabled={customerSaving} onClick={() => setCustomerModal(false)}>Отмена</button>
          <button className="button primary" disabled={customerSaving}>{customerSaving ? "Сохранение…" : "Сохранить клиента"}</button>
        </div>
      </form>
    </div>}
    {toast && <div className="toast"><span className="toast-check"><Check size={14} /></span>{toast}<button onClick={() => setToast("")}><X size={14} /></button></div>}
  </div></DirectoryContext.Provider>;
}

function PageHeading({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: React.ReactNode }) { return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div><div className="heading-actions">{actions}</div></div>; }
function Dashboard({ tickets, asOf, openCount, onPage, onSelect, onCreateTicket, onCreateCustomer, userName }: { tickets: Ticket[]; asOf: number; openCount: number; onPage: (page: string) => void; onSelect: (id: string) => void; onCreateTicket: () => void; onCreateCustomer: () => void; userName: string }) {
  const { customers } = useContext(DirectoryContext);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const resolved = tickets.filter(t => t.status === "Resolved").length;
  const prioritiesCount = ["Urgent", "High", "Normal", "Low"].map(p => tickets.filter(t => t.priority === p).length);
  const chartData = Array.from({ length: 7 }, (_, index) => { const date = new Date(asOf); date.setDate(date.getDate() - (6 - index)); const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; return { day: date.toLocaleDateString("ru-RU", { weekday: "short" }), tickets: tickets.filter(ticket => ticket.createdAt.slice(0, 10) === key).length }; });
  return <><PageHeading eyebrow={new Date().toLocaleDateString("ru-RU", { weekday: "long", month: "long", day: "numeric" }).toUpperCase()} title={`Здравствуйте, ${userName.split(" ")[0]}`} description="Вот что происходит в вашей службе поддержки сегодня." actions={<div className="create-dropdown">
      <button className="button primary" type="button" aria-expanded={createMenuOpen} onClick={() => setCreateMenuOpen(value => !value)}>
        <Plus size={16} /> Создать <ChevronDown size={15} />
      </button>
      {createMenuOpen && <>
        <button
          type="button"
          className="create-dropdown-backdrop"
          aria-label="Закрыть меню"
          onClick={() => setCreateMenuOpen(false)}
        />
        <div className="create-dropdown-menu">
        <button type="button" onClick={() => { setCreateMenuOpen(false); onCreateTicket(); }}><Inbox size={16} /> Создать тикет</button>
        <button type="button" onClick={() => { setCreateMenuOpen(false); onCreateCustomer(); }}><Users size={16} /> Создать клиента</button>
        </div>
      </>}
    </div>} />
    <div className="kpi-grid"><Kpi title="Всего обращений" value={String(tickets.length)} icon={Inbox} foot="в рабочем пространстве" /><Kpi title="Открытые обращения" value={String(openCount)} icon={MessageSquare} foot="открыты или в работе" /><Kpi title="Решённые" value={String(resolved)} icon={CheckCheck} foot="в рабочем пространстве" /><Kpi title="Среднее время ответа" value="Нет данных" icon={Clock3} foot="нет данных об ответах клиентов" /></div>
    <div className="dashboard-grid"><section className="panel volume-panel"><div className="panel-header"><div><h3>Количество обращений</h3><p>Активность за последние 7 дней</p></div></div><div className="chart-legend"><span><i className="legend-purple" /> Созданные обращения</span></div><div className="volume-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ left: -25, right: 4, top: 8, bottom: 0 }}><defs><linearGradient id="ticketFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b6cf6" stopOpacity={0.24} /><stop offset="95%" stopColor="#8b6cf6" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#252632" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#777987", fontSize: 11 }} dy={9} /><Tooltip contentStyle={{ background: "#1e1f29", border: "1px solid #343541", borderRadius: 9, color: "#fff", fontSize: 12 }} cursor={{ stroke: "#605080", strokeDasharray: "4 4" }} /><Area type="monotone" dataKey="tickets" stroke="#a48bfa" strokeWidth={2.2} fill="url(#ticketFill)" activeDot={{ r: 4, fill: "#a48bfa", stroke: "#171720", strokeWidth: 2 }} /></AreaChart></ResponsiveContainer></div></section>
    <section className="panel priority-panel"><div className="panel-header"><div><h3>Обращения по приоритету</h3><p>Текущее распределение</p></div></div><div className="priority-total"><strong>{tickets.length}</strong><span> всего обращений</span></div><div className="priority-bars">{["Urgent", "High", "Normal", "Low"].map((p, i) => <div className="priority-row" key={p}><div className="priority-label"><Badge kind={p}>{p}</Badge><strong>{prioritiesCount[i]}</strong></div><div className="bar-track"><i className={`bar-${p.toLowerCase()}`} style={{ width: `${Math.max(5, prioritiesCount[i] / Math.max(tickets.length, 1) * 100)}%` }} /></div></div>)}</div><button className="text-action" onClick={() => onPage("Tickets")}>Все обращения <ArrowUpRight size={14} /></button></section></div>
    <div className="bottom-grid"><section className="panel recent-panel"><div className="panel-header"><div><h3>Последние обращения</h3><p>Последние диалоги с клиентами</p></div><button className="text-action" onClick={() => onPage("Tickets")}>Все обращения <ArrowUpRight size={14} /></button></div><div className="recent-list">{tickets.slice(0, 5).map(t => { const c = customers.find(x => x.id === t.customer) ?? customers[0]; return <button className="recent-row" key={t.id} onClick={() => onSelect(t.id)}><Avatar initials={c.initials} color={c.color} small /><span className="recent-copy"><strong>{t.subject}</strong><small>{c.name} · {t.displayId}</small></span><Badge kind={t.priority}>{t.priority}</Badge><span className="recent-time">{t.updated}</span></button>; })}</div></section><section className="panel activity-panel"><div className="panel-header"><div><h3>Активность команды</h3><p>Чем занимается команда</p></div></div><div className="activity-list">{tickets.flatMap(ticket => ticket.comments.slice(-1).map(message => ({ id: message.id, icon: MessageSquare, color: message.internal ? "purple" : "blue", title: message.internal ? "Внутренняя заметка добавлена" : "Новый ответ", sub: ticket.subject, time: message.time }))).slice(-4).map(a => { const Icon = a.icon; return <div className="activity-item" key={a.id}><span className={`activity-icon ${a.color}`}><Icon size={13} /></span><div className="activity-copy"><strong>{a.title}</strong><small>{a.sub}</small><span>{a.time}</span></div></div>; })}</div><button className="text-action" onClick={() => onPage("Team")}>Команда <ArrowUpRight size={14} /></button></section></div>
  </>;
}
function Kpi({ title, value, icon: Icon, foot }: { title: string; value: string; icon: typeof Inbox; foot: string }) { return <div className="panel kpi-card"><div className="kpi-top"><span>{title}</span><Icon size={17} /></div><div className="kpi-main"><strong>{value}</strong></div><div className="kpi-foot">{foot}</div></div>; }
function TicketsPage({ tickets, search, setSearch, statusFilter, setStatusFilter, priorityFilter, setPriorityFilter, assigneeFilter, setAssigneeFilter, sort, setSort, onCreate, onSelect, onUpdate, onExport, onImport }: { tickets: Ticket[]; search: string; setSearch: (v: string) => void; statusFilter: string; setStatusFilter: (v: string) => void; priorityFilter: string; setPriorityFilter: (v: string) => void; assigneeFilter: string; setAssigneeFilter: (v: string) => void; sort: "updated" | "priority" | "subject"; setSort: (v: "updated" | "priority" | "subject") => void; onCreate: () => void; onSelect: (id: string) => void; onUpdate: (id: string, patch: Partial<Ticket>, message: string) => void; onExport: () => void; onImport: (file: File) => void }) {
  const [menuFor, setMenuFor] = useState("");
  const { team, customers } = useContext(DirectoryContext);
  return <><PageHeading eyebrow="ОБРАЩЕНИЯ" title="Обращения" description="Просматривайте обращения и отвечайте клиентам." actions={<><label className="button subtle import-button"><ArrowDown size={15} /> Импорт CSV<input type="file" accept=".csv,text/csv" onChange={event => { const file = event.target.files?.[0]; if (file) onImport(file); event.currentTarget.value = ""; }} /></label><button className="button subtle" onClick={onExport}><ArrowDown size={15} /> Экспорт</button><button className="button primary" onClick={onCreate}><Plus size={16} /> Создать тикет</button></>} /><div className="ticket-toolbar"><div className="ticket-tabs">
<button className={statusFilter === "Все статусы" ? "selected" : ""} onClick={() => setStatusFilter("Все статусы")}>Все обращения <span>{tickets.length}</span></button>
<button className={statusFilter === "Open" ? "selected" : ""} onClick={() => setStatusFilter(statusFilter === "Open" ? "Все статусы" : "Open")}>Открытые</button>
<button className={statusFilter === "Resolved" ? "selected" : ""} onClick={() => setStatusFilter(statusFilter === "Resolved" ? "Все статусы" : "Resolved")}>Решённые</button>
</div><div className="ticket-filters"><div className="table-search"><Search size={15} /><input id="ticket-search" placeholder="Поиск обращений..." value={search} onChange={e => setSearch(e.target.value)} /><kbd>⌘ K</kbd></div><select aria-label="Фильтр по статусу" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option>Все статусы</option>{statuses.map(s => <option key={s} value={s}>{displayLabel(s)}</option>)}</select><select aria-label="Фильтр по приоритету" value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}><option>Все приоритеты</option>{priorities.map(p => <option key={p} value={p}>{displayLabel(p)}</option>)}</select><select aria-label="Фильтр по исполнителю" value={assigneeFilter} onChange={e => setAssigneeFilter(e.target.value)}><option>Все исполнители</option>{team.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button className="filter-icon" title="Сбросить фильтры" onClick={() => { setStatusFilter("Все статусы"); setPriorityFilter("Все приоритеты"); setAssigneeFilter("Все исполнители"); setSearch(""); }}><SlidersHorizontal size={15} /></button></div></div><div className="panel tickets-table-panel"><div className="table-scroll"><table className="tickets-table"><thead><tr><th aria-label="Ticket actions"></th><th>Обращение</th><th>Клиент</th><th>Статус</th><th>Приоритет</th><th>Исполнитель</th><th><button className="sort-button" onClick={() => setSort(sort === "subject" ? "updated" : sort === "updated" ? "priority" : "subject")}>Обновлено <ChevronDown size={13} /></button></th><th></th></tr></thead><tbody>{tickets.map(t => { const c = customers.find(x => x.id === t.customer) ?? customers[0]; const p = team.find(x => x.id === t.assignee) ?? { id: "", name: "Не назначен", email: "", role: "", color: "#777987", initials: "—" }; return <tr key={t.id}><td></td><td><button className="ticket-title-cell" onClick={() => onSelect(t.id)}><strong>{t.subject}</strong><span>{t.displayId} <span className="table-dot">·</span> {t.category}</span></button></td><td><div className="customer-cell"><Avatar initials={c.initials} color={c.color} small /><span><strong>{c.name}</strong><small>{c.company}</small></span></div></td><td><select className={`inline-select status-select ${t.status.toLowerCase().replaceAll(" ", "-")}`} aria-label={`Status ${t.id}`} value={t.status} onChange={e => onUpdate(t.id, { status: e.target.value as Status }, `Ticket marked ${e.target.value.toLowerCase()}`)}>{statuses.map(s => <option key={s} value={s}>{displayLabel(s)}</option>)}</select></td><td><select className={`inline-select priority-select ${t.priority.toLowerCase()}`} aria-label={`Priority ${t.id}`} value={t.priority} onChange={e => onUpdate(t.id, { priority: e.target.value as Priority }, `Priority changed to ${e.target.value.toLowerCase()}`)}>{priorities.map(p => <option key={p} value={p}>{displayLabel(p)}</option>)}</select></td><td><button className="assignee-cell" title="Reassign ticket" onClick={() => setMenuFor(menuFor === t.id ? "" : t.id)}><Avatar initials={p.initials} color={p.color} small /><span>{p.name.split(" ")[0]}</span></button>{menuFor === t.id && <div className="assignee-menu"><button onClick={() => { onUpdate(t.id, { assignee: "" }, "Ticket unassigned"); setMenuFor(""); }}>Не назначен</button>{team.map(person => <button key={person.id} onClick={() => { onUpdate(t.id, { assignee: person.id }, `Assigned to ${person.name}`); setMenuFor(""); }}><Avatar initials={person.initials} color={person.color} small />{person.name}</button>)}</div>}</td><td className="updated-cell">{t.updated}</td><td><button className="icon-button row-more" aria-label="Close ticket" onClick={() => onUpdate(t.id, { status: t.status === "Resolved" ? "Open" : "Resolved" }, t.status === "Resolved" ? "Ticket reopened" : "Ticket resolved")}>{t.status === "Resolved" ? <ArrowUpRight size={15} /> : <Check size={15} />}</button></td></tr>; })}</tbody></table>{tickets.length === 0 && <div className="empty-state"><Search size={20} /><strong>Обращения не найдены</strong><span>Измените поисковый запрос или параметры фильтрации.</span></div>}</div><div className="table-footer"><span>Showing <strong>{tickets.length ? 1 : 0}–{tickets.length}</strong> of <strong>{tickets.length}</strong> tickets</span><div><button className="button subtle small-button" disabled><ChevronLeft size={14} /> Назад</button><button className="button subtle small-button" disabled>Далее <ChevronRight size={14} /></button></div></div></div></>;
}
function TicketDetails({ ticket, onBack, onUpdate, onDelete, onShowCustomer, reply, setReply, internal, setInternal, sendReply, notify }: { ticket: Ticket; onBack: () => void; onDelete: () => void; onShowCustomer: () => void; onUpdate: (id: string, patch: Partial<Ticket>, message: string) => void; reply: string; setReply: (v: string) => void; internal: boolean; setInternal: (v: boolean) => void; sendReply: (e: React.FormEvent<HTMLFormElement>) => void; notify: (v: string) => void }) {
  const { team, customers } = useContext(DirectoryContext);
  const customer = customers.find(c => c.id === ticket.customer) ?? customers[0];
  return <><div className="detail-top"><button className="back-link" onClick={onBack}><ChevronLeft size={15} /> Все обращения</button><span className="detail-id">{ticket.displayId}</span><div className="detail-top-actions"><button className="button subtle small-button" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/?org=${encodeURIComponent(new URLSearchParams(window.location.search).get("org") ?? "")}&ticket=${encodeURIComponent(ticket.id)}`); notify("Ticket link copied to clipboard"); } catch { notify("Clipboard access failed; copy the ticket URL from your browser."); } }}><ArrowUpRight size={14} /> Share</button><button className="icon-button" onClick={() => { const subject = window.prompt("Edit ticket subject", ticket.subject); if (subject?.trim() && subject.trim() !== ticket.subject) onUpdate(ticket.id, { subject: subject.trim() }, "Ticket updated"); }} aria-label="Edit ticket subject"><Pencil size={15} /></button><button className="icon-button" onClick={() => { if (window.confirm("Delete this ticket and its conversation history?")) onDelete(); }} aria-label="Delete ticket"><X size={17} /></button></div></div><div className="detail-layout"><div className="detail-main"><div className="detail-title"><div className="eyebrow">{ticket.category.toUpperCase()} <span>·</span> CREATED {ticket.created.toUpperCase()}</div><h1>{ticket.subject}</h1><div className="detail-status-row"><Badge kind={ticket.status}>{ticket.status}</Badge><Badge kind={ticket.priority}>{ticket.priority}</Badge><span className="detail-updated">Updated {ticket.updated}</span></div></div><div className="conversation"><div className="conversation-heading"><h3>Conversation</h3><span>{ticket.comments.length} messages</span></div>{ticket.comments.length ? ticket.comments.map(comment => <div className={`message ${comment.internal ? "internal-message" : ""}`} key={comment.id}><Avatar initials={initials(comment.author)} color={comment.internal || comment.author !== customer.name ? "#a78bfa" : customer.color} small /><div className="message-content"><div className="message-meta"><strong>{comment.author}</strong>{comment.internal && <span className="note-label">INTERNAL NOTE</span>}<time>{comment.time}</time></div><p>{comment.body}</p></div></div>) : <div className="empty-conversation">No messages yet. Send the first reply below.</div>}<form className="reply-box" onSubmit={sendReply}><div className="reply-tabs"><button type="button" className={!internal ? "active" : ""} onClick={() => setInternal(false)}><MessageSquare size={14} /> Reply</button><button type="button" className={internal ? "active note-tab" : ""} onClick={() => setInternal(true)}><Tag size={14} /> Internal note</button></div><textarea rows={3} placeholder={internal ? "Add a note for your team…" : `Reply to ${customer.name}…`} value={reply} onChange={e => setReply(e.target.value)} /><div className="reply-footer"><span>{internal ? "Only your team can see this note" : "Press ⌘ + Enter to send"}</span><button className="button primary" disabled={!reply.trim()}><Send size={14} /> Send {internal ? "note" : "reply"}</button></div></form></div></div><aside className="detail-sidebar"><div className="detail-side-section"><div className="side-section-title">Ticket properties</div><label>Status<select value={ticket.status} onChange={e => onUpdate(ticket.id, { status: e.target.value as Status }, "Ticket status updated")}><option>Open</option><option>In progress</option><option>Waiting</option><option>Resolved</option></select></label><label>Приоритет<select value={ticket.priority} onChange={e => onUpdate(ticket.id, { priority: e.target.value as Priority }, "Ticket priority updated")}>{priorities.map(p => <option key={p} value={p}>{displayLabel(p)}</option>)}</select></label><label>Assignee<select value={ticket.assignee} onChange={e => onUpdate(ticket.id, { assignee: e.target.value }, "Ticket reassigned")}><option value="">Не назначен</option>{team.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Категория<select value={ticket.category} onChange={event => onUpdate(ticket.id, { category: event.target.value }, "Ticket category updated")}>{["Account","Billing","How-to","Bug","Feature request","Integrations"].map(category => <option key={category}>{category}</option>)}</select></label><label>Клиент<select value={ticket.customer} onChange={event => onUpdate(ticket.id, { customer: event.target.value }, "Ticket customer updated")}>{customers.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div><div className="detail-side-section"><div className="side-section-title">Клиент</div><div className="customer-profile"><Avatar initials={customer.initials} color={customer.color} /><span><strong>{customer.name}</strong><small>{customer.company}</small></span></div><div className="customer-details"><div><span>Электронная почта</span><a href={`mailto:${customer.email}`}>{customer.email}</a></div><div><span>Тариф</span><strong>{displayLabel(customer.plan)}</strong></div><div><span>Customer since</span><strong>{new Date(customer.createdAt).toLocaleDateString()}</strong></div></div><button className="customer-link" onClick={onShowCustomer}>View customer profile <ArrowUpRight size={13} /></button></div><div className="detail-side-section"><div className="side-section-title">Activity</div>{ticket.events.length ? ticket.events.map(event => <div className="timeline-item" key={event.id}><span className={`timeline-dot ${event.event_type === "created" ? "green-dot" : "purple-dot"}`} /><div><strong>{event.event_type === "created" ? "Ticket created" : event.event_type === "status" ? `Status changed to ${String(event.new_value).replaceAll('"', "")}` : event.event_type === "priority" ? `Priority changed to ${String(event.new_value).replaceAll('"', "")}` : event.event_type === "assignee" ? "Ticket reassigned" : event.event_type}</strong><small>{new Date(event.created_at).toLocaleString()}</small></div></div>) : <div className="empty-conversation">No activity yet.</div>}</div><button className="resolve-button" onClick={() => onUpdate(ticket.id, { status: ticket.status === "Resolved" ? "Open" : "Resolved" }, ticket.status === "Resolved" ? "Ticket reopened" : "Ticket marked as resolved")}>{ticket.status === "Resolved" ? <><ArrowUpRight size={15} /> Reopen ticket</> : <><Check size={15} /> Resolve ticket</>}</button></aside></div></>;
}
function CustomersPage({ customers: listed, tickets, search, setSearch, onSelect, onCreate, onUpdate, onDelete, onCreateTicket, mobileCustomerDrag, setMobileCustomerDrag, canManage, workspaceId }: { customers: Customer[]; tickets: Ticket[]; search: string; setSearch: (v: string) => void; onSelect: (id: string) => void; onCreate: (input: { name: string; email: string; company: string; plan: string }) => void; onUpdate: (id: string, input: { name?: string; email?: string; company?: string; plan?: string }) => void; onDelete: (id: string) => void; onCreateTicket: (customerId: string) => void; mobileCustomerDrag: { customerId: string; y: number } | null; setMobileCustomerDrag: (value: { customerId: string; y: number } | null) => void; canManage: boolean; workspaceId: string }) { const [formOpen, setFormOpen] = useState(false); const [editing, setEditing] = useState<Customer | null>(null);
  const [customerOrder, setCustomerOrder] = useState<string[]>([]);
  const [orderReady, setOrderReady] = useState(false);
  const [draggedCustomer, setDraggedCustomer] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const dropPosition = useRef<string | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const flipRects = useRef(new Map<string, DOMRect>());
  const mobilePressTimer = useRef<number | null>(null);
  const mobilePressStart = useRef<{ x: number; y: number; lastY: number; customerId: string } | null>(null);
  const mobileDragGhost = useRef<HTMLElement | null>(null);
  const mobileDropSlot = useRef<{ id: string; after: boolean } | null>(null);
  const mobilePointerY = useRef(0);
  const mobileAutoScrollFrame = useRef<number | null>(null);

  function stopMobileAutoScroll() {
    if (mobileAutoScrollFrame.current !== null) {
      window.cancelAnimationFrame(mobileAutoScrollFrame.current);
      mobileAutoScrollFrame.current = null;
    }
  }

  function startMobileAutoScroll() {
    stopMobileAutoScroll();
    const tick = () => {
      if (!mobileDragGhost.current) {
        mobileAutoScrollFrame.current = null;
        return;
      }
      const edge = 88;
      const y = mobilePointerY.current;
      let speed = 0;
      if (y < edge) speed = -Math.max(2, Math.ceil((edge - y) * 0.2));
      else if (y > window.innerHeight - edge) speed = Math.max(2, Math.ceil((y - (window.innerHeight - edge)) * 0.2));
      if (speed) window.scrollBy(0, speed);
      mobileAutoScrollFrame.current = window.requestAnimationFrame(tick);
    };
    mobileAutoScrollFrame.current = window.requestAnimationFrame(tick);
  }

  useLayoutEffect(() => {
    if (!flipRects.current.size) return;

    const previous = flipRects.current;

    cardRefs.current.forEach((element, id) => {
      const before = previous.get(id);
      if (!before || !element.isConnected) return;

      const after = element.getBoundingClientRect();
      const dx = before.left - after.left;
      const dy = before.top - after.top;

      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      element.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: "translate(0, 0)" }
        ],
        {
          duration: 280,
          easing: "cubic-bezier(0.2, 0.75, 0.25, 1)"
        }
      );
    });

    flipRects.current.clear();
  }, [customerOrder]);
  const orderKey = `supportflow:customer-order:${workspaceId}`;

  useEffect(() => {
    let savedOrder: string[] = [];

    try {
      const saved = window.localStorage.getItem(orderKey);
      const parsed = saved ? JSON.parse(saved) : [];
      savedOrder = Array.isArray(parsed)
        ? parsed.filter((id): id is string => typeof id === "string")
        : [];
    } catch {
      savedOrder = [];
    }

    const frame = window.requestAnimationFrame(() => {
      setCustomerOrder(savedOrder);
      setOrderReady(true);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [orderKey]);

  useEffect(() => {
    if (!orderReady) return;

    const frame = window.requestAnimationFrame(() => {
      setCustomerOrder(current => {
        const missing = listed
          .map(customer => customer.id)
          .filter(id => !current.includes(id));

        return missing.length ? [...current, ...missing] : current;
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [listed, orderReady]);

  useEffect(() => {
    if (!orderReady) return;
    try {
      window.localStorage.setItem(orderKey, JSON.stringify(customerOrder));
    } catch {
      // Ignore unavailable browser storage.
    }
  }, [customerOrder, orderKey, orderReady]);

  const orderedListed = [...listed].sort((a, b) => {
    const ai = customerOrder.indexOf(a.id);
    const bi = customerOrder.indexOf(b.id);
    return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
  });

  function moveCustomer(draggedId: string, targetId: string, after = false) {
    if (draggedId === targetId) return;

    cardRefs.current.forEach((element, id) => {
      flipRects.current.set(id, element.getBoundingClientRect());
    });

    setCustomerOrder(current => {
      const base = current.length ? [...current] : listed.map(customer => customer.id);
      const from = base.indexOf(draggedId);
      const to = base.indexOf(targetId);
      if (from < 0 || to < 0) return base;

      base.splice(from, 1);
      const targetIndex = base.indexOf(targetId);
      base.splice(targetIndex + (after ? 1 : 0), 0, draggedId);
      return base;
    });
  } const save = (event: React.FormEvent<HTMLFormElement>) => { event.preventDefault(); const values = new FormData(event.currentTarget); const input = { name: String(values.get("name") || "").trim(), email: String(values.get("email") || "").trim(), company: String(values.get("company") || "").trim(), plan: String(values.get("plan") || "Starter") }; if (editing) onUpdate(editing.id, input); else onCreate(input); setEditing(null); setFormOpen(false); }; return <><PageHeading eyebrow="КЛИЕНТЫ И ОБРАЩЕНИЯ" title="Клиенты" description="Знакомьтесь с людьми, которые стоят за каждым обращением." actions={<><button className="button subtle" onClick={() => { const input = document.getElementById("customer-search"); input?.focus(); }}><Search size={15} /> Найти клиента</button>{canManage && <button className="button primary" onClick={() => setFormOpen(true)}><Plus size={15} /> Добавить клиента</button>}</>} /><div className="customer-toolbar"><div className="table-search customer-search"><Search size={15} /><input id="customer-search" placeholder="Поиск клиентов…" value={search} onChange={e => setSearch(e.target.value)} /></div><span className="results-label">{listed.length} {listed.length === 1 ? "клиент" : listed.length < 5 ? "клиента" : "клиентов"}</span></div><div className="customer-grid">{orderedListed.map(c => { const count = tickets.filter(t => t.customer === c.id).length; const last = tickets.find(t => t.customer === c.id); return <article
      className={`panel customer-card ${draggedCustomer === c.id ? "customer-card-dragging mobile-customer-touch-dragging" : ""} ${dropTarget === c.id ? "customer-card-drop-target" : ""}`}
      key={c.id}
      data-customer-id={c.id}
      draggable={typeof window === "undefined" ? true : !window.matchMedia("(pointer: coarse)").matches}
      onPointerDown={event => {
        if (event.pointerType !== "touch" || (event.target as HTMLElement).closest("button, a, input, select, textarea")) return;
        const card = event.currentTarget;
        mobilePressStart.current = { x: event.clientX, y: event.clientY, lastY: event.clientY, customerId: c.id };
        card.setPointerCapture(event.pointerId);
        mobilePressTimer.current = window.setTimeout(() => {
          const origin = mobilePressStart.current;
          if (!origin || origin.customerId !== c.id) return;
          const rect = card.getBoundingClientRect();
          const ghost = card.cloneNode(true) as HTMLElement;
          ghost.classList.add("mobile-customer-drag-ghost");
          Object.assign(ghost.style, { position:"fixed", left:`${rect.left}px`, top:`${rect.top}px`, width:`${rect.width}px`, height:`${rect.height}px`, margin:"0", pointerEvents:"none", zIndex:"99999", transform:"scale(.42)", transformOrigin:"top left" });
          document.body.appendChild(ghost);
          mobileDragGhost.current = ghost;
          mobilePointerY.current = origin.y;
          setMobileCustomerDrag({ customerId: c.id, y: origin.y });
          startMobileAutoScroll();
          card.classList.add("mobile-customer-drag-placeholder");
          document.body.classList.add("mobile-card-drag-active");
          setDraggedCustomer(c.id);
          if (navigator.vibrate) navigator.vibrate(18);
        }, 360);
      }}
      onPointerMove={event => {
        if (event.pointerType !== "touch") return;
        const origin = mobilePressStart.current;
        if (!origin || origin.customerId !== c.id) return;
        mobilePointerY.current = event.clientY;
        if (mobileDragGhost.current) setMobileCustomerDrag({ customerId: c.id, y: event.clientY });
        if (!mobileDragGhost.current) {
          const dx = event.clientX - origin.x;
          const dy = event.clientY - origin.y;
          if (Math.hypot(dx, dy) > 9) {
            if (mobilePressTimer.current !== null) window.clearTimeout(mobilePressTimer.current);
            mobilePressTimer.current = null;
            window.scrollBy(0, origin.lastY - event.clientY);
            mobilePressStart.current = { ...origin, x:event.clientX, y:event.clientY, lastY:event.clientY };
          }
          return;
        }
        if (event.cancelable) event.preventDefault();
        const ghost = mobileDragGhost.current;
        ghost.style.left = `${event.clientX - 38}px`;
        ghost.style.top = `${event.clientY - 34}px`;
        const cards = [...document.querySelectorAll<HTMLElement>(".customer-grid .customer-card:not(.mobile-customer-drag-placeholder)")];
        let best: { el: HTMLElement; id: string; after: boolean; distance: number } | null = null;
        for (const el of cards) {
          const r = el.getBoundingClientRect();
          const horizontal = event.clientX >= r.left && event.clientX <= r.right;
          const vertical = event.clientY >= r.top && event.clientY <= r.bottom;
          const centerX = r.left + r.width/2, centerY = r.top + r.height/2;
          const after = Math.abs(event.clientX-centerX) > Math.abs(event.clientY-centerY) ? event.clientX > centerX : event.clientY > centerY;
          const distance = Math.hypot(event.clientX-centerX,event.clientY-centerY) + (horizontal && vertical ? 0 : 80);
          if (!best || distance < best.distance) best = { el,id:el.dataset.customerId || "",after,distance };
        }
        document.querySelectorAll(".customer-card").forEach(el => el.classList.remove("mobile-insert-before","mobile-insert-after"));
        if (best?.id) {
          best.el.classList.add(best.after ? "mobile-insert-after" : "mobile-insert-before");
          mobileDropSlot.current = { id:best.id, after:best.after };
        } else mobileDropSlot.current = null;
      }}
      onPointerUp={event => {
        if (event.pointerType !== "touch") return;
        if (mobilePressTimer.current !== null) window.clearTimeout(mobilePressTimer.current);
        mobilePressTimer.current = null;
        stopMobileAutoScroll();
        if (mobileDragGhost.current && event.clientY < 190) onCreateTicket(c.id);
        else if (mobileDragGhost.current && mobileDropSlot.current) moveCustomer(c.id,mobileDropSlot.current.id,mobileDropSlot.current.after);
        mobileDragGhost.current?.remove();
        mobileDragGhost.current = null;
        document.querySelectorAll(".customer-card").forEach(el => el.classList.remove("mobile-insert-before","mobile-insert-after","mobile-customer-drag-placeholder"));
        document.body.classList.remove("mobile-card-drag-active");
        mobileDropSlot.current = null;
        mobilePressStart.current = null;
        setMobileCustomerDrag(null);
        setDraggedCustomer(null);
      }}
      onPointerCancel={event => {
        if (event.pointerType !== "touch") return;
        if (mobilePressTimer.current !== null) window.clearTimeout(mobilePressTimer.current);
        mobilePressTimer.current = null;
        stopMobileAutoScroll();
        mobileDragGhost.current?.remove();
        mobileDragGhost.current = null;
        document.querySelectorAll(".customer-card").forEach(el => el.classList.remove("mobile-insert-before","mobile-insert-after","mobile-customer-drag-placeholder"));
        document.body.classList.remove("mobile-card-drag-active");
        mobileDropSlot.current = null;
        mobilePressStart.current = null;
        setMobileCustomerDrag(null);
        setDraggedCustomer(null);
      }}
      onDragStart={event => {
        if ((event.target as HTMLElement).closest("button, a, input, select, textarea")) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.setData("application/x-supportflow-customer", c.id);
        event.dataTransfer.setData("text/plain", c.id);
        event.dataTransfer.effectAllowed = "move";
        setDraggedCustomer(c.id);
        document.querySelectorAll(".nav-link")[1]?.classList.add("customer-drag-available");
      }}
      onDragEnd={() => {
        dropPosition.current = null;
        setDraggedCustomer(null);
        setDropTarget(null);
        document.querySelectorAll(".nav-link").forEach(link => {
          link.classList.remove("customer-drag-available", "is-drop-target");
        });
      }}
      onDragOver={event => {
        if (!draggedCustomer || draggedCustomer === c.id) return;
        event.preventDefault();

        const rect = event.currentTarget.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        const after = Math.abs(dx) >= Math.abs(dy) ? dx > 0 : dy > 0;
        const position = `${c.id}:${after ? "after" : "before"}`;

        if (dropPosition.current !== position) {
          dropPosition.current = position;
          setDropTarget(c.id);
          moveCustomer(draggedCustomer, c.id, after);
        }
      }}
      ref={element => {
        if (element) cardRefs.current.set(c.id, element);
        else cardRefs.current.delete(c.id);
      }}
      onDragLeave={event => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropTarget(current => current === c.id ? null : current);
        }
      }}
      onDrop={event => {
        event.preventDefault();
        setDraggedCustomer(null);
        setDropTarget(null);
        dropPosition.current = null;
      }}
    ><div className="customer-card-top"><Avatar initials={c.initials} color={c.color} /><div><div>{canManage && <><button className="icon-button" onClick={() => { setEditing(c); setFormOpen(true); }} aria-label="Изменить клиента" title="Редактировать"><Pencil size={15} /></button><button className="icon-button" onClick={() => { if (window.confirm("Delete customer? Customers with tickets cannot be deleted.")) onDelete(c.id); }} aria-label="Удалить клиента"><X size={15} /></button></>}<button className="icon-button" onClick={() => onSelect(c.id)} aria-label="Открыть тикеты клиента" title="Открыть тикеты"><Send size={16} /></button>
</div></div></div><h3>{c.name}</h3><span className="customer-company">{c.company}</span><a href={`mailto:${c.email}`} className="customer-email">{c.email}</a><div className="customer-card-bottom"><span className="plan-pill">{displayLabel(c.plan)}</span><button onClick={() => onSelect(c.id)}>{count} {count === 1 ? "обращение" : count < 5 ? "обращения" : "обращений"} <ArrowUpRight size={13} /></button></div>{last && <button className="last-ticket" onClick={() => onSelect(c.id)}><span>Последнее обращение</span>{last.subject}</button>}</article>; })}</div>{listed.length === 0 && <div className="empty-state"><strong>Клиенты не найдены</strong></div>}{formOpen && <div className="modal-backdrop" onClick={() => { setFormOpen(false); setEditing(null); }}><form className="create-modal" onSubmit={save} onClick={event => event.stopPropagation()}><div className="modal-heading"><div><div className="eyebrow">КАРТОЧКА КЛИЕНТА</div><h2>{editing ? "Изменить клиента" : "Добавить клиента"}</h2></div><button type="button" className="icon-button" onClick={() => { setFormOpen(false); setEditing(null); }}><X size={18} /></button></div><label>Имя<input name="name" required defaultValue={editing?.name ?? ""} /></label><label>Электронная почта<input name="email" type="email" required defaultValue={editing?.email ?? ""} /></label><label>Компания<input name="company" defaultValue={editing?.company ?? ""} /></label><label>Тариф<select name="plan" defaultValue={editing?.plan ?? "Starter"}><option value="Starter">Стартовый</option><option value="Pro">Профессиональный</option><option value="Enterprise">Корпоративный</option></select></label><div className="modal-footer"><button type="button" className="button ghost" onClick={() => { setFormOpen(false); setEditing(null); }}>Отмена</button><button className="button primary">Сохранить клиента</button></div></form></div>}</>; }
function TeamPage({ people, tickets, search, setSearch, canManage, onInvite, onRoleChange, onRemove, currentUserId }: { people: Person[]; tickets: Ticket[]; search: string; setSearch: (v: string) => void; canManage: boolean; onInvite: (email: string, role: "admin" | "agent") => Promise<void>; onRoleChange: (userId: string, role: "admin" | "agent") => void; onRemove: (userId: string) => void; currentUserId: string }) {
  const { team } = useContext(DirectoryContext); const [inviteOpen, setInviteOpen] = useState(false); const [inviteError, setInviteError] = useState(""); const [inviteBusy, setInviteBusy] = useState(false);
  async function submitInvite(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setInviteBusy(true); setInviteError(""); const form = new FormData(event.currentTarget); try { await onInvite(String(form.get("email") ?? ""), form.get("role") === "admin" ? "admin" : "agent"); setInviteOpen(false); } catch (error) { setInviteError(error instanceof Error ? error.message : "Invitation failed."); } finally { setInviteBusy(false); } }
  return <><PageHeading eyebrow="КОМАНДА" title="Команда" description="Люди, которые помогают вашим клиентам." actions={canManage ? <button className="button primary" onClick={() => setInviteOpen(true)}><Plus size={15} /> Пригласить участника</button> : undefined} /><div className="team-summary"><div className="panel team-summary-card"><span>КОМАНДА</span><strong>{team.length}</strong><small>{canManage ? "в рабочем пространстве" : "Участники рабочего пространства"}</small></div><div className="panel team-summary-card"><span>НАЗНАЧЕНО ТИКЕТОВ</span><strong>{tickets.filter(t => t.status !== "Resolved").length}</strong><small>открытые и в работе</small></div><div className="panel team-summary-card"><span>РЕШЕНО</span><strong>{tickets.filter(t => t.status === "Resolved").length}</strong><small>обращения рабочего пространства</small></div></div><div className="customer-toolbar team-toolbar"><div className="table-search customer-search"><Search size={15} /><input placeholder="Поиск по команде…" value={search} onChange={e => setSearch(e.target.value)} /></div><span className="results-label">{people.length} участников</span></div><div className="panel team-table-panel"><div className="table-scroll"><table className="tickets-table team-table"><thead><tr><th>УЧАСТНИК</th><th>РОЛЬ</th><th>ДОСТУП</th><th>ASSIGNED</th><th>РЕШЕНО</th><th></th></tr></thead><tbody>{people.map(person => { const assigned = tickets.filter(t => t.assignee === person.id); return <tr key={person.id}><td><div className="customer-cell"><Avatar initials={person.initials} color={person.color} /><span><strong>{person.name}</strong><small>{person.email}</small></span></div></td><td>{canManage && person.id !== currentUserId ? <select aria-label={`Role for ${person.name}`} value={person.role.toLowerCase()} onChange={event => onRoleChange(person.id, event.target.value === "admin" ? "admin" : "agent")}><option value="agent">Специалист поддержки</option><option value="admin">Администратор</option></select> : <span className="role-pill">{person.role}</span>}</td><td><span className="member-status">Участник</span></td><td className="metric-cell">{assigned.filter(t => t.status !== "Resolved").length}</td><td className="metric-cell">{assigned.filter(t => t.status === "Resolved").length}</td><td>{canManage && person.id !== currentUserId && <button className="icon-button" aria-label={`Remove ${person.name}`} onClick={() => onRemove(person.id)}><X size={16} /></button>}</td></tr>; })}</tbody></table>{people.length === 0 && <div className="empty-state"><strong>Участники команды не найдены</strong></div>}</div></div>{inviteOpen && <div className="modal-backdrop" onClick={() => setInviteOpen(false)}><form className="create-modal" onSubmit={submitInvite} onClick={event => event.stopPropagation()}><div className="modal-heading"><div><div className="eyebrow">ДОСТУП К КОМАНДЕ</div><h2>Пригласить участника</h2></div><button type="button" className="icon-button" onClick={() => setInviteOpen(false)}><X size={18} /></button></div><p className="auth-help">Отправим на почту одноразовую ссылку-приглашение. Она будет действовать семь дней.</p><label>Электронная почта<input name="email" type="email" required /></label><label>Роль<select name="role"><option value="agent">Специалист поддержки</option><option value="admin">Администратор</option></select></label>{inviteError && <p className="auth-error" role="alert">{inviteError}</p>}<div className="modal-footer"><button type="button" className="button ghost" onClick={() => setInviteOpen(false)}>Отмена</button><button className="button primary" disabled={inviteBusy}>{inviteBusy ? "Отправка…" : "Отправить приглашение"}</button></div></form></div>}</>;
}
function AnalyticsPage({ tickets, asOf }: { tickets: Ticket[]; asOf: number }) {
  const { team } = useContext(DirectoryContext); const categories = [...new Set(tickets.map(ticket => ticket.category))];
  const chartData = Array.from({ length: 7 }, (_, index) => { const date = new Date(asOf); date.setDate(date.getDate() - (6 - index)); const key = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`; return { day: date.toLocaleDateString("ru-RU", { weekday: "short" }), tickets: tickets.filter(ticket => ticket.createdAt.slice(0, 10) === key).length }; });
  const lastWeekCount = tickets.filter(ticket => asOf - Date.parse(ticket.createdAt) <= 7 * 86400000).length; const resolved = tickets.filter(ticket => ticket.status === "Resolved").length;
  return <><PageHeading eyebrow="ЭФФЕКТИВНОСТЬ" title="Аналитика" description="Показатели рабочего пространства на основе обращений." /><div className="kpi-grid analytics-kpis"><Kpi title="Создано за 7 дней" value={String(lastWeekCount)} icon={Inbox} foot="в рабочем пространстве" /><Kpi title="Решено" value={String(resolved)} icon={CheckCheck} foot="всего обращений" /><Kpi title="В работе" value={String(tickets.filter(ticket => ticket.status === "Open" || ticket.status === "In progress").length)} icon={Clock3} foot="открыты или в работе" /><Kpi title="Удовлетворённость клиентов" value="Нет данных" icon={Sparkles} foot="нет данных об оценках" /></div><div className="dashboard-grid"><section className="panel volume-panel"><div className="panel-header"><div><h3>Динамика обращений</h3><p>Созданные обращения по дням · последние 7 дней</p></div></div><div className="volume-chart analytics-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ left: -25, right: 4, top: 8, bottom: 0 }}><defs><linearGradient id="analyticsFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8b6cf6" stopOpacity={0.24} /><stop offset="95%" stopColor="#8b6cf6" stopOpacity={0} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#252632" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#777987", fontSize: 11 }} dy={9} /><Tooltip contentStyle={{ background: "#1e1f29", border: "1px solid #343541", borderRadius: 9, color: "#fff", fontSize: 12 }} /><Area type="monotone" dataKey="tickets" stroke="#a48bfa" strokeWidth={2.2} fill="url(#analyticsFill)" /></AreaChart></ResponsiveContainer></div></section><section className="panel priority-panel"><div className="panel-header"><div><h3>По категориям</h3><p>Зафиксированные обращения</p></div></div>{categories.length ? <div className="priority-bars category-bars">{categories.map((category, i) => { const count = tickets.filter(ticket => ticket.category === category).length; return <div className="priority-row" key={category}><div className="priority-label"><span>{category}</span><strong>{count}</strong></div><div className="bar-track"><i className={`category-bar category-${i % 6}`} style={{ width: `${Math.max(6, count / Math.max(tickets.length, 1) * 100)}%` }} /></div></div>; })}</div> : <div className="empty-state"><strong>Пока нет данных об обращениях</strong></div>}</section></div><h2 className="section-heading">Эффективность команды</h2><div className="team-performance">{team.map(person => { const assigned = tickets.filter(ticket => ticket.assignee === person.id); return <div className="panel performance-card" key={person.id}><div className="performance-person"><Avatar initials={person.initials} color={person.color} small /><div><strong>{person.name}</strong><small>{person.role}</small></div></div><div className="performance-stats"><div><strong>{assigned.filter(ticket => ticket.status === "Resolved").length}</strong><small>Решено</small></div><div><strong>{assigned.filter(ticket => ticket.status !== "Resolved").length}</strong><small>Открыто</small></div><div><strong>—</strong><small>Оценка удовлетворённости</small></div></div></div>; })}</div></>;
}
function SettingsPage({ settings, setSettings, onSaveProfile, organizationName, organizationSettings, onSaveOrganization, canManage, role }: { settings: { name: string; email: string; emailNotifications: boolean; weeklyDigest: boolean; sound: boolean }; setSettings: React.Dispatch<React.SetStateAction<{ name: string; email: string; emailNotifications: boolean; weeklyDigest: boolean; sound: boolean }>>; onSaveProfile: () => void; organizationName: string; organizationSettings: { default_priority?: string; timezone?: string }; onSaveOrganization: (name: string, priority: string, timezone: string) => void; canManage: boolean; role: "admin" | "agent" }) {
  const [name, setName] = useState(organizationName); const [priority, setPriority] = useState(organizationSettings.default_priority ?? "normal"); const [timezone, setTimezone] = useState(organizationSettings.timezone ?? "UTC");
  return <><PageHeading eyebrow="НАСТРОЙКИ" title="Настройки" description="Управляйте рабочим пространством и личными настройками." /><div className="settings-layout"><div className="settings-nav"><button className="active"><UserRound size={16} /> Профиль</button><button onClick={() => document.getElementById("notifications")?.scrollIntoView({ behavior: "smooth" })}><Bell size={16} /> Уведомления</button><button onClick={() => document.getElementById("general")?.scrollIntoView({ behavior: "smooth" })}><Settings size={16} /> Общие</button></div><div className="settings-content"><section className="panel settings-panel"><div className="settings-panel-heading"><div><h3>Личная информация</h3><p>Обновите личные данные и информацию, которую видят другие.</p></div><Avatar initials={initials(settings.name || settings.email)} color="#a78bfa" /></div><div className="settings-fields"><label>Полное имя<input value={settings.name} onChange={e => setSettings(s => ({ ...s, name: e.target.value }))} /></label><label>Электронная почта<input type="email" value={settings.email} disabled /></label><label>Роль<input value={role === "admin" ? "Администратор рабочего пространства" : "Специалист поддержки"} disabled /></label></div><div className="settings-save"><span>Данные профиля сохраняются в вашем аккаунте.</span><button className="button primary" onClick={onSaveProfile}><Check size={14} /> Сохранить изменения</button></div></section><section className="panel settings-panel" id="notifications"><div className="settings-panel-heading"><div><h3>Уведомления</h3><p>Настройте параметры уведомлений.</p></div></div><Toggle label="Уведомления по электронной почте" description="Получать письмо, когда тикет назначен вам." value={settings.emailNotifications} onChange={v => setSettings(s => ({ ...s, emailNotifications: v }))} /><Toggle label="Еженедельная сводка" description="Получать еженедельную сводку о работе команды." value={settings.weeklyDigest} onChange={v => setSettings(s => ({ ...s, weeklyDigest: v }))} /><Toggle label="Звуковые уведомления" description="Воспроизводить звук при поступлении новых сообщений." value={settings.sound} onChange={v => setSettings(s => ({ ...s, sound: v }))} /><div className="settings-save"><span>Сохраните изменения, чтобы применить настройки уведомлений.</span><button className="button primary" onClick={onSaveProfile}><Check size={14} /> Сохранить настройки</button></div></section>{canManage && <section className="panel settings-panel" id="general"><div className="settings-panel-heading"><div><h3>Общие</h3><p>Настройки рабочего пространства доступны всем участникам.</p></div></div><div className="general-setting"><div><strong>Название рабочего пространства</strong><small>Это название видно всем участникам рабочего пространства.</small></div><input value={name} onChange={event => setName(event.target.value)} /></div><div className="general-setting"><div><strong>Приоритет новых тикетов</strong><small>Приоритет, назначаемый новым тикетам.</small></div><select value={priority} onChange={event => setPriority(event.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></div><div className="general-setting"><div><strong>Часовой пояс</strong><small>Используется в отчётах и уведомлениях.</small></div><select value={timezone} onChange={event => setTimezone(event.target.value)}><option value="UTC">UTC</option><option value="America/Los_Angeles">Тихоокеанское время</option><option value="Asia/Tomsk">Asia/Tomsk</option></select></div><div className="settings-save"><button className="button primary" disabled={!name.trim()} onClick={() => onSaveOrganization(name, priority, timezone)}><Check size={14} /> Сохранить рабочее пространство</button></div></section>}</div></div></>;
}
function Toggle({ label, description, value, onChange }: { label: string; description: string; value: boolean; onChange: (value: boolean) => void }) { return <div className="toggle-row"><div><strong>{label}</strong><small>{description}</small></div><button className={`toggle ${value ? "on" : ""}`} role="switch" aria-checked={value} onClick={() => onChange(!value)}><i /></button></div>; }

function AuthShell({ children }: { children: React.ReactNode }) { return <main className="auth-shell"><div className="auth-brand"><span className="brand-mark"><LifeBuoy size={19} /></span>support<span className="brand-light">flow</span></div>{children}</main>; }
function WorkspaceOnboarding({ fullName, email, organizationName, canManage, onComplete }: { fullName: string; email: string; organizationName: string; canManage: boolean; onComplete: (fullName: string, organizationName: string) => Promise<void> }) {
  const [name, setName] = useState(fullName); const [workspace, setWorkspace] = useState(organizationName); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); try { await onComplete(name.trim(), workspace.trim()); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to finish workspace setup."); } finally { setBusy(false); } }
  return <section className="auth-card"><div className="eyebrow">ДОБРО ПОЖАЛОВАТЬ В SUPPORTFLOW</div><h1>Настройте рабочее пространство</h1><p className="auth-help">Вы вошли как {email}. Confirm your profile{canManage ? " and workspace name" : ""} to get started.</p><form className="auth-form" onSubmit={submit}><label>Ваше имя<input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required maxLength={120} /></label><label>Название рабочего пространства<input value={workspace} onChange={event => setWorkspace(event.target.value)} required maxLength={120} disabled={!canManage} /></label><button className="button primary" disabled={busy}>{busy ? "Saving…" : "Continue to inbox"}</button></form>{error && <p className="auth-error" role="alert">{error}</p>}</section>;
}
function Onboarding({ user, onCreated }: { user: User; onCreated: () => void }) { const [name, setName] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); async function create(event: React.FormEvent<HTMLFormElement>) { event.preventDefault(); setBusy(true); setError(""); const client = getSupabase(); if (!client) { setError("Supabase is not configured."); setBusy(false); return; } const { error: rpcError } = await client.rpc("create_organization", { org_name: name.trim() }); setBusy(false); if (rpcError) { setError(rpcError.message); return; } onCreated(); } return <section className="auth-card"><div className="eyebrow">НАСТРОЙКА РАБОЧЕГО ПРОСТРАНСТВА</div><h1>Создайте организацию</h1><p className="auth-help">You’re signed in as {user.email}. Set a name to finish onboarding.</p><form className="auth-form" onSubmit={create}><label>Название организации<input value={name} onChange={event => setName(event.target.value)} required minLength={1} maxLength={120} /></label><button className="button primary" disabled={busy}>{busy ? "Creating…" : "Create workspace"}</button></form>{error && <p className="auth-error" role="alert">{error}</p>}</section>; }
function AuthPanel({ mode, setMode, message, setMessage, error, setError }: { mode: "login" | "signup" | "reset" | "recover"; setMode: (mode: "login" | "signup" | "reset" | "recover") => void; message: string; setMessage: (message: string) => void; error: string; setError: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); setMessage("");
    const form = new FormData(event.currentTarget); const email = String(form.get("email") ?? "").trim(); const password = String(form.get("password") ?? ""); const supabase = getSupabase();
    if (!supabase) { setError("Supabase is not configured."); setBusy(false); return; }
    const result = mode === "recover"
      ? await supabase.auth.updateUser({ password })
      : mode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { data: { full_name: String(form.get("name") ?? "").trim(), organization_name: String(form.get("organization") ?? "").trim() || "My workspace" } } })
      : mode === "reset"
        ? await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
        : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) { setError(result.error.message); return; }
    if (mode === "recover") { setMessage("Password updated successfully."); setMode("login"); } else if (mode !== "login") setMessage(mode === "signup" ? "Check your inbox to confirm your email and finish creating your workspace." : "Password reset instructions have been sent if the account exists.");
  }
  return <section className="auth-card"><div className="eyebrow">{mode === "signup" ? "GET STARTED" : mode === "reset" || mode === "recover" ? "ACCOUNT RECOVERY" : "WELCOME BACK"}</div><h1>{mode === "signup" ? "Create your workspace" : mode === "recover" ? "Choose a new password" : mode === "reset" ? "Reset your password" : "Sign in to SupportFlow"}</h1><p className="auth-help">{mode === "signup" ? "Set up your team’s shared support inbox." : mode === "recover" ? "Set a new password for your account." : mode === "reset" ? "We’ll email you a secure password reset link." : "Pick up where your team left off."}</p><form onSubmit={submit} className="auth-form">{mode === "signup" && <><label>Ваше имя<input name="name" autoComplete="name" required /></label><label>Название рабочего пространства<input name="organization" placeholder="Acme Support" /></label></>}<label>Электронная почта<input type="email" name="email" autoComplete="email" required /></label>{mode !== "reset" && <label>Пароль<input type="password" name="password" minLength={8} autoComplete={mode === "signup" || mode === "recover" ? "new-password" : "current-password"} required /></label>}<button className="button primary" disabled={busy}>{busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "recover" ? "Update password" : mode === "reset" ? "Send reset link" : "Sign in"}</button></form>{error && <p className="auth-error" role="alert">{error}</p>}{message && <p className="auth-success" role="status">{message}</p>}<div className="auth-links">{mode === "login" && <button onClick={() => setMode("reset")}>Забыли пароль?</button>}{mode === "login" ? <button onClick={() => { setMode("signup"); setMessage(""); setError(""); }}>Создать аккаунт</button> : <button onClick={() => { setMode("login"); setMessage(""); setError(""); }}>Вернуться ко входу</button>}</div></section>;
}
