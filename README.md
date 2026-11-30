# Gari Tech HQ

Internal operating system for Gari Tech: sales CRM, call tracking, follow-ups, team onboarding, tasks and approvals,
with a founder dashboard. Mobile-friendly PWA. Not a public product.

**Stack:** React 19 · TypeScript (strict) · Vite · React Router · Tailwind CSS v4 · TanStack Query · Supabase
(Postgres, Auth, Storage, RLS) · Vercel.

## Quick start (local UI against a Supabase project)

```bash
npm install
cp .env.example .env.local   # fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

**Not a developer? Start with [`docs/START_HERE.md`](docs/START_HERE.md).** Full backend setup (founder bootstrap, auth settings, Vercel): [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Checks

```bash
npm run check          # typecheck + lint + unit tests + production build
npm run db:local       # throwaway local Postgres 16 with all migrations
npm run test:db        # RLS & workflow tests as founder / manager / sales intern / content intern
```

## Docs

| File | Contents |
| --- | --- |
| [docs/START_HERE.md](docs/START_HERE.md) | Beginner step-by-step: update DB, import leads, onboard team |
| [docs/PRD.md](docs/PRD.md) | Product requirements (source of truth) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design and code layout |
| [docs/DATABASE.md](docs/DATABASE.md) | Schema, RPCs, metric definitions |
| [docs/SECURITY.md](docs/SECURITY.md) | Permission model, RLS, threat notes |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Supabase + Vercel setup, backups |
| [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) | What's built, what's next |
| [CHANGELOG.md](CHANGELOG.md) | Release notes |
