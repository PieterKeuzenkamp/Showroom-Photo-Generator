# Kan Automotive-integratie

## Gekoppelde diensten

- Supabase-project: `vsbjglueyaozlmpsejgo` (`kan-automotive's Project`)
- Authenticatie: Supabase Auth met Google als provider
- Publieke runtimeconfiguratie: Bitwarden Secrets Manager-manifest `config/bws-kan-automotive.json`
- Google-scopes: `drive.file` en `gmail.send`
- Beeldmodel: `gemini-3.1-flash-image`

De app gebruikt Supabase op dit moment uitsluitend voor authenticatie. Er worden geen tabellen, storage-buckets, functies of policies aangemaakt of gewijzigd.

## Veiligheidsgrenzen

- Alleen publieke Supabase-browserconfiguratie wordt aan de Next.js-client doorgegeven.
- `GEMINI_API_KEY` wordt op basis van een bestaande interne BWS-secret-ID uitsluitend server-side geïnjecteerd; de waarde staat nergens in git.
- BWS-waarden worden alleen aan het childproces doorgegeven en niet naar een `.env`-bestand geschreven.
- OAuth-provider-tokens worden alleen in de actieve browsersessie bewaard voor Drive en Gmail.
- De URL-fragmenten van de OAuth-callback worden na sessieherstel uit de adresbalk verwijderd.

## Productiestatus

Supabase Auth, de publieke Kan-configuratie en de server-side Gemini-runtime zijn live gecontroleerd. De pilot gebruikt Pieter's bestaande interne SmartOS Gemini-secret rechtstreeks uit BWS, zonder deze naar het Kan-project te kopiëren.

De bestaande Kan-Supabase-installatie heeft losstaande security-advisorbevindingen. Die vallen buiten deze appkoppeling en moeten als afzonderlijke, gecontroleerde hardeningtaak worden behandeld voordat meer databasedata aan deze studio wordt ontsloten.
