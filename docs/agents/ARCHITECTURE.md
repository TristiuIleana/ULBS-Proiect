# Architecture — ULBS-Proiect

<!-- graffino-agentic:begin v1 -->
> How this repo is built, generated from the code at backfill and kept current by
> whoever changes the structure. The code wins: when this page is wrong, fix it.
<!-- graffino-agentic:end -->

## Overview
ULBS-Proiect is a university project developed for ULBS.
All server-side services and backends run inside Docker containers.

```text
[ Client / Browser ] ---> [ Dockerized Server Services ] ---> [ Database / Storage ]
```

## Parts
| Part | Path | Responsibility | Talks to |
|---|---|---|---|
| Server | `server/` | Backend services and APIs | Database, Client |
| Web portal | `frontend/` | React public and staff screens, with a Vite development proxy that verifies staff document access | Server |

## Data flow
1. The browser opens the booking page on host port 17173. Vite listens on container port 5173 and forwards `/api` to the Server.
2. The Server reads availability from working shifts, unexpired pending or confirmed busy appointment stages and Waitlist offers. It persists new bookings as pending in PostgreSQL, publishes an availability change through SSE after commit, and sends an email confirmation link through Mailpit. The link opens the public portal, which sends the token to the Server to confirm the booking and its stages in a transaction before the one-hour deadline. The Server releases expired stage constraints before reusing the slot and uses NestJS Schedule to cancel expired bookings and refresh the calendar.
3. The Server verifies the account e-mail before linking guest bookings and Waitlist entries. Authenticated actions use a server-side session. Guest management and Waitlist offers use separate tokens.
   Client password recovery uses a one-time SHA-256 token hash with a 30-minute expiry; reset links are sent through Mailpit and successful resets clear existing client sessions.
4. Cancellation and rescheduling update appointment stages and reserve a priority offer in the same transaction. NestJS Schedule rotates expired offers under the specialist lock and publishes availability changes after commit. Reception converts an active offer and saves the confirmed appointment in the same transaction that marks the offer claimed. PostgreSQL records a dispatch claim before SMTP so overlapping instances cannot send a duplicate.
5. Staff access uses a dedicated PostgreSQL session and verifies the fixed identity and its scope on each request. The reception controller applies the Admin guard, while the employee controller derives the specialist from the session. The calendar export uses the same date bounds and specialist scope as the calendar. A separate per-staff bearer token serves an iCalendar feed with future confirmed and recently auto-completed visits; only the authenticated staff session can read or rotate its subscription URL. The Waitlist dialog reads active requests and cancelled appointments for the selected day and specialist in a single repeatable-read transaction.
6. The Services and Reports APIs use the same Admin guard. Catalog changes that affect scheduling use the specialist lock shared with reservations. Reports aggregate persisted appointment amounts and outcomes for a civil date range in Europe/Bucharest. The browser uses the same filtered data for the report, CSV and printable PDF.
7. A periodic job and staff calendar and report reads use the same synchronization to complete ended confirmed appointments. Each transition updates the appointment, stages and loyalty under the specialist lock. Authorized staff can correct an automatic completion to NO_SHOW on the local end date.
8. Admin reads the weekly specialist rota and manages date-range exceptions from `/staff/program-personal`. Reception creates and removes UTC-backed manual time blocks. Both operations share the specialist lock with booking transactions; availability treats a manual block as occupied across every service stage. Public cancellation and rescheduling use `BOOKING_CHANGE_NOTICE_HOURS` (default 24), while Zi Full remains an independent block.

## State and storage
| What | Where | Owner | Notes |
|---|---|---|---|
| Application Data | Database container / volumes | Server | Persisted via Docker volumes |

## Configuration
| Name | Where set | Used by | Notes |
|---|---|---|---|
| Environment variables | `.env` / `docker-compose.yml` | Server containers | Sensitive secrets never committed |
| `BOOKING_CHANGE_NOTICE_HOURS` | `.env` / `docker-compose.yml` | Appointment management | Integer from 0 to 720; default 24, invalid input falls back to 24 |

## Build, deploy, runtime
Runs via Docker and Docker Compose. Refer to AGENTS.md section 2.

## Boundaries
Container boundary isolates server services from host operating system (D-001).
