# SUBMISSION · P01 · Tristiu

- Live URL: <https://folding-desire-designed-modify.trycloudflare.com>
- Repo: <https://github.com/TristiuIleana/ULBS-Proiect>
- Conturi de test: 2 conturi de personal la `/staff/login`: `ioana@admin.com` (Admin/Recepție) și `ana@admin.com` (Angajată Make-up). Parolele se configurează local în `.env.staff` ([README.md §8](README.md#8-configurarea-locală-a-conturilor-de-personal)). Pentru evaluare, există și un cont de clientă cu istoric de programări, accesibil de pe pagina publică. Datele de acces se comunică separat, printr-un canal privat. Clienta poate rezerva și fără cont.
- Rulare locală: `docker compose up -d --build` (vezi [README.md §8](README.md#8-configurarea-locală-a-conturilor-de-personal) pentru migrare și seed).
- Comanda de teste: `npm --prefix server test -- --runInBand` (Jest, `RUN_POSTGRES_TESTS=1` pentru integrare pe o bază izolată, migrată și populată cu `--catalog-only`) și `npm --prefix frontend run test:e2e` (Playwright). Pentru suita browser completă, folosește un stack izolat cu Mailpit, `PUBLIC_WEB_ORIGIN` și `BOOKING_E2E_ORIGIN` setate la adresa frontendului de test, `MAILPIT_API_URL`, `BOOKING_E2E_DATABASE_URL`, `BOOKING_E2E_POSTGRES_CONTAINER` și parolele de seed ale conturilor de test.
- Client real: Beauty Studio — Make-up & Brow Styling, Gura Râului, Sibiu ([INTERVIEW.md](INTERVIEW.md)).
- Variabile: Laminare sprâncene split în 5 etape (90 min, pauze intercalabile de 20/25 min), fidelizare automată 10% la fiecare a 5-a vizită, politică de anulare 24 h / Zi Full, fus orar `Europe/Bucharest`.

## Self-check Definition of Done

Verificat la **3 decembrie 2026**.

| Item DoD | Status | Dovadă |
| --- | --- | --- |
| Salon real, orare și serviciu split | OK | [INTERVIEW.md](INTERVIEW.md), D-004 și [sprint-1.spec.ts](server/test/sprint-1.spec.ts#L78) documentează catalogul, cele cinci etape, intercalarea și regulile diferite de duminică. |
| Control concurență fără double booking | OK | [public-booking.spec.ts](server/test/public-booking.spec.ts#L299), testul `accepts exactly one of two simultaneous requests and emails only the winner`, verifică răspunsurile `201` și `409` pentru același slot în PostgreSQL. [Migrarea](server/prisma/migrations/5_pending_confirmation_booking/migration.sql#L11) impune constrângerea de excludere, conform D-002 și D-010. |
| Reguli de programare, anulare, Fidelizare și teste | OK | [public-booking.spec.ts](server/test/public-booking.spec.ts#L92) verifică blocarea imediată și confirmarea prin e-mail (D-010). [sprint-3.spec.ts](server/test/sprint-3.spec.ts#L126) verifică pragul de 24 h și configurarea, recalcularea reducerii, blocarea online în Zi Full și alocarea reducerii la a cincea vizită cronologică (D-015, D-018). |
| Waitlist și zi complet ocupată | OK | `Complet Ocupat` este calculat pentru serviciul și specialista alese atunci când o zi de lucru nu mai are sloturi disponibile. [availability.service.ts](server/src/modules/availability/availability.service.ts#L46) calculează starea. [booking-availability.spec.ts](frontend/test/booking-availability.spec.ts#L34) verifică afișarea Waitlist, iar [waitlist-demo-seed.spec.ts](server/test/waitlist-demo-seed.spec.ts#L31) și [sprint-3.spec.ts](server/test/sprint-3.spec.ts#L285) verifică înscrierea, conversia și expirarea ofertei. |
| Gestiunea disponibilității la Admin și Recepție | OK | Ioana poate seta zile libere și intervale de lucru excepționale, bloca intervale și crea, muta sau anula programări. Dovezi în [testele de orar și blocaje](frontend/test/staff-schedules.spec.ts#L17), [testul de creare la Recepție](frontend/test/staff-reception.spec.ts#L402) și [testele de mutare și anulare](server/test/sprint-5.spec.ts#L151). |
| Politica Zi Full pentru rezervări | OK | `Zi Full` aplică o regulă separată de disponibilitate: Serverul blochează anularea și reprogramarea online când ziua are politica activă. Recepția poate gestiona programările conform D-019. [appointment-management.service.ts](server/src/modules/appointments/appointment-management.service.ts#L30) și [sprint-3.spec.ts](server/test/sprint-3.spec.ts#L234). |
| Export `.ics` și Mailpit | OK | [staff-calendar.controller.ts](server/src/modules/appointments/staff-calendar.controller.ts#L110) expune `GET /api/staff/calendar.ics` și `GET /api/staff/reception/calendar.ics` (D-019). [staff-reception.spec.ts](server/test/staff-reception.spec.ts#L96) verifică exporturile pe roluri, iar [public-booking.spec.ts](server/test/public-booking.spec.ts#L92) verifică linkul de confirmare livrat prin Mailpit (D-004, D-010). |
| Interviu și decizii | OK | [INTERVIEW.md](INTERVIEW.md) sintetizează răspunsurile confirmate. [DECISIONS.md](docs/agents/DECISIONS.md) indexează 14 decizii aprobate, inclusiv D-014 și D-015 în fișierele tematice. |
| Jurnal AI și contracte | OK | [AI_LOG.md](AI_LOG.md) conține 31 de sesiuni documentate. [CONTRACTS.md](docs/agents/CONTRACTS.md#c-001--server-container-interface) conține contractul aprobat C-001 pentru interfața Docker a Serverului. |
| Temă luminoasă implicită | OK | [main.tsx](frontend/src/main.tsx#L83) citește alegerea din `localStorage` și o scrie la comutarea manuală. [navigation.spec.ts](frontend/test/navigation.spec.ts#L25) testează deschiderea cu preferința sistemului pe întunecat și persistența între file și după reîncărcare. |
| Validare locală | OK | 99 de teste Jest și 30 de teste Playwright au trecut pe un stack Docker izolat. Suplimentarea suitei Jest este în commitul `86e1239`. `py -3 -X utf8 docs/agents/tools/ledger-lint.py` a trecut. Verificarea prin API a demonstrat ambele pauze de laminare, rezervarea intercalată, oferta în Mailpit și conversia la Recepție. |
| URL public prin Cloudflare Tunnel | OK | [Aplicația publică](https://folding-desire-designed-modify.trycloudflare.com) a răspuns cu HTTP 200, iar `/api/services` a returnat catalogul. `docker compose up -d --build` pornește serviciul `tunnel` definit în [docker-compose.yml](docker-compose.yml#L80). Adresa Quick Tunnel este temporară. |
| Video demo | PARTIAL | Livrabilul include pașii de demonstrație de mai jos. Videoclipul nu este atașat. |

## Ce nu am terminat și de ce

- Plățile online cu cardul, SMS-urile plătite, aplicațiile mobile native, SaaS multi-tenant, chatul și inventarul sunt în afara scopului. [Out of Scope](README.md#5-delimitarea-proiectului-ce-nu-este-inclus-out-of-scope)
- Videoclipul demo nu este atașat. Demonstrația poate fi parcursă folosind adresa publică și pașii de mai jos.

## Cum verifici twist-ul în 2 minute

1. Pornește stackul și pregătește conturile și zilele demo conform [README.md §8](README.md#8-configurarea-locală-a-conturilor-de-personal). Deschide pagina publică și autentifică-te separat ca Ioana la `/staff/login`.
2. În Recepție, creează o **Laminare sprâncene** la Ioana, la **10:00**, într-o zi lucrătoare liberă din afara zilelor demo. Verifică în programare etapele de **15 / 20 / 15 / 25 / 15 min**.
3. Pentru aceeași dată, selectează public **Pensat simplu (fără vopsit)**. Verifică sloturile **10:15** și **10:50**, apoi rezervă unul. Pentru **Pensat cu vopsit** (30 min), aceste începuturi lipsesc deoarece serviciul depășește pauzele.
4. În pagina publică, alege **Pensat simplu (fără vopsit)** și una dintre datele demo anunțate de seed. Pe ziua marcată **Complet Ocupat**, completează și trimite formularul **Intră pe lista de așteptare**, cu intervalul **Oricând în timpul zilei**.
5. În Recepție pe aceeași dată, anulează o programare demo de **Pensat simplu** în agenda Ioanei. Verifică oferta activă în Waitlist și mesajul cu prioritate de **30 min** în [Mailpit](http://localhost:18025). Poți confirma oferta din Recepție. Pentru revendicare prin e-mail în rularea locală, dacă linkul folosește domeniul tunelului, înlocuiește doar originea cu `http://localhost:17173`, păstrând calea, query-ul și fragmentul.
