# Deploying to Railway

The repo is ready for Railway. `.railway/railway.ts` (Railway Infrastructure as Code) sets the build (the release gate), the start command and the health check; `nixpacks.toml` pins Node 22. After changing it, run `railway config plan` then `railway config apply`. Variables are not managed by that file; set them in Railway.

## 1. Create the project

Already done for the `gci-portal` project (service `web` + `Postgres`). For a fresh project:

```bash
railway init --name gci-portal
railway add --database postgres
railway add --service web --repo techvaults-jobs/govcollegeibadan-portal --branch main
railway config apply --yes
```

## 2. Variables (on the web service)

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `NEXTAUTH_SECRET` | output of `openssl rand -base64 32` (the app refuses to start without a strong one) |
| `NEXTAUTH_URL` | the public URL, e.g. `https://portal.governmentcollegeibadan.com` |
| `APP_URL` | same as `NEXTAUTH_URL` |
| `PAYSTACK_SECRET_KEY` | `sk_live_…` (or `sk_test_…` while testing) |
| `PAYSTACK_PUBLIC_KEY` | `pk_live_…` |
| `SEED_ADMIN_EMAIL` | the first administrator's email |
| `SEED_ADMIN_PASSWORD` | a temporary password (10+ characters); it must be changed at first sign-in |

Demo data (for a showcase or training copy only): set `SEED_DEMO_DATA=true` and `SEED_DEMO_PASSWORD` (10+ characters) and redeploy. It loads once, only into a database with no students, and every demo login (`admin@gci.demo`, `principal@gci.demo`, … `parent@gci.demo`, students by admission number) uses that password. Remove both variables before the school goes live, and start the live portal from a fresh database.

## 3. What happens on each deploy

- **Build** (`npm run deploy:build`): validates the Prisma schema, typechecks, lints, builds. Any failure stops the deploy; the running version stays live.
- **Start** (`npm run deploy:start`):
  1. `scripts/schema-guard.ts apply` adds new tables and columns, and **refuses** anything that would drop data. A planned destructive change needs `ALLOW_DESTRUCTIVE_SCHEMA=<fingerprint it prints>` for that one deploy, after a backup.
  2. The seed creates the first super admin (only if none exists), the five houses, class arms, subjects, a session with terms and the boarder's list — only what is missing, never overwriting.
  3. `next start` on Railway's `$PORT`.
- **Health check**: `/api/health` must answer 200 (it queries the database) within 300s or Railway keeps the old version.

## 4. Paystack

In the Paystack dashboard → Settings → API Keys & Webhooks:

- **Webhook URL**: `https://<your-domain>/api/paystack/webhook`
- **Callback URL**: `https://<your-domain>/payments/callback` (the app also sends it with every checkout)

The Settings page in the portal shows both URLs and whether Paystack is connected.

## 5. Custom domain

Railway → service → Settings → Networking → **Custom Domain** (e.g. `portal.governmentcollegeibadan.com`), then add the CNAME it shows at the school's DNS host. Update `NEXTAUTH_URL` and `APP_URL` to match.

## 6. First day

1. Sign in with `SEED_ADMIN_EMAIL`, choose a new password.
2. **Staff & Logins**: create the principal, bursar, teachers, house masters, store keeper and buttery operator.
3. **Sessions & Terms**: set term dates and make the right term current.
4. **Classes**: set form teachers and subject teachers.
5. **Students**: admit students (this creates the student and parent logins), or ask Techvaults for a bulk import from the school's spreadsheet.
6. **Fees & Levies**: add the term's fees, then **Bill students**.
7. **Settings**: bank details for transfers; whether to pass Paystack's fee to parents.

## Backups

Enable Railway's Postgres backups. Before any planned destructive schema change, take a manual backup (`pg_dump "$DATABASE_URL" > backup.sql`).
