# Smart Flight Catering: Project Summary, Start to Finish

The story of the project from the first commit to today: what was asked for, what was built, in what order, what went wrong, and where things stand. For how it works inside, see [ARCHITECTURE.md](ARCHITECTURE.md). For the deep engineering detail, see [HANDOVER.md](HANDOVER.md).

---

## 1. The idea in one paragraph

Inflight meal choice is slow and error-prone: crew ask each passenger, and allergies are handled verbally. This project lets a passenger scan a QR code, enter their seat number, declare up to five health conditions, and order at most one dish per category (snack, breakfast, lunch, dinner, beverage). Dishes that conflict with a declared condition are blocked with a reason. Cabin crew see every order arrive live and move it through five statuses. Staff manage meals, photos, stock and health rules, read reports, and export Excel or PDF. An optional AI feature suggests meals. It all runs from one laptop on a local Wi-Fi network.

It is themed on an Emirates Airbus A350-900 (312 seats, First / Business / Economy) and is a demo-grade system, not an official Emirates product.

---

## 2. Timeline at a glance

| When | Commit | Milestone |
|---|---|---|
| 22 Oct 2026 | `9d1419b` | **Start.** Seat-map app with a Node/Express/SQLite backend |
| 4 Nov | `86e3701` | Backend/frontend folders renamed `API`/`WEB`; menu catalog; first Claude meal recommendations |
| 23 Nov | `9fa5d1f`, `2204217` | Customer vs Cabin Crew landing page, crew passkey, flight-length choice |
| 24 Nov | `db1c69f`, `1fa2610` | 36 dish photos wired in; duplicate photo folder removed |
| 27 Nov | `7d003a6` | **Phase 1** Data foundation |
| 27 Nov | `193ae90` | **Phase 2** Orders API, live updates, server-side crew login |
| 27 Nov | `246020c` | **Phase 3** Passenger ordering page |
| 27 Nov | `e79de8d` | **Phase 4** Crew dashboard |
| 27 Nov | `9568d68` | **Phase 5** Admin area |
| 27 Nov | `a418700` | **Phase 6** Reports and Excel/PDF export |
| 27 Nov | `63aebe4` | **Phase 7** QR, dark mode, fast photos, privacy lockdown, deploy guide |
| 27 Nov | `9014b3c` | AI key made "expected but optional"; photo sharpness fix |
| 27 Nov | `ed53c71` | AI "not working" fix: model replies wrapped in code fences |
| 27 Nov | `5e5f70a`, `b8c03b7` | Engineering handover document and AI documentation |
| 30 Nov | `22569ca` | Test plan and Selenium end-to-end suite |
| 30 Nov | (next) | This summary and the architecture README |

---

## 3. Stage by stage

### Stage 0: The seat map (October to early November)

A working seat map of the A350-900: three cabins, 312 seats. Each seat could store 13 yes/no health preferences (allergies and dietary needs) in a SQLite database behind a Node/Express API. A menu catalog covering 3 classes x 3 flight lengths gave 88 dish rows, and Claude could recommend dishes from a seat's saved preferences.

### Stage 1: Roles and photos (late November)

- A landing page splits **Customer** from **Cabin Crew**. Crew enter a passkey; flight selection became crew-only.
- Flight length (short, medium, long haul) and time of day were added.
- The owner supplied 36 dish photos. Wine and champagne were deliberately left without photos.

At this point the app was a seat-map tool: preferences could be saved, but nothing could actually be **ordered**, and nothing was live.

### Stage 2: The ordering ecosystem (seven phases)

The owner then gave a long requirements spec: QR access, ordering with health checks, a live crew dashboard, admin, reports, exports, dark mode, and Wi-Fi deployment for 50 to 500 users. A plan was agreed in plan mode and built in seven phases. Each phase was tested, then committed only after the owner said yes.

| Phase | What it delivered | How it was checked |
|---|---|---|
| **1. Data foundation** | Health conditions and forbidden-tag rules, tags on every dish, order tables, 5-condition cap, a compatibility engine, safe migrations | Migrations re-run on the existing database; old seat data survived |
| **2. Orders API and live updates** | Place, edit and read orders; Socket.IO rooms; **crew login enforced on the server** (a frontend-only gate was no longer safe once phones reached the server) | 63 API and 9 browser checks |
| **3. Passenger page** | Mobile-first `order.html`: seat entry with locked class, condition chips with live "n/5" counter, five menu categories, blocked and sold-out explanations, sticky Place Order bar, live status card, edit while pending | 33 browser checks |
| **4. Crew dashboard** | Live order board with search, class/condition/status filters, one-tap status advance, release seat | 41 browser checks |
| **5. Admin** | Meal CRUD, photo upload (validated and resized), availability and stock, health-condition and tag management | 70 API and 40 browser checks |
| **6. Reports and export** | KPI cards, seven charts with table views, stock meters, cabin filter, Excel (4 sheets) and PDF export | 50 API and 32 browser checks |
| **7. Hardening and polish** | Printable QR page, dark mode, image optimisation, privacy lockdown of health data, rate limits, backup script, deploy guide | 34 + 35 + 63 contrast checks + 14 load checks |

Decisions made at the planning stage, all confirmed with the owner:

- Extend the existing stack (Express, SQLite, plain JS, add Socket.IO) rather than adopt React or PostgreSQL. SQLite in WAL mode is enough for one server and needs nothing installed.
- Fold the new system into the existing app instead of a separate one.
- Only the three real cabin classes (no Premium Economy, which has no seats or menu).
- Admin uses the same passkey as crew.
- **Cabin class comes from the seat number on the server**, not from the passenger.

### Stage 3: AI, made optional and made reliable

1. **Optional by design.** The owner asked for AI to be expected but not required. Without a key the app now starts cleanly, the AI button hides, and the admin page shows a banner. `GET /api/features` reports the state.
2. **Photo quality.** Order-page dish photos looked blurry and square in a screenshot. They were switched to a sharper 3:2 rectangle.
3. **"AI is not working even though it gave me an answer."** The model was answering correctly but wrapping its JSON in a markdown code fence, which the parser could not read. The parser now accepts fenced, bare, or surrounded JSON, rejects truncated replies, and retries once. Verified with 9 parser checks and 5 live gateway runs.

### Stage 4: Handover, testing and documentation

- A 22-section engineering handover (`HANDOVER.md`) covering architecture, database, API, security audit, performance, technical debt, roadmap and a starter prompt for the next assistant.
- A fresh clone was installed and verified end to end (30 of 30 checks).
- A Confluence test-plan PDF was matched exactly: `TEST_PLAN.md` has 40 cases in 9 sections.
- A Selenium suite (`tests/selenium/`) automates them, one file per section. Result: **37 passed, 1 skipped (real-phone QR scan), 0 failed, about 23 seconds.**
- Everything was pushed to GitHub.

---

## 4. What exists today

| Area | State |
|---|---|
| Passenger ordering, health blocking, live status, edit while pending | Done |
| Seat picker on an A350-900 map | Done |
| AI meal suggestions | Done, optional (needs a key) |
| Crew live board, seat map, QR page | Done |
| Admin: meals, photos, stock, tags, health rules | Done |
| Reports (7 charts) and Excel/PDF export | Done |
| Dark mode, responsive layout, gzip, optimised photos | Done |
| Automated end-to-end suite and test plan | Done |
| Engineering handover and architecture docs | Done |

By the numbers: about 8,500 lines of application code, 312 seats, 88 dishes (36 photographed), 13 health conditions, 14 tags, 40 test cases, and 300 simultaneous simulated passengers handled with no failures.

---

## 5. Problems met along the way, and what fixed them

| Problem | Cause | Fix |
|---|---|---|
| Anyone on the Wi-Fi could call crew endpoints | The passkey gate was frontend-only | Server-side login and tokens, enforced on every crew route |
| Passenger could claim a higher cabin class | Class was chosen client-side | Class is derived from the seat on the server |
| Admin photo uploads vanished on restart | Startup re-synced every dish image | Startup now only fills images that are empty |
| Blurry, square order-page photos | Wrong frame size | 3:2 frame and a larger optimised image |
| AI answered but the app said it was unavailable | JSON wrapped in a code fence | Tolerant parser plus one retry |
| Seat map clipped and crew board overflowed at 1200 to 1280 px | Layout math missed padding; long dish names | Layout fixes in `seatGrid.js` and `crew.css` |
| chromedriver and Chrome versions did not match | Pinned driver package went stale | Removed it; Selenium Manager picks a matching driver |
| Cold first server start took over 20 s | Likely a security scan on the laptop | 60 s ready timeout in the tests |
| Windows kept the SQLite file locked after a server stopped | Delayed file-handle release | Cleanup retries |
| Running all 9 test files at once was very slow | Laptop overloaded | Concurrency capped at 3 |
| Test-only traps (native `confirm()` blocking the driver, a `localStorage.clear()` race, stale elements) | Real browser behaviour | Helpers and notes in `tests/selenium/README.md` |

---

## 6. Honest status: what is not done

- **Never tested on a real phone over real Wi-Fi.** A checklist is in the README.
- **Allergen tags are unreviewed.** They were inferred from dish text, and a catering specialist must review all 88 before real use. This is the biggest safety caveat.
- **One shared passkey** for crew and admin; no per-person accounts or audit log.
- **Plain HTTP** only; fine on an isolated protected network, not on a shared one.
- **No flight entity** (orders are not tied to a specific flight, and the passenger picks the flight length) and no order history.
- **Only the A350-900** is built. The A380-800, 777-300ER and 777-200LR show "Coming soon".
- **No CI pipeline**, no containers, no monitoring, no repeatable load test.
- Arabic and right-to-left support are not built.

A prioritised roadmap and a 20-item technical-debt register are in `HANDOVER.md` sections 18 and 19.

---

## 7. How the work was run

- Plan first, then seven phases, each verified before it was shown.
- **Standing rule from the owner:** ask permission before every commit, once per completed task. The owner usually pushes; on two occasions in the latest session they asked for a push.
- Nothing secret is committed: `.env` and the database are git-ignored, and the real AI key was checked absent from every tracked file.
- Repository: `github.com/ZypherMex/PJT-smart-flight-catering`, working branch `mainrepofrfr`. A separate `main` branch exists on GitHub, created by the owner, and is behind `mainrepofrfr`.

---

## 8. Where to go next

1. Have catering staff review every allergen tag, and consider blocking unreviewed dishes.
2. Test on real phones over Wi-Fi.
3. Set a strong `CREW_PASSKEY`, and put the system on an isolated WPA2/3 network or behind TLS.
4. Add a CI job that runs `npm run test:selenium` on every push.
5. Add a flight entity, order history, and per-user crew accounts.
6. Build the remaining aircraft.

---

## 9. Run it

```
npm install
copy .env.example .env      # then set CREW_PASSKEY and, optionally, the AI key
npm start                   # prints the passenger URL
npm run test:selenium            # needs Google Chrome installed
```
