"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { validateContact } = require("../src/lib/validate");

const now = 1_800_000_000_000;
const base = { name: "Mario Rossi", email: "mario@example.com", message: "Ciao, ho visto il tuo CV.", website: "", ts: now - 30_000 };

test("messaggio valido", () => {
  const r = validateContact(base, now);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { name: "Mario Rossi", email: "mario@example.com", message: "Ciao, ho visto il tuo CV." });
});

test("honeypot compilato: scartato in silenzio", () => {
  const r = validateContact({ ...base, website: "http://spam.example" }, now);
  assert.equal(r.ok, false);
  assert.equal(r.silent, true);
});

test("inviato troppo in fretta: scartato in silenzio", () => {
  const r = validateContact({ ...base, ts: now - 500 }, now);
  assert.equal(r.silent, true);
});

test("timestamp mancante o nel futuro", () => {
  assert.equal(validateContact({ ...base, ts: undefined }, now).ok, false);
  assert.equal(validateContact({ ...base, ts: now + 60_000 }, now).silent, true);
});

test("a capo nel nome rimossi (niente header injection nell'oggetto)", () => {
  const r = validateContact({ ...base, name: "Mario\r\nBcc: vittima@example.com" }, now);
  assert.equal(r.ok, true);
  assert.ok(!/[\r\n]/.test(r.value.name));
});

test("caratteri di controllo e bidi rimossi", () => {
  const r = validateContact({ ...base, message: "Testo\u0000 normale\u202E invertito" }, now);
  assert.equal(r.ok, true);
  assert.equal(r.value.message, "Testo normale invertito");
});

test("email non valide", () => {
  for (const email of ["", "mario", "mario@", "@example.com", "mario@example", "a b@example.com", "<x>@example.com"]) {
    assert.equal(validateContact({ ...base, email }, now).ok, false, email);
  }
});

test("lunghezze", () => {
  assert.equal(validateContact({ ...base, name: "M" }, now).ok, false);
  assert.equal(validateContact({ ...base, message: "breve" }, now).ok, false);
  assert.equal(validateContact({ ...base, message: "x".repeat(4001) }, now).ok, false);
});

test("tipi sbagliati", () => {
  assert.equal(validateContact(null, now).ok, false);
  assert.equal(validateContact([], now).ok, false);
  assert.equal(validateContact({ ...base, message: { $ne: "" } }, now).ok, false);
});

test("hash dell'IP: stabile nel giorno, diverso il giorno dopo, mai l'IP in chiaro", () => {
  process.env.RATE_LIMIT_SALT = "sale-di-prova";
  const { ipHash, clientIp } = require("../src/lib/ratelimit");
  const a = ipHash("203.0.113.7", "2026-11-19");
  assert.equal(a, ipHash("203.0.113.7", "2026-11-19"));
  assert.notEqual(a, ipHash("203.0.113.7", "2026-11-20"));
  assert.ok(!a.includes("203"));
  const h = new Map([["x-forwarded-for", "203.0.113.7:51234, 10.0.0.1"]]);
  assert.equal(clientIp(h), "203.0.113.7");
});
