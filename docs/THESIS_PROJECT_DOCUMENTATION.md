# Smart Flight Catering: Project Documentation for the Thesis

This document explains the whole project and tells its story through the **source-control graph**: the tree of Git commits that records how the system was built, in order, one decision at a time. Each section of the story is tied to the commits that produced it, so a reader can check any claim against the repository.

State of the project when this was written: **10 December 2026**, branch `fresh-start`, latest commit `804d2e4`.

Related documents already in the repository: [ARCHITECTURE.md](ARCHITECTURE.md) (technical reference), [HANDOVER.md](HANDOVER.md) (engineering handover and security audit), [PROJECT_SUMMARY.md](PROJECT_SUMMARY.md) (earlier project story), [TEST_PLAN.md](TEST_PLAN.md) (test cases), [ALLERGENS.md](ALLERGENS.md) (dish allergen list), [WORKFLOW.md](WORKFLOW.md) and the diagrams in `docs/diagrams/`.

---

## 1. What the project is

**Smart Flight Catering** is a web system for ordering meals on an aircraft. It is themed on an Emirates Airbus A350-900 (312 seats in First, Business and Economy) and is a demonstration system, not an official airline product.

**The problem.** On a real flight, meal choice is slow: crew ask each passenger by voice, and allergies and medical needs are handled verbally, which is error-prone and hard to audit.

**The solution.** A passenger scans a QR code and picks their seat on a map. They declare up to **three** health conditions and order dishes from the menu for their cabin and the flight's length. Dishes that clash with a declared condition are blocked and the reason is shown. Cabin crew see each order arrive live and move it through five statuses. Staff manage the menu, health rules and reports. Everything runs from **one laptop on a local Wi-Fi network**: one Node.js process, one SQLite file, no cloud service.

**Three kinds of user, one set of pages**

| Role | How they get in | Main pages |
|---|---|---|
| Passenger | Scans the QR code, no login | `order.html` |
| Cabin crew | 6-digit passkey checked by the server | `crew.html` (order board), `a350.html?mode=crew` (seat map), `qr.html` |
| Admin / catering staff | Same passkey | `admin.html` |

**Research and engineering questions the project answers**
1. Can a small, dependency-light stack (Node, Express, SQLite, plain JavaScript) serve a live, multi-device ordering system for a full aircraft cabin?
2. How can health and allergy rules be stored as **data** (editable by staff) rather than hard-coded?
3. How can airline cabin rules (meal limits per class and flight length) be enforced so that the screen and the server always agree?
4. How can a no-login system still keep one passenger's order away from another device?

---

## 2. How to read the source-control graph

Git stores a project as a graph of **commits**. Each commit is a saved snapshot with an author, a date and a message, and it points to the commit(s) before it. A **branch** is a movable label on one commit, so a line of work is a chain of commits ending at a branch name.

The command that draws the graph is:

```
git log --oneline --graph --all --decorate
```

Its output for this project (newest at the top, `*` is a commit, `|` and `/` show branches):

```
* 804d2e4 (HEAD -> fresh-start, origin/fresh-start) Check every dish's allergens by hand, jump to a suggested dish, limit conditions to 3
* e4d0954 Add one device per seat, My order view, Clear All Seats, print orders PDF and dish allergens
* 8851f1f Add dish photos, link them by dish name, and make a350.html crew-only
* edf7a54 Add the Emirates menu by cabin and flight length, with per-cabin meal limits
* 5e6d824 Share the premium menu, let admin choose meals, make wine opt-in
* 499210e Change row 43 to seats C to G and sync existing seat tables
* ebef3cb Centre the order page and fit the seat map to phone screens
* 6257e6d Make the QR code use the network address, not localhost
* 2d4c053 Use public npm links and remove an unused AI SDK
* f225d57 Switch the AI provider for meal suggestions
| * 3eb49da  Change row 43 to seats C to G ...        (backup of the earlier copy, see below)
| * 1a6f6f0  Centre the order page ...
| * 0920ba5  Make the QR code use the network address ...
| * c034d93  Use public npm links ...
| * 41722f8  Switch AI meal suggestions ...
|/
* c0a8462 (origin/mainrepofrfr, mainrepofrfr) Add Flight Type Management ...
* 1d9f63d Fix a stale-element flake in row 15 ...
  ... (23 more commits down to) ...
* 5e5f70a (origin/main) Add engineering handover document
  ...
* 9d1419b The first commit ... seat map app with Node/Express/SQLite backend
```

**The three branches that matter**

| Branch | Role | Tip commit |
|---|---|---|
| `main` | An early stable point: the first complete ordering system with handover document | `5e5f70a` (27 Nov) |
| `mainrepofrfr` | The long-running main line: tests, tidy-up and flight-type management were added here | `c0a8462` (7 Dec) |
| `fresh-start` | The current line of work, branched from `mainrepofrfr`; nothing there is touched by the later work | `804d2e4` (10 Dec) |

**The fork in the graph.** Near the top, the graph splits into a short side line of five commits (`41722f8` ... `3eb49da`) and the straight line of ten commits above it. The straight line is the live history. The side line is the **backup of an earlier copy of the same five changes**: when the project's early-December history was rewritten on `fresh-start` (author details and commit messages were edited), Git kept the old chain under the reference `refs/original/refs/heads/fresh-start`, which is why it still appears under `--all`. The two chains contain the same work; only the commit identifiers and wording differ. For a thesis, cite the straight line.

**Three author names.** The log shows `Musaab Adam`, `ZypherMex` and `Zypher`. These are the same project owner; the name changed because the Git user configuration changed over time, not because other people contributed.

**Size of each step.** `git log --shortstat` gives the files and lines changed per commit and is used below to show where the effort went. The two largest commits by file count (`63aebe4` with 154 files and `8851f1f` with 248 files) are large because they added or moved image files, not because they carry that much code.

---

## 3. The project through the graph: commit by commit

The 35 commits fall into seven phases. Each paragraph says what the commit changed, why, and what it cost in files and lines.

### Phase A. The seat map (22 Oct to 4 Nov 2026)

- **`9d1419b` (22 Oct), first commit, 30 files, +3,755 lines.** A working seat map of the A350-900 with a Node/Express backend and a SQLite database. The shape of the code was set here and survives to the present: `routes` receive requests, `controllers` check them, `models` talk to the database, and `data` holds fixed tables such as the seat grid and the dining matrix. A seat could store 13 yes/no health preferences. This commit also shows an early lesson: the SQLite working files (`-wal`, `-shm`) were committed by mistake, and `.gitignore` later excluded them.
- **`86e3701` (4 Nov), 55 files, +1,665/-836.** The folders `backend` and `frontend` were renamed `API` and `WEB` (Git records these as renames, so history is kept). A **menu catalog** of real in-flight dishes by class and flight length was added, plus the first AI feature: meal recommendations from a seat's saved preferences.

### Phase B. Roles, photos and flight length (23 to 24 Nov)

- **`9fa5d1f`, `2204217` (23 Nov), 64 files, +448/-63.** A landing page separating **Customer** from **Cabin Crew**, a crew passkey, and the choice of short, medium or long haul.
- **`db1c69f`, `1fa2610` (24 Nov).** 36 dish photos were wired to the menu and a duplicate photo folder was removed (22 files moved, 0 lines changed: a pure clean-up).

At this point the app was a seat-map tool. Preferences could be saved but nothing could be ordered and nothing was live.

### Phase C. The ordering ecosystem in seven phases (27 Nov, eleven commits in one day)

A long requirements list (QR access, ordering with health checks, live crew view, admin, reports, exports, dark mode, Wi-Fi deployment) was split into seven sub-phases, each committed only after testing.

| Commit | Phase | Size | What it added |
|---|---|---|---|
| `7d003a6` | 1. Data foundation | 16 files, +576/-145 | Health conditions, **tags on dishes**, rules saying which condition forbids which tag, order tables, the original 5-condition cap (now 3), safe database migrations |
| `193ae90` | 2. Orders API and live updates | 26 files, +1,119/-32 | Place, change and read orders; **Socket.IO** rooms; crew login **enforced on the server** |
| `246020c` | 3. Passenger page | 8 files, +903/-1 | Mobile-first `order.html` with seat entry, condition chips, blocked-dish reasons, live status |
| `e79de8d` | 4. Crew dashboard | 8 files, +608 | The live order board with status buttons |
| `9568d68` | 5. Admin area | 20 files, +2,200/-5 | Edit meals, photos and health rules |
| `a418700` | 6. Reports | 11 files, +3,124/-58 | Charts, Excel and PDF export |
| `63aebe4` | 7. Hardening | 154 files, +1,382/-740 | QR code, dark mode, WebP photos, privacy lockdown, deploy guide |
| `9014b3c`, `ed53c71` | Follow-ups | 12 and 1 files | AI key made optional with a graceful fallback; fix for AI replies wrapped in a code fence |
| `5e5f70a`, `b8c03b7` | Documentation | 1 and 2 files | Engineering handover document (this commit is the tip of `main`) |

Why a **server-side** crew login in phase 2: once passenger phones can reach the server, a login that only hides buttons in the browser is not a login. Every crew and admin route therefore checks a token on the server.

### Phase D. Tests and documents (30 Nov to 1 Dec)

- **`22569ca`, 24 files, +1,665.** A **Selenium** end-to-end suite and a written test plan of 40 cases.
- **`79cc99e`, 2 files, +673.** The architecture reference and project summary.
- **`f652254`, 20 files, +1,095.** A **Playwright** suite mirroring the same cases, so two independent tools check the same behaviour.
- **`8c1f00e`, 43 files, +93/-263.** A tidy-up of the project structure (more lines removed than added).
- **`4872577`, 2 files, +103.** A short research note on reducing storage size.
- **`2945d57` (1 Dec), 7 files, +126/-16.** A **visual seat-map picker** on the order page, reordering after completion, and a **My order** status link.

### Phase E. Flight-level control (7 Dec)

- **`1d9f63d`, 3 files.** A fix for an intermittent test failure (a "stale element" race in row 15) and an option to slow the browser down to watch a test run.
- **`c0a8462`, 29 files, +565/-109, tip of `mainrepofrfr`.** **Flight Type Management.** Haul length stopped being a per-passenger choice and became a property of the single flight, set by the admin, together with a switch that hides the menu until the crew are ready. Reason: two people on the same flight cannot be on different flight lengths.

### Phase F. The `fresh-start` branch begins (9 Dec)

All changes below sit on the straight line above the fork.

- **`f225d57`, `2d4c053`.** The AI provider for meal suggestions was switched to Google Gemini, and the unused AI package was removed from the dependencies (the lock file shrank by 83 lines).
- **`6257e6d`.** The QR code now encodes the laptop's **network address**, not `localhost` (a QR pointing at `localhost` is useless on a phone).
- **`ebef3cb`, `499210e`.** The order page is centred and the seat map fits phone screens; row 43 was changed to seats C to G, with a migration that updates seat tables that already existed.
- **`5e6d824`, 27 files, +332/-115.** First and Business share one menu, the admin chooses which meals are served, and **wine is opt-in** (alcohol is blocked until the passenger chooses "Wine").
- **`edf7a54`, 21 files, +989/-73.** The **real Emirates menu by cabin and flight length** (about 364 dish rows merged without duplicating or deleting anything) and **per-cabin meal limits** (section 5.4).

### Phase G. Photos, sessions and safety (10 Dec)

- **`8851f1f`, 248 files, +2,298.** 82 new dish photos, converted to small WebP versions (122 MB of originals served as 3.5 MB), linked to dishes **by name** at start-up. `a350.html` became the crew-only seat map and customers are sent to `order.html`.
- **`e4d0954`, 38 files, +865/-132.** **One device per seat**, a read-only **My order** view, the crew's **Clear All Seats**, **Print all orders** as a PDF, per-dish allergen labels, and Economy no longer sees First and Business dishes.
- **`804d2e4`, 13 files, +288/-70 (the current tip).** Allergens checked **dish by dish** (an earlier keyword guess had missed, for example, soy in a noodle dish), tapping an AI suggestion scrolls to that dish, and the health-condition limit became **3**.

### What the graph shows overall

- **Growth.** About 5,300 lines of server code (`API`), 5,300 of web code (`WEB`) and 2,500 of tests, about 13,000 lines in 35 commits over 7 weeks.
- **Rhythm.** Long quiet gaps, then bursts (27 Nov has 11 commits, 9 Dec has 7). Each burst is one sub-goal finished and tested.
- **Order of work.** Data first, then the server, then the passenger page, then crew, admin and reports, then hardening, then tests, then refinement. Building the data model before any screen is why later changes (courses, claims, allergens) were small additions rather than rewrites.
- **Safe change.** Database changes are always written as migrations that run at start-up, check whether they are needed, and never delete admin edits. That is why a real database with live data survived 35 commits.

---

## 4. The system as built

### 4.1 Architecture

One Node.js process serves the REST API, the WebSockets and the static pages.

```
 PASSENGER PHONE         CREW TABLET / LAPTOP        ADMIN BROWSER
 order.html              crew.html, a350.html        admin.html
        \                       |                        /
         \---- HTTP (REST/JSON) + WebSocket (Socket.IO) ----/
                              |
                 ONE NODE.JS PROCESS (API/server.js)
        Express: routes -> controllers -> models  --> SQLite file
                   |                                 (better-sqlite3)
                   +-> services (AI, images, export, network)
        Socket.IO: pushes each committed change to the right screens
```

| Layer | Folder | Job |
|---|---|---|
| Routes | `API/routes` | Map a URL to a controller; attach rate limits and crew checks |
| Controllers | `API/controllers` | Check the request, call a model, shape the reply |
| Models | `API/models` | All database work and all business rules |
| Data | `API/data` | Fixed tables: seat grid, Emirates menu, allergens, health rules |
| Services | `API/services` | Gemini AI, image conversion, Excel/PDF export, network address |
| Realtime | `API/realtime` | Socket.IO rooms and events |
| Database | `API/db` | Schema, start-up migrations, seeding |
| Web | `WEB` | Plain JavaScript pages, no framework and no build step |

**Why these choices.** SQLite in one file needs no database server, which fits a laptop on an aircraft network. `better-sqlite3` is synchronous, so a "check stock, then write" sequence inside a transaction cannot be interleaved by another request, which makes stock and seat-ownership rules simple and safe. Plain JavaScript keeps the project understandable and installable with one command.

### 4.2 Data model (15 tables)

| Group | Tables | Purpose |
|---|---|---|
| Aircraft | `seats`, `seat_preferences` | The 312 seats and what each has declared |
| Menu | `menu_sections`, `menu_items`, `meta` | Dishes by cabin, flight length, meal and **course** |
| Health rules | `health_conditions`, `restriction_tags`, `condition_restrictions`, `menu_item_tags`, `seat_conditions` | Which condition forbids which tag, and which dish carries which tag |
| Orders | `orders`, `order_items`, `order_conditions`, `seat_claims` | A seat's order, its dishes, a snapshot of its conditions, and who holds the seat |
| Flight | `flight_settings` | Haul length, served meals, menu open or locked |

Two design points worth discussing in a thesis:
- **Health rules are data.** A "condition" is linked to "forbidden tags", and each dish carries tags. A dish conflicts with a passenger when one of its tags is forbidden by one of the passenger's conditions. Staff edit this in the admin area, so a new allergy needs no code change.
- **Snapshots protect history.** `order_conditions` copies the condition's name at order time, so renaming or deleting a condition later never rewrites old orders.

### 4.3 Key flows

1. **Passenger.** Open page, tap a seat, the device **claims** the seat, choose conditions, add dishes, press Place Order. The server validates, applies the cabin rules, stores the order and pushes it to the crew board.
2. **Crew.** The board receives the order live and moves it through *Ordered, Preparing, Prepared, Delivered, Completed*. Each change is pushed back to the passenger's phone.
3. **Admin.** Edits meals, photos, stock, tags and conditions, sets the flight's haul length and served meals, opens or locks the menu, and exports reports.

Four diagrams of these flows are in `docs/diagrams/`.

### 4.4 Cabin rules (`API/models/orderRules.js`)

| Cabin | Main meals | Extras |
|---|---|---|
| First | up to 5 | Business perks as well |
| Business | 1 on short haul, 2 on medium and long haul | Two appetisers count as one meal; snacks and drinks unlimited |
| Economy | 1 | Up to 2 appetisers |

Sweets (dessert, cheese, chocolate) are limited by the number of meals used. Sides, bread, snacks and drinks are free. A copy of the same rules runs in the browser so the screen explains a limit before the server refuses it; the server is the one that decides.

### 4.5 Safety and privacy

- **Crew routes are protected on the server**, not just hidden in the page.
- **No-login ownership by token.** A device that claims a seat receives a secret token; the server only accepts changes to that seat from the same token. A second device is refused (HTTP 409 "seat taken"); a claim with no order expires after 30 minutes; the crew can clear all seats.
- **Health data stays private.** Seat conditions can only be read by crew; passengers' own conditions travel with their order token.
- **Rate limits** on login and ordering. **Alcohol is blocked by default** and only unlocked by choosing "Wine".
- **Allergens.** Every dish lists "Contains: ..." (peanuts, tree nuts, eggs, dairy, gluten, soy, sesame, fish). The list was checked dish by dish and is stored in `API/data/dishAllergens.js`; staff corrections in the admin area take priority. Mustard, celery and wine sulphites are **not** tracked.

### 4.6 Optional AI

A passenger can ask for up to three suggestions. The request sends only the dishes the passenger can actually order, and the reply is checked against the real database rows, so the AI can never recommend a dish that does not exist or is blocked. Without an API key the page says so and the rest of the system works unchanged.

---

## 5. Testing

| Suite | Tool | Result at last run |
|---|---|---|
| End-to-end | Selenium | 37 passed, 1 skipped |
| End-to-end | Playwright | 51 passed, 1 skipped |

The one skipped case in each suite is a manual step (scanning with a real phone). The two suites check the same behaviours with different tools, which guards against a bug that hides in one tool's timing. Tests start their own server on their own port and a throw-away database, so they never touch real data. Test files added alongside features (for example `10-order-rules.spec.js`, `11-session-seats.spec.js`) show the cabin limits, seat ownership, clear-all and allergen behaviour in code.

---

## 6. Design decisions and trade-offs (for the discussion chapter)

| Decision | Benefit | Cost |
|---|---|---|
| One process, one SQLite file | Runs on a laptop; nothing to install or secure besides Node | One machine is a single point of failure; no horizontal scaling |
| Plain JavaScript, no framework | Small, readable, no build step | More manual DOM code than a framework would need |
| Rules stored as data | Staff change health rules without a developer | Allergens inferred automatically need human review |
| Server enforces everything the screen shows | Cannot be bypassed from the browser | Rules exist twice (server and browser) and must be kept in step |
| Token per device instead of passenger accounts | No sign-up friction in a cabin | A lost phone or cleared browser loses access until crew release the seat |
| Migrations at start-up | Live databases upgrade themselves | Start-up code grows and must stay idempotent |
| Keyword guesses replaced by a hand-checked allergen list | Fewer wrong labels | Still a human judgement, not a laboratory result |

**Honest limitations.** Local network only and plain HTTP; a demonstration of the process, not certified for real aviation use; allergen data must be confirmed by qualified staff; about 59 dishes (mostly wines and drinks) were still waiting for photos at the last check.

**Future work.** HTTPS and passenger-accessible hosting, certified allergen data with mustard, celery and sulphites, multi-flight support, offline mode for the passenger page, and a seat-level history for audit.

---

## 7. Reproducing the graph and statistics

```
git log --oneline --graph --all --decorate              # the graph in section 2
git log --reverse --format="%h|%ad|%an|%s" --date=short # commit table
git log --shortstat --reverse --format="@%h"            # size of every commit
git branch -a                                            # branches
git show --stat <commit>                                 # files in one commit
```

To draw it graphically: use the *Git Graph* extension in VS Code, `git log --graph` in a terminal, or the repository's network graph on GitHub (`Insights > Network`).

## 8. Appendix: complete commit list

| # | Date | Commit | Message |
|---|---|---|---|
| 1 | 2026-10-22 | `9d1419b` | Seat map app with Node/Express/SQLite backend |
| 2 | 2026-11-04 | `86e3701` | Rename backend/frontend to API/WEB, add menu catalog and AI meal recommendations |
| 3 | 2026-11-23 | `9fa5d1f` | Messages request |
| 4 | 2026-11-23 | `2204217` | Update API and WEB files |
| 5 | 2026-11-24 | `db1c69f` | Add new menu images and update menu catalog, seat page |
| 6 | 2026-11-24 | `1fa2610` | Remove duplicate Menu folder |
| 7 | 2026-11-27 | `7d003a6` | Health-condition rules, dish tags, order tables, condition cap |
| 8 | 2026-11-27 | `193ae90` | Order API, Socket.IO live updates, server-side crew login |
| 9 | 2026-11-27 | `246020c` | Passenger ordering portal |
| 10 | 2026-11-27 | `e79de8d` | Crew order dashboard |
| 11 | 2026-11-27 | `9568d68` | Admin area for meals, photos and health rules |
| 12 | 2026-11-27 | `a418700` | Reports tab with charts and Excel/PDF export |
| 13 | 2026-11-27 | `63aebe4` | QR code, dark mode, faster photos, privacy lockdown, deploy guide |
| 14 | 2026-11-27 | `9014b3c` | AI key setup with graceful fallback, sharper order-page photos |
| 15 | 2026-11-27 | `ed53c71` | Fix AI suggestions failing when the reply is wrapped in a code fence |
| 16 | 2026-11-27 | `5e5f70a` | Engineering handover document (tip of `main`) |
| 17 | 2026-11-27 | `b8c03b7` | Document the AI token option and new-laptop AI setup |
| 18 | 2026-11-30 | `22569ca` | Selenium end-to-end suite and test plan |
| 19 | 2026-11-30 | `79cc99e` | Architecture reference and project summary |
| 20 | 2026-11-30 | `f652254` | Playwright test suite mirroring the Selenium cases |
| 21 | 2026-11-30 | `8c1f00e` | Organising codes |
| 22 | 2026-11-30 | `4872577` | Research document on reducing project storage size |
| 23 | 2026-12-01 | `2945d57` | Visual seat-map picker, reorder after completion, My Order link |
| 24 | 2026-12-07 | `1d9f63d` | Fix a stale-element flake in row 15, optional SLOWMO |
| 25 | 2026-12-07 | `c0a8462` | Flight Type Management (tip of `mainrepofrfr`) |
| 26 | 2026-12-09 | `f225d57` | Switch the AI provider for meal suggestions |
| 27 | 2026-12-09 | `2d4c053` | Public npm links, remove an unused AI SDK |
| 28 | 2026-12-09 | `6257e6d` | QR code uses the network address |
| 29 | 2026-12-09 | `ebef3cb` | Centre the order page, fit the seat map to phones |
| 30 | 2026-12-09 | `499210e` | Row 43 to seats C to G, sync existing seat tables |
| 31 | 2026-12-09 | `5e6d824` | Shared premium menu, admin-chosen meals, wine opt-in |
| 32 | 2026-12-09 | `edf7a54` | Emirates menu by cabin and flight length, per-cabin meal limits |
| 33 | 2026-12-10 | `8851f1f` | Dish photos linked by name, crew-only seat map |
| 34 | 2026-12-10 | `e4d0954` | One device per seat, My order, Clear All Seats, print PDF, allergens |
| 35 | 2026-12-10 | `804d2e4` | Dish-by-dish allergens, jump to suggested dish, 3-condition limit |
