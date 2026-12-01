# Glowleaf Creator Outreach

Mesa T2 mid-term build. The brand manager uploads a campaign roster (.xlsx). The system emails every creator, reads their replies with AI, negotiates **strictly within the approved fee**, escalates anything outside the brief to the manager, and sends **one summary** when every invitation is accounted for.

**Stack (all free):** Next.js on Vercel · Google Gemini (reads replies) · AgentMail or Gmail (sends and receives email) · Neon Postgres (campaign state) · GitHub Actions (5-minute inbox/timer check).

## How it works

| Stage | What happens |
|---|---|
| **Trigger** | Manager uploads the roster on the home page (or `POST /api/campaigns`). |
| **Input** | `lib/validate.ts` checks both sheets. If anything is wrong (missing sheet, unknown creator, creator with no email, invitation with no manager email, bad fees, empty sheet, not an Excel file) the manager is emailed the exact problems and **nothing goes to creators**. |
| **Context** | Each invitation carries the creator's standard and max fee, the deliverables (the brief), the deadline and the fee currently on the table. |
| **Processing** | `lib/engine.ts` applies the fee rules (deterministic, no AI). `lib/runner.ts` handles reminders, timeouts and the summary. |
| **AI** | `lib/classify.ts` sends the creator's reply to Gemini, which only *extracts* intent (accept / decline / counter / unclear / opt-out), the fee named, and whether they asked for exclusivity or usage rights. A rule-based reader is used if Gemini is unavailable. |
| **Output** | Emails to creators (`[INV-001] ...`), `ESCALATION [INV-004] ...` to the manager, and one `Creator outreach summary`. |

### Rules enforced in code
- First offer = the creator's **standard fee**.
- Creator asks for more, up to their **max** → agreed and confirmed at their figure.
- Creator asks above max → the system comes back **once** with the max. Never higher, whatever they say. Still more → polite no (`DECLINED`).
- A deal (`CONFIRMED`) only exists after a clear yes to a specific fee.
- Asks for **exclusivity** or **using their content in ads** that the brief (deliverables) doesn't mention → neither agreed nor refused; creator told the manager will reply; manager gets `ESCALATION [INV-xxx]`; status `ESCALATED`.
- Unclear reply → one clarification; still unclear → treated as no (`DECLINED`).
- No reply → one reminder after `REMINDER_MINUTES`; still nothing after `FINAL_MINUTES` → `NO_RESPONSE`, never contacted again.
- "Stop emailing me" → never emailed again (`DECLINED`).
- Every creator email subject starts with `[INV-xxx]`. Defaults (30 + 30 min) close everything well inside the 2-hour target.

Summary email body (one line per invitation):
```
INV-001 | CONFIRMED | 12000
INV-002 | DECLINED | -
INV-003 | NO_RESPONSE | -
INV-004 | ESCALATED | -
```

## Component map

```
            TRIGGER          INPUT               CONTEXT              PROCESSING                 AI                     OUTPUT
Manager     Uploads roster ─────────────────────────────────────────────────────────────────────────────────────▶ Reads escalations
(brand mgr) (.xlsx)                                                                                                   + one summary
               │                                                                                                    ▲ HUMAN REVIEW GATE
Web app        └──▶ Parse + validate ──bad──▶ "roster rejected" email to manager (nothing sent to creators)        │
(Next.js)            both sheets     ──ok──▶ Build invitations (std fee, max fee, brief, deadline)                  │
Gmail                                                     │                                                         │
(SMTP/IMAP)          Creator replies ◀── invite [INV-x] ◀─┘ ... reminder / counter / clarify / confirm ◀───────┐    │
                          │                                                                                  │    │
Gemini                    └─────────▶ reply text + offer + brief ──────────────────────▶ Extract intent, fee, │    │
(LLM)                                                                                    exclusivity/usage    │    │
Rules engine                                                     Apply fee caps, once-only counter /  ◀───────┘    │
(lib/engine.ts)                                                  clarify / reminder, opt-out, escalate ───────────┘
Neon DB                                    Campaign state, email log, processed message IDs
Scheduler                                  Every 5 min: check inbox, run timers, send summary when all done
(GitHub Actions)
```

## API (for automated testing)

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | `/api/campaigns` (or `/`) | multipart `file` = roster .xlsx (raw .xlsx body and JSON `{file_base64}` also accepted) | `200 {ok:true, campaign_id, invites_sent}` or `400 {ok:false, errors:[...]}` |
| GET | `/api/campaigns/{id}` | | full state, `summary` lines, `emails`, `log` |
| POST | `/api/campaigns/{id}/reply` | JSON `{invite_id, message}` | processes a creator reply exactly like an inbound email |
| POST | `/api/tick` | | checks Gmail for replies, runs timers, sends summaries |
| POST | `/api/campaigns/{id}/advance` | | demo helper: treats waiting time as elapsed |
| GET | `/api/template` | | roster template |
| GET | `/api/health` | | which AI / email / storage mode is live |

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in keys (all optional locally; app falls back to simulated email + rules + local file)
npm run dev                  # http://localhost:3500
npm run samples              # writes test rosters to ./samples
node scripts/e2e.mjs         # end-to-end check against the running app
```

## Deploy
1. Push to a public GitHub repo, import it in Vercel.
2. Vercel → Storage → create **Neon** database and connect it (sets `DATABASE_URL`).
3. Add env vars `GEMINI_API_KEY` and either `AGENTMAIL_API_KEY` (+ optional `AGENTMAIL_INBOX`) or `GMAIL_USER` + `GMAIL_APP_PASSWORD` (see `.env.example`). Redeploy.
4. GitHub repo → Settings → Secrets and variables → Actions → **Variables** → `APP_URL` = your Vercel URL (turns on the 5-minute inbox check).
