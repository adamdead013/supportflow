import test from "node:test";
import assert from "node:assert/strict";
import { parseMvpCsv, legacyCustomerEmail } from "../src/lib/csv.mjs";

test("imports SupportFlow MVP CSV with quoted commas and escaped quotes", () => {
  const csv = 'ID,Subject,Customer,Status,Priority,Assignee\r\nSF-1,"Invoice, correction","Olivia \""Oli\"" Rhye",Open,High,Maya Chen\r\n';
  assert.deepEqual(parseMvpCsv(csv), [{ id: "SF-1", subject: "Invoice, correction", customer: 'Olivia "Oli" Rhye', status: "Open", priority: "High", assignee: "Maya Chen" }]);
});

test("rejects incomplete and malformed MVP CSV without partial records", () => {
  assert.throws(() => parseMvpCsv("ID,Subject\nSF-1,Missing columns"), /missing required columns/i);
  assert.throws(() => parseMvpCsv('ID,Subject,Customer,Status,Priority,Assignee\nSF-1,"unfinished,Olivia,Open,High,Maya'), /unterminated quoted field/i);
  assert.throws(() => parseMvpCsv("ID,Subject,Customer,Status,Priority,Assignee\nSF-1,,Olivia,Open,High,Maya"), /needs an ID, subject, and customer/i);
});

test("legacy customer keys remain stable and normalized", () => {
  assert.equal(legacyCustomerEmail("Olivia Rhye"), legacyCustomerEmail(" olivia rhye "));
  assert.match(legacyCustomerEmail("Olivia Rhye"), /^legacy-[a-f0-9]+@import\.supportflow\.invalid$/);
});
