"use strict";

const { app } = require("@azure/functions");
const { parseCertifications, remindersFor, describe, todayInRome } = require("../lib/plan");
const { fetchCertifications } = require("../lib/source");
const { sendReminder } = require("../lib/mailer");

const DATE = /^\d{4}-\d{2}-\d{2}$/;

app.timer("renewalReminder", {
  // NCRONTAB a sei campi, in UTC: "0 0 6 * * *" = ogni giorno alle 6:00 UTC (7:00 o 8:00 in Italia).
  // %REMINDER_SCHEDULE% legge il valore dalle impostazioni dell'app, così lo cambi senza ridistribuire.
  schedule: "%REMINDER_SCHEDULE%",
  runOnStartup: false,
  handler: async (timer, context) => {
    if (timer.isPastDue) context.warn("Esecuzione in ritardo rispetto alla pianificazione.");

    // REMINDER_TODAY serve solo per i test: simula un'altra data. In produzione va lasciato vuoto.
    const override = (process.env.REMINDER_TODAY || "").trim();
    const today = DATE.test(override) ? override : todayInRome();
    if (override) context.warn(`REMINDER_TODAY attivo: simulo la data ${today}.`);

    const data = await fetchCertifications(process.env.CERTS_URL);
    const { certs, problems } = parseCertifications(data);
    problems.forEach((p) => context.warn(p));

    const due = remindersFor(certs, today);
    context.log(`${certs.length} certificazioni con scadenza, ${due.length} promemoria per il ${today}.`);
    // I problemi nel file dati vengono segnalati insieme ai promemoria, oppure da soli una volta a settimana
    // (il lunedì), per non ricevere la stessa mail ogni giorno.
    const isMonday = new Date(`${today}T12:00:00Z`).getUTCDay() === 1;
    const reportProblems = problems.length > 0 && (due.length > 0 || isMonday);
    if (!due.length && !reportProblems) return;

    const lines = [...due.map(describe), ...(reportProblems ? problems.map((p) => `Problema nel file dati: ${p}`) : [])];
    const urgent = due.some((c) => c.daysLeft <= 7);
    const subject = due.length
      ? `${urgent ? "[URGENTE] " : ""}Rinnovo certificazioni: ${due.map((c) => c.code || c.name).join(", ")}`
      : "Promemoria certificazioni: problemi nel file dati";

    if ((process.env.DRY_RUN || "").toLowerCase() === "true") {
      context.log(`DRY_RUN: mail non inviata.\nOggetto: ${subject}\n${lines.join("\n")}`);
      return;
    }
    await sendReminder({ subject, lines });
    context.log("Promemoria inviato.");
  },
});
