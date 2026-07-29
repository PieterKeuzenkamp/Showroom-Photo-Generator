# Smart Cardealer Studio — Worklog

## 2026-07-19 02:30 — Codex

### Taak

Nieuwe aangeleverde versie veilig als intern project opzetten, lokaal controleren en voorbereiden op Kan Automotive/Supabase.

### Gedaan

- Bron-ZIP read-only geïnspecteerd en in een geïsoleerde stagingmap uitgepakt.
- Lege git-repository op branch `main` geïnitialiseerd.
- Bestaande Firebase-, Google Drive-, Gmail- en Gemini-integraties geïnventariseerd.
- Supabase- en GitHub-context read-only gecontroleerd; nog geen gelijknamig project of repository gevonden.
- Projectregels en uitvoeringsplan toegevoegd.

### Bestanden

- `AGENTS.md`
- `.ai/plan.md`
- `.ai/worklog.md`

### Checks

- `git status --short` → alle bronbestanden zijn nieuw en nog niet gecommit.
- Build/runtimechecks → nog uit te voeren.

### Commit

- Nog niet aangemaakt; intake en implementatie lopen.

### Open punten

- Dependency-, lint-, type-, build-, API- en browserchecks uitvoeren.
- Tenant-neutraliteit en OAuth-scopeguardrails herstellen.
- Werkfolder en Obsidian-projectdossier aanmaken.
- Supabase-target eenduidig bepalen.

## 2026-07-19 04:25 — Codex

### Taak

Projectbaseline afronden, Kan Automotive koppelen via Supabase/BWS, Gemini activeren en AVIF end-to-end ondersteunen.

### Gedaan

- Firebase-clientconfiguratie verwijderd en vervangen door Supabase Auth voor project `vsbjglueyaozlmpsejgo`.
- Google OAuth teruggebracht naar `drive.file` en `gmail.send`; callbackfragment wordt na sessieherstel uit de URL verwijderd.
- Generatieroute tenant-neutraal gemaakt, inputbegrenzing en veilige providerfouten toegevoegd.
- Gemini-serverconfiguratie via de bestaande interne SmartOS BWS-secret-ID gekoppeld, zonder secretkopie of `.env`-bestand.
- BWS-runner begrensd tot twee publieke Supabasewaarden en één server-secret; hosttoken gaat niet mee naar de app.
- AVIF toegevoegd aan uploads en Drive Picker; server converteert AVIF met Sharp naar PNG omdat Gemini AVIF niet rechtstreeks accepteert.
- Onjuiste free-tierclaim en prijzen vervangen door de actuele Gemini 3.1 Flash Image-richtprijzen in USD.
- CI, securitydocumentatie, README, healthcheck en reproduceerbare scripts toegevoegd.
- Intern Obsidian-dossier aangemaakt en gekoppeld aan klant/eigenaar Pieter Keuzenkamp.

### Checks

- `bun install --frozen-lockfile` → geslaagd.
- `bun run test:bws` → 4/4 tests geslaagd.
- `bun run lint` → 0 errors, 9 niet-blokkerende bestaande `img`-waarschuwingen.
- `bun run typecheck` → geslaagd.
- `bun run build` → geslaagd.
- `bun run build:kan` → geslaagd met allowlisted BWS-runtimeconfiguratie.
- `/api/health` → `imageGenerationConfigured: true`, `supabaseConfigured: true`.
- AVIF → PNG → Gemini-smoketest → HTTP 200 en geldige beeldoutput.
- Supabase Google OAuth en responsive hoofdpagina → live lokaal gecontroleerd.

### Veiligheidsnotities

- Geen secretwaarden gelogd, gecommit of in Obsidian geschreven.
- De studio leest geen tabellen uit de bestaande Kan-database.
- De Supabase security-advisor meldt pre-existente Kan-risico's; behandel dit als afzonderlijke productiehardening.
- Geen GitHub-remote, Hostinger-deployment, DNS of betaalde Supabase-resource aangemaakt.

### Handoff

- Branch: `main`.
- Start Kan-runtime: `bun run dev:kan` met `BWS_ACCESS_TOKEN` in de host-shell.
- Productie vraagt nog deployment, rate limiting/abuse protection en bij voorkeur een tenant-specifieke Gemini-sleutel.

## 2026-07-28 — Kentekenplaathoudermodus

### Taak

Een modus toevoegen die alleen een kentekenplaathouder op occasionfoto's toepast, zonder een showroomachtergrond te gebruiken of de bestaande functies te verwijderen.

### Gedaan

- Keuze toegevoegd tussen `Showroom + plaathouder` en `Alleen kentekenplaathouder`.
- In de nieuwe modus is een showroomachtergrond niet nodig, wordt deze niet naar de API verstuurd en is een plaathouder verplicht.
- Enkelvoudige verwerking en batchverwerking geven `editMode: "plate-only"` mee.
- Gemini krijgt expliciete behoudregels voor achtergrond, uitsnede, voertuig, perspectief, licht en alle gebieden buiten de plaat.
- Knoppen, voortgangsteksten, downloadnaam en API-voorbeelden volgen de gekozen modus.
- README en uitvoeringsplan bijgewerkt.

### Checks

- `bun run test:bws` → 4/4 geslaagd.
- `bun run check` → lint zonder errors, typecontrole en productiebuild geslaagd; 9 bestaande `img`-waarschuwingen blijven aanwezig.
- Lokale runtime op `http://127.0.0.1:3848` → hoofdpagina bevat de nieuwe moduslabels; `POST /api/generate` met `editMode: "plate-only"` zonder plaathouder retourneert de verwachte HTTP 400-validatiefout.

### Beperking

- Beeldgeneratie kan behoud buiten het plaatgebied zeer strikt instrueren, maar geen pixel-voor-pixel-identieke uitvoer garanderen. Controleer daarom de eerste productieresultaten visueel voordat ze worden gepubliceerd.

## 2026-07-28 — Live deployment Kan Automotive

### Taak

Smart Cardealer Studio live zetten op `fotos.kan-automotive.nl` en de Gemini- en Supabase-verbinding aantoonbaar herstellen.

### Gedaan

- Hostinger-subdomein als statische Next-export uitgerold, omdat daar geen losse Node-runtime beschikbaar is.
- PHP-gateway onder `api/generate.php` en `api/health.php` toegevoegd; Gemini-secret blijft buiten de webroot.
- Generatieaanvragen valideren nu de Supabase-gebruiker via `/auth/v1/user`; anonieme calls krijgen HTTP 401.
- Frontend geeft voor de productie-export het sessie-JWT mee, terwijl lokale Next-ontwikkeling de bestaande routes blijft gebruiken.
- Supabase Auth redirect allow-list bevat nu `https://fotos.kan-automotive.nl`.
- Bestaande subdomeininhoud geback-upt naar `/home/u704118243/backups/smart-cardealer-studio/` op de Hostinger-webspace vóór de uitrol.

### Checks

- `bun run test:bws` → 4/4 geslaagd.
- `bun run typecheck` → geslaagd.
- `bun run build:static` → geslaagd.
- Live `GET /api/health.php` → Gemini en Supabase geconfigureerd.
- Live anonieme `POST /api/generate.php` → HTTP 401.
- Live geauthenticeerde Gemini-smoketest → HTTP 200 met gegenereerde afbeelding; tijdelijk Supabase-testaccount daarna verwijderd.

## 2026-07-28 — Beheerde Google-login en Kan-adminfoto-integratie

### Gedaan

- Google OAuth van de studio gebruikt dezelfde Supabase-provider en Google Cloud callback (`https://vsbjglueyaozlmpsejgo.supabase.co/auth/v1/callback`) als de bestaande Kan-login.
- De gewone login vraagt alleen identiteit; Drive/Gmail-scopes worden pas na een expliciete machtiging gevraagd.
- De productie-PHP-gateway valideert nu zowel een geldige Supabase-sessie als `app_metadata.app_role === "admin"`. Niet-beheerders krijgen HTTP 403 en kunnen geen Gemini-kosten veroorzaken.
- Een mislukte sessieherstelactie valt veilig terug naar uitgelogde staat en crasht de pagina niet.
- Het occasionformulier krijgt per bestaande foto een **Genereren**-actie. Deze opent de studio met een occasion-ID en foto-index, zonder token of afbeeldingsdata in de URL.
- De studio haalt de geselecteerde foto alleen met de ingelogde adminsessie op, en kan een gecontroleerd resultaat via de bestaande `save-image`-route terugschrijven. CORS is beperkt tot `https://fotos.kan-automotive.nl` en alleen voor die route.

### Checks

- `bun run typecheck` → geslaagd.
- `bun run test:bws` → 4/4 geslaagd.
- `bun run build:static` → geslaagd.
- Kan-webapp: `bun run lint`, `bun run build` en `node --check deploy/hostinger-deploy/server.js` → geslaagd.

## 2026-07-29 20:45 — Codex — beveiligde Kan-batchverwerking en parallel opslaan

### Taak
De Kan OccasionForm-koppeling zonder tweede login laten werken en meerdere geselecteerde auto’s in één Studio-run gelijktijdig verwerken en terugschrijven.

### Gedaan
- Strikt gevalideerde ontvanger toegevoegd voor de Kan-origin, het echte openervenster, berichttype, UUID-request-id en volledige Supabase-sessie.
- Overgedragen sessie wordt met `supabase.auth.setSession` gevalideerd; alleen `app_role: admin` wordt geaccepteerd en bestaande RLS blijft leidend.
- Geldige occasioncontext wordt maximaal tien minuten bewaard als een handmatige OAuth-fallback nodig blijkt.
- Tot tien geselecteerde Kan-occasions worden in één query geladen, in oorspronkelijke selectievolgorde in de batch gezet en automatisch op **Alleen kentekenplaathouder** ingesteld.
- Batchgeneratie gewijzigd van sequentieel naar gelijktijdig, met onafhankelijke voortgang en fouten per auto.
- Eén batchknop slaat alle geslaagde resultaten parallel op via de bestaande CORS- en adminbeveiligde `save-image`-route; iedere auto behoudt de eigen occasion-id en foto-index.
- Per resultaat is zichtbaar of opslag is gelukt; alleen mislukte/niet-opgeslagen items kunnen opnieuw worden opgeslagen.

### Bestanden
- `app/page.tsx`
- `lib/kan-photo-bridge.ts`
- `lib/kan-photo-bridge.test.ts`
- `package.json`
- `tsconfig.json`
- `.ai/plan.md`
- `.ai/worklog.md`

### Checks
- `npm run test:kan-bridge` → ✅ 4/4 tests.
- `npm run typecheck` → ✅.
- `npm run lint` → ✅ 0 errors; 9 bestaande `img`-waarschuwingen.
- `npm run build` → ✅.
- `npm run test:bws` → ✅ 4/4 tests.
- `node scripts/build-static-deploy.mjs` → ✅ statische Hostinger-release in `deploy/.output`.
- `git diff --check` → ✅.
- `npm run build:static` via BWS → niet uitgevoerd omdat `BWS_ACCESS_TOKEN` conform de beveiligingsgrens niet in deze Codex-hostshell staat; dezelfde exportscript is wel succesvol met de lokale publieke browserconfiguratie uitgevoerd.

### Commit
- `aae918e` — `fix: verwerk Kan occasions als beveiligde batch`

### Open punten
- Broncommits `aae918e` en `c8374e9` zijn naar `origin/main` gepusht.
- De statische release is via dezelfde Kan Hostinger-account naar `/home/u704118243/domains/kan-automotive.nl/public_html/fotos` gepubliceerd.
- Voor publicatie is de gecontroleerde backup `/home/u704118243/backups/smart-cardealer-studio/fotos-20260729-190207.tar.gz` gemaakt; de secretconfiguratie buiten de webroot bleef onaangeraakt.
- Live controle: HTTP 200, nieuwe handshake en gelijktijdige batchopslag in de geladen bundel, Gemini/Supabase health groen en anonieme generatie HTTP 401.
- Een echte productie-batchsave blijft bewust achterwege zonder veilige testoccasion.

## 2026-07-29 21:55 — Codex — Google-authwall en herstelbare Supabase-generaties

### Taak
Google-authenticatie herstellen, de server-side Gemini-koppeling aantoonbaar laten werken, het Studio-subdomein voor anonieme gebruikers afsluiten en gegenereerde deelresultaten buiten de browsersessie bewaren.

### Gedaan
- De productiebuild stopt voortaan wanneer de publieke Supabase URL/sleutel ontbreekt; daardoor kan geen onbruikbare loginbuild meer worden gepubliceerd.
- De volledige Studio-interface staat achter een Google-sessie én de bestaande `app_role: admin`-claim. Niet-Google-sessies en niet-beheerders falen gesloten.
- `health.php` en `generate.php` vereisen beide een geldige Google-adminsessie.
- De browser maakt vóór iedere enkelvoudige of parallelle batchgeneratie een gebruikersgebonden job aan.
- De PHP-gateway bewaart het Gemini-resultaat vóór het antwoord server-side in de private bucket `studio-generations` en markeert de job als geslaagd.
- Jobstatus, occasion/foto-index, batch-id en foutinformatie staan in `public.studio_generation_jobs`; de interface herlaadt recente jobs met kortlopende signed URLs.
- De oude base64-historie in `sessionStorage` is verwijderd. Geslaagde deelresultaten blijven na een mislukte of vernieuwde sessie herstelbaar.
- De bestaande Kan-handshake, parallelle generatie en parallelle terugschrijfknop zijn behouden.

### Checks
- `npm run test:studio-storage` → ✅ 3/3.
- `npm run test:kan-bridge` → ✅ 4/4.
- `npm run test:bws` → ✅ 4/4.
- `npm run typecheck`, `npm run lint` en `npm run build` → ✅; alleen 9 bestaande `img`-waarschuwingen.
- Statische productie-export met de Hostinger-Supabaseconfiguratie → ✅; zonder die configuratie stopt de build bewust.
- Remote `php -l` voor bootstrap, generate en health → ✅.
- Supabase: RLS aan, vier tabelpolicies, vier Storage-policies en bucket `public=false` → ✅.
- Live: anonieme health/generate HTTP 401; Google-provider `true`; OAuth-start HTTP 302; Gemini-modelkoppeling HTTP 200.

### Handoff
- Codecommit `4edb668` is naar `origin/main` gepusht.
- Studio-release staat live op `https://fotos.kan-automotive.nl`.
- Backup vóór publicatie: `/home/u704118243/backups/smart-cardealer-studio/fotos-20260729-193118.tar.gz`.
- Een betaalde echte productiebeeldgeneratie is niet opnieuw uitgevoerd; de server-side sleutel/modelkoppeling, opslagcode, RLS en tests zijn wel gecontroleerd zonder occasiondata te muteren.

## 2026-07-29 22:50 — Codex — veilige batchsave voor meerdere foto’s per occasion

### Taak
Tot tien vanuit `OccasionForm.jsx` gekozen foto’s van dezelfde occasion in één Studio-run verwerken en zonder verloren updates gezamenlijk terugschrijven.

### Gedaan
- Batchresultaten worden vóór opslag per occasion-id gegroepeerd.
- Verschillende occasions blijven parallel opslaan.
- Resultaten binnen dezelfde occasion worden op volgorde opgeslagen, zodat iedere `save-image`-update de vorige gewijzigde foto-array opnieuw inleest.
- De gebruiker behoudt één knop en één samenvattende batchmelding.
- Knoptekst vermeldt nu batchopslag in plaats van onvoorwaardelijk gelijktijdige opslag.

### Checks en handoff
- `npm run test:kan-bridge` → ✅ 5/5, inclusief groepering en volgorde.
- `npm run test:studio-storage` → ✅ 3/3.
- Typecheck, lint en build → ✅; alleen 9 bestaande `img`-waarschuwingen.
- Codecommit `62d91f8` is gepusht en live gepubliceerd.
- Backup: `/home/u704118243/backups/smart-cardealer-studio/fotos-20260729-204648.tar.gz`.
- Live Studio-bundel bevat `resultaten als batch opslaan in Kan`.
