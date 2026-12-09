# Test Plan: Smart Flight Catering — Functional Testing

*Modelled on the EDE "AVD Functional Testing" Confluence format. Paste this into a Confluence page (Confluence accepts pasted Markdown, or re-type the tables using its table macro). Fill in the blanks in italics before testing starts.*

## 📄 Overview

QE requires functional testing of the Smart Flight Catering system (passenger ordering, cabin crew dashboard, admin area, reports, AI suggestions, QR access) before it is used on a real flight or demoed to stakeholders.

## 🗓 Key Details

| Item | Details |
|---|---|
| Testing Start Date | *TBD* |
| Testing Close Date | *TBD* |
| Testing Status | Not Started |
| QA | *@assign* |
| Developers | *@assign* |
| Stakeholders | *@assign* |
| Test Environment | Node.js 22 (>=20.9 required), `npm start`, http://localhost:3000 (or the LAN address printed at startup) |
| Browsers under test | Chrome (desktop + mobile), Safari (iOS), Edge |
| Devices under test | Desktop/laptop (crew, admin), phone 390px+ width (passenger), tablet 820px (either role) |
| Test data | Fresh database (`DATABASE/catering.sqlite` deleted before the run, or a copy restored from `npm run backup`) |
| Testing Effort | 4 man/day *(adjust after the first pass — see Overall Estimation Summary below)* |

## 📦 Scope of Testing

### ✅ In Scope

- Role selector and cabin-crew passkey gate
- Passenger ordering: seat entry, flight-length menu, health-condition selection and blocking, Place Order, live status
- One item per meal category enforced; sold-out and unavailable dishes handled
- AI "Suggest meals for me" (with a key configured) and its absence (without one)
- Cabin crew order dashboard: search, filters, status changes, release seat
- Crew seat map (`?mode=crew`) and seat details panel
- Admin: meal CRUD, photo upload, stock/availability, health-condition and tag management
- Reports tab: KPIs, charts, table views, cabin-class filter, Excel and PDF export
- QR code generation, network address picker, print layout
- Dark mode toggle, persistence across pages and reloads
- Realtime updates (Socket.IO) between passenger, crew and admin views
- Responsive layout from 340px to desktop widths
- Basic security checks: crew-only endpoints reject requests with no/invalid token; a passenger cannot read another seat's order

### ❌ Out of Scope

- Full-scale penetration testing (handled separately, see `docs/HANDOVER.md` §12 Security Audit)
- Full-scale load/performance testing (already done; see §13 of the handover — 300 simulated passengers, results recorded there)
- Testing on aircraft seat-back hardware or an actual airline Wi-Fi captive portal
- Additional aircraft types (A380, 777) — not built yet
- Automated regression suite (tracked separately as a follow-up task; manual pass comes first)
- Allergen/medical accuracy review of dish tags — that is a catering/medical sign-off, not a QA test case

## ⚠️ Risks

- The AI suggestion feature depends on an external/internal AI gateway; its unavailability is expected and tested for, but model *quality* (is the suggestion actually a good one) cannot be fully verified by QA and is reported as observation only.
- No automated regression suite exists yet (`docs/HANDOVER.md` §16), so each retest after a fix is manual until one is built.
- Allergen tags on dishes are inferred by keyword matching and flagged "needs tag review" — QA should test that the *blocking mechanism* works, not whether every tag is medically correct.
- Testing is confined to one laptop acting as the server; real-device-over-real-Wi-Fi has its own checklist in `README.md` and is not fully covered here.

## ❓ Issues

*(Log anything found here as testing proceeds, same as the AVD plan's Issues table.)*

| # | Question / Defect | Status | Retest | Answer |
|---|---|---|---|---|
| 1 | | | | |

## 🧪 Test Scenarios & Flow

Two columns per tester/environment, same pattern as the AVD plan (one row per test case, ✅/❌/⚠️/**skip**, plus a comment). Suggested split: **Tester A = Desktop, acting as Crew/Admin**, **Tester B = Mobile, acting as Passenger**. Swap roles for a second pass if time allows, since both roles should be tried on both device sizes at least once.

### Entry & Access

| # | Test case | Tester A (Desktop) | Tester B (Mobile) | Comments |
|---|---|---|---|---|
| 1 | Open role selector, choose **Customer** | | | |
| 2 | Open role selector, choose **Cabin Crew**, enter wrong passkey | | | Expect a clear error, no access |
| 3 | Enter correct passkey (`123490` unless changed) | | | |
| 4 | Reload a crew page after sign-in | | | Session should persist (until 12h or restart) |
| 5 | Open a crew-only URL directly with no sign-in | | | Should redirect to role selector |

### Passenger Ordering

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 6 | Enter an unknown seat number | | | Friendly "couldn't find seat" message |
| 7 | Enter a valid seat; class shown is locked (not chosen) | | | |
| 8 | Admin chooses which meals are served (breakfast, lunch, dinner); the open passenger page's menu updates to match, live | | | Snacks and drinks are always offered. Flight length no longer changes the dishes |
| 9 | Select a health condition; a matching dish greys out with a reason | | | e.g. "Contains eggs" |
| 10 | Try to select 4 health conditions | | | Should stop at 3 (or `MAX_CONDITIONS`) |
| 11 | Select one dish per category, Place Order | | | |
| 12 | Try to select two dishes in the same category | | | Second tap should replace the first, not add a second |
| 13 | Reload the page after ordering | | | Order and status should still show |
| 14 | Open the same seat from a second browser/device | | | Should be told the seat already has an order |
| 15 | A dish marked unavailable in admin disappears/greys out on the order page live | | | Needs Admin tester in parallel |

### Health & Safety

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 16 | Place an order with a conflicting dish anyway (bypass attempt via browser devtools, if comfortable) | | | Server must still reject it (422) |
| 17 | Order with zero health conditions declared | | | Allowed; no blocking |

### Crew Dashboard

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 18 | New order appears on the crew board within ~1-2 seconds, no refresh | | | |
| 19 | Search by seat number | | | |
| 20 | Filter by cabin class | | | |
| 21 | Filter by health condition | | | |
| 22 | Advance an order's status (Pending → Preparing → …) | | | |
| 23 | Release a seat; passenger's page resets live | | | |
| 24 | Crew seat map shows saved details for a seat | | | |

### Admin

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 25 | Add a new meal with a photo upload | | | |
| 26 | Upload an oversized or non-image file | | | Should be rejected with a clear message |
| 27 | Mark a meal unavailable / set a stock limit | | | |
| 28 | Try to delete a meal that is on an active order | | | Should be blocked (409), suggests marking unavailable |
| 29 | Add a custom health condition and a custom tag | | | |

### Reports & Export

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 30 | Reports tab loads with live KPIs and charts | | | |
| 31 | Filter reports by cabin class | | | |
| 32 | Download Excel export; open it | | | |
| 33 | Download PDF export; open it | | | |

### AI Suggestions

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 34 | With an AI key configured: tap "Suggest meals for me" | | | Suggestions should be dishes actually orderable |
| 35 | Without an AI key: order page shows a plain "not available" note, no broken button | | | |

### QR & Network

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 36 | Open the QR page; code is shown and matches the printed address | | | |
| 37 | Scan the QR code with a real phone camera on the same Wi-Fi | | | See README's real-phone checklist |
| 38 | Print preview of the QR page shows only the code sheet | | | |

### Platform

| # | Test case | Tester A | Tester B | Comments |
|---|---|---|---|---|
| 39 | Toggle dark mode; it persists across page reloads and other pages | | | |
| 40 | Resize the browser down to a narrow phone width (~340px) | | | No horizontal scrolling, nothing clipped |

## 📊 Overall Estimation Summary

| Test Type | Count | Time per Case | Total |
|---|---|---|---|
| Requirement collection | — | — | 0.5 day |
| Test plan preparation | — | — | *(this document)* 0.5 day |
| Test Execution | 40 test cases × 2 testers | ~10 min | ~2 day |
| Bug fixes and closure | — | — | 1 day |
| **Total** | | | **~4 man/days** |

## 🧰 Tooling and Execution

| Tool | Purpose |
|---|---|
| Confluence | This test plan |
| Jira | Defect tracking — one issue per failed test case, linked back to its row number |
| Browser + DevTools | Manual execution, responsive width checks |
| `npm run backup` | Snapshot the database before and after a test run, so it can be reset |
| Playwright / Node scripts (future) | Automating the test cases above once they consistently pass — see `docs/HANDOVER.md` §16 and §19 for the recommended `npm test` setup |

---

## How to begin

1. **Fill in Key Details** above: dates, who is QA/dev/stakeholder, and set `Testing Status` to "In Progress."
2. **Reset the environment** before the first run: stop the server, delete or back up `DATABASE/catering.sqlite`, run `npm install && npm start` so you start from the exact same seeded data every tester sees.
3. **Create the Jira project** (or a component in an existing one) with one issue type for defects. You don't need one issue per test case up front — only file an issue when a row fails, and reference the row number (e.g. "Test case #16 failed").
4. **Paste this document into a Confluence page** under your QE workspace, same structure as the AVD plan you shared, so the test cases and sign-off live alongside your other test plans.
5. **Run the test cases in order**, section by section — Entry & Access first, since everything after it needs crew sign-in to work. Two people in parallel (one per tester column) finish faster and catch more, same as the AVD plan's two-tester layout.
6. **Mark each cell** ✅ pass / ❌ fail / **skip** (with a reason) / ⚠️ partial, and write anything worth noting in the Comments column.
7. **Log failures in Jira**, fix, then retest just that row (not the whole plan) before closing the issue.
8. **Sign off** once every row is ✅ or a deliberately accepted **skip**, and set `Testing Status` to "Sign-Off Provided" — exactly as the AVD plan records it.
9. **Afterwards**, decide which of these 40 cases are worth automating first (the ones most likely to regress silently — ordering, health blocking, and crew status changes are good first candidates) and turn them into the `npm test` suite recommended in the handover document.
