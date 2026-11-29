# HYBRIS

Portale privato dell'organizzazione: membri e gerarchia, database (abbattimenti, motivi, documenti), warn, profili con skin 3D e un'estensione che legge i topic del forum e propone di importarli.

## Struttura

```
shared/           tipi, schemi Zod e permessi usati da backend e frontend
backend/          API Express + Prisma (PostgreSQL) — servizio "backend" su Vercel
frontend/         Next.js — servizio "frontend" su Vercel
forum-extension/  estensione Chrome/Edge (sola lettura del forum), impacchettata nel sito
bootstrap/        account iniziali (accounts.json: privato, mai nel repository)
vercel.json       servizi, rewrite /api → backend, cron giornalieri
```

## Sviluppo locale

Requisiti: Node 22+.

```powershell
copy .env.example .env        # poi genera i segreti (vedi i commenti nel file)
npm install
npm run db:local               # PostgreSQL locale su :5432, nessun Docker
npm run migrate:deploy -w @hybris/backend
npm run bootstrap -w @hybris/backend
npm run dev:backend            # API su :4000
npm run dev:frontend           # sito su :3000
```

`npm test` esegue i test del backend (database di test separato) e dell'estensione. `npm run typecheck` e `npm run build` controllano tutto.

## Pubblicare su Vercel

Il progetto usa i **servizi** di Vercel (`vercel.json`): un solo progetto, il frontend su `/` e il backend su `/api`.

### 1. Database

1. Progetto su Vercel → **Storage** → **Create Database** → **Neon (Postgres)** → collegalo al progetto per *Production* (e *Preview* se vuoi le anteprime).
2. Neon aggiunge da solo `DATABASE_URL` (con pooling, usata dall'app) e `DATABASE_URL_UNPOOLED` (diretta, usata per le migrazioni). Non serve altro.
3. Consigliato: nelle impostazioni dell'integrazione Neon attiva i *branch per le Preview*, così le anteprime non toccano il database vero.

### 2. Variabili d'ambiente

Progetto → **Settings** → **Environment Variables** (Production):

| Variabile | Valore |
| --- | --- |
| `SESSION_SECRET` | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `DATA_ENCRYPTION_KEY` | `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `CRON_SECRET` | `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` |
| `APP_ORIGINS` | gli indirizzi da cui si usa il sito, separati da virgola, es. `https://hybr-eden-502d.vercel.app` |

Vercel autorizza da solo solo l'indirizzo di produzione principale del progetto (in Deployments → Domains): un progetto può averne più di uno, e il login da un indirizzo non autorizzato risponde `bad_origin`. Metti in `APP_ORIGINS` ogni indirizzo che usate, compreso un eventuale dominio tuo. `BACKEND_INTERNAL_URL` la imposta Vercel tramite il binding in `vercel.json`.

### 3. Deploy

Collega il repository GitHub al progetto (o `vercel --prod`). La build del backend esegue `prisma migrate deploy`, quindi il database viene creato e aggiornato a ogni deploy.

### 4. Account

Una sola volta, dal tuo PC, crea gerarchia e account nel database di produzione. Copia `DATABASE_URL_UNPOOLED` da Vercel (Settings → Environment Variables) e:

```powershell
$env:DATABASE_URL = "incolla-qui-DATABASE_URL_UNPOOLED"
npm run bootstrap -w @hybris/backend
Remove-Item Env:DATABASE_URL
```

Legge `bootstrap/accounts.json` (username, grado, Minecraft, Telegram, password temporanea). Gli account già esistenti vengono saltati, quindi rilanciarlo è sicuro. Al primo accesso ognuno deve cambiare password. Poi conserva il file in un posto sicuro o eliminalo.

### 5. Estensione forum

Nel sito: Profilo → Estensione forum → scarica, estrai e carica la cartella in `chrome://extensions` (modalità sviluppatore). Poi, sempre in Profilo, **Collega l'estensione**: il sito le passa il token da solo, non si copia niente. L'icona HYBRIS nel browser apre un piccolo riquadro (collegata / apri HYBRIS / scollega); non ci sono impostazioni da fare.

Lo zip ha già l'indirizzo del sito: lo prende da `HYBRIS_URL` (variabile su Vercel) o, se manca, dal dominio di produzione del progetto. Usate quell'indirizzo per entrare in HYBRIS, così l'estensione lo riconosce.

### Note

- I cron (`/api/cron/retention` e `/api/cron/name-sync`) girano una volta al giorno, compatibili con il piano Hobby.
- Il limite di tentativi di login è per istanza; il blocco dopo troppi tentativi falliti è invece salvato nel database e vale ovunque.

## Sicurezza in breve

Password Argon2id, sessioni lato server (cookie HttpOnly/Secure), CSRF, controllo Origin, 2FA TOTP opzionale, permessi verificati dal backend su ogni richiesta, registro attività non modificabile. Nessuna registrazione pubblica: gli account li crea solo chi ha il permesso, con password temporanea mostrata una volta.
