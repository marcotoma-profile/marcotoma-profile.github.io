# Promemoria rinnovi certificazioni

Una Function App separata dal sito, con un **trigger timer**: ogni mattina legge `certifications.json` dal sito pubblicato e, nei giorni giusti, ti manda una mail.

```
reminder/
├── host.json
├── package.json / package-lock.json     dipendenze bloccate
├── local.settings.example.json
├── src/functions/renewalReminder.js     la funzione timer
├── src/lib/plan.js                      quali promemoria oggi (logica pura, testata)
├── src/lib/source.js                    lettura sicura di certifications.json
├── src/lib/mailer.js                    invio con Azure Communication Services
└── test/plan.test.js                    npm test
.github/workflows/deploy-reminder.yml    deploy automatico con OIDC
```

## Quando arriva una mail

La funzione è **senza stato**: non ricorda cosa ha già inviato. Invece di mandare un avviso ogni giorno, scrive solo quando mancano esattamente **180** giorni alla scadenza (si apre la finestra di rinnovo), **90, 30, 14, 7, 1**, il **giorno della scadenza** e il **giorno dopo** (ultimo avviso: ora serve rifare l’esame). Dopo, silenzio.

Le certificazioni con scadenza `n/d` vengono ignorate. Se il file contiene errori (per esempio una data scritta in formato sbagliato) ricevi una segnalazione insieme ai promemoria, oppure da sola il lunedì.

## Cosa impari con questo progetto

| Concetto | Dove |
|---|---|
| Function App sul piano **Flex Consumption** | punto 1 |
| **Trigger timer** e NCRONTAB | `REMINDER_SCHEDULE` |
| **Managed identity** assegnata dal sistema | punto 2 |
| **Key Vault** con autorizzazione RBAC e **riferimenti** nelle impostazioni | punti 2 e 3 |
| Deploy da GitHub con **OIDC e credenziali federate**, senza segreti | punto 4 |
| **Application Insights** per diagnosticare un’esecuzione | punto 5 |

## Configurazione

**0. Budget e sottoscrizione.** Come per il modulo di contatto: sottoscrizione personale, con avviso di budget attivo.

**1. Function App.** Crea una Function App con piano **Flex Consumption**, stack **Node.js 24**, sistema operativo Linux. Lascia creare un nuovo storage account e attiva **Application Insights**. Se il wizard propone l’autenticazione allo storage tramite managed identity, sceglila: un segreto in meno da gestire.

**2. Managed identity e Key Vault.**
1. Nella Function App, Identità › Assegnata dal sistema › **Attivato**. Ora l’app ha un’identità in Entra ID, senza password da gestire.
2. Crea un **Key Vault** con modello di autorizzazione **Controllo degli accessi in base al ruolo di Azure** (non i criteri di accesso, che sono il modello legacy).
3. Assegna a te stesso il ruolo **Key Vault Secrets Officer** sul vault, per poter creare i segreti.
4. Crea il segreto `acs-connection-string` con la stringa di connessione di Communication Services (la stessa del modulo di contatto).
5. Assegna alla managed identity della Function App il ruolo **Key Vault Secrets User**, con ambito il **solo segreto** `acs-connection-string` (dal segreto: Controllo di accesso › Aggiungi assegnazione di ruolo), non l’intero vault. È il privilegio minimo: l’app può leggere quel segreto e nient’altro.

**3. Impostazioni dell’app** (Impostazioni › Variabili di ambiente):

| Nome | Valore |
|---|---|
| `ACS_CONNECTION_STRING` | `@Microsoft.KeyVault(VaultName=NOME-VAULT;SecretName=acs-connection-string)` |
| `CONTACT_FROM` | il mittente ACS, come nel modulo di contatto |
| `REMINDER_TO` | dove vuoi ricevere i promemoria |
| `CERTS_URL` | `https://tuodominio/certifications.json` |
| `REMINDER_SCHEDULE` | `0 0 6 * * *` (ogni giorno alle 6:00 UTC) |
| `DRY_RUN` | `true` per ora: la funzione scrive la mail nei log invece di inviarla |
| `REMINDER_TODAY` | vuoto; serve solo per i test, vedi punto 5 |

Dopo il salvataggio, accanto a `ACS_CONNECTION_STRING` deve comparire un segno di spunta verde “Riferimento a Key Vault”. Se compare un errore, il problema è quasi sempre il ruolo del punto 2.5 o l’identità non ancora attivata.

**4. Deploy automatico con OIDC.**
1. Crea una **identità gestita assegnata dall’utente**, per esempio `id-github-reminder`. Servirà solo a GitHub per distribuire.
2. Assegnale il ruolo **Website Contributor** con ambito **solo la Function App** (non il gruppo di risorse, né la sottoscrizione).
3. Nell’identità, Credenziali federate › Aggiungi › scenario **GitHub Actions**: organizzazione e repository del tuo sito, tipo di entità **Ambiente**, nome `production`. Così solo i workflow che girano nell’ambiente `production` di quel repository possono ottenere un token.
4. In GitHub, Settings › Secrets and variables › Actions › **Variables** (non Secrets: nessuno di questi valori è segreto) aggiungi `AZURE_CLIENT_ID` (client ID dell’identità del punto 1), `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_FUNCTIONAPP_NAME`.
5. Facoltativo ma consigliato: in Settings › Environments › `production` aggiungi una regola di protezione, per esempio “solo dal branch main”.

Fai push: il workflow installa le dipendenze, esegue i test e, solo se passano, distribuisce. Se fallisce con un errore 403, quasi sempre manca un’assegnazione di ruolo, oppure il nome dell’ambiente nella credenziale federata non corrisponde.

**5. Prova prima di attivare l’invio.**
1. Con `DRY_RUN=true`, imposta `REMINDER_TODAY` su una data in cui una tua certificazione deve generare un promemoria, per esempio 180 giorni prima della sua scadenza.
2. Esegui la funzione manualmente: nel portale, funzione `renewalReminder` › **Test/Esegui**.
3. In Application Insights › Log, controlla le tracce: deve comparire la mail che sarebbe stata inviata.
4. Imposta `DRY_RUN=false` ed esegui di nuovo: deve arrivarti la mail vera.
5. **Svuota `REMINDER_TODAY`.** Se lo dimentichi, la funzione continua a simulare quella data ogni giorno.

## Sviluppo locale

Con Azure Functions Core Tools e Azurite (emulatore dello storage):

```bash
cd reminder
npm install
cp local.settings.example.json local.settings.json   # poi compila i valori
npm test
func start
```
