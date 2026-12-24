## 3.36.0 - "Sage & Ink" visual redesign of the operations portal

* **New design layer (`public/redesign.css`, loaded last in the ops app):** deep emerald sidebar with brass accents, warm alabaster canvas, white editorial cards, Bricolage Grotesque display headings over Hanken Grotesk body text and Geist Mono figures. Presentation only — no data, routes, permissions or ledger logic are changed.
* **Accounts list:** tab + search toolbar in one card, emerald headline stat, avatars, cleaner balance column, hover arrow affordance and a dedicated "no accounts match your search" empty state.
* **Account page & ledger:** hero balance card with clear payable/advance/outstanding wording, one-band balance strip (Opening / Debits / Credits / Closing), restructured filter + action panel (filters on top, transaction count and Clear / Print / Statement PDF / Excel / Export CSV below), readable type pills and sticky table header/footer. Supplier balances now read "Advance to …" / "Payable to …" with the matching closing-balance caption instead of a negative payable figure.
* **Payments:** staff summary tiles (Received / Paid out / Awaiting approval), single-row filter bar, compact table with non-wrapping references and status badges, pending rows highlighted with Approve / Reject inline.
* **Bookings list & booking detail:** status badges no longer wrap, travel dates break cleanly, voucher buttons are styled as a secondary brass action, the two-column booking detail no longer clips the right-hand financial column, and the booking ledger is a compact list inside the narrow column. Travellers table keeps passport numbers and types on one line.
* **Dashboard, reports, quotations & queries:** consistent cards, buttons, tabs, inputs, tables, modals, toasts and empty states; dashboard columns align to the top; five-tile report figures scale to stay inside their cards on desktop and mobile.
* **Mobile (≤640px):** two-column wallet tiles, single-column ledger filters, full-width action buttons, scrollable data tables with no page-level horizontal overflow, and the off-canvas sidebar and top-bar controls preserved.
* **Cache-busters:** `v-acc.js`, `v-book.js`, `v-book2.js` and `v-adm.js` bumped to `?v=3360`; new `/redesign.css?v=3360`.
* **Tests:** existing suite stays green, including the premium UI, mobile load, cloud backup and operations UI-string checks.

## 3.35.0 - Ledger & refunds, statements, customer portal, partner email verification

* **Ledger rebuilt around real finance:** a single ledger engine (`lib/ledger.js`) now drives account balances, the booking financial panel and account statements. Refund-approval aware: pending refunds never reduce what is owed until approved.
* **Booking financial panel:** every booking shows Total / Received / Refunded / Net / Outstanding (or Refund due when cancelled) plus pending payments, powered by `GET /api/ledger/booking/:bid`. Client and server use the same rules.
* **Refunds (unified payments):** record a refund against a booking or an account. Refunds are capped at the net amount received for the booking / the available credit on the account (and, for suppliers, at the net paid for that booking or the unused advance), so the same money can never be refunded twice. Staff with `payments.approve` approve instantly; other refunds wait for approval. Receipts/vouchers are refund-specific (`Refund Receipt` / `Refund Voucher`). Customers can record payments but never refunds.
* **Account statements, date to date:** per-account statement with opening balance, debit/credit rows, closing balance, printable A4 PDF (`/statement/:id?from=&to=`) and real Excel `.xls` export. Agents, customers and suppliers can download their own statement.
* **Ledger summary report:** Reports → Ledger summary lists every agent, customer and supplier with opening, debit, credit and closing for the chosen date range, with PDF/Excel export (`GET /api/reports/ledger-summary`). Individual account ledgers also export to Excel.
* **Customer role (first-class portal login):** create a customer account with an email/password login. Customers see only their own bookings, payments, ledger, quotations, queries and support tickets — no costs, internal notes, price notes, inventory, groups or any other account's data. Nav, home dashboard and support desk recognise the customer role.
* **Agent quotations:** agents can create quotations for their own account with optional commission % (amount calculated automatically); staff see all, agents see only their own, and only the internal team can convert a quotation to a booking. Converted quotations are locked. Agents/customers can no longer see internal price notes.
* **Calculator → Save as quotation:** the price calculator can save its result directly as a draft quotation (with commission for agents).
* **Partner signup with real email verification:** applications now start `Unverified` and only move to `Pending` after the applicant opens the emailed verification link (`/verify-email`). Tokens are random 48-char values stored only as SHA-256 hashes, expire after 48 hours, lock after 10 wrong attempts, and are replaced on resend. Resend works from the public status box (60-second cooldown) and from the admin applications screen. Approval is refused until verified. Real SMTP failures are reported truthfully (application saved, warning shown, error stored) — never a simulated success. Approval/rejection sends a decision email with the reason; rejected applicants can re-apply. Duplicate email/CNIC checks and a clearer login hint ("not verified yet" / "still being reviewed" / "not approved") are included.
* **Support desk:** customers get their own FAQ and can open tickets tied only to their own bookings/party; staff can open tickets on behalf of customers; role labels and internal-note handling tightened.
* **Hotels on the public site:** hotel cards show the real image stored on the hotel record (no stock photography); admin hotel editor shows the existing image field.
* **Visual refresh:** new theme layer (`public/theme.css`) loaded last with focus rings, transitions, slim scrollbars and reduced-motion/print cleanup; cache-busters bumped.
* **Fixes:** supplier booking lookup for payments/refunds now uses the services they supply on the booking; unlinked refunds are capped at available credit; account-level supplier refunds only return an unused advance; `npm ci` lockfile regenerated.
* **Tests:** new `finance-test.js`, `signup-verify-test.js`, `customer-role-test.js`; full suite green.
* Deploying this version takes an automatic `pre-migration` backup in MySQL before any stored state is touched. No existing records are deleted, reset or rewritten.

## 3.34.0 - Reference voucher, unbranded agent vouchers, one-tap booking payments
* **Hotel voucher rebuilt to the reference form:** plain black-and-white boxed tables (header grid, Pilgrims Details, Accommodation Details, Transport / Services, both flight sectors, QR, notes and standard hotel rules). Existing vouchers re-render in the new layout automatically; no data changed.
* **Agent bookings are fully unbranded:** heading is the agent's own name; no logo, phone, website, tagline, company terms/footer, page title, share preview or icon of The Umrah Store. Direct (b2c) customers keep the company heading.
* **Extra blank page fixed:** the sheet is no longer forced to a full A4 height, and the PDF generator fits a near-one-page voucher onto one page and never adds a trailing blank page.
* **Voucher counts:** Adults / Total beds fall back to the real travellers when the optional fields are empty (previously showed 0).
* **Booking payments:** every booking now shows Total / Paid / Balance with a progress bar and one-tap actions. Staff: *Record payment* (amount pre-filled with the balance, Full / Half chips, receipt optional) and *Send payment link* for the balance. Agents: *Pay now* (PayFast or bank receipt).
* Tests: voucher test rewritten for the new rules (reference layout, agent vouchers unbranded, one-page sheet).

## 3.33.0 - Guided Assistant, simpler booking flow, calmer lists, one-command deploy
* **Assistant** (`#/guide`, first item in the menu and in **Create**): a role-aware starting point. Cards only show what the signed-in user may do. Includes a *Needs attention* queue and, for staff/admin, a *Finish setting up* checklist (exchange rate, hotels, visa tiers, routes, bank account, first client).
* **Booking wizard**: Client -> Travellers -> Services -> Review, with live totals (and margin for users who may see costs), validation before save, then one-click *Take payment*, *Send payment link* or *Open voucher*. Uses the existing `saveBooking`, so ledger posting, duplicate checks and approval rules are unchanged. The advanced booking form (rate-card hotel pricing) is still available.
* **Payment wizard**: Account -> Amount (optionally against a booking) -> Method. Staff record money received or send a payment link; agents pay by PayFast or upload a bank receipt.
* Access is unchanged and server-enforced; the assistant only hides what a user cannot do.
* `npm run deploy -- "message"` (or `sh push.sh` / `PUSH.bat`): syntax check, commit, normal push to `main`. `npm run deploy:full` runs the test suite first.
* **Guided booking is now the default** "New booking" in the Create menu and on the dashboard; the full form stays available as *Advanced booking form*.
* Assistant restyled to the portal's black/white/green system; mobile-friendly 2-column task cards; clearer keyboard focus everywhere.
* **Simpler booking wizard:** 3 steps (Travellers, Services, Review). One-tap *Umrah package set* (visa + Makkah + Madinah + transport), hotel-name suggestions from your inventory, cursor jumps to the next empty field.
* **Bookings list:** search and quick chips up front; date/agent/supplier/sort filters moved behind a *Filters* button (shows how many are active); empty KPI row hidden until there is data; table no longer wraps passports or clips the Approve/Voucher buttons.
* Searchable-dropdown helper now only appears on lists of 12+ items (it was duplicating the 8-item Category list).
* New test `scripts/guide-test.js`; wizard also verified end to end in a browser for admin, agent and limited staff.

## 3.31.0
- Flights are switched off everywhere for now: portal menu, home page, search, public /umrah-flights page, sitemap, CRM search and the flight API endpoints. Nothing is deleted. To bring flights back, set the environment variable ENABLE_FLIGHTS=1 and restart.
- Hotels only: the portal hotel search now lists the hotels already set up in the CRM (active hotels with room rates), priced from your own rate periods for the chosen dates. City names like Mecca / Medina also work.
- Login required: guests can browse, but cannot send an enquiry (/api/public/lead) or start a live chat until signed in. Public pages show a "Sign in to continue" box instead of the enquiry form. Hotel search and "Request quote" already required login.
- Page titles and descriptions no longer mention flights.

## 3.30.1
- Fixed: "Upcoming group departures" cards on the home page showed white text on a cream background (airline, dates and route were invisible). Colours are now set explicitly.
- Fixed: package.json and package-lock.json disagreed on mysql2, which breaks `npm ci` (CI and Docker). Both now require ^3.24.6.
- Added: public/mobile.css, an additive mobile layer (single-column departures on phones, 16px inputs to stop iOS zoom, 44px tap targets, no sideways scroll, safe-area padding, reduced-motion support).
- Security/stability: the in-memory login rate-limit table is now pruned so it cannot grow without bound.

## 3.30.0
- Fix (mobile, big): the CRM app (`/app`) no longer stays blank when Google Fonts is slow or blocked. It used to wait for the browser `load` event (which waits for fonts and images) before starting, so packages, bookings and every other page looked empty on slow phone connections. It now starts as soon as the page is ready (tested: 21 s -> 2.5 s with the font host hanging, throttled mobile network).
- All Google Font loads (app, agent portal, public pages, bank page, maintenance page) are now non-blocking, and the two CSS `@import` font loads were moved to non-blocking links. Text shows at once in the fallback font and switches when the font arrives.
- The CRM's ~30 script files are served as one hash-versioned, compressed, cached bundle (`/app.bundle.js`), built automatically from `public/index.html`. If the bundle cannot be built the original separate scripts are used.
- New logo set: the mark (crescent + Kaaba) is used in the small header / sidebar / footer chips and as app icon, favicon and home-screen icon; the full logo with the name is used on the sign-in screen and the social share image. `public/brand/logo-horizontal.png` added for wide layouts. A logo uploaded in Settings still overrides the default.
- Fix: `public/data/meezab-makkah-hotels-1448h.json` was never published because `.gitignore` contained `data/` (which also matched `public/data/`); "Load Meezab rate sheet" and `hotel-rates-test.js` failed. The file is restored and the ignore rule is now `/data/`.
- Mobile polish: search box no longer squeezed to "Sea", the floating chat button no longer covers the last items on a page, no sideways scrolling.
- Verified at 390 px and 320 px for admin and agent logins on every screen: no script errors, no failed requests, no blank screens, no horizontal overflow. Code-only change: no data, schema or settings are touched.

## 3.28.1
- Fix: Rates & inventory > Hotels / Transport > "Import rate PDF / image" no longer stays stuck on "Reading PDF... Please wait". The waiting state is now always cleared once a file, image or pasted text has been read, so the preview and the Import button appear.
- PDF reading now stops with a clear message after 45 s, the AI fallback after 120 s in the browser and 110 s on the server, instead of waiting forever.
- Rates page script cache version bumped so browsers load the fixed file.
- New `scripts/ratecard-ui-test.js` regression test (added to `npm test`). Code-only change: no data, schema or settings are touched.

## 3.28.0
- Universal Rate Card Auto-Reader: Rates & inventory > Hotels / Visa / Transport > "Import rate PDF / image". One dialog accepts PDF, PNG, JPG, WEBP (drag and drop or file picker) and pasted text. Scanned PDFs and photos are sent (max 4 pages / images, downscaled to ~1600px) to the vision model through the new `POST /api/ratecard/ai`; the AI only produces a preview and never writes.
- Document type detection (transport / hotel / visa / ziyarat / unknown) with an override in the preview; a transport card with ziyarat rows stays transport.
- Hotel season-grid reader (Meezab layout: sharing + room rate per date range, Quint prices, N/A cells, year rollover) writes one rate row per season. Other hotel layouts go to the AI fallback.
- Zero-miss audit: every price-like token is placed or listed under "Unplaced values" (assign / ignore); import is blocked until resolved or confirmed, and the server enforces it. Single digits, decimals, thousands separators, TBA / N/A / On Booking / Per Hour cells, repeated page headers and extra values are handled.
- Currency detection (SAR / USD / PKR); non-SAR sheets need a SAR rate and are converted - never stored as SAR.
- Preview diff (new / changed old->new / unchanged), "disable items not in this sheet", quote-terms option, import summary, backup before import (`POST /api/ratecard/prepare`), one-level undo, activity + audit log entries.
- New ops `previewRateImport`, `importRateCard` (rates.edit) and `undoRateImport` (rates.delete), gated by the Hotels / Visa / Transport service toggles. New AI assistant tool `import_rate_card` (confirm-before-write).
- Fix: editing a hotel no longer drops meal plan / extra bed / minimum stay on rates (`saveHotel`).
- New `scripts/ratecard-universal-test.js` with fixtures in `scripts/fixtures/`.

## 3.27.0
- Transport rate-card auto-reader: Rates & inventory > Transport > Import rate PDF reads the supplier's B2B transport price list (vehicles, routes, SAR fares, "On Booking" / "Per Hour" rows, publish and valid-till dates, important notes), shows every row for checking, then creates/updates vehicles, routes and fares in one click. Re-importing updates in place (abbreviations such as JED APT / MAK HTL match existing full-name routes). Expired cards are flagged.
- AI assistant (staff with `rates.edit`): read the current inventory, import a rate sheet from pasted text or attached images, set one fare, add/remove vehicles, routes and hotels, bulk-update hotel room rates. Every change is a proposal that needs confirmation.
- New operations `importTransportRates` and `importHotelRates` (gated by `rates.edit`); new `scripts/ratecard-test.js`.

## 3.26.0
- AI engine: OpenRouter 402 (credit/limit) no longer fatal - max_tokens auto-shrinks to what the account can afford, backup models tried, and falls back to built-in commands. Default request size cut from 5000 to 1500 tokens.
- AI assistant now available to staff with `assistant.use` or `assistant.groups` permission.
- Bookings list/detail: Approve and Voucher buttons no longer overlap or get clipped (CSS override fix in umr.css).
- Voucher/receipt pages: single reliable "Download PDF" button (browser Save as PDF); nothing auto-prints or auto-downloads on ordinary clicks.
- Approve button guarded against double clicks; voucher tab opening hardened against popup blockers.

# Changelog

## 3.24.0
- New black / white / green interface for the CRM, landing page, agent dashboard and public pages, using real Makkah, Madinah, flight and fleet photos.
- Fleet section lists the five real vehicle types (Sedan, Hi-Staria, GMC, Hiace, Bus).
- Website chat now has an instant assistant (uses OpenRouter AI when a key is set, built-in answers otherwise). Staff replies take over the chat.
- Sign-in sessions no longer time out; only an explicit sign-out (or a suspended account) ends a session.
- Fixed: group package form script collision, public page CSS/JS being mangled by the text cleaner (public bank page Copy buttons), chat widget layout.

## 3.23.1 — voucher approval clarity and airline logo management

- Forced voucher company name and tagline into separate block rows with print-safe spacing, avoiding browser/font styles that could merge them into one line.
- Increased pending, approved and cancelled watermark contrast for both screen and print.
- Ensured newly created bookings enter the approval queue with a submission timestamp and history entry; administrator-approved-at-creation records clear stale pending metadata. Existing approval/reopen actions continue to record the approver and timestamp.
- Added Settings → Airline logos: upload a custom PNG/JPG/WebP by two-character IATA code, replace or remove it, and automatically use the custom image across group packages and shared airline-image surfaces. Files are retained through the existing MySQL-backed file mirror.
- Made airline logo management administrator-only and refreshed the admin UI asset cache version. All changes are additive; existing booking, voucher, group and customer records are preserved.


## 3.23.0 — encrypted Cloudflare R2 database backups

- Added an administrator-only **Settings → Cloud Backup** panel for Cloudflare Account ID, R2 bucket, S3 endpoint, Access Key ID and Secret Access Key. The secret and all R2 credentials are encrypted at rest with AES-256-GCM; secret values and encrypted credential blobs are excluded from browser state APIs.
- Added direct Cloudflare R2 S3-compatible requests signed with AWS Signature Version 4 (region `auto`), without placing credentials in the browser or adding a runtime SDK dependency.
- Added daily database-only archives at 02:00 `Asia/Karachi`, with a persistent per-day run key and MySQL advisory lock to prevent duplicate scheduled runs across restarts or app instances. Failed runs remain visible and retry after a cooldown; there is no local-only success fallback.
- Cloud archives are gzip-compressed and AES-256-GCM encrypted before upload. Every upload is verified using object size, SHA-256 metadata, full read-back SHA-256 and authenticated decrypt/parse before it is marked successful.
- Added connection testing for list, upload, head, download, checksum and delete permissions; manual Backup Now; run history; last successful backup time; daily retention of the latest 30 objects; and typed-confirmation restore.
- Cloud archives include the authoritative MySQL CRM state records and exclude sessions plus uploaded file/document bytes and the separate `crm_files` table. Restore creates a pre-restore MySQL point and preserves the current administrator password, active sessions, R2 configuration and currently stored uploads.
- Added only additive MySQL schema creation for `crm_cloud_backup_runs`; existing tables and records are not dropped, truncated, reset or overwritten by this feature.
- Added focused tests for credential/archive encryption, upload exclusion, SigV4 signing, read-back verification, failed-upload handling and Pakistan-time scheduling.

## 3.22.3 — quotation engine and voucher document repair

- Removed the phantom blank service from new quotations; service lines are added intentionally and blank placeholders are excluded from save payloads.
- Fixed quotation printing to use the current editor state rather than a stale saved copy, so unsaved edits appear in the generated PDF/print view.
- Made hotel room-night quantity authoritative on the server: valid check-in/check-out dates and room count calculate nights × rooms for quotation totals. Legacy hotel dates are hydrated from existing trip details.
- Improved hotel quotation print breakdown with separate city, check-in, check-out, night, room, room type and meal-plan facts.
- Restyled voucher letterheads so company name and tagline use distinct stacked lines; branch lists are kept out of the header.
- Increased pending/cancelled watermark contrast and preserved it in print output without covering the document content; approved vouchers also retain a visible APPROVED watermark.
- Added UI and generated-document regression tests.


## 3.22.2 — quotation, payment and chat reliability
- Hotel quotation lines calculate nights from check-in/check-out and multiply by room count; existing quotations with legacy hotel dates are hydrated without discarding their prior line data.
- Clarified A4 quotation hotel details and retained nightly-rate calculations.
- Visitor and staff chat composers now use consistent 10 MB per-file / 30 MB combined limits (up to four files), with matching restrictions for recorded voice messages. The JSON request parser is sized to accept the encoded payload with headroom.
- Visitor and staff file inputs support image, audio, video and common document formats in active conversations; upload labels, validation and download routes match the server limits.
- Payment method configuration is described and surfaced consistently; custom methods remain available and bank-account defaults are added to the selector instead of replacing the configured list.
- Cache versions updated for the revised CRM, quotation, chat and payment assets.

## 3.22.1 — Quotation, payment and live-chat usability fixes

* Reworked quotation entry into a smaller core form with optional progressive-disclosure sections.
* Added hotel line-item check-in/check-out, automatic night count, room count and room-night calculation. Nightly rates now calculate per room per night and invalid date ranges are blocked at save.
* Rebuilt quotation A4 print output with clearer customer/meta panels, service pricing, hotel stay details, travel fields, travellers, totals, terms and company contact details.
* Promoted payment method selection to the main payment form and made both add/edit screens use administrator-configured payment methods; receipts emphasise payment method and bank source on A4 and thermal layouts.
* Increased live-chat upload limits to 10 MB per file and 30 MB total (up to four files), aligned browser/server request limits, added initial-message attachments, expanded generic extension handling, and added video attachment preview.
* Retained conversation-token/staff-permission checks and durable file storage. No destructive data migration or reset.

## 3.22.0 — Quotation studio, guarded booking conversion and richer live chat

* Added a dedicated quotation workspace with customer/account details, traveller manifests, hotel, flight, visa, transport, package and custom service lines, per-quote pricing/currency, discounts, tax, inclusions, exclusions, terms, internal notes, editing, print/PDF output and custom fields.
* Added guarded one-click quotation-to-booking conversion. Conversion validates travellers/passports, prevents duplicate bookings, respects permissions and currency support, links the resulting Pending booking back to the quotation, and does not approve bookings or create payments.
* Added live-chat file downloads for visitors and staff, attachment/voice support, visitor reply email notifications when an address and SMTP route are available, desktop notification opt-in, stronger sound cues, and unread updates when the chat is not open.
* Improved quotation conversion auditing and added dedicated quote/chat regression coverage.

## 3.21.0 — Premium documents, safer operations, smarter assistant and richer live chat
- Rebuilt voucher letterheads with a spaced brand/logo/contact hierarchy; branch lists no longer crowd hotel vouchers.
- Pending vouchers show a restrained “PENDING · NOT FOR TRAVEL” watermark; approved vouchers show a matching visible APPROVED watermark.
- Added premium A4 payment receipts and a separate compact 80 mm thermal receipt format, with links between the print views.
- Added permission-controlled editing for manual payments with before/after audit history. Gateway/system-generated payments remain locked against manual edits.
- Added a booking submit lock to prevent repeat clicks from creating duplicate requests.
- Added multi-key xAI Grok configuration, model testing, 429 failover to the next key, and legacy Groq compatibility.
- Expanded visitor and staff live chat to support secure file attachments and recorded voice messages. Files are associated with their conversation and protected by visitor-token or staff-permission checks.
- Added a dedicated maintenance-mode administrator sign-in page and enabled microphone access only for the site origin.
- Changes are additive and retain existing booking, payment, user, and database records. No destructive migration or data reset is included.

## 3.20.0 — Travelport TripServices integration foundation

- Replaced public flight and hotel search provider routing with Travelport TripServices; SerpApi calls, settings and deployment variables are retired.
- Added cached Travelport OAuth authentication, API status and a credential-only connection test; credentials remain server environment variables.
- Added live one-way/return Air search, fare revalidation, passenger/passport submission and held reservation creation with a Travelport PNR.
- Added PayFast checkout tied to each Travelport reservation, payment verification states, duplicate-checkout protection, agent reservation tracking and an admin reservation queue.
- Agent flight payments are not incorrectly credited to the agent wallet a second time. A paid PNR remains explicitly marked as awaiting ticket issuance until the airline ticketing workflow is completed.
- Added Travelport Stays SearchComplete hotel search with destination, dates, occupancy, optional hotel-name match, room rates and cancellation details.
- Hotel booking and automatic airline ticket issuance remain gated on the relevant Travelport booking/payment entitlements and approved agency form of payment. Existing ground transport booking remains on the portal transport workflow; it is not represented as Travelport transfer inventory.
- Added offline request-contract tests for Travelport Air, Stays and passenger payloads. No database schema migration or destructive data operation introduced.

## 3.19.0 — Native SAR/PKR booking and payment workflow

- New booking services default to native SAR pricing, while each service can be entered in SAR or PKR independently.
- Native amounts preserve two decimal places and save an office-rate FX snapshot alongside the existing PKR accounting-base values.
- Unchanged SAR service amounts retain their original PKR ledger value and FX snapshot when other booking details are edited; changed prices use the current office rate.
- Payment records and office quotes now support native SAR or PKR amounts; payment receipts and transaction rows show the original SAR amount and its PKR ledger equivalent.
- Global display currency defaults to SAR once for existing users, remains user-switchable, and uses the office-maintained SAR/PKR rate for SAR accounting display.
- Legacy PKR-only bookings, payments and quotes retain their original PKR meaning. No database schema migration or destructive data operation is introduced.

## 3.18.0 — Operations workspace & voucher polish

- Expanded administrator quick access for ledgers, receipts, hotel inventory, reports, supplier sync, support and promotions.
- Upgraded account statements with a full-width ledger workspace, date/type/search filters, account balance summaries, printable statements and filtered CSV export.
- Added responsive skeleton loading states and reduced-motion support across slow-loading operational panels.
- Improved booking entry for hotel images, inventory selection, room counts, meal plans, check-in/out, auto-calculated nights and room-night billing units.
- Booking hotel selection now offers saved room types and date-valid supplier rates, converts SAR nightly rates to PKR when the exchange rate exists, and calculates bed-nights for sharing rooms.
- Extended booking voucher metadata to preserve optional IATA, Saudi company, branch, group, issuer, family, contact, passenger and bed totals without a database migration.
- Refined the hotel voucher to a branded A4 document with traveller, accommodation, night totals, flights, transport, notes, QR verification and footer details.
- Improved voucher extraction for PNR vs visa number, hotel names containing city names, and transport class labels.
- Saved hotel photography now appears in booking details and on printable hotel vouchers when available; sharing-bed quantities recalculate with traveller and bed changes, and auto-priced nightly rates refresh when stay dates change without overwriting manual quotes.
- No database schema or destructive data operations introduced.

## 3.17.0 - Booking, ledger and voucher workflow upgrade

- Added structured voucher metadata and preserved traveller bed, visa and PNR fields.
- Improved hotel inventory imagery with URL and compressed upload support in the admin editor.
- Enhanced booking hotel selection, room details and automatic night calculation.
- Redesigned the full-booking printable voucher around a compact hotel-voucher manifest with accommodation nights, traveller details, flights, transport and QR verification.
- Expanded ledger filtering, summaries, search, source type and wide-screen table layout.
- Added refined skeleton loading states for account ledgers and common CRM data surfaces.
- No database schema changes or destructive migrations.

## 3.16.3 — Premium operations UI and document polish
- Added a presentation-only premium UI layer for the internal CRM: refined sidebar, top bar, page hierarchy, cards, controls, tables, dialogs and responsive spacing.
- Refined the Admin Centre control-room visual hierarchy, status indicators and operational cards.
- Improved mobile/tablet overflow handling and horizontal table containment without changing any actions, routes or permissions.
- Refined booking voucher and payment receipt layouts for screen display and A4 printing, including responsive headers, metadata, amount emphasis and safer long-text wrapping.
- No database schema changes, migrations, data writes, imports or storage behaviour changes.

# 3.16.1
- Fixed a duplicate action name that caused the Brand Filter save handler to override booking creation.
- Isolated legacy Settings > Banking actions from the newer Bank accounts workspace actions.
- Added hotel-voucher PDF import to new booking forms: traveller names/passports, accommodation stays, outbound/return flights, transport, voucher metadata and notes are extracted for review.
- Added a required agent/customer account confirmation step when importing a voucher; ambiguous or missing account matches must be selected manually.
- Voucher import does not save a booking automatically; users review the imported fields and prices and explicitly create the booking.
- Added regression coverage for booking save-action collisions and hotel-voucher extraction. No database schema changes or data migrations.

# 3.16.0
- Automatic Meezab group/package inventory sync (lib/supplier.js): GroupOid/PackageCode matching, create/update/deactivate (never delete), seat safety, retries, session renewal, pagination, history. Admin: Services & sync > Supplier sync.
- Admin-only Maintenance mode enforced server-side (lib/maintenance.js), stored in the CRM state.
- New landing page at `/`; the agent workspace (search, sign-up, status) lives at `/portal`.
- Additive only: no tables or records are dropped or rewritten; a pre-migration backup is taken automatically on first start.

## 3.25.0
- Fixed Copy link / copy buttons everywhere (works on http, in-app browsers, older browsers)
- Voucher: reliable Copy link + Download PDF buttons; much larger readable text

## 3.29.0
- Hotel rates: stays are now priced night by night, so a stay crossing a season boundary (e.g. 18-23 Dec over 20 Dec) uses each night's own rate in the calculator, the booking form and the quote engine. Missing-rate message now names the first uncovered date.
- Rate card reader: hotel name and street are separated automatically for Makkah/Madinah sheets (no more "name could not be separated" on every row).
- Rates & inventory > Import rate card: new "Load this rate sheet" button with the verified Meezab Makkah 1448H list (21 hotels, sharing + room rates, 30 Nov 2026 to 06 Feb 2027); works without the AI.
- Payments: removed the SAR quick-amount chips (SAR 657.89 / 1,315.79 / 3,289.47 / 6,578.95 were PKR 50k/100k/250k/500k divided by the office rate). Default quick amounts are now empty.
- Every dropdown with 8+ options (agents, customers, suppliers, hotels, accounts) now has a search box, including booking and payment forms.
