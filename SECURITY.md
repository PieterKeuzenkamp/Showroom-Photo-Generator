# Security

## Secrets

- Gebruik `.env.local` uitsluitend lokaal en commit dit bestand nooit.
- `GEMINI_API_KEY` is server-side en mag niet aan de browser worden blootgesteld.
- Supabase `service_role`/secret keys zijn nooit toegestaan in frontendcode.
- Publiceer geen OAuth access tokens, geüploade voertuigfoto's of gegenereerde beelden in logs.
- Accepteer alleen JPEG, PNG, WebP en AVIF; AVIF wordt server-side met een pixel- en groottelimiet naar PNG geconverteerd voor Gemini.

## Klantisolatie

Bedrijfsconfiguratie moet per tenant worden geladen. Kan Automotive mag alleen als expliciete tenantconfiguratie bestaan en niet als fallback in generieke prompts of opslagpaden.

## Rapporteren

Meld kwetsbaarheden privé aan de projecteigenaar. Voeg geen gevoelige reproductiedata toe aan publieke issues.
