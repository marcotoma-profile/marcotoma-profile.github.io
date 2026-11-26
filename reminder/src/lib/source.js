"use strict";

const MAX_BYTES = 256 * 1024;

/**
 * Scarica certifications.json dal sito pubblicato: la fonte è la stessa che vedono i visitatori,
 * quindi non c'è un secondo elenco da tenere allineato.
 */
async function fetchCertifications(url) {
  if (!url) throw new Error("CERTS_URL non configurato");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") throw new Error("CERTS_URL deve essere https");

  const res = await fetch(parsed, {
    headers: { Accept: "application/json" },
    redirect: "error",                 // niente redirect verso host diversi da quello configurato
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} leggendo ${parsed.href}`);

  const text = await res.text();
  if (Buffer.byteLength(text, "utf8") > MAX_BYTES) throw new Error("certifications.json troppo grande");
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`certifications.json non è un JSON valido: ${e.message}`);
  }
}

module.exports = { fetchCertifications };
