# Smart Cardealer Studio

Interne, tenant-neutrale studio voor het optimaliseren van occasionfoto's met Gemini 3.1 Flash Image. Kan Automotive is de eerste gekoppelde tenant, maar merknaam, achtergronden en kentekenplaathouder worden door de gebruiker aangeleverd.

De studio heeft twee bewerkingsmodi:

- **Showroom + plaathouder**: vervangt de oorspronkelijke achtergrond door een aangeleverde showroomachtergrond en kan een kentekenplaathouder plaatsen.
- **Alleen kentekenplaathouder**: stuurt geen showroomachtergrond mee en instrueert Gemini om uitsluitend de kentekenplaathouder te vervangen, met behoud van de originele achtergrond, uitsnede, auto en overige foto-elementen.

Voor de API gebruikt u `editMode: "showroom"` of `editMode: "plate-only"`; in `plate-only` is `plateHolderImage` verplicht.

Ondersteunde invoerformaten: JPEG, PNG, WebP en AVIF. Omdat Gemini AVIF niet rechtstreeks als beeldinvoer ondersteunt, converteert de server AVIF gecontroleerd naar PNG voordat de aanvraag wordt verstuurd.

## Lokaal starten

Vereisten: Bun 1.3+ en Node.js 20+.

```bash
bun install --frozen-lockfile
cp .env.example .env.local
bun run dev
```

Open daarna `http://localhost:3000`. Voor echte beeldgeneratie moet `GEMINI_API_KEY` server-side zijn ingesteld. Zonder sleutel blijft de interface bruikbaar, maar retourneert `/api/generate` bewust een veilige `503`.

## Kan Automotive via BWS

De publieke Supabase URL en browser-key worden tijdens het starten rechtstreeks uit Bitwarden Secrets Manager geïnjecteerd. Ze worden niet naar `.env.local` geschreven.

```bash
export BWS_ACCESS_TOKEN="..."
bun run bws:doctor
bun run dev:kan
```

`dev:kan` draait vast op `http://127.0.0.1:3847`. De BWS-manifestgegevens staan in `config/bws-kan-automotive.json`; alleen allowlisted secret-ID's en geen secretwaarden staan in git. De server-side Gemini-sleutel en de publieke Kan-Supabase-configuratie worden elk rechtstreeks via hun bestaande BWS-record geladen.

## Productie: Kan Automotive

De live studio staat op `https://fotos.kan-automotive.nl` als statische Next-export met een kleine PHP-generatiegateway op dezelfde Hostinger-webspace. De Gemini-sleutel staat uitsluitend in een bestand buiten de webroot; iedere generatieaanvraag vereist een geldige Supabase-sessie-JWT. Daardoor is de sleutel niet vanuit browsercode of een anonieme HTTP-call te gebruiken.

```bash
bun run build:static
```

Dit maakt een niet-gecommit release-artifact in `deploy/.output/`. De productie-gateway gebruikt `api/generate.php` en `api/health.php`, omdat Hostinger voor dit subdomein geen afzonderlijke Node-runtime aanbiedt. De reguliere lokale Next-routes (`/api/generate` en `/api/health`) blijven beschikbaar voor ontwikkeling.

## Kwaliteitschecks

```bash
bun run test:bws
bun run check
bun run build:kan
```

`check` voert lint, typecontrole en een productiebuild uit. CI draait dezelfde basiscontroles bij pushes en pull requests.

## Integraties en grenzen

- Supabase Auth verzorgt Google-login voor de Kan-tenant. Dezelfde Supabase-callback als de Kan-site wordt gebruikt.
- Alleen accounts met Supabase-claim `app_role: admin` mogen Gemini-generatie uitvoeren. Een gewone Google-login is dus niet voldoende.
- Drive en Gmail zijn optioneel: `drive.file` en `gmail.send` worden pas gevraagd wanneer die functies worden gemachtigd.
- De vaste plaathouder staat als versiebeheerbaar PNG-bestand in `public/assets/kan-automotive-licenseplate.png` en is bij elke nieuwe sessie al geselecteerd. Een tijdelijk alternatief kan alleen handmatig gekozen worden en met **Herstel standaard** worden teruggezet.
- Vanuit het occasionformulier opent **Genereren** de geselecteerde foto in de studio. Alleen `occasionId` en foto-index reizen mee; geen sessietoken of afbeeldingsdata staat in de URL. Het resultaat kan na controle via de bestaande, admin-beveiligde Kan-opslagroute teruggeschreven worden.
- Gemini-sleutels horen uitsluitend server-side of in BWS; nooit in browsercode of git.
- De productieversie draait op `https://fotos.kan-automotive.nl`; productiegebruik vereist een Supabase-login met Kan-beheerderrol.

Zie [SECURITY.md](SECURITY.md) en [.ai/plan.md](.ai/plan.md) voor guardrails, verificatie en openstaande risico's.
