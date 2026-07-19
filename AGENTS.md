# AGENTS.md — Smart Cardealer Studio

## Projectdoel

Smart Cardealer Studio maakt occasionfoto's geschikt voor verschillende autobedrijven door een eigen showroomachtergrond en kentekenplaathouder toe te passen.

## Werkregels

1. Lees eerst `.ai/plan.md` en `.ai/worklog.md`.
2. Draai voor codewerk `git log --oneline -5` en `git status --short`.
3. Houd de app multi-tenant: bedrijfsnamen, logo's, Firebase/Supabase-projecten en API-sleutels mogen niet hardcoded in generieke logica staan.
4. Commit nooit `.env.local`, tokens, service-role keys, OAuth access tokens of klantdata.
5. Frontendcode mag alleen publieke/publishable configuratie bevatten. Servergeheimen blijven uitsluitend in server-side omgevingsvariabelen.
6. Gebruik voor Supabase alleen migraties met RLS op tabellen in exposed schemas. Geen `service_role` in de browser.
7. Vraag alleen de minimaal benodigde Google OAuth-scopes. Nieuwe of bredere scopes vereisen expliciete documentatie en review.
8. Bewaar geuploade en gegenereerde afbeeldingen niet permanent zonder expliciete functionele noodzaak en bewaarbeleid.
9. Voor handoff: `bun run check`, relevante runtimecheck, `.ai/plan.md` en `.ai/worklog.md` bijwerken.
10. Gebruik commitprefixen `feat:`, `fix:`, `chore:` of `docs:`.

## Belangrijke grenzen

- `smart-cardealer-studio.zip` is de aangeleverde bron en blijft ongewijzigd.
- Kan Automotive is de eerste klantconfiguratie, niet de generieke productidentiteit.
- Een externe Supabase-, GitHub-, Google Drive- of Hostinger-mutatie wordt alleen uitgevoerd als doel en target eenduidig zijn.
