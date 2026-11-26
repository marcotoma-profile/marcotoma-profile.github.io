"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseCertifications, remindersFor, describe, todayInRome, daysBetween } = require("../src/lib/plan");

const data = {
  certifications: [
    { name: "Microsoft Certified: Identity and Access Administrator Associate", code: "SC-300", earned: "2026-10-14", expires: "2027-10-14" },
    { name: "Microsoft Certified: Security, Compliance, and Identity Fundamentals", code: "SC-900", earned: "2025-06-03", expires: "n/d" },
    { name: "Microsoft Certified: Azure Fundamentals", code: "AZ-900", earned: "2025-02-10", expires: "N/D" },
    { name: "Microsoft Certified: Azure Administrator Associate", code: "AZ-104", earned: "2025-03-01", expires: "2027-03-01" },
    { type: "badge", name: "Trophy", earned: "2026-01-01", expires: "2027-01-01" },
    { name: "Rotta", code: "X-1", expires: "14/10/2027" },
  ],
};

test("parse: ignora n/d, badge; segnala date non valide", () => {
  const { certs, problems } = parseCertifications(data);
  assert.deepEqual(certs.map((c) => c.code), ["SC-300", "AZ-104"]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Rotta/);
});

test("file senza elenco", () => {
  assert.equal(parseCertifications({}).problems.length, 1);
  assert.equal(parseCertifications(null).certs.length, 0);
});

test("giorni tra date, anche a cavallo dell'ora legale", () => {
  assert.equal(daysBetween("2027-03-01", "2027-04-01"), 31);
  assert.equal(daysBetween("2027-10-14", "2027-10-14"), 0);
  assert.equal(daysBetween("2027-10-15", "2027-10-14"), -1);
});

test("promemoria solo nei giorni previsti", () => {
  const { certs } = parseCertifications(data);
  // AZ-104 scade il 2027-03-01: 180 giorni prima è il 2026-09-02
  assert.deepEqual(remindersFor(certs, "2026-09-02").map((c) => c.code), ["AZ-104"]);
  assert.deepEqual(remindersFor(certs, "2026-09-03"), []);
  assert.deepEqual(remindersFor(certs, "2027-03-01").map((c) => c.daysLeft), [0]);
  assert.deepEqual(remindersFor(certs, "2027-03-02").map((c) => c.daysLeft), [-1]);
  assert.deepEqual(remindersFor(certs, "2027-03-03"), []); // niente promemoria infiniti dopo la scadenza
});

test("testi", () => {
  const c = { code: "AZ-104", name: "Azure Administrator Associate", expires: "2027-03-01" };
  assert.match(describe({ ...c, daysLeft: 180 }), /finestra di rinnovo/);
  assert.match(describe({ ...c, daysLeft: 1 }), /tra 1 giorno\./);
  assert.match(describe({ ...c, daysLeft: 0 }), /OGGI/);
  assert.match(describe({ ...c, daysLeft: -1 }), /esame/);
});

test("data di oggi nel fuso di Roma", () => {
  // 23:30 UTC del 31 dicembre è già il 1 gennaio in Italia
  assert.equal(todayInRome(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
});
