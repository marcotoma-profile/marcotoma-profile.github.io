"use strict";

const { EmailClient } = require("@azure/communication-email");

let client;
function getClient() {
  if (!client) {
    const conn = process.env.ACS_CONNECTION_STRING;
    if (!conn) throw new Error("ACS_CONNECTION_STRING non configurata");
    client = new EmailClient(conn);
  }
  return client;
}

/**
 * Inoltra il messaggio a te. Il mittente è sempre l'indirizzo del dominio ACS, mai quello del visitatore:
 * l'indirizzo del visitatore va solo in Reply-To, così rispondi direttamente a lui senza che la mail
 * sembri spedita a suo nome (cosa che SPF e DMARC giustamente bloccherebbero).
 * Solo testo semplice: niente HTML, quindi niente rischio di contenuto attivo nel tuo client di posta.
 */
async function sendContact({ name, email, message }, when = new Date()) {
  const from = process.env.CONTACT_FROM;
  const to = process.env.CONTACT_TO;
  if (!from || !to) throw new Error("CONTACT_FROM o CONTACT_TO non configurati");

  const plainText = [
    `Nuovo messaggio dal modulo di contatto del sito.`,
    ``,
    `Nome:  ${name}`,
    `Email: ${email}`,
    `Data:  ${when.toISOString()}`,
    ``,
    `----------------------------------------`,
    message,
    `----------------------------------------`,
    ``,
    `Rispondi a questa mail per scrivere direttamente a ${name}.`,
  ].join("\n");

  const poller = await getClient().beginSend({
    senderAddress: from,
    recipients: { to: [{ address: to }] },
    replyTo: [{ address: email, displayName: name }],
    content: {
      subject: `[Sito] Messaggio da ${name}`.slice(0, 150),
      plainText,
    },
  });
  const result = await poller.pollUntilDone();
  if (result.status !== "Succeeded") {
    throw new Error(`Invio non riuscito: stato ${result.status}`);
  }
}

module.exports = { sendContact };
