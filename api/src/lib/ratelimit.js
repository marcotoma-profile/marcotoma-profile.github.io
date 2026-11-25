"use strict";

const crypto = require("node:crypto");
const { TableClient } = require("@azure/data-tables");

const TABLE = "contactlimits";
let client;
let ready;

function getClient() {
  if (!client) {
    const conn = process.env.STORAGE_CONNECTION_STRING;
    if (!conn) throw new Error("STORAGE_CONNECTION_STRING non configurata");
    client = TableClient.fromConnectionString(conn, TABLE);
    // Crea la tabella se manca. Con una SAS a privilegio minimo (solo righe, non tabelle) la creazione
    // non è permessa (403): in quel caso la tabella va creata una volta dal portale, e l'errore si ignora.
    ready = client.createTable().catch((err) => {
      if (err.statusCode !== 409 && err.statusCode !== 403) throw err; // 409: esiste già
    });
  }
  return client;
}

/**
 * Ricava l'IP del client dagli header impostati dal front end di Azure.
 * L'IP non viene mai salvato: serve solo a calcolare un hash.
 */
function clientIp(headers) {
  const candidates = [
    headers.get("x-azure-clientip"),
    (headers.get("x-forwarded-for") || "").split(",")[0],
    headers.get("x-client-ip"),
  ];
  for (const raw of candidates) {
    const v = (raw || "").trim();
    if (!v) continue;
    // Toglie la porta da "1.2.3.4:5678", lasciando intatti gli IPv6.
    return /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v) ? v.split(":")[0] : v;
  }
  return "sconosciuto";
}

/**
 * Hash dell'IP con un sale segreto e la data del giorno: permette di contare le richieste
 * della stessa persona nell'arco della giornata, ma non di risalire all'IP, e il giorno dopo
 * gli hash cambiano, quindi non si possono collegare visite di giorni diversi.
 */
function ipHash(ip, day) {
  const salt = process.env.RATE_LIMIT_SALT;
  if (!salt) throw new Error("RATE_LIMIT_SALT non configurato");
  return crypto.createHash("sha256").update(`${salt}|${day}|${ip}`).digest("hex").slice(0, 32);
}

/** Incrementa un contatore se è sotto il limite. Restituisce true se la richiesta è ammessa. */
async function take(partitionKey, rowKey, limit) {
  const table = getClient();
  await ready;
  for (let attempt = 0; attempt < 4; attempt++) {
    let entity;
    try {
      entity = await table.getEntity(partitionKey, rowKey);
    } catch (err) {
      if (err.statusCode !== 404) throw err;
    }
    if (!entity) {
      try {
        await table.createEntity({ partitionKey, rowKey, count: 1 });
        return true;
      } catch (err) {
        if (err.statusCode === 409) continue; // creato in parallelo da un'altra richiesta: riprova
        throw err;
      }
    }
    if (entity.count >= limit) return false;
    try {
      // Concorrenza ottimistica: l'aggiornamento fallisce se nel frattempo qualcuno ha modificato il contatore.
      await table.updateEntity({ partitionKey, rowKey, count: entity.count + 1 }, "Replace", { etag: entity.etag });
      return true;
    } catch (err) {
      if (err.statusCode === 412) continue;
      throw err;
    }
  }
  return false; // troppa contesa: meglio rifiutare che superare il limite
}

/**
 * Due limiti: per singolo mittente (ogni ora) e globale (ogni giorno).
 * Quello globale protegge dagli abusi distribuiti e dai costi di invio.
 */
async function checkLimits(headers, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const hour = now.toISOString().slice(0, 13);
  const perHour = Number(process.env.RATE_LIMIT_PER_HOUR) || 3;
  const perDay = Number(process.env.RATE_LIMIT_PER_DAY_GLOBAL) || 30;

  const sender = await take("ip", `${ipHash(clientIp(headers), day)}_${hour}`, perHour);
  if (!sender) return { ok: false, scope: "sender" };
  const global = await take("global", day, perDay);
  if (!global) return { ok: false, scope: "global" };
  return { ok: true };
}

module.exports = { checkLimits, clientIp, ipHash };
