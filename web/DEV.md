# Local development

```powershell
npm run db:up        # start Postgres in Docker (port 5433)
npm run db:migrate   # apply migrations
npm run dev          # http://localhost:3000
```

After changing `src/db/schema`, run `npm run db:generate` and then `npm run db:migrate`.

## AI drafting

The playbook's AI drafting uses Claude Opus 5.5 (`src/lib/playbook/draft.ts`). Add a key to `.env.local` and restart:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Without a key everything else works; the AI buttons explain what's missing. Each draft run is logged in the `playbook_run` table with its token counts.

## Local test accounts

These exist only in the local Docker database and are used for testing.

| Who | Email | Password | Role |
|---|---|---|---|
| Agency owner | owner@example.test | local-test-owner-1 | Owner of "Test Agency" |
| Caller | caller@example.test | local-test-caller-1 | Caller, joined by invite |
