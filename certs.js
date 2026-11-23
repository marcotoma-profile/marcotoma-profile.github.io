// Carica certifications.json. Ogni voce è una certificazione: il campo "type" non serve.
// Se però una voce ha un type diverso da "certification" (es. dati importati in futuro da Microsoft Learn,
// con badge ed esami mescolati) viene scartata. Le scadute restano, marcate come tali.
window.Certs = (() => {
  "use strict";

  const VERIFY_HOSTS = ["learn.microsoft.com"];
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const MONTH = /^\d{4}-\d{2}$/;
  const MONTHS = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];

  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  function addDays(iso, days) {
    const [y, m, d] = iso.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + days));
    return t.toISOString().slice(0, 10);
  }

  function safeUrl(value) {
    if (typeof value !== "string" || !value) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && VERIFY_HOSTS.includes(url.hostname) ? url.href : null;
    } catch (e) {
      return null;
    }
  }

  function formatMonth(value) {
    if (typeof value !== "string") return "";
    const [y, m] = value.split("-");
    const i = Number(m) - 1;
    return i >= 0 && i < 12 ? `${MONTHS[i]} ${y}` : "";
  }

  function formatDay(value) {
    if (typeof value !== "string") return "";
    const [y, m, d] = value.split("-");
    return `${Number(d)} ${formatMonth(`${y}-${m}`)}`;
  }

  // "Microsoft Certified: Identity and Access Administrator Associate" → "Identity and Access Administrator Associate"
  const shortName = (name) => name.replace(/^Microsoft Certified:\s*/i, "");

  async function load(path = "certifications.json") {
    const problems = [];
    const result = (valid = [], planned = [], transcript = null) => {
      problems.forEach((p) => console.warn("[certificazioni] " + p));
      return { valid, planned, transcript, problems };
    };

    let data;
    try {
      const res = await fetch(path, { cache: "no-cache" });
      if (!res.ok) {
        problems.push(`${path} non trovato online (HTTP ${res.status}). Controlla che sia stato committato e pubblicato.`);
        return result();
      }
      const text = await res.text();
      try {
        data = JSON.parse(text);
      } catch (e) {
        problems.push(`${path} non è un JSON valido (${e.message}). Spesso è una virgola dopo l’ultima voce o una virgoletta mancante.`);
        return result();
      }
    } catch (e) {
      problems.push(`Impossibile leggere ${path}: ${e.message}`);
      return result();
    }

    if (!data || !Array.isArray(data.certifications)) {
      problems.push(`In ${path} manca l’elenco "certifications" (deve essere una lista tra parentesi quadre).`);
      return result();
    }

    const now = today();
    const valid = [];
    const planned = [];

    data.certifications.forEach((c, i) => {
      const label = c && typeof c.name === "string" && c.name.trim() ? `“${c.name.trim()}”` : `la voce n. ${i + 1}`;
      if (!c || typeof c !== "object") { problems.push(`La voce n. ${i + 1} non è un oggetto { … }: ignorata.`); return; }
      if (typeof c.name !== "string" || !c.name.trim()) { problems.push(`Manca "name" nella voce n. ${i + 1}: ignorata.`); return; }
      if (c.type !== undefined && c.type !== "certification") { problems.push(`${label} ha type "${c.type}", non è una certificazione: ignorata.`); return; }
      const code = typeof c.code === "string" ? c.code.trim() : "";

      if (c.status === "planned") {
        if (data.showPlanned === true) planned.push({ name: c.name.trim(), short: shortName(c.name.trim()), code, target: MONTH.test(c.target || "") ? c.target : "" });
        return;
      }
      if (!DATE.test(c.earned || "")) {
        problems.push(`${label}: "earned" deve essere una data nel formato AAAA-MM-GG (trovato: ${JSON.stringify(c.earned)}). Ignorata.`);
        return;
      }
      // "n/d", "N/A", "-", stringa vuota o null: la certificazione non ha scadenza (come mostra Microsoft Learn).
      const noExpiry = c.expires === undefined || c.expires === null ||
        (typeof c.expires === "string" && /^\s*(n\/?d|n\/?a|-+|)\s*$/i.test(c.expires));
      if (noExpiry) c = { ...c, expires: null };
      if (c.expires && !DATE.test(c.expires)) {
        problems.push(`${label}: "expires" deve essere una data AAAA-MM-GG oppure "n/d" se non scade (trovato: ${JSON.stringify(c.expires)}). Ignorata.`);
        return;
      }
      if (c.verify && !safeUrl(c.verify)) problems.push(`${label}: il link "verify" non è un indirizzo https di learn.microsoft.com, quindi non viene mostrato.`);

      const expired = Boolean(c.expires && c.expires < now);
      // Il rinnovo Microsoft si apre nei 180 giorni prima della scadenza.
      const renewOpen = Boolean(c.expires && !expired && addDays(c.expires, -180) <= now);

      valid.push({
        expired,
        renewOpen,
        name: c.name.trim(),
        short: shortName(c.name.trim()),
        code,
        earned: c.earned,
        expires: c.expires || null,
        verify: safeUrl(c.verify),
      });
    });

    // Prima le valide, poi le scadute; dentro ciascun gruppo dalla più recente.
    valid.sort((a, b) => (a.expired - b.expired) || b.earned.localeCompare(a.earned));
    return result(valid, planned, safeUrl(data.transcript));
  }

  return { load, formatMonth, formatDay };
})();
