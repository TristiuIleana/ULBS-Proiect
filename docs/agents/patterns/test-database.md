# Baza de date pentru teste

## PATTERN-016 · Izolează testele PostgreSQL care simulează timpul
- **Status:** candidate
- **Use when:** Un test de integrare schimbă ceasul pentru un job sau o citire care poate scrie în întreaga bază.
- **How:** Creează o bază PostgreSQL de test separată, aplică migrațiile și încarcă datele de test acolo. Configurează conexiunea pentru procesul care rulează testele, inclusiv pentru procesele fiu care apelează seed-ul.
- **Example:** [Testele de finalizare și de seed Waitlist](../../../server/test/staff-reception.spec.ts).
- **Why:** Jobul de finalizare aplică timpul simulat tuturor programărilor eligibile din baza conectată.
- **Source:** Corecția agendei și a datelor demonstrative din 2026-12-02 · confidence high
