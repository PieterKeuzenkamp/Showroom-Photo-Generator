## 2026-07-19 — Nieuwe projectintake en validatie

### Goal

De aangeleverde Smart Cardealer Studio als veilig, reproduceerbaar intern project opleveren, lokaal werkend controleren en voorbereiden op een tenant-specifieke koppeling met Kan Automotive.

### Scope

- In scope:
  - nieuw git-project in de werkfolder;
  - projectguardrails, CI, plan en worklog;
  - dependency-, lint-, type-, build- en browsercheck;
  - hardcoded Kan-branding uit generieke generatie-instructies verwijderen;
  - externe integraties en minimale machtigingen inventariseren;
  - interne Obsidian-projectregistratie op naam van Pieter Keuzenkamp;
  - Supabase-doelproject ontdekken en koppeling veilig activeren;
  - Gemini server-side via BWS koppelen en met AVIF-invoer controleren.
- Out of scope:
  - productie-deployment of DNS-wijzigingen;
  - betaalde Supabase-projectaanmaak zonder kostenbevestiging;
  - productiehardening van de bestaande Kan Automotive-database buiten deze app;

### Functional Requirements

- [x] De app installeert en bouwt reproduceerbaar.
- [x] De app start lokaal en de hoofdpagina rendert zonder fatale browserfouten.
- [x] Een ontbrekende Gemini-sleutel levert een duidelijke, veilige fout op.
- [x] De generatieroute ondersteunt willekeurige autobedrijven en noemt Kan Automotive niet hardcoded.
- [x] JPEG, PNG, WebP en AVIF worden veilig als invoer verwerkt.
- [x] Secrets en lokale buildartefacten zijn uitgesloten van git.
- [x] Supabase-target en koppelmethode zijn expliciet gedocumenteerd.
- [x] Het interne projectdossier staat in de Obsidian-vault met Pieter als klant/eigenaar.

### Technical Plan

- [x] Bron-ZIP, runtimeversies en bestaande integraties inspecteren.
- [x] Git-repository initialiseren.
- [x] `AGENTS.md`, plan en worklog toevoegen.
- [x] Dependencyversies en scripts herstellen/pinnen waar nodig.
- [x] Serverroute valideren en tenant-neutraal maken.
- [x] Google/Firebase-machtigingen en clientconfiguratie begrenzen.
- [x] Supabase Auth en Gemini-runtime via allowlisted BWS-secret-ID's koppelen.
- [x] AVIF server-side naar een door Gemini ondersteund PNG-formaat normaliseren.
- [x] CI- en securitydocumentatie toevoegen.
- [x] Gevalideerde projectmap naar de werkfolder synchroniseren.
- [x] Interne Obsidian-projectregistratie toevoegen.

### Verification

- [x] `bun install --frozen-lockfile`
- [x] `bun run test:bws`
- [x] `bun run lint` (0 errors; 9 bestaande `img`-optimalisatiewaarschuwingen)
- [x] `bun run typecheck`
- [x] `bun run build`
- [x] `bun run build:kan` met drie allowlisted BWS-records
- [x] lokale HTTP-, health- en browsercheck
- [x] echte Gemini-smoketest met AVIF-invoer (HTTP 200)
- [x] `git status --short` beoordeeld

### Risks

- De pilot gebruikt Pieter's bestaande interne SmartOS Gemini-secret rechtstreeks uit BWS; voor klantisolatie op schaal is later een tenant-specifieke sleutel aan te raden.
- De bestaande Kan-Supabase-installatie heeft pre-existente security-advisorbevindingen. De studio leest daarom nog geen databasetabellen.
- Echte Gemini-beeldgeneratie is betaald; de interface toont de actuele USD-richtprijzen en geen onjuiste free-tierclaim.
- Productie-deployment, domein, monitoring en rate limiting zijn nog niet ingericht.

### Handoff Notes

- Branch: `main`
- Commit: wordt als veilige, volledige projectbaseline op `main` vastgelegd.
- Supabase: `vsbjglueyaozlmpsejgo`, uitsluitend Auth in deze app.
- Runtime: `bun run dev:kan` op `http://127.0.0.1:3847` met BWS-injectie.
- Volgende productiestap: eigen deployment- en rate-limitplan; databasehardening als afzonderlijke taak.

## 2026-07-28 — Kentekenplaathouder zonder achtergrondwijziging

### Doel

Een aparte bewerkingsmodus toevoegen die uitsluitend de kentekenplaathouder op een occasionfoto vervangt. De originele achtergrond, compositie en auto blijven visueel behouden. De bestaande showroommodus en alle overige functies blijven beschikbaar.

### Uitvoering

- [x] Bestaande enkelvoudige en batchgeneratie, API-route en projectstatus geïnventariseerd.
- [x] Moduskeuze in de interface toevoegen en de achtergrondinvoer conditioneel maken.
- [x] API-instructies en validatie voor alleen-kentekenplaathouder toevoegen.
- [x] API-voorbeelden, statusmeldingen en documentatie bijwerken.
- [x] Lint, typecontrole en productiebuild uitvoeren.

### Risico en acceptatie

- De Gemini beeldbewerkingslaag genereert opnieuw en kan dus geen binaire pixelidentiteit buiten de plaat beloven. De API-instructie verbiedt expliciet iedere achtergrond-, uitsnede-, perspectief- of voertuigwijziging, zodat behoud visueel het uitgangspunt en acceptatiecriterium is.
- In de nieuwe modus is een kentekenplaathouder verplicht; een showroomachtergrond is niet nodig.
- De bestaande showroommodus blijft de standaard en behoudt zijn huidige achtergrondvereiste.

## 2026-07-28 — Productiedeployment fotos.kan-automotive.nl

### Doel

De studio live opleveren op het Kan Automotive-subdomein, met werkende Gemini-generatie en Supabase-login zonder secrets in browsercode of git.

### Uitvoering

- [x] Hostinger-webspace en bestaande runtime geïnventariseerd; dit subdomein heeft geen zelfstandige Node-runtime.
- [x] Statische Next-export toegevoegd met een productie-PHP-gateway voor generatie en healthcheck.
- [x] Gemini- en publieke Supabase-configuratie vanuit BWS buiten de webroot geplaatst.
- [x] Generatie beschermd met een gevalideerde Supabase-sessie-JWT.
- [x] Supabase redirect allow-list aangevuld met `https://fotos.kan-automotive.nl`.
- [x] Productiebestanden uitgerold naar `https://fotos.kan-automotive.nl` na een remote backup.
- [x] Live healthcheck, ongeldige-anonieme aanvraag en geauthenticeerde Gemini end-to-end smoketest uitgevoerd.

### Acceptatie

- [x] `GET /api/health.php` rapporteert Gemini en Supabase geconfigureerd.
- [x] Een anonieme generatieaanvraag krijgt HTTP 401.
- [x] Een tijdelijke geauthenticeerde smoketest retourneert HTTP 200 met een gegenereerde afbeelding; het testaccount wordt direct verwijderd.

## 2026-07-29 — Kan OccasionForm-sessieoverdracht herstellen

### Goal

Een vanuit Kan Automotive geopende occasionfoto direct onder de al geldige Kan-adminsessie laden, zodat geen tweede Studio-login nodig is en het resultaat veilig naar dezelfde foto-index kan worden teruggeschreven.

### Scope

- [x] Huidige occasionquery, Supabase-authstatus en terugschrijfcontract onderzoeken.
- [x] Alleen berichten van de vaste Kan-admin-origin en het bijbehorende popupvenster accepteren.
- [x] Access- en refresh-token via een eenmalige nonce-handshake ontvangen en met Supabase `setSession` valideren.
- [x] De occasioncontext bij een noodzakelijke OAuth-fallback behouden.
- [x] Tot tien Kan-occasions als beveiligde batch laden en automatisch op alleen-kentekenplaathouder instellen.
- [x] Batchitems gelijktijdig genereren en geslaagde resultaten parallel naar hun eigen occasion/foto-index opslaan.
- [x] Gerichte integratietests, lint, typecontrole en productie-export uitvoeren.
- [x] Worklog en handoff bijwerken en de fix committen.

### Security Requirements

- Geen token in URL, console, repository of onversleutelde blijvende applicatieopslag.
- Geen wildcard-origin voor `postMessage` of CORS.
- De ontvangen sessie moet nog steeds de bestaande Supabase-adminclaim en RLS-controles doorlopen.
- Een ontbrekende, verlopen of verkeerd georiënteerde handshake faalt gesloten met een duidelijke melding.

### Verification

- [x] Tests voor origin-, source-, nonce-, batch- en payloadvalidatie.
- [x] `npm run lint`, `npm run typecheck`, gewone build en directe statische Hostinger-export.
- [x] Non-mutatieve live controle van Studio na deployment; handshake en batchopslag aanwezig, health groen, anonieme generatie HTTP 401 en Kan CORS-preflight HTTP 204.

### Handoff Notes

- Branch: `main`.
- Codecommit: `aae918e` — `fix: verwerk Kan occasions als beveiligde batch`.
- Productiepublicatie is voltooid na een gecontroleerde serverbackup. Een live opslagtest wijzigt occasiondata en wordt alleen uitgevoerd met een expliciet veilige testoccasion.

## 2026-07-29 — Google-toegang en herstelbare Supabase-generaties

### Goal

Smart Car Studio alleen toegankelijk maken voor een ingelogde Google-beheerder en iedere generatie server-side in private Supabase-opslag vastleggen, zodat geslaagde deelresultaten na een onderbroken browsersessie terug te halen zijn.

### Scope

- [x] Statische productiebuild laten stoppen wanneer de publieke Supabase-browserconfiguratie ontbreekt.
- [x] De volledige Studio-interface achter een Google- en Kan-adminsessie plaatsen.
- [x] De Gemini-status en generatiegateway alleen na geverifieerde authenticatie beschikbaar maken.
- [x] Generatiejobs met status, occasioncontext en foutinformatie in een RLS-beveiligde tabel opslaan.
- [x] Gegenereerde beeldbestanden server-side in een private Supabase Storage-bucket bewaren.
- [x] Recente deelresultaten en statussen na opnieuw inloggen uit Supabase herstellen.
- [x] Browser-`sessionStorage` niet langer als afbeeldingshistorie gebruiken.
- [x] De bestaande Kan-batchoverdracht en parallelle terugschrijfactie behouden.

### Security Requirements

- Gemini-, OAuth- en elevated Supabase-secrets blijven buiten browsercode, logs en git.
- Geen `service_role` in de Studio; de bestaande gebruikers-JWT en RLS zijn de enige datatoegang.
- Alleen Google-gebruikers met `app_metadata.app_role = admin` krijgen toegang.
- De Storage-bucket blijft private; de browser gebruikt uitsluitend kortlopende signed URLs.
- Health- en generatie-endpoints falen zonder geldige adminsessie gesloten met HTTP 401/403.

### Verification

- [x] Migratie lokaal controleren, toepassen en RLS/Storage-policies via Supabase verifiëren.
- [x] Unit/static tests, PHP-syntax, lint, typecontrole en productiebuild uitvoeren.
- [x] Productiebuild met geldige publieke Supabase-configuratie maken zonder waarden te tonen.
- [x] Gecontroleerde backup, deploy en live auth/configuratiechecks uitvoeren.
- [x] Worklogs en handoff bijwerken; code committen en pushen.

### Handoff Notes

- Codecommit: `4edb668` — `feat: beveilig Studio en bewaar generaties in Supabase`.
- Supabase-migratie: `studio_generation_persistence`; tabel-RLS en private Storage-policies zijn live gecontroleerd.
- Productiebackup: `fotos-20260729-193118.tar.gz`.
- Live: anonieme health/generate geven HTTP 401, Google-provider staat aan, OAuth-start geeft HTTP 302 en de server-side Gemini-modelcontrole geeft HTTP 200.

## 2026-07-29 — Veilige batchsave voor meerdere foto’s van één occasion

### Goal

Een vanuit `OccasionForm.jsx` ontvangen selectie van maximaal tien foto’s van dezelfde occasion in één Studio-actie kunnen genereren en opslaan, zonder dat parallelle updates van dezelfde `images`-array elkaars wijzigingen overschrijven.

### Scope

- [x] Opslagitems per occasion-id groeperen.
- [x] Verschillende occasions parallel blijven opslaan.
- [x] Foto’s binnen dezelfde occasion op volgorde opslaan, zodat iedere update de vorige bevat.
- [x] Eén batchknop en één samenvattende succes-/foutmelding behouden.
- [x] Groeperings-/volgordetests, typecheck, lint/build en productiecontrole uitvoeren.

### Handoff Notes

- Codecommit: `62d91f8` — `fix: bewaar fotobatches per occasion op volgorde`.
- Productiebackup: `fotos-20260729-204648.tar.gz`.
- De live Studio-bundel bevat de nieuwe batchsave. Een muterende save met echte occasionfoto’s is niet uitgevoerd zonder veilige testoccasion.
