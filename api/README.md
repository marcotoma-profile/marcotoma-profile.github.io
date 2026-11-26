# API del sito: modulo di contatto

`POST /api/contact` riceve nome, email e messaggio, li valida, applica un limite di frequenza e ti inoltra il messaggio via email con Azure Communication Services. È una **managed function** della Static Web App: viene pubblicata insieme al sito, senza una Function App separata.

```
api/
├── host.json
├── package.json                  dipendenze bloccate a versioni precise
├── local.settings.example.json   modello per lo sviluppo locale
├── src/functions/contact.js      la funzione HTTP
├── src/lib/validate.js           validazione dell'input (pura, testata)
├── src/lib/ratelimit.js          limiti di frequenza su Table Storage
├── src/lib/mailer.js             invio con Azure Communication Services
└── test/validate.test.js         npm test
```

## Difese implementate

| Minaccia | Contromisura |
|---|---|
| Bot che compilano moduli | Campo honeypot nascosto e tempo minimo di compilazione. I bot ricevono una finta risposta positiva, così non capiscono di essere stati scartati. |
| Spam ripetuto dallo stesso mittente | Massimo 3 messaggi l’ora per mittente (`RATE_LIMIT_PER_HOUR`). |
| Abuso distribuito e costi di invio | Massimo 30 messaggi al giorno in totale (`RATE_LIMIT_PER_DAY_GLOBAL`). |
| Header injection nell’oggetto | A capo e caratteri di controllo rimossi dal nome. |
| Mail che sembrano spedite dal visitatore | Il mittente è sempre il tuo dominio ACS; il visitatore va solo in Reply-To. |
| Contenuto attivo nella mail | Solo testo semplice, nessun HTML. |
| Payload enormi | Limite di 10 KB sul corpo della richiesta. |
| Privacy | L’IP non viene mai salvato: solo un hash con sale segreto che cambia ogni giorno. Nei log nessun dato del mittente. |
| Limite non verificabile | Se Table Storage non risponde, il modulo si ferma (fail closed) invece di inviare senza controlli. |

## Configurazione su Azure

**0. Prima di tutto: budget.** In una sottoscrizione personale, crea un budget con avviso via email (Cost Management › Budget). Bastano pochi euro al mese.

**1. Collega la cartella `api` al deploy.** Nel file della GitHub Action in `.github/workflows/` (creato dalla Static Web App), imposta:

```yaml
app_location: "/"
api_location: "api"
output_location: ""
```

Il runtime è impostato su Node.js 22 in `staticwebapp.config.json`. È la versione più recente supportata dalle managed functions della Static Web App al momento della scrittura; Node.js 22 è supportato fino al 30 aprile 2027. Quando la documentazione “Languages and runtimes” di Static Web Apps elencherà `node:24`, basterà cambiare quel valore e `engines` in `package.json`.

**2. Storage per i limiti di frequenza.**
1. Crea uno Storage Account (Standard, LRS).
2. In Archiviazione dati › Tabelle, crea la tabella `contactlimits`.
3. Genera una **firma di accesso condiviso (SAS)** a privilegio minimo invece di usare la chiave dell’account, che darebbe accesso completo a tutto: servizi solo **Tabella**, tipi di risorsa solo **Oggetto**, permessi solo **Lettura, Aggiunta, Aggiornamento**, solo HTTPS, scadenza a un anno. Le managed functions non supportano la managed identity, quindi la SAS è l’opzione più restrittiva disponibile.
4. Copia la **stringa di connessione SAS**: è il valore di `STORAGE_CONNECTION_STRING`. Segnati la scadenza: quando arriva, il modulo smette di funzionare finché non la rinnovi.

**3. Azure Communication Services per l’invio.**
1. Crea una risorsa **Email Communication Services** e aggiungi un **dominio gestito da Azure** (gratuito, del tipo `xxxx.azurecomm.net`).
2. Crea una risorsa **Communication Services** e, in Email › Domini, collega il dominio del punto precedente.
3. In Chiavi copia la stringa di connessione: è `ACS_CONNECTION_STRING`.
4. Il mittente è `DoNotReply@<il-tuo-dominio>.azurecomm.net`: è `CONTACT_FROM`.

Il dominio gestito ha limiti di invio bassi, più che sufficienti per un modulo di contatto. Più avanti puoi passare a un dominio tuo: Azure ti chiederà record TXT, SPF e DKIM da aggiungere su Aruba, ed è un ottimo esercizio sull’autenticazione della posta.

**4. Variabili d’ambiente della Static Web App.** In Impostazioni › Variabili di ambiente aggiungi:

| Nome | Valore |
|---|---|
| `ACS_CONNECTION_STRING` | dal punto 3 |
| `CONTACT_FROM` | dal punto 3 |
| `CONTACT_TO` | l’indirizzo dove vuoi ricevere i messaggi |
| `STORAGE_CONNECTION_STRING` | dal punto 2 |
| `RATE_LIMIT_SALT` | una stringa casuale lunga, vedi sotto |
| `RATE_LIMIT_PER_HOUR` | facoltativo, predefinito 3 |
| `RATE_LIMIT_PER_DAY_GLOBAL` | facoltativo, predefinito 30 |

Per generare il sale in PowerShell:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
```

Non mettere mai questi valori nel repository: `local.settings.json` è già in `.gitignore`.

**5. Prova.** Dopo il push, oltre al modulo nel sito, prova le difese dal terminale:

```powershell
# Formato sbagliato: deve rispondere 415
curl.exe -i -X POST https://tuodominio/api/contact -H "Content-Type: text/plain" -d "ciao"

# Honeypot compilato: risponde 200 ma non deve arrivarti nessuna mail
curl.exe -i -X POST https://tuodominio/api/contact -H "Content-Type: application/json" -d '{\"name\":\"Bot\",\"email\":\"b@example.com\",\"message\":\"messaggio di prova\",\"website\":\"x\",\"ts\":0}'
```

Inviando quattro messaggi validi di fila dal modulo, il quarto deve essere rifiutato.

**6. Log.** Le managed functions non hanno log finché non colleghi Application Insights alla Static Web App (Impostazioni › Application Insights). Fallo subito: senza log, “il modulo non funziona” è impossibile da diagnosticare.

## Sviluppo locale (facoltativo)

Con Azure Functions Core Tools e la Static Web Apps CLI:

```bash
cd api && npm install && cp local.settings.example.json local.settings.json   # poi compila i valori
cd .. && npx @azure/static-web-apps-cli start . --api-location api
```

`npm test` (nella cartella `api`) esegue i test della validazione senza bisogno di Azure.
