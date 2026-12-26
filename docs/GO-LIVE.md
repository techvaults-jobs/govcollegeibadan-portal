# Going live

The demo copy at `govcollegeibnportal.up.railway.app` is full of made-up students, parents and payments. The school goes live on a **fresh database**, not by deleting demo records one by one (demo and real records would otherwise be mixed in reports, positions and totals).

**Settings → Go-live readiness** (system administrator only) checks most of this list against the running portal and says what is left.

## 1. Decide

- [ ] The web address, e.g. `portal.governmentcollegeibadan.com`
- [ ] Who the first system administrators are (at least two, e.g. the ICT officer and Techvaults)
- [ ] Paystack account for the school (live keys) — or start with bank transfer only
- [ ] The school's bank account for transfers
- [ ] SMS/email provider (optional at launch; notices reach families inside the portal without it)

## 2. Fresh database on Railway

Do this in a quiet hour; the portal is unavailable for a few minutes.

1. Railway → project `gci-portal` → **New → Database → PostgreSQL**. Name it `Postgres-Live`.
2. Turn on backups for `Postgres-Live` (Railway → `Postgres-Live` → Backups).
3. On the `web` service → Variables:
   - `DATABASE_URL` = `${{Postgres-Live.DATABASE_URL}}`
   - **Delete** `SEED_DEMO_DATA` and `SEED_DEMO_PASSWORD`
   - `SEED_ADMIN_EMAIL` = the first administrator's email
   - `SEED_ADMIN_PASSWORD` = a temporary password (10+ characters; they must change it at first sign-in)
4. Redeploy `web`. On start the portal builds every table, adds the houses, class arms, subjects, a session with terms, the bell schedule and the boarder's list, and creates the first administrator. The deploy log says `Super admin created`.
5. Keep the old `Postgres` (the demo) for a week in case anything is needed from it, then delete it.

## 3. Address

1. Railway → `web` → Settings → Networking → **Custom Domain** → `portal.governmentcollegeibadan.com`.
2. At the school's DNS host, add the CNAME record Railway shows. Wait for the certificate (usually minutes).
3. On `web` → Variables, set `NEXTAUTH_URL` **and** `APP_URL` to `https://portal.governmentcollegeibadan.com`. Both must match the address exactly, or sign-in breaks.

## 4. Payments (when ready)

1. On `web` → Variables: `PAYSTACK_SECRET_KEY=sk_live_…`, `PAYSTACK_PUBLIC_KEY=pk_live_…`
2. Paystack dashboard → Settings → API Keys & Webhooks:
   - Webhook URL: `https://portal.governmentcollegeibadan.com/api/paystack/webhook`
   - Callback URL: `https://portal.governmentcollegeibadan.com/payments/callback`
3. Make one small real payment (e.g. a ₦100 buttery top-up) and check it appears under Payments.

## 5. First day in the portal

Signed in as the administrator (choose a new password when asked):

1. **Staff & Logins** — the principal, bursar, house masters, nurse, security, librarian, store keeper, buttery operator and teachers. Each gets a temporary password to change at first sign-in. Add a **second system administrator**.
2. **Sessions & Terms** — correct the term dates, the fees due date, and which term is current.
3. **Classes** — form teachers and each subject's teacher.
4. **Students → Import CSV** — the school's register (template on the import page). Check first, then import; download the logins sheet it produces and give each family theirs.
5. **Fees & Levies** — the term's fees, then **Bill students**.
6. **Settings** — bank details, Paystack fee pass-through, assessment split.
7. **Timetable** — adjust the bell schedule, then build each class's week.
8. **Calendar** — the term's events.

Go-live readiness should then show nothing red.

## 6. After launch

- Watch Railway's deploy logs and the portal's **Audit Trail** for the first week.
- Run `npm run check:all` and (against a staging copy with demo data) `npm run check:access` before every release.
- Never set `SEED_DEMO_DATA` on the live service.
