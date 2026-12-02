# Local development

```powershell
npm run db:up        # start Postgres in Docker (port 5433)
npm run db:migrate   # apply migrations
npm run dev          # http://localhost:3000
```

After changing `src/db/schema`, run `npm run db:generate` and then `npm run db:migrate`.

## AI

All AI goes through `generateStructured` in `src/lib/ai/client.ts`: playbook drafting, campaign edits, lead research and message writing. Pick the provider in `.env.local` and restart:

```
AI_PROVIDER=ollama          # free, runs on this machine
OLLAMA_MODEL=gemma4:12b     # best quality we've tested locally; qwen2.5:7b is smaller and faster but repeats itself and leaks notes into messages
# AI_PROVIDER=anthropic     # Claude Opus 5.5, paid
# ANTHROPIC_API_KEY=sk-ant-...
```

For Ollama, install it, then run `ollama pull gemma4:12b`. Thinking is turned off in requests, so thinking models answer directly. Writing one lead's full sequence (about 6 messages) takes 1 to 3 minutes locally.

With `AI_PROVIDER=off` everything else works; the AI buttons explain what's missing. Playbook runs are logged in `playbook_run`; each message draft stores the model that wrote it.

## Email sending (local)

`npm run db:up` also starts **Mailpit**, a local test mailbox. It accepts every email on `localhost:1025` and shows them at http://localhost:8025, so nothing reaches a real inbox. In the app, go to Settings, then Mailboxes, and choose **Add the local test mailbox**.

To watch a whole sequence in a few minutes, set a short sequence day in `.env.local` and restart:

```
SEQUENCE_DAY_SECONDS=20   # test mode; remove it for real use (default is one day)
```

`npm run db:up` also starts **GreenMail** (`ripe-imap`), a local mail server with IMAP, for testing replies: SMTP on `localhost:3025`, IMAP on `localhost:3143`, any login works. Connect a mailbox with SMTP `localhost:3025` (secure off, no login) and IMAP `localhost:3143` (secure off, username = the from address, any password). Mail sent to a lead lands in that lead's GreenMail mailbox; send a reply back to the from address to see it in the Inbox.

The sequence clock runs every 30 seconds while `npm run dev` runs (`src/instrumentation.ts`). Set `SEQUENCE_CLOCK=off` to stop it. In production, set `CRON_SECRET` and call `GET /api/internal/tick` with `Authorization: Bearer <CRON_SECRET>` every minute.

Before sending real email, connect a real mailbox: for Google Workspace, `smtp.gmail.com`, port 465, secure on, and an app password. Keep the daily limit at 20 to 30 for a new mailbox.

## Tests

- `npm test`: unit tests, no server needed.
- `npm run test:smoke`: needs `npm run dev` running; signs in with the test accounts below.

## Local test accounts

These exist only in the local Docker database and are used for testing.

| Who | Email | Password | Role |
|---|---|---|---|
| Agency owner | owner@example.test | local-test-owner-1 | Owner of "Test Agency" |
| Caller | caller@example.test | local-test-caller-1 | Caller, joined by invite |
