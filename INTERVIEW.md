# INTERVIEW · P01 · Beauty Studio

> **Data interviului inițial:** 8 noiembrie 2026 (Săptămâna 1 — Scoping Beauty Studio, Gura Râului, Sibiu)
>
> **Data clarificărilor și confirmării regulilor:** 18 noiembrie 2026 (Q-002–Q-004 consemnate și D-004 confirmată). Confirmările și completările pentru Q-002–Q-012 și D-004–D-019 sunt documentate până la 2 decembrie 2026.
>
> **Participanți:** Tristiu (dezvoltator) & reprezentant Beauty Studio (Make-up & Brow Styling)

Sinteză a interviului de scoping și a clarificărilor ulterioare documentate în [README.md](README.md), [OPEN-QUESTIONS.md](docs/agents/OPEN-QUESTIONS.md) și [AI_LOG.md](AI_LOG.md).

Tristiu a furnizat data interviului inițial. Istoricul Git înregistrează inițializarea repo-ului la 6 noiembrie 2026 (`30cd9c4`) și clarificările din 18 noiembrie (`ec1d233`). Registrul consemnează confirmarea Q-002 și Q-004 la 19 noiembrie și etapele ulterioare în [DECISIONS.md](docs/agents/DECISIONS.md) și [OPEN-QUESTIONS.md](docs/agents/OPEN-QUESTIONS.md).

## Salonul și echipa

Clientul real este **Beauty Studio — Make-up & Brow Styling**, un salon boutique din **Gura Râului, Sibiu** (Q-002). Toate orele sunt locale, în `Europe/Bucharest`.

| Specialistă | Responsabilitate | Program obișnuit |
| --- | --- | --- |
| Ioana | Admin, Recepție și servicii de sprâncene | Luni–sâmbătă, 09:00–19:00 |
| Ana | Angajată, exclusiv servicii de make-up | Luni–duminică, 09:00–19:00 |

Duminica se poate rezerva doar make-up. Catalogul confirmat include Laminare sprâncene (90 min, 180 RON), Pensat cu vopsit (30 min, 70 RON) și Pensat simplu (20 min, 50 RON) la Ioana, respectiv Make-up ocazie fără gene (75 min, 150 RON), cu gene (90 min, 170 RON) și Make-up mireasă (120 min, 220 RON) la Ana (Q-003, Q-005, D-004).

## Cum se desfășoară Laminare sprâncene

| Etapă | Durată | Disponibilitatea Ioanei |
| --- | --- | --- |
| 1. Pregătire și aplicarea primei soluții | 15 min | Ocupată |
| 2. Acționarea primei soluții | 20 min | Disponibilă pentru Pensat simplu |
| 3. Aplicarea soluției de fixare | 15 min | Ocupată |
| 4. Acționarea soluției de fixare și a vopselei | 25 min | Disponibilă pentru Pensat simplu |
| 5. Curățare, hidratare și finalizare | 15 min | Ocupată |

Clienta rămâne la salon pentru toate cele 90 de minute. Pensat simplu poate fi programat online sau la Recepție dacă încape integral într-o pauză liberă (Q-004, D-004).

## Reguli confirmate în urma feedbackului

| Feedback din interviu și clarificări | Decizia rezultată |
| --- | --- |
| Clientele trebuie să poată rezerva fără cont. Istoricul trebuie să apară dacă își activează ulterior contul. | Rezervările online blochează imediat slotul pentru o oră și se confirmă prin e-mail. Asocierea istoricului folosește adresa verificată. Recepția confirmă direct rezervările telefonice sau de la ghișeu (Q-007, Q-010, D-007, D-010, D-019). |
| Salonul are nevoie de control asupra anulărilor și mutărilor de ultim moment. | În zile normale, modificările online sunt gratuite cu minimum 24 de ore înainte, prag configurabil. În Zi Full, clienta apelează salonul pentru orice modificare. După trei anulări târzii înregistrate, rezervările online se blochează până la resetarea marcărilor de către Admin (Q-006, Q-011, D-018, D-019). |
| Un interval eliberat într-o zi complet ocupată trebuie oferit clientelor în așteptare. | Waitlist acceptă cereri fără cont. O clientă eligibilă primește un link prioritar de 30 de minute, iar slotul trece la următoarea cerere eligibilă după expirare (Q-007, Q-011, D-004, D-007, D-014, D-019). |
| Fidelizarea trebuie să recunoască vizitele din întregul studio. | Se numără vizitele finalizate la ambele specialiste. La fiecare a cincea vizită se aplică automat 10% reducere, cu alocare în ordine cronologică și recalculare la anulare (Q-008, D-015). |
| Personalul are responsabilități distincte și are nevoie de propriile agende. | Ioana vede ambele calendare la Recepție. Ana își vede propria agendă. Exportul `.ics` și operațiile de prezență urmează drepturile fiecărui rol (Q-012, D-012, D-015, D-019). |
