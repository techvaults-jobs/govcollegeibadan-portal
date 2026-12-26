# GCI Portal — Government College Ibadan

The school portal for [Government College Ibadan](https://governmentcollegeibadan.com/): fees and levies, results, boarding, the school store and cashless buttery cards, for parents, students and every member of staff. Built by Techvaults.

Styled after the school's own website: maroon `#680009`, navy `#002F67` and gold `#BF9543` from the crest, Roboto Condensed headings and Roboto text.

## What it does

| Area | For parents & students | For staff |
| --- | --- | --- |
| **Fees & levies** | See each term's bill, pay all or part online (card, transfer, USSD through Paystack), print receipts | Set fees per term (all students, boarders only, day only, by class), bill the whole school in one click, record bank transfers, cash and POS, discounts, scholarships, waivers and extra charges per invoice, reverse a payment keyed by mistake (kept on record, marked reversed), follow up balances, collections report (by day, channel, purpose and class) |
| **Messages** | Notices from the school, class teacher or bursary arrive under the bell | Send to all families, boarders, day students, a year group, a house, a class, families owing or past the due date, or all staff; `{child}`, `{balance}` and `{due}` fill in per child; ready-made fee reminders; form teachers message only their own classes |
| **Due dates & payment plans** | "Due by" and "Overdue" on every bill | A fees due date per term; the bursar can give one family its own date (a payment plan, kept with a note); overdue filter on invoices, overdue total on the collections report, due date in the debtors spreadsheet |
| **Exeats** | Request permission for a boarder to leave (dates, reason, who collects); told when it is approved or declined, when the child leaves and when they are back | House masters approve or decline (with a reason), check boarders out at the gate and back in; late returns flagged; staff can raise an exeat for a phone request |
| **Staff leave** | | Every member of staff asks for leave (annual, sick, casual, maternity, paternity, study) with working days counted; the principal approves or declines with a reason; who is away today with the lessons to cover from the timetable; leave coming up; days taken this year |
| **Admissions** | Apply online at `/apply` (no account needed), get an application number, and check progress with it and the parent's phone at `/apply/status` | Applications list by stage; invite to the entrance exam (date, venue), record scores, offer admission, waiting list or decline with a message the family sees; printable admission letter; enrol in one step, creating the student and parent logins |
| **Transcripts & alumni** | A full transcript of each child's published results, session by session, ready to print | Transcript for any student (every subject every term, term averages and positions, cumulative averages, promotion); alumni register of graduates by set with family contacts, transcripts and a spreadsheet download; the date and class a student left are recorded |
| **Library** | Library books each child has borrowed and when they are due back; a reminder when one is overdue | Librarian role: catalogue (title, author, ISBN, category, shelf, copies, copies on the shelf); lend to a student (up to 3 at a time, 14 days by default) and take returns; overdue list with days late and one-tap reminders to families |
| **Gate** | | Gate Security role: visitors' book (sign in with purpose, who they are seeing, student visited, badge and vehicle; sign out; who is on site; long stays flagged; log by day); checks approved exeats out and back in without being able to approve them |
| **Sick bay** | A notice when a child visits the sick bay (marked urgent for hospital or sent home) and when they are discharged | The nurse (or house master at night) records each visit: complaint, temperature, treatment, outcome; who is resting or at hospital now; discharge; common complaints over 14 days; blood group, allergies and conditions on every student's health card |
| **School overview** | | For the principal: enrolment by year (boarders and day), fees collected by year, money received each week, results and pass rates by year, the best student in each year, attendance by year, houses, welfare (sick bay, exeats) and staff, on one page |
| **Calendar** | Term dates, exams, holidays, meetings and sports; "Coming up" on the dashboard; one tap adds every date to a phone calendar (.ics) | The principal adds events for everyone, parents, students or staff only; term and fee dates appear automatically |
| **Photos** | Each child's photo on the dashboard | Passport photos for students and staff, taken with the phone camera or chosen from the gallery, cropped and shrunk on the device and kept in the database (no file storage needed); shown on profiles and ID cards; only the family and staff can see a student's photo |
| **Notifications** | The bell tells families about new bills, payments, discounts, reversals, published report cards, store orders ready, and a frozen buttery card | |
| **Results** | View and print published report cards; the third-term card shows each subject's three terms, the cumulative average, annual position and promotion decision | Teachers enter CA and exam scores for their own subjects; form teachers compile positions, averages and remarks; the principal publishes; class broadsheet on screen and as a spreadsheet; at the end of the session the principal confirms each promotion (suggested: 50%+ promoted, 40–49% on trial, below 40% repeat) and promoting a class leaves repeaters behind |
| **Hostel** | The boarder's resumption list opens once the hostel fee is paid; see which items were checked in | House masters allocate rooms and beds and tick items at resumption; boarders with unpaid hostel fees are sent to the bursary first |
| **School store** | Order uniforms, sportswear, books and stationery (filtered by class), pay online, track to collection | Manage products, prices and stock; pack orders, mark them ready and handed over; take cash or POS payments |
| **Buttery card** | Request a card, top up online, set a daily limit, freeze a lost card, change the PIN, see every purchase | Till for the buttery (card number + student PIN), cards with balances, cash top-ups, corrections, buttery stock |
| **Homework** | Each child's homework with due dates; students tick it off when done (parents see what is outstanding); a notification when new homework is set | Teachers set homework for the classes and subjects they teach (title, instructions, due date, optional link) and see how many students have done each one |
| **Conduct** | Merits and incidents for each child, with a notification for each (unless the teacher chose not to send one) | Teachers and house masters record merits (1–5 points) and incidents (with a sanction); house points table for the term; students with two or more incidents listed to support; conduct on the student profile and the report card |
| **Attendance** | Days present and absent this term on the dashboard; a notification when a child is marked absent | Form teachers take the daily register on their phone; report cards count days present from it; attendance summary (registers taken today, each class's term attendance, students below 90% to follow up, recent days); attendance card on every student profile |
| **Timetable** | Each child's weekly timetable with teachers (phones get one folding card per day) | The principal sets the bell schedule and builds each class's week; a teacher can never be double-booked; teachers see "My timetable" and today's lessons on the dashboard |
| **Administration** | Announcements | Students (one by one or bulk CSV import with login sheet), printable ID cards (standard card size, ten to an A4 sheet), parents, staff logins and roles, classes and subject teachers, promotion and graduation, sessions and terms, CSV exports (payments, invoices, debtors, students), audit trail, settings, first-run setup checklist |

### Works on any device

Mobile-first: on phones, every list becomes stacked cards, a bottom tab bar holds each role's four main screens, and the full menu slides in. It installs as an app (PWA) on Android and iPhone, opens from the home screen, and shows an offline page or the last-viewed page when the connection drops. Pages are never cached for anyone else, and the offline copies are cleared at sign-out.

### Roles

`SUPER_ADMIN`, `PRINCIPAL`, `BURSAR`, `TEACHER`, `HOUSE_MASTER`, `NURSE`, `SECURITY`, `LIBRARIAN`, `STORE_KEEPER`, `BUTTERY_OPERATOR`, `PARENT`, `STUDENT`. What each role may do is defined once in `src/lib/roles.ts` and checked on every page and every server action, not just in the menu.

## Stack

Next.js 16 (App Router, server actions) · React 19 · Prisma 6 on PostgreSQL · NextAuth (credentials, JWT sessions) · Tailwind CSS 3 · Paystack · deployed on Railway.

## Getting started

```bash
cp .env.example .env          # fill DATABASE_URL and NEXTAUTH_SECRET (openssl rand -base64 32)
npm install
npx prisma db push
npm run db:seed-demo          # houses, classes, subjects, terms + demo people and data
npm run dev
```

Demo logins (password `Demo-GCI-2026` locally; in production the demo loads only when `SEED_DEMO_PASSWORD` is set, and every demo login uses that password instead):

| Role | Login |
| --- | --- |
| Super admin (demo) | `admin@gci.demo` |
| Principal | `principal@gci.demo` |
| Bursar | `bursar@gci.demo` |
| Teacher (form teacher, subject teacher) | `teacher@gci.demo` |
| House master | `housemaster@gci.demo` |
| Store keeper | `store@gci.demo` |
| Buttery operator | `buttery@gci.demo` (card `6201 0000 0001`, PIN `2580`) |
| School nurse | `nurse@gci.demo` |
| Gate security | `security@gci.demo` |
| Librarian | `librarian@gci.demo` |
| Parent | `parent@gci.demo` |
| Student | `gci/2026/0001` |
| Super admin | `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env` (must change password at first sign-in) |

For online payments locally, put Paystack **test** keys in `.env`. Without keys, the portal still works: parents are told to pay by transfer and the bursar records it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run verify` | Types and lint |
| `npm run check:all` | Money and rules checks against the database: payments credited once under a simultaneous callback and webhook, underpayments refused, webhook signatures, concurrent buttery charges, PIN lockout, daily limits, the hostel gate, grading and ties |
| `npm run check:access` | Against a running portal with demo data (`BASE_URL=…`): every role reaches exactly the menu pages it is given and is turned away from all others |
| `npm run schema:check` | Compares `prisma/schema.prisma` with the database and flags anything destructive |
| `npm run release:check` | verify + schema check + production build |
| `npm run db:seed` / `db:seed-demo` | Base records only / with demo data |
| `npm run hooks:install` | Types and lint run before every `git push` |

## How money is kept right

- Every amount is whole **kobo** in an integer (`…Kobo` fields). No floats.
- A Paystack payment is written `PENDING` before the parent leaves, and becomes `SUCCESS` only after the server asks Paystack's verify API. The callback page and the signed webhook both settle it; a conditional update means it is applied exactly once.
- Underpayments (or a payment missing the passed-on Paystack fee) are refused and logged.
- A discount is a negative line against the item it reduces, and can never take an invoice below what has already been paid, even when two people apply one at once.
- A reversal marks the payment `REVERSED` and undoes its effect in the same transaction: off the invoice, the order reopened and restocked, or the top-up taken off the card (refused if already spent).
- Buttery charges take the balance with `balance >= total` inside a transaction, so two tills can never overspend a card. Five wrong PINs freeze it.
- Every payment, change to fees, results or access, sign-in and refused attempt is written to the audit trail.

## Deploying

See [docs/DEPLOY-RAILWAY.md](docs/DEPLOY-RAILWAY.md). To switch from the demo to the school's live portal, follow [docs/GO-LIVE.md](docs/GO-LIVE.md); **Settings → Go-live readiness** checks the running portal against it.
