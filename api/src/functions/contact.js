"use strict";

const { app } = require("@azure/functions");
const { validateContact } = require("../lib/validate");
const { checkLimits } = require("../lib/ratelimit");
const { sendContact } = require("../lib/mailer");

const MAX_BODY_BYTES = 10 * 1024;

const json = (status, body) => ({
  status,
  jsonBody: body,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});

app.http("contact", {
  methods: ["POST"],
  authLevel: "anonymous", // la Static Web App gestisce l'accesso: /api è pubblico per il sito
  route: "contact",
  handler: async (request, context) => {
    // 1. Forma della richiesta
    const type = (request.headers.get("content-type") || "").toLowerCase();
    if (!type.startsWith("application/json")) {
      return json(415, { ok: false, error: "Formato non supportato." });
    }
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      return json(413, { ok: false, error: "Messaggio troppo lungo." });
    }

    let raw;
    try {
      raw = await request.text();
    } catch {
      return json(400, { ok: false, error: "Richiesta non valida." });
    }
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      return json(413, { ok: false, error: "Messaggio troppo lungo." });
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return json(400, { ok: false, error: "Richiesta non valida." });
    }

    // 2. Contenuto
    const check = validateContact(body);
    if (!check.ok) {
      if (check.silent) {
        // Bot: finta risposta positiva, nessun invio. Nei log solo il motivo, nessun dato del mittente.
        context.log(`Scartato in silenzio: ${check.reason}`);
        return json(200, { ok: true });
      }
      return json(400, { ok: false, error: check.reason });
    }

    // 3. Limiti di frequenza (dopo la validazione, così le richieste malformate non consumano il limite)
    try {
      const limit = await checkLimits(request.headers);
      if (!limit.ok) {
        context.warn(`Limite superato: ${limit.scope}`);
        return json(429, {
          ok: false,
          error: limit.scope === "global"
            ? "Il modulo ha ricevuto troppi messaggi oggi. Riprova domani."
            : "Hai inviato troppi messaggi. Riprova tra un’ora.",
        });
      }
    } catch (err) {
      // Senza il limite non inviamo: meglio un modulo fuori uso che un relay di spam.
      context.error(`Errore nel controllo dei limiti: ${err.message}`);
      return json(503, { ok: false, error: "Servizio momentaneamente non disponibile." });
    }

    // 4. Invio
    try {
      await sendContact(check.value);
      context.log("Messaggio inoltrato.");
      return json(200, { ok: true });
    } catch (err) {
      context.error(`Errore di invio: ${err.message}`);
      return json(502, { ok: false, error: "Non è stato possibile inviare il messaggio. Riprova più tardi." });
    }
  },
});
