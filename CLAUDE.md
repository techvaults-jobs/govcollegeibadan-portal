@AGENTS.md

# GCI Portal — working rules

- **Money is integer kobo** in fields ending `Kobo`. Convert with `toKobo()` on input and `naira()` on output (`src/lib/utils.ts`). Never use floats for money.
- **Permissions**: every capability lives in `src/lib/roles.ts`. Pages call `requireCapability()`, server actions call `assertCapability()` (`src/lib/session.ts`). The menu (`components/layout/nav.ts`) only decides what is shown. Family data goes through `familyStudentIds()` / `canSeeStudent()`.
- **Server actions** live in `src/app/actions/*` and return `ActionState` via `runAction()` (`src/lib/actions.ts`). Throw `UserError`/`ActionError` for messages meant for the user. Every exported function in a `"use server"` file is a public endpoint: shared helpers go in `src/lib` behind `import "server-only"`.
- **Payments** settle only through `settlePaystackPayment()` (Paystack verify) or `recordOfflinePayment()`; both apply effects inside one transaction. Don't credit invoices, orders or wallets anywhere else.
- **Audit**: write `writeAudit()` for every change to money, results, access or settings.
- **Dates** display in Africa/Lagos via `formatDate`/`formatDateTime`.
- **Schema changes** must be additive; the deploy's schema guard refuses drops. Run `npm run schema:check`.
- Before pushing: `npm run verify && npm run check:all`. Scripts that import `src/lib` run with `tsx --conditions=react-server`.
- Brand: maroon `#680009` (primary/buttons), navy `#002F67` (headings, sidebar), gold `#BF9543` (accents), Roboto Condensed headings. Use the Tailwind tokens `maroon`, `navy`, `gold`, not raw hex.
- Pickers: a list of more than six choices is a `Combobox` (`components/ui/combobox.tsx`, type to filter); records too many to load (students, books) use `RemotePicker`/`StudentPicker` against a lookup route. `UrlSelect` turns into a searchable combobox by itself from seven options. Short fixed enums (gender, status) stay native `Select`.
- Dialogs: never `window.confirm`/`alert`. Ask with `ActionForm`'s `confirm` (a branded dialog; destructive wording turns it red); short forms that need their own window use `ActionDialog`; anything else uses `components/ui/dialog.tsx` (bottom sheet on phones, footer for buttons).
- Accessibility (WCAG 2.1 AA, checked with axe): card titles are `h2` under the page's `h1`; text on navy is at least `text-white/70`; colour fills behind text use `readableOn()`; a column of buttons keeps an empty `<TH />` (it gets a screen-reader name); links inside sentences are underlined.
