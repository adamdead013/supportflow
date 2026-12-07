export type LegacyTicketRow = { id: string; subject: string; customer: string; status: string; priority: string; assignee: string };
export function parseMvpCsv(text: string): LegacyTicketRow[];
export function legacyCustomerEmail(name: string): string;
