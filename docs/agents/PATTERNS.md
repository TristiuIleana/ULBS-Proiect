# Patterns — ULBS-Proiect

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · Containerized server execution · approved
- PATTERN-002 · Recheck slot availability after a PostgreSQL row lock · candidate
- PATTERN-003 · Durable claim before a scheduled SMTP send · candidate
- PATTERN-004 · Reîncarcă disponibilitatea după commit prin SSE · candidate
- PATTERN-005 · Verifică același termen la citirea și reutilizarea unui slot · candidate
- PATTERN-006 · Verifică aceeași sesiune pentru documentul intern și API · candidate
- PATTERN-007 · Blochează schimbările de catalog împreună cu rezervările · candidate
- PATTERN-008 · Refolosește sincronizarea jobului înainte de citiri · candidate
- PATTERN-009 · Citește împreună listele legate de aceeași tranzacție · candidate
- PATTERN-010 · Păstrează istoricul la rerularea datelor demonstrative · candidate
- PATTERN-011 · Leagă un feed privat de abonare de titularul personalului · candidate
- PATTERN-012 · Serializează mutările de program prin lock-ul specialistei · candidate
- PATTERN-013 · Refolosește un control accesibil pentru afișarea parolei · candidate
- PATTERN-014 · Normalizează telefonul RO la limita formularului · candidate
- PATTERN-015 · Returnează politica zilei împreună cu disponibilitatea · candidate
- PATTERN-017 · Folosește istoricul routerului cu accesul la document verificat · candidate

### [Test database](patterns/test-database.md)
- PATTERN-016 · Izolează testele PostgreSQL care simulează timpul · candidate

---

## PATTERN-001 · Containerized server execution
- **Status:** approved
- **Confirmed:** 2026-11-18
- **Use when:** Defining or launching backend services, databases, or API components.
- **How:** Encapsulate runtime dependencies and configuration in Dockerfile and docker-compose.yml files.
- **Example:** docs/agents/DECISIONS.md
- **Why:** Eliminates environment discrepancies and provides standard startup workflows.
- **Source:** user · confidence high

---

## PATTERN-002 · Recheck slot availability after a PostgreSQL row lock
- **Status:** candidate
- **Use when:** Confirming a booking from a previously displayed slot.
- **How:** Acquire a row lock for the specialist in a `READ COMMITTED` transaction. Re-read the shift and busy stages using the same transaction client, then save the booking and stages atomically. Keep the database exclusion constraint as a backstop.
- **Example:** [AppointmentsService](../../server/src/modules/appointments/appointments.service.ts)
- **Why:** A waiting request rechecks against the committed booking and still permits interleaving during free stages.
- **Source:** Sprint 2 implementation · confidence high

---

## PATTERN-003 · Durable claim before a scheduled SMTP send
- **Status:** candidate
- **Use when:** Concurrent scheduler runs can dispatch the same transactional notification.
- **How:** Atomically persist a claim for the eligible record, recheck the current appointment state before SMTP, and record acceptance. Reopen a claim only after a definite pre-acceptance failure. Reconcile ambiguous results by stable Message-ID.
- **Example:** [NotificationJobsService](../../server/src/modules/notifications/notification-jobs.service.ts)
- **Why:** Repeated runs, concurrent workers and restarts honor the same claim. Ambiguous delivery does not trigger a duplicate.
- **Source:** Sprint 3 implementation · confidence high

---

## PATTERN-004 · Reîncarcă disponibilitatea după commit prin SSE
- **Status:** candidate
- **Use when:** Mai multe pagini deschise afișează sloturile unei specialiste.
- **How:** După commit, Serverul publică prin SSE numai ziua afectată pe fluxul specialistei. Browserul recitește disponibilitatea pentru perioada afișată și la reconectare. Tranzacția verifică din nou disponibilitatea înainte de a salva.
- **Example:** [AvailabilityController](../../server/src/modules/availability/availability.controller.ts) și [BookingControls](../../frontend/src/components/public/BookingControls.tsx)
- **Why:** Paginile deschise primesc rapid starea actuală, inclusiv după o reconectare.
- **Source:** Implementarea D-010 · confidence high

---

## PATTERN-005 · Verifică același termen la citirea și reutilizarea unui slot
- **Status:** candidate
- **Use when:** O rezervare temporară are un termen de expirare, iar PostgreSQL verifică suprapunerile prin starea etapelor.
- **How:** Exclude la citire rezervările expirate. Sub blocarea specialistei, folosește același moment pentru verificarea disponibilității și eliberarea etapelor înainte să scrii noua rezervare. Persistă anularea prin jobul periodic sau prin acțiunea care întâlnește rezervarea expirată, apoi publică actualizarea calendarului după commit.
- **Example:** [AppointmentsService](../../server/src/modules/appointments/appointments.service.ts)
- **Why:** Slotul poate fi rezervat la termen, iar baza de date continuă să verifice suprapunerile.
- **Source:** Implementarea expirării din D-010 · confidence high

---

## PATTERN-006 · Verifică aceeași sesiune pentru documentul intern și API
- **Status:** candidate
- **Use when:** O aplicație SPA deservește pagini publice și pagini de personal pe aceeași origine.
- **How:** Proxy-ul verifică documentele interne prin endpointul de sesiune al Serverului. Guard-urile Serverului verifică din nou sesiunea și dreptul operației la fiecare API. Derivă specialista din sesiune pentru agenda proprie și export. Restricționează rutele de echipă prin guard-ul Admin.
- **Example:** [Proxy Vite](../../frontend/vite.config.ts) și [controlerele de calendar](../../server/src/modules/appointments/staff-calendar.controller.ts)
- **Why:** Accesul direct la un document, o cerere API și descărcarea calendarului respectă aceeași identitate și același domeniu de acces.
- **Source:** Implementarea D-012 și D-013 · confidence high

---

## PATTERN-007 · Blochează schimbările de catalog împreună cu rezervările
- **Status:** candidate
- **Use when:** O editare de catalog poate afecta disponibilitatea unui serviciu rezervabil.
- **How:** Ia în tranzacție aceeași blocare a specialistei folosită pentru rezervare. Recitește serviciul, verifică programările și ofertele active și salvează serviciul cu etapele într-o singură tranzacție.
- **Example:** [StaffServicesController](../../server/src/modules/staff-access/staff-services.controller.ts)
- **Why:** O rezervare și o modificare a duratei nu pot trece simultan verificările pe configurații diferite.
- **Source:** Implementarea D-014 · confidence high

---

## PATTERN-008 · Refolosește sincronizarea jobului înainte de citiri
- **Status:** candidate
- **Use when:** O tranziție programată trebuie să fie vizibilă și între două execuții ale jobului.
- **How:** Apelează aceeași tranziție din job și înainte de citirea care depinde de ea. Reverifică eligibilitatea după blocare și salvează starea și efectele asociate într-o singură tranzacție.
- **Example:** [AppointmentsService](../../server/src/modules/appointments/appointments.service.ts)
- **Why:** Citirile și joburile concurente produc un singur rezultat persistat.
- **Source:** Implementarea D-015 · confidence high

---

## PATTERN-009 · Citește împreună listele legate de aceeași tranzacție
- **Status:** candidate
- **Use when:** Un ecran afișează în paralel liste actualizate de aceeași operație.
- **How:** Aplică același filtru ambelor citiri și execută-le într-o tranzacție PostgreSQL `REPEATABLE READ`.
- **Example:** [StaffCalendarService.queue](../../server/src/modules/appointments/staff-calendar.service.ts)
- **Why:** Cererea și anularea afișate provin din aceeași stare a bazei de date, inclusiv dacă o anulare are loc în timpul citirii.
- **Source:** Fluxul Waitlist din Recepție · confidence high

---

## PATTERN-010 · Păstrează istoricul la rerularea datelor demonstrative
- **Status:** candidate
- **Use when:** Seed-ul local are nevoie de date demonstrative viitoare într-o bază deja folosită.
- **How:** Marchează înregistrările demonstrative. Refolosește seturile de date încă valide și creează seturi noi pe date eligibile. Verifică rezultatul cu aceeași logică de disponibilitate ca aplicația.
- **Example:** [Seed-ul Waitlist](../../server/prisma/waitlist-demo.ts)
- **Why:** Rerularea produce o demonstrație utilizabilă și păstrează istoricul creat prin aplicație.
- **Source:** Implementarea D-016 · confidence high

## PATTERN-011 · Leagă un feed privat de abonare de titularul personalului
- **Status:** candidate
- **Use when:** Un calendar privat trebuie citit de o aplicație externă fără sesiunea web a personalului.
- **How:** Păstrează tokenul bearer într-un tabel dedicat titularului, emite URL-ul numai prin sesiune autentificată, verifică identitatea titularului la citirea publică și revocă tokenul anterior la regenerare.
- **Example:** [StaffCalendarSubscriptionService](../../server/src/modules/appointments/staff-calendar-subscription.service.ts)
- **Why:** URL-ul permite citirea feed-ului, iar regenerarea revocă imediat accesul vechi fără a schimba sesiunea personalului.
- **Source:** Implementarea D-017 · confidence high

---

## PATTERN-012 · Serializează mutările de program prin lock-ul specialistei
- **Status:** candidate
- **Use when:** O excepție de program sau o blocare manuală schimbă disponibilitatea de rezervare.
- **How:** Ia același lock PostgreSQL al specialistei ca fluxurile de rezervare, verifică programările active și persistă schimbarea în aceeași tranzacție. Verificările de slot includ blocările manuale ca intervale ocupate pentru toate etapele serviciului.
- **Example:** [StaffSchedulesService](../../server/src/modules/staff-access/staff-schedules.controller.ts) și [AvailabilityService](../../server/src/modules/availability/availability.service.ts)
- **Why:** O rezervare concurentă nu poate intra între validarea și scrierea unei modificări a programului.
- **Source:** Implementarea programelor personalului · confidence high

## PATTERN-013 · Refolosește un control accesibil pentru afișarea parolei
- **Status:** candidate
- **Use when:** Formulare de autentificare, înregistrare sau resetare colectează parole.
- **How:** Folosește același control pentru tipul de input, eticheta accesibilă a butonului ochi, stare pressed și țintă tactilă de cel puțin 40 px.
- **Example:** [PasswordInput](../../frontend/src/components/common/PasswordInput.tsx)
- **Why:** Păstrează același comportament cu tastatura și pe mobil în toate fluxurile de acces.
- **Source:** Implementarea recuperării parolei · confidence high

## PATTERN-014 · Normalizează telefonul RO la limita formularului
- **Status:** candidate
- **Use when:** Un formular acceptă numere românești cu un prefix fix, dar API-ul cere forma internațională.
- **How:** Păstrează numai cifrele naționale în input, elimină prefixul național sau de țară duplicat, validează lungimea și conversia la forma internațională atât înainte de request, cât și în Server.
- **Example:** [RomanianPhoneField](../../frontend/src/components/common/RomanianPhoneField.tsx) și [validarea Serverului](../../server/src/common/romanian-phone.ts)
- **Why:** Formularele afișează un singur format, iar toate API-urile primesc aceeași valoare validată.
- **Source:** Implementarea validării telefonului RO · confidence high

## PATTERN-015 · Returnează politica zilei împreună cu disponibilitatea
- **Status:** candidate
- **Use when:** Un calendar de rezervări trebuie să explice diferența dintre o zi nelucrătoare și o zi lucrătoare fără sloturi.
- **How:** Calculează starea din politica de lucru, păstrează inventarul real al sloturilor și returnează motivul excepției și intervalele blocate în același răspuns datat.
- **Example:** [AvailabilityService.getDays](../../server/src/modules/availability/availability.service.ts) și [DayStrip](../../frontend/src/components/public/BookingControls.tsx)
- **Why:** Interfața poate explica disponibilitatea curentă și modificările Admin fără cereri suplimentare.
- **Source:** Afișarea programului și a intervalelor blocate · confidence high

## PATTERN-017 · Folosește istoricul routerului cu accesul la document verificat
- **Status:** candidate
- **Use when:** Aplicația oferă săgeți pentru istoricul browserului și are pagini interne protejate la solicitarea documentului.
- **How:** Pune săgețile în antetul comun și apelează istoricul din router. Folosește navigarea la nivel de document pentru linkurile care intră în paginile interne și păstrează verificarea sesiunii în pagină.
- **Example:** [HistoryNavButtons](../../frontend/src/components/common/HistoryNavButtons.tsx) și [StaffArea](../../frontend/src/main.tsx)
- **Why:** Controalele urmăresc istoricul filei, iar solicitările pentru documentele interne trec prin verificarea de acces existentă.
- **Source:** Implementarea navigării rapide · confidence high
