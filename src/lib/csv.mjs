/** Parse a CSV file exported by the SupportFlow MVP, including quoted commas and quotes. */
export function parseMvpCsv(text) {
  const records = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') { cell += '"'; i += 1; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.length === 0) quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(cell); cell = "";
      if (row.some(value => value.trim())) records.push(row);
      row = [];
    } else cell += char;
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field.");
  if (cell.length || row.length) { row.push(cell); if (row.some(value => value.trim())) records.push(row); }
  if (records.length < 1) return [];
  const headers = records[0].map(value => value.trim().toLowerCase());
  const required = ["id", "subject", "customer", "status", "priority", "assignee"];
  const missing = required.filter(header => !headers.includes(header));
  if (missing.length) throw new Error(`CSV is missing required columns: ${missing.join(", ")}`);
  return records.slice(1).map((values, index) => {
    const record = Object.fromEntries(headers.map((header, column) => [header, (values[column] ?? "").trim()]));
    if (!record.id || !record.subject || !record.customer) throw new Error(`CSV row ${index + 2} needs an ID, subject, and customer.`);
    return { id: record.id, subject: record.subject, customer: record.customer, status: record.status, priority: record.priority, assignee: record.assignee };
  });
}

export function legacyCustomerEmail(name) {
  let hash = 2166136261;
  for (const char of name.trim().toLowerCase()) { hash ^= char.charCodeAt(0); hash = Math.imul(hash, 16777619); }
  return `legacy-${(hash >>> 0).toString(16)}@import.supportflow.invalid`;
}
