# Finalizare automată

## D-015 · Finalizarea automată și corectarea neprezentărilor
- **Status:** approved
- **Date:** 2026-11-28
- **Confirmed:** 2026-11-28
- **Rule:** Serverul finalizează automat programările CONFIRMED când endTime <= now, inclusiv programările istorice, prin job periodic și înaintea citirilor interne de agendă, recepție și rapoarte. Programarea și etapele trec împreună în COMPLETED. Ioana poate marca NO_SHOW pe orice vizită eligibilă, iar Ana doar pe vizitele proprii. Corecția este permisă după sfârșitul vizitei, în ziua civilă a orei de sfârșit în Europe/Bucharest, pentru CONFIRMED sau pentru o vizită finalizată automat. Recepția afișează reprogramarea și anularea pentru CONFIRMED înainte de sfârșit.
  Serverul calculează Fidelizarea pe baza vizitelor COMPLETED din întregul studio. Alocă reducerea de 10% la fiecare a cincea vizită, primei programări eligibile în ordine cronologică. Persistă prețul și recalculează după schimbările eligibile, inclusiv după corectarea unei neprezentări. Contul clientei afișează progresul și reducerile. NO_SHOW nu adaugă marcări de anulare și nu declanșează Waitlist. Deblocarea clientelor cu resetarea marcărilor cere rolul Admin.
- **Why:** Calendarul, raportarea și Fidelizarea reflectă vizitele încheiate, cu o corecție disponibilă în aceeași zi.
- **Evidence:** Utilizatorul a confirmat explicit D-015 și a autorizat implementarea, migrarea, rebuildul și push-ul.
- **Source:** user · confidence high
