"use strict";

// Validazione del modulo di contatto. Pura: niente I/O, così si testa facilmente.

const LIMITS = {
  name: { min: 2, max: 100 },
  email: { max: 254 },
  message: { min: 10, max: 4000 },
  minSecondsOnPage: 3,       // un umano non compila il modulo in meno di 3 secondi
  maxSecondsOnPage: 86400,   // né lo lascia aperto più di un giorno
};

// Volutamente semplice: l'obiettivo è scartare spazzatura, non implementare l'RFC 5322.
const EMAIL = /^[^\s@<>()\[\],;:"]+@[^\s@<>()\[\],;:"]+\.[a-z]{2,}$/i;

// Caratteri di controllo (tranne a capo e tab nel messaggio) e caratteri bidi usati per camuffare il testo.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

const clean = (s) => s.replace(CONTROL, "").trim();
const oneLine = (s) => clean(s).replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ");

/**
 * @param {unknown} body  il JSON ricevuto
 * @param {number} now    timestamp attuale in millisecondi
 * @returns {{ ok: true, value: {name: string, email: string, message: string} } | { ok: false, reason: string, silent?: boolean }}
 */
function validateContact(body, now = Date.now()) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, reason: "Richiesta non valida." };
  }
  const { name, email, message, website, ts } = body;

  // Honeypot: un campo nascosto che solo i bot compilano.
  // Rispondiamo "ok" senza inviare nulla, così il bot non capisce di essere stato scartato.
  if (typeof website === "string" && website.trim() !== "") {
    return { ok: false, reason: "honeypot", silent: true };
  }

  // Tempo di compilazione: anche questo scarta i bot in silenzio.
  const started = Number(ts);
  if (!Number.isFinite(started)) return { ok: false, reason: "Richiesta non valida." };
  const elapsed = (now - started) / 1000;
  if (elapsed < LIMITS.minSecondsOnPage || elapsed > LIMITS.maxSecondsOnPage) {
    return { ok: false, reason: "timing", silent: true };
  }

  if (typeof name !== "string" || typeof email !== "string" || typeof message !== "string") {
    return { ok: false, reason: "Compila tutti i campi." };
  }

  const n = oneLine(name);
  const e = oneLine(email).toLowerCase();
  const m = clean(message).replace(/\r\n?/g, "\n");

  if (n.length < LIMITS.name.min || n.length > LIMITS.name.max) {
    return { ok: false, reason: `Il nome deve avere tra ${LIMITS.name.min} e ${LIMITS.name.max} caratteri.` };
  }
  if (e.length > LIMITS.email.max || !EMAIL.test(e)) {
    return { ok: false, reason: "L’indirizzo email non sembra valido." };
  }
  if (m.length < LIMITS.message.min || m.length > LIMITS.message.max) {
    return { ok: false, reason: `Il messaggio deve avere tra ${LIMITS.message.min} e ${LIMITS.message.max} caratteri.` };
  }

  return { ok: true, value: { name: n, email: e, message: m } };
}

module.exports = { validateContact, LIMITS };
