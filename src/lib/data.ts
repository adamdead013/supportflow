import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/database.types";
import { legacyCustomerEmail } from "@/lib/csv.mjs";

export type Client = SupabaseClient<Database>;
export type Workspace = { organizationId: string; organizationName: string; organizationSettings: Database["public"]["Tables"]["organizations"]["Row"]["settings"]; role: "admin" | "agent"; userId: string; profile: Database["public"]["Tables"]["profiles"]["Row"]; members: (Database["public"]["Tables"]["organization_members"]["Row"] & { profile: Database["public"]["Tables"]["profiles"]["Row"] | null })[] };
export type TicketRecord = Database["public"]["Tables"]["tickets"]["Row"] & { customer: Database["public"]["Tables"]["customers"]["Row"]; assignee: (Database["public"]["Tables"]["profiles"]["Row"] & { role: "admin" | "agent" }) | null; messages: (Database["public"]["Tables"]["ticket_messages"]["Row"] & { author: Database["public"]["Tables"]["profiles"]["Row"] | null })[]; events: Database["public"]["Tables"]["ticket_events"]["Row"][] };

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): NonNullable<T> {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error("Supabase returned no data.");
  return result.data as NonNullable<T>;
}

export const data = {
  async workspace(client: Client, userId: string, preferredOrganizationId?: string | null): Promise<Workspace | null> {
    const links = unwrap(await client.from("organization_members").select("organization_id, user_id, role, joined_at").eq("user_id", userId).order("joined_at", { ascending: true }));
    if (!links.length) return null;
    // An organization ID is resolved from membership; the browser never chooses the scope.
    const membership = links.find(item => item.organization_id === preferredOrganizationId) ?? links[0];
    const [orgResult, profileResult, memberResult] = await Promise.all([
      client.from("organizations").select("id,name,settings").eq("id", membership.organization_id).single(),
      client.from("profiles").select("id,email,full_name,avatar_url,preferences,onboarding_completed,created_at,updated_at").eq("id", userId).single(),
      client.from("organization_members").select("organization_id,user_id,role,joined_at").eq("organization_id", membership.organization_id),
    ]);
    const org = unwrap(orgResult); const profile = unwrap(profileResult); const memberRows = unwrap(memberResult);
    const profiles = memberRows.length ? unwrap(await client.from("profiles").select("id,email,full_name,avatar_url,preferences,onboarding_completed,created_at,updated_at").in("id", memberRows.map(row => row.user_id))) : [];
    return { organizationId: org.id, organizationName: org.name, organizationSettings: org.settings, role: membership.role, userId, profile, members: memberRows.map(row => ({ ...row, profile: profiles.find(item => item.id === row.user_id) ?? null })) };
  },
  async customers(client: Client, organizationId: string) {
    return unwrap(await client.from("customers").select("*").eq("organization_id", organizationId).order("name"));
  },
  async ticketList(client: Client, organizationId: string, options: { query?: string; status?: string; priority?: string; assignee?: string } = {}): Promise<TicketRecord[]> {
    let query = client.from("tickets").select("*").eq("organization_id", organizationId).order("updated_at", { ascending: false });
    if (options.query?.trim()) query = query.textSearch("subject", options.query.trim(), { type: "websearch", config: "simple" });
    if (options.status) query = query.eq("status", options.status as Database["public"]["Enums"]["ticket_status"]);
    if (options.priority) query = query.eq("priority", options.priority as Database["public"]["Enums"]["ticket_priority"]);
    if (options.assignee) query = query.eq("assignee_id", options.assignee);
    const rows = unwrap(await query); if (!rows.length) return [];
    const ids = rows.map(row => row.id); const customerIds = [...new Set(rows.map(row => row.customer_id))]; const assigneeIds = [...new Set(rows.flatMap(row => row.assignee_id ? [row.assignee_id] : []))];
    const [customerResult, messageResult, eventResult, memberResult] = await Promise.all([
      client.from("customers").select("*").in("id", customerIds), client.from("ticket_messages").select("*").in("ticket_id", ids).order("created_at"),
      client.from("ticket_events").select("*").in("ticket_id", ids).order("created_at", { ascending: false }),
      assigneeIds.length ? client.from("organization_members").select("organization_id,user_id,role,joined_at").in("user_id", assigneeIds).eq("organization_id", organizationId) : Promise.resolve({ data: [], error: null }),
    ]);
    const [customers, messages, events, members] = [unwrap(customerResult), unwrap(messageResult), unwrap(eventResult), unwrap(memberResult)];
    const profileIds = [...new Set([...assigneeIds, ...messages.flatMap(message => message.author_id ? [message.author_id] : [])])];
    const profiles = profileIds.length ? unwrap(await client.from("profiles").select("id,email,full_name,avatar_url,preferences,onboarding_completed,created_at,updated_at").in("id", profileIds)) : [];
    return rows.flatMap(row => {
      const customer = customers.find(item => item.id === row.customer_id); if (!customer) return [];
      return [{ ...row, customer, assignee: row.assignee_id ? Object.assign({}, profiles.find(item => item.id === row.assignee_id), { role: members.find(item => item.user_id === row.assignee_id)?.role ?? "agent" as const }) as TicketRecord["assignee"] : null,
        messages: messages.filter(item => item.ticket_id === row.id).map(item => ({ ...item, author: profiles.find(person => person.id === item.author_id) ?? null })), events: events.filter(item => item.ticket_id === row.id) }];
    });
  },
  async createCustomer(client: Client, organizationId: string, input: { name: string; email: string; company?: string; plan?: string }): Promise<Database["public"]["Tables"]["customers"]["Row"]> {
    const result = await client.from("customers").insert({ ...input, organization_id: organizationId }).select().single();
    if (result.error) throw new Error(result.error.message);
    if (!result.data) throw new Error("Supabase не вернул созданного клиента.");
    return result.data as Database["public"]["Tables"]["customers"]["Row"];
  },
  async updateCustomer(client: Client, id: string, input: { name?: string; email?: string; company?: string; plan?: string }) {
    return unwrap(await client.from("customers").update(input).eq("id", id).select().single());
  },
  async deleteCustomer(client: Client, organizationId: string, id: string) {
    const tickets = await client
      .from("tickets")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("customer_id", id)
      .limit(1);

    if (tickets.error) throw new Error(tickets.error.message);

    if (tickets.data.length > 0) {
      throw new Error("Нельзя удалить клиента: с ним связаны обращения. Сначала перенесите или удалите эти обращения.");
    }

    const result = await client
      .from("customers")
      .delete()
      .eq("organization_id", organizationId)
      .eq("id", id)
      .select("id")
      .single();

    if (result.error) {
      if (result.error.code === "23503") {
        throw new Error("Нельзя удалить клиента: к нему привязаны обращения.");
      }
      throw new Error(result.error.message);
    }

    if (!result.data) {
      throw new Error("Клиент не найден или не удалось его удалить.");
    }
  },
  async createTicket(client: Client, organizationId: string, userId: string, input: { subject: string; customer_id: string; assignee_id?: string | null; priority: Database["public"]["Enums"]["ticket_priority"]; category: string; description?: string; internal?: boolean }) {
    const ticketId = unwrap(await client.rpc("create_ticket", { org_id: organizationId, customer: input.customer_id, ticket_subject: input.subject.trim(), ticket_priority: input.priority, ticket_category: input.category, assigned_to: input.assignee_id ?? null, first_message: input.description?.trim() || null, first_message_internal: input.internal ?? false }));
    const result = await client.from("tickets").select("*").eq("id", ticketId).single();
    if (result.error) throw new Error(result.error.message);
    return result.data as unknown as Database["public"]["Tables"]["tickets"]["Row"];
  },
  async updateTicket(client: Client, id: string, patch: Partial<Pick<Database["public"]["Tables"]["tickets"]["Update"], "subject" | "status" | "priority" | "assignee_id" | "customer_id" | "category">>) {
    return unwrap(await client.from("tickets").update(patch).eq("id", id).select().single());
  },
  async deleteTicket(client: Client, id: string) { unwrap(await client.from("tickets").delete().eq("id", id).select("id").single()); },
  async addMessage(client: Client, organizationId: string, ticketId: string, userId: string, body: string, internal: boolean) {
    return unwrap(await client.from("ticket_messages").insert({ organization_id: organizationId, ticket_id: ticketId, author_id: userId, body: body.trim(), is_internal: internal }).select().single());
  },
  async importLegacyTickets(client: Client, organizationId: string, userId: string, rows: { id: string; subject: string; customer: string; status: string; priority: string; assignee: string }[]) {
    const memberRows = unwrap(await client.from("organization_members").select("user_id,role,organization_id,joined_at").eq("organization_id", organizationId));
    const profiles = memberRows.length ? unwrap(await client.from("profiles").select("id,full_name,email,avatar_url,preferences,onboarding_completed,created_at,updated_at").in("id", memberRows.map(member => member.user_id))) : [];
    const byName = new Map(profiles.map(profile => [profile.full_name.trim().toLowerCase(), profile.id]));
    let count = 0;
    for (const row of rows) {
      const email = legacyCustomerEmail(row.customer);
      const foundCustomer = await client.from("customers").select("id").eq("organization_id", organizationId).eq("email", email).maybeSingle();
      if (foundCustomer.error) throw new Error(foundCustomer.error.message);
      const customerResult = foundCustomer.data ? foundCustomer : await client.from("customers").insert({ organization_id: organizationId, name: row.customer, email, company: "Imported from MVP", plan: "Starter" }).select("id").single();
      if (customerResult.error) throw new Error(customerResult.error.message);
      const customer = customerResult.data as unknown as { id: string } | null;
      if (!customer?.id) throw new Error(`Customer import failed for ${row.customer}.`);
      const status = ({ open: "open", "in progress": "in_progress", waiting: "waiting", resolved: "resolved" } as Record<string, Database["public"]["Enums"]["ticket_status"]>)[row.status.trim().toLowerCase()] ?? "open";
      const priority = ({ urgent: "urgent", high: "high", normal: "normal", low: "low" } as Record<string, Database["public"]["Enums"]["ticket_priority"]>)[row.priority.trim().toLowerCase()] ?? "normal";
      const ticketInput = { organization_id: organizationId, source_id: row.id, created_by: userId, customer_id: customer.id, assignee_id: byName.get(row.assignee.trim().toLowerCase()) ?? null, subject: row.subject, status, priority, category: "Imported" };
      const existingTicket = await client.from("tickets").select("id").eq("organization_id", organizationId).eq("source_id", row.id).maybeSingle();
      if (existingTicket.error) throw new Error(existingTicket.error.message);
      const result = existingTicket.data
        ? await client.from("tickets").update({ customer_id: ticketInput.customer_id, assignee_id: ticketInput.assignee_id, subject: ticketInput.subject, status: ticketInput.status, priority: ticketInput.priority, category: ticketInput.category }).eq("id", existingTicket.data.id).select("id").single()
        : await client.from("tickets").insert(ticketInput).select("id").single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error(`Imported ticket ${row.id} returned no database row.`);
      count += 1;
    }
    return count;
  },
  async events(client: Client, organizationId: string, ticketId: string) { return unwrap(await client.from("ticket_events").select("*").eq("organization_id", organizationId).eq("ticket_id", ticketId).order("created_at", { ascending: false })); },
  async updateProfile(client: Client, userId: string, fullName: string, preferences?: Json) { return unwrap(await client.from("profiles").update({ full_name: fullName, ...(preferences ? { preferences } : {}) }).eq("id", userId).select().single()); },
  async finishOnboarding(client: Client) { const completed = unwrap(await client.rpc("finish_onboarding", {})); if (!completed) throw new Error("Your profile could not be marked as onboarded."); return completed; },
  async updateOrganization(client: Client, organizationId: string, name: string, settings?: Json) { return unwrap(await client.from("organizations").update({ name, ...(settings ? { settings } : {}) }).eq("id", organizationId).select().single()); },
  async setMemberRole(client: Client, organizationId: string, userId: string, role: "admin" | "agent") { return unwrap(await client.from("organization_members").update({ role }).eq("organization_id", organizationId).eq("user_id", userId).select().single()); },
  async removeMember(client: Client, organizationId: string, userId: string) { unwrap(await client.rpc("remove_org_member", { org_id: organizationId, member_id: userId })); },
};
