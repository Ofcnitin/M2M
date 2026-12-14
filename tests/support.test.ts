import test from "node:test";
import assert from "node:assert/strict";
import { SUPPORT_CATEGORIES, SUPPORT_STATUSES, categoryLabel, isCategory, isStatus, isSupportKeyFor, parseTicketInput, safeFileName, sniffSupportFile, statusLabel, supportErrorMessage, supportKey, validateSupportFile } from "../src/lib/support";

const T = "22222222-2222-2222-2222-222222222222", O = "33333333-3333-3333-3333-333333333333";
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const pdf = new Uint8Array(Buffer.from("%PDF-1.7\n"));

test("support: all 12 categories and 5 statuses from the spec exist", () => {
  assert.equal(SUPPORT_CATEGORIES.length, 12); assert.equal(SUPPORT_STATUSES.length, 5);
  assert.deepEqual(SUPPORT_STATUSES.map(([, l]) => l), ["Open", "In Progress", "Waiting for User", "Resolved", "Closed"]);
  assert.equal(categoryLabel("pdf_uploads"), "PDF uploads"); assert.equal(statusLabel("waiting_for_user"), "Waiting for User");
  assert.equal(isCategory("zip_uploads"), true); assert.equal(isCategory("hack"), false); assert.equal(isStatus("closed"), true); assert.equal(isStatus("x"), false);
});

test("support: ticket input validation", () => {
  assert.equal(parseTicketInput("reading", "Pages will not load", "The reader shows blank pages on chapter 3.").ok, true);
  assert.equal(parseTicketInput("nope", "Subject", "long enough body text").ok, false);
  assert.equal(parseTicketInput("reading", "ab", "long enough body text").ok, false);
  assert.equal(parseTicketInput("reading", "x".repeat(121), "long enough body text").ok, false);
  assert.equal(parseTicketInput("reading", "Subject", "short").ok, false);
  assert.equal(parseTicketInput("reading", "Subject", "x".repeat(5001)).ok, false);
  const r = parseTicketInput("other", "  Hi\u0000  there ", "a\r\nlong enough body");
  assert.equal(r.ok && r.subject, "Hi there"); assert.equal(r.ok && r.body, "a\nlong enough body");
});

test("support: attachment keys are private-prefixed and ticket-bound", () => {
  const k = supportKey(T, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "application/pdf");
  assert.equal(k, `restricted/support/${T}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf`);
  assert.equal(isSupportKeyFor(T, k), true); assert.equal(isSupportKeyFor(O, k), false);
  assert.equal(isSupportKeyFor(T, `support/${T}/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.pdf`), false);   // public-bucket style key rejected
  assert.equal(isSupportKeyFor(T, `restricted/support/${T}/../x.pdf`), false);
});

test("support: content sniffing and validation", () => {
  assert.equal(sniffSupportFile(png), "image/png"); assert.equal(sniffSupportFile(pdf), "application/pdf");
  assert.equal(sniffSupportFile(new Uint8Array(Buffer.from("hello log line\n"))), "text/plain");
  assert.equal(sniffSupportFile(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0])), null);           // zip rejected
  assert.equal(sniffSupportFile(new Uint8Array([0x4d, 0x5a, 0x90, 0])), null);                      // exe rejected
  assert.equal(validateSupportFile("image/png", 100, png).ok, true);
  assert.equal(validateSupportFile("application/pdf", 100, png).ok, false);                         // declared pdf, actually png
  assert.equal(validateSupportFile("image/png", 11 * 1024 * 1024, png).ok, false);
  assert.equal(validateSupportFile("image/png", 0, png).ok, false);
});

test("support: file names are sanitised; errors are readable", () => {
  assert.equal(safeFileName('a/b\\c"d\n.png'), "a_b_c_d_.png"); assert.equal(safeFileName(""), "file"); assert.equal(safeFileName("x".repeat(300)).length, 120);
  assert.match(supportErrorMessage({ code: "54000", message: "rate limit exceeded" }), /too quickly/);
  assert.match(supportErrorMessage({ code: "54000", message: "too many open tickets" }), /open tickets/);
  assert.match(supportErrorMessage({ code: "28000" }), /sign in/i); assert.match(supportErrorMessage(null), /went wrong/);
});
