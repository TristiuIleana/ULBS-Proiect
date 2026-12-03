# Design System — Beauty Studio (P01)

> Ghidul de stil, identitatea vizuală și token-urile de design pentru sistemul de programări online al studioului de make-up & sprâncene.

---

## 1. Viziune și Ton (Brand Identity)

- **Vibe & Atmosferă:** *Elegant & Warm Minimalist* — rafinat, intim, aerisit și primitor.
- **Inspirație vizuală:** GlossGenius, Aesop, Squarespace Beauty templates.
- **Principii vizuale:**
  - Spațiu alb generos (*generous whitespace*) pentru lizibilitate și senzație de calm.
  - Colțuri rotunjite subtil (organic, non-agresiv).
  - Umbre calde, difuze, fără tonuri sintetice reci.
  - Tipografie editorială chic (combinație între serif sofisticat pentru titluri și sans-serif geometric aerisit pentru interfețe).

---

## 2. Token-uri Cromatice (Color Tokens)

### 2.1. Culori de Brand (Comune)
- **Primary / Nude Rose:** `#C48B71` (accent principal, butoane primare, elemente active)
- **Primary Hover:** `#B07D62`
- **Secondary / Warm Terracotta:** `#9E6B55`
- **Highlight / Muted Gold:** `#D4AF37` (insigne VIP, stele, detalii decorative rafinate)
- **Gold Hover:** `#C29E2E`

### 2.2. Modul Luminos (Light Mode — Implicit)
- `bg-app`: `#FAF7F2` (Linen / Crem cald)
- `surface-card`: `#FFFFFF` (Alb pur pentru carduri principale)
- `surface-subtle`: `#F4EFEA` (Carduri secundare, inputuri inactive, fundal sloturi orare)
- `surface-hover`: `#EFE9E2`
- `text-primary`: `#2B2523` (Espresso profund — contrast ridicat, fără a fi negru dur)
- `text-secondary`: `#615651` (Muted Warm Gray)
- `text-muted`: `#8E827B` (Placeholder, etichete secundare)
- `border-subtle`: `#E8E2D9` (Separatori, margini discrete de carduri)
- `border-strong`: `#D5CBC0` (Contur inputuri active, margini evidențiate)

### 2.3. Modul Întunecat (Dark Mode)
- `bg-app-dark`: `#1A1716` (Deep Espresso Black)
- `surface-card-dark`: `#241F1D` (Carduri principale)
- `surface-subtle-dark`: `#2E2825` (Carduri secundare, fundaluri de selecție)
- `surface-hover-dark`: `#3A332F`
- `text-primary-dark`: `#F5F2EB` (Linen deschis)
- `text-secondary-dark`: `#C7BFB7` (Gris cald)
- `text-muted-dark`: `#8E847C`
- `border-subtle-dark`: `#38302C`
- `border-strong-dark`: `#4D433E`
- `primary-dark`: `#D49D85` (Nuanță adaptată pentru contrast optim pe fundal închis)

### 2.4. Culori Semantice & Stări (Feedback Tokens)
- **Success (Slot confirmat, disponibil):**
  - Light: `#4E7A5D` (Sage Green) | Bg: `#EDF4EF`
  - Dark: `#6FA07F` | Bg: `#1E2D23`
- **Warning / Waitlist (Listă de așteptare, expirare fereastră):**
  - Light: `#C98A2C` (Warm Amber) | Bg: `#FAF2E4`
  - Dark: `#E2A346` | Bg: `#2E2415`
- **Destructive / Error (Modificare sub 24 h sau în Zi Full blocată, alertă):**
  - Light: `#B84A39` (Terracotta Crimson) | Bg: `#F8ECE9`
  - Dark: `#D96B5A` | Bg: `#2E1916`
- **Info (Etape split libere):**
  - Light: `#5F758E` (Dusty Blue) | Bg: `#EFF3F7`
  - Dark: `#8197AF` | Bg: `#1B242D`

---

## 3. Tipografie (Typography Tokens)

- **Headings Font (Titluri & Branding):**
  - Font: `Playfair Display`, serif
  - Fallback: `Didot`, `Georgia`, serif
  - Stil: Elegant, editorial, serifă clasică rafinată
  - Utilizare: Nume studio, titluri pagini (`h1`), titluri categorii servicii (`h2`)
- **Body & UI Font (Texte, butoane, formulare, tabele):**
  - Font: `Plus Jakarta Sans`, sans-serif
  - Fallback: `Inter`, system-ui, sans-serif
  - Stil: Modern, curat, lizibilitate maximă la dimensiuni mici pe telefoane mobile
  - Utilizare: Text de bază, carduri servicii, calendar, butoane, etichete formulare

### Scară Tipografică (Type Scale):
| Token | Mărime (Desktop / Mobile) | Line Height | Greutate | Folosit la |
|---|---|---|---|---|
| `display` | 40px / 32px | 1.2 | Medium (500) | Hero titlu portal rezervări |
| `h1` | 32px / 26px | 1.25 | Medium (500) | Titluri principale secțiuni |
| `h2` | 24px / 20px | 1.3 | SemiBold (600) | Titlu categorie, carduri mari |
| `h3` | 18px / 16px | 1.35 | SemiBold (600) | Nume serviciu, subtitluri |
| `body-lg`| 16px / 15px | 1.5 | Regular (400) | Introduceri, mesaje cheie |
| `body-base`| 14px / 14px | 1.5 | Regular (400) | Text curent, descrieri servicii |
| `caption`| 12px / 12px | 1.4 | Medium (500) | Ore sloturi, etichete, badge-uri |
| `tiny` | 11px / 10px | 1.3 | SemiBold (600) | Durată etape split, notificări |

---

## 4. Spațiere și Structură (Spacing & Layout Tokens)

### 4.1. Scară de Spațiere (Tailwind Compatible 4px Base)
- `space-1`: 4px
- `space-2`: 8px (spațiu interior mic, elemente compacte)
- `space-3`: 12px
- `space-4`: 16px (padding standard carduri mobile, distanță între câmpuri)
- `space-6`: 24px (padding standard carduri desktop, distanță grupuri)
- `space-8`: 32px (distanță între secțiuni)
- `space-12`: 48px
- `space-16`: 64px (margini de pagină, spațiu generos hero)

### 4.2. Containere & Layout
- `container-narrow`: 640px (flux optim de rezervare, formulare centrate, atenție nedivizată)
- `container-standard`: 1024px (panou client, listă servicii)
- `container-wide`: 1280px (calendar recepție multi-angajat, tablou de bord admin)

---

## 5. Raze de Curbură și Umbre (Radius & Elevation Tokens)

### 5.1. Raze de Curbură (Border Radius)
- `radius-sm`: 6px (insigne / badge-uri, tag-uri etape split)
- `radius-md`: 10px (butoane mici, câmpuri input, selectori sloturi)
- `radius-lg`: 16px (carduri servicii, modale dialog)
- `radius-xl`: 24px (containere principale hero, ferestre plutitoare)
- `radius-full`: 9999px (butoane rotunjite, avatare)

### 5.2. Umbre Calde (Warm Shadows)
- `shadow-subtle`: `0 2px 8px -2px rgba(43, 37, 35, 0.05)`
- `shadow-card`: `0 6px 20px -4px rgba(43, 37, 35, 0.08)`
- `shadow-dropdown`: `0 12px 32px -6px rgba(43, 37, 35, 0.12)`
- `shadow-focus`: `0 0 0 3px rgba(196, 139, 113, 0.25)` (inel de focalizare input pe nuanta primară)

---

## 6. Elemente Specifice pentru Funcționalitățile P01

### 6.1. Vizualizarea Etapelor Serviciului Split (Laminare Sprâncene)
- **Etape Ocupate (1, 3, 5):** Fond Nude Rose deschis (`#F7EBE4`), contur `#C48B71`, text `#2B2523`, etichetă „Tehnician Ocupat”.
- **Etape Libere / Intercalabile (2, 4):** Fond Dusty Blue subtil (`#EFF3F7`), contur `#8FA8C4` punctat/dashed, text `#334E68`, etichetă „Slot Disponibil (ex: Pensat / Vopsit)”.

### 6.2. Indicatorul de Zile Aglomerate („Zile Full”)
- Marcaj calendaristic cu un punct auriu sau badge discret: Fond `#FAF2E4`, text `#C98A2C`, iconiță calendar cu avertisment: *„Anularea și reprogramarea se fac prin salon în Zi Full”*.

### 6.3. Sloturile de Timp în Calendarul de Rezervare
- **Slot Disponibil:** Buton cu suprafață albă, contur subtil `#E8E2D9`, hover cu tranziție caldă către `#FAF7F2` și text accent.
- **Slot Selectat:** Fond plin Nude Rose (`#C48B71`), text alb `#FFFFFF`, shadow card rafinat.
- **Slot Indisponibil / Ocupat:** Text estompat `#8E827B`, fond gri deschis, cursor `not-allowed`.

### 6.4. Rezervare fără cont

Antetul cardului Beauty Studio afișează mesajul despre rezervarea fără cont imediat deasupra acțiunii „Contul meu / Autentificare”. Mesajul folosește suprafața subtilă a temei, textul principal și raza mică de badge. La 390 px, textul se poate împărți pe rânduri. Vizitatoarea poate alege serviciul, data și ora, completa numele, telefonul și emailul și confirma rezervarea. Contul este opțional și oferă Fidelizare conform D-008.

Pagina afișează mesajul despre rezervarea fără cont în antet și folosește câmpuri separate pentru prenume și nume. După salvare, sumarul afișează ora studioului, termenul de 1 oră de la rezervare și acțiunea de retrimitere. Gestiunea folosește același avertisment pentru programările în așteptare și afișează „Programare confirmată” după deschiderea unui link valid. Când termenul expiră, pagina de confirmare afișează mesajul de expirare și linkul de revenire la rezervare, conform D-010.

### 6.5. Rolurile personalului

- **Admin (Ioana).** Calendarul Recepției arată ambele specialiste simultan și permite filtrarea după specialistă. Recepția deschide dialogurile de creare, mutare, detalii și Waitlist. În Zi Full afișează politica online și permite gestiunea prin salon.
- **Specialistă Make-up (Ana).** Agenda personală afișează exclusiv programările proprii și detaliile clientelor aferente, fără navigare spre Recepție.

Bara de navigare afișează lângă selector data selectată cu ziua săptămânii și anul, în ora studioului. Butonul dintre săgeți afișează data scurtă, de exemplu „1 dec.”, și revine la ziua curentă cu tooltipul „Revino la astăzi”. În ziua curentă, butonul este dezactivat și afișează data cu prefixul „Astăzi,”, de exemplu „Astăzi, 30 nov.”. Eticheta completă începe atunci cu „Astăzi ·”. Pe mobil, grupul selectorului și etichetei poate trece pe un rând nou.

În modul „Săptămână” din Recepție, agendele specialistelor ocupă toată lățimea și se afișează una sub alta. Pe ecrane înguste, fiecare grilă se derulează orizontal. Programările anulate sunt filtrate din grilă, iar cele care se intersectează în aceeași zi ocupă coloane alăturate. Cardul afișează compact ora de început și serviciul, cu elipsă pentru textul lung. Tooltipul și dialogul afișează intervalul, serviciul complet, clienta și statusul.

Dialogul Waitlist din Recepție afișează cererile active și programările anulate pentru data și specialista din calendar. Coloanele sunt alăturate pe desktop și suprapuse pe mobil, cu cererile primele. Cardul cererii afișează datele de contact, preferința orară și starea. Acțiunea „Confirmă programarea” se activează pentru o ofertă validă. În formularul public, clienta autentificată vede datele de contact din profil.

Vizitele confirmate trec automat în „Finalizată” la ora de sfârșit. În „Detalii programare”, personalul poate corecta o neprezentare până la sfârșitul aceleiași zile în ora studioului. Recepția afișează reprogramarea și anularea pentru vizitele confirmate încă neîncheiate.

Loginul de personal cere e-mail și parolă. Destinația vine din sesiunea verificată de Server. Agenda zilnică se afișează ca listă cronologică, pe o singură coloană la 390 px, iar săptămâna începe luni. În Agenda mea, „Descarcă .ics” se activează dacă perioada afișată conține o programare proprie încă neîncheiată, confirmată sau în termenul de confirmare. Agenda etichetează programările în termen cu „Programată · în așteptarea confirmării”. Recepția exportă programările confirmate pentru perioada și specialistele afișate. Stările sunt etichetate în Light și Dark Mode. Cardul din `/cont` deschide implicit „Acces client”, cu autentificare și creare cont, înainte de panoul Contul Meu & Fidelizare. Tab-ul „Acces personal” afișează formularul de autentificare disponibil și pe ruta directă `/staff/login`.

Calendarul Recepției și Agenda mea oferă „Abonare iCal” lângă descărcarea `.ics`. Dialogul afișează URL-ul privat al agendei sesiunii, permite copierea și regenerarea după confirmare. Feedbackul „URL copiat” apare numai după scrierea reușită în clipboard; URL-ul rămâne selectabil pentru copiere manuală.

### 6.6. Rapoarte Admin

„Rapoarte” este disponibil din Recepție și Servicii. Pagina și datele pentru export cer sesiunea Admin. Prototipul comparativ folosește date fictive.

Cardurile KPI, defalcările și exporturile folosesc perioada și specialista selectate. Săptămâna începe luni. Ultimele 3 luni cuprind luna curentă și cele două luni calendaristice anterioare. Intervalele din aplicație folosesc data curentă în Europe/Bucharest.

- Încasările nete și ponderea pe categorii, servicii și specialiste folosesc programările finalizate, după reduceri. Fidelizarea arată numărul și valoarea reducerilor aplicate acestor programări.
- Prezentare = finalizate / (finalizate + neprezentări). Anulare = anulate / (finalizate + neprezentări + anulate). Expirarea confirmării prin e-mail este exclusă. Un numitor zero se afișează ca „—”.
- Cardurile și tabelele trec pe o singură coloană pe mobil. Exportul CSV include KPI și defalcările, iar salvarea ca PDF folosește dialogul de tipărire cu aspect dedicat raportului.

### 6.7. Gestiunea Serviciilor

Ioana filtrează catalogul după categorie și poate crea, edita, activa sau dezactiva un serviciu. Lista indică starea și afișează etapele ocupate și libere pentru serviciile Split service. Editorul arată suma minutelor și păstrează datele completate când Serverul refuză salvarea. Catalogul public afișează serviciile active.
