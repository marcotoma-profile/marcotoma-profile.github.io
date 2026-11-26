"use strict";

const { EmailClient } = require("@azure/communication-email");

let client;
function getClient() {
  if (!client) {
    // In Azure questo valore arriva da Key Vault tramite riferimento (@Microsoft.KeyVault(...)):
    // il codice non sa e non deve sapere da dove viene.
    const conn = process.env.ACS_CONNECTION_STRING;
    if (!conn || conn.startsWith("@Microsoft.KeyVault")) {
      throw new Error("ACS_CONNECTION_STRING non risolta: controlla il riferimento a Key Vault e i permessi della managed identity");
    }
    client = new EmailClient(conn);
  }
  return client;
}

async function sendReminder({ subject, lines }) {
  const from = process.env.CONTACT_FROM;
  const to = process.env.REMINDER_TO;
  if (!from || !to) throw new Error("CONTACT_FROM o REMINDER_TO non configurati");

  const poller = await getClient().beginSend({
    senderAddress: from,
    recipients: { to: [{ address: to }] },
    content: {
      subject,
      plainText: [
        ...lines.map((l) => `• ${l}`),
        "",
        "Dopo il rinnovo aggiorna la data \"expires\" in certifications.json.",
        "",
        "Messaggio automatico della Function App del promemoria rinnovi.",
      ].join("\n"),
    },
  });
  const result = await poller.pollUntilDone();
  if (result.status !== "Succeeded") throw new Error(`Invio non riuscito: stato ${result.status}`);
}

module.exports = { sendReminder };
