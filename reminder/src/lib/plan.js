"use strict";

// Logica pura (niente rete, niente Azure): interpreta certifications.json e decide
// quali promemoria inviare oggi. Stesse regole del sito: data AAAA-MM-GG, "n/d" = non scade,
// voci con type diverso da "certification" scartate.

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const NO_EXPIRY = /^\s*(n\/?d|n\/?a|-+|)\s*$/i;

// Giorni alla scadenza in cui scatta un promemoria. 180 = si apre la finestra di rinnovo Microsoft.
// 0 = scade oggi, -1 = è scaduta ieri (ultimo avviso: ora serve rifare l'esame).
const MILESTONES = [180, 90, 30, 14, 7, 1, 0, -1];

const toUtcDay = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const daysBetween = (fromIso, toIso) => Math.round((toUtcDay(toIso) - toUtcDay(fromIso)) / 86_400_000);

/** Data di oggi (AAAA-MM-GG) nel fuso italiano, così "scade oggi" coincide con il tuo calendario. */
function todayInRome(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** Estrae le certificazioni con scadenza valida. Restituisce anche l'elenco dei problemi trovati. */
function parseCertifications(data) {
  const problems = [];
  if (!data || !Array.isArray(data.certifications)) {
    return { certs: [], problems: ['Manca l’elenco "certifications".'] };
  }
  const certs = [];
  data.certifications.forEach((c, i) => {
    if (!c || typeof c !== "object" || typeof c.name !== "string" || !c.name.trim()) {
      problems.push(`Voce n. ${i + 1} senza nome: ignorata.`);
      return;
    }
    if (c.type !== undefined && c.type !== "certification") return;
    if (c.status === "planned") return;
    const name = c.name.trim().replace(/^Microsoft Certified:\s*/i, "");
    if (c.expires === undefined || c.expires === null || (typeof c.expires === "string" && NO_EXPIRY.test(c.expires))) return; // non scade
    if (typeof c.expires !== "string" || !DATE.test(c.expires)) {
      problems.push(`“${name}”: scadenza non valida (${JSON.stringify(c.expires)}).`);
      return;
    }
    certs.push({ name, code: typeof c.code === "string" ? c.code.trim() : "", expires: c.expires });
  });
  return { certs, problems };
}

/** Le certificazioni per cui oggi è un giorno di promemoria. */
function remindersFor(certs, today) {
  return certs
    .map((c) => ({ ...c, daysLeft: daysBetween(today, c.expires) }))
    .filter((c) => MILESTONES.includes(c.daysLeft))
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

function describe(c) {
  const label = c.code ? `${c.code} (${c.name})` : c.name;
  if (c.daysLeft < 0) return `${label} è scaduta il ${c.expires}. Per riaverla devi superare di nuovo l’esame.`;
  if (c.daysLeft === 0) return `${label} scade OGGI. Se non l’hai già fatto, completa il rinnovo su Microsoft Learn adesso.`;
  if (c.daysLeft === 180) return `${label} scade il ${c.expires}: da oggi è aperta la finestra di rinnovo su Microsoft Learn.`;
  return `${label} scade il ${c.expires}, tra ${c.daysLeft} ${c.daysLeft === 1 ? "giorno" : "giorni"}.`;
}

module.exports = { parseCertifications, remindersFor, describe, todayInRome, daysBetween, MILESTONES };
