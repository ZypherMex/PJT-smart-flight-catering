# Smart Flight Catering: Infrastructure and Architecture

This is the technical reference for how the system is built, how its parts talk to each other, and how it is run. It describes the project as it stands after the project-structure tidy-up on branch `mainrepofrfr`.

For related documents:

| Document | Read it for |
|---|---|
| [`README.md`](../README.md) | Quick start, Wi-Fi setup, settings |
| [`docs/PROJECT_SUMMARY.md`](PROJECT_SUMMARY.md) | The story of the project from first commit to now |
| [`docs/HANDOVER.md`](HANDOVER.md) | Full engineering handover: security audit, technical debt, roadmap, assumptions |
| [`docs/TEST_PLAN.md`](TEST_PLAN.md) | The 40 manual/automated test cases |
| [`tests/selenium/README.md`](../tests/selenium/README.md) | How the Selenium suite works |
| [`tests/playwright/README.md`](../tests/playwright/README.md) | How the Playwright suite works |
| [`docs/REDUCING_STORAGE.md`](REDUCING_STORAGE.md) | What's taking up space and how to safely shrink it |

---

## 1. System at a glance

Smart Flight Catering lets a passenger order meals from their own phone and lets cabin crew and catering staff manage those orders live. Everything runs from **one laptop on a local Wi-Fi network**: one Node.js process, one SQLite file, no cloud services.

| Property | Value |
|---|---|
| Style | Monolith: one process serves the REST API, WebSockets, and the static web pages |
| Backend | Node.js 22 (needs 20.9 or newer), Express 4, Socket.IO 4 |
| Database | SQLite through `better-sqlite3` (synchronous, WAL mode, foreign keys on) |
| Frontend | Plain JavaScript ES modules, CSS variables, no framework, no build step |
| Realtime | Socket.IO over WebSocket, with HTTP long-polling fallback |
| Optional AI | Google Gemini through its REST API |
| Capacity tested | 300 simultaneous simulated passengers, 0 failures |
| Network | LAN only, plain HTTP, port 3000 by default |

Three kinds of people use it, through one set of pages:

| Role | Gets in by | Uses |
|---|---|---|
| Passenger | Scanning the QR code, no login | `order.html` |
| Cabin crew | 6-digit passkey, checked by the server | `crew.html`, `a350.html?mode=crew`, `qr.html` |
| Admin / catering staff | Same passkey as crew | `admin.html` |

---

## 2. Component map

```
 PASSENGER PHONE              CREW TABLET / LAPTOP               ADMIN BROWSER
 order.html, a350.html        crew.html, qr.html, a350.html      admin.html
        |                              |                               |
        |   HTTP (REST, JSON)  +  WebSocket (Socket.IO)                |
        +--------------------------+-----------------------------------+
                                   |
                                   v
 +------------------------------------------------------------------------+
 |                     ONE NODE.JS PROCESS  (API/server.js)               |
 |                                                                        |
 |   HTTP server --> Express app (API/app.js)        Socket.IO server     |
 |                       |                           (API/realtime)       |
 |   middleware: compression, JSON body (100 kb),          |              |
 |               static files, rate limiters, crewAuth     | emits after   |
 |                       |                                 | each commit   |
 |   routes  ->  controllers  ->  models  ----------------+              |
 |                                   |                                    |
 |                                   +--> services: geminiClient,         |
 |                                        imageService, exportService,    |
 |                                        networkService, aiConfig        |
 +--------------+---------------------------------+-----------------------+
                |                                 |
                v                                 v
   better-sqlite3 (sync, WAL)           Google Gemini API
   DATABASE/catering.sqlite             (optional, outbound HTTPS only)
                |
                v
   WEB/images/menu/*.webp  + thumb/     (files on disk, served statically)
```

Everything inside the box is one operating-system process. There is no message broker, cache, reverse proxy, container, or second server.

---

## 3. Backend architecture

### 3.1 Layering

Each request passes through the same layers. Each layer has one job, and the rule is that a layer only calls the one below it.

| Layer | Folder | Job | Must not |
|---|---|---|---|
| Routes | `API/routes/` | URL to handler mapping, attach rate limiters and auth | Contain logic |
| Controllers | `API/controllers/` | Read the request, call a model, shape the HTTP response and status code | Write SQL |
| Models | `API/models/` | SQL and business rules | Know about HTTP |
| Database | `API/db/` | Connection, schema, seeding, migrations | |
| Services | `API/services/` | Side-effecting integrations: AI, images, exports, network discovery | |
| Middleware | `API/middleware/` | Crew token check, central error handler | |
| Realtime | `API/realtime/socket.js` | Socket.IO setup, rooms, emit helpers | |
| Data | `API/data/` | Seed data and static layouts (seat grid, fleet, menu catalog, condition rules) | |

Express 4 does not catch errors from `async` handlers by itself, so handlers are wrapped in a small `wrap()` helper that forwards failures to `errorHandler`. Errors are thrown as `HttpError(status, message)` and come out as `{ "error": "message" }`.

### 3.2 Boot sequence (`API/server.js`)

1. Load `.env` with `dotenv`.
2. Require `db/connection.js`. This opens the SQLite file, sets `journal_mode=WAL` and `foreign_keys=ON`, and runs `schema.sql`. The schema file is idempotent (`CREATE TABLE IF NOT EXISTS`), so this is safe on every start.
3. Run seeding and migrations (`db/seed.js`, `db/migrate.js`). Anything that changes an existing table is guarded by a `PRAGMA table_info` check or a flag in the `meta` table, so it runs once and is safe to repeat.
4. Build the Express app and attach it to an `http.Server`.
5. Attach Socket.IO to the same HTTP server.
6. Listen on `HOST:PORT` (default `0.0.0.0:3000`).
7. Print a startup banner: every LAN address, the passenger URL, and whether AI is `ON` or `MISSING`.

### 3.3 Why synchronous SQLite matters

`better-sqlite3` is synchronous. A transaction in a request handler runs start to finish without another request interleaving on the same process. This is what makes the stock check in `orderModel.placeOrUpdateOrder` safe without any locking code: read how many portions are used, compare to the limit, insert the order, all in one uninterrupted transaction. It was tested with 120 people racing for 20 portions: exactly 20 succeeded, 100 received a clean "sold out".

The trade-off is that SQLite allows many readers but one writer, and the process is one machine. That is comfortable for hundreds of users and is the main scaling ceiling (see section 9).

### 3.4 Authentication and authorisation

There are three identity levels, each enforced on the server:

| Level | Proof | Where checked |
|---|---|---|
| Public | None | Nothing |
| Crew / admin | `Authorization: Bearer <token>` from `POST /api/crew/login` | `middleware/crewAuth.js` (`requireCrew`) |
| Order owner | `x-order-token: <edit_token>` header | `orderModel` / `orderController` |

- **Crew login:** the passkey (`CREW_PASSKEY`, default `123490`) is compared on the server. A correct passkey returns a random token, kept in a server-side in-memory map and valid for 12 hours. Login is limited to 10 attempts a minute per IP.
- **Order ownership:** when an order is first placed the server returns a random 32-hex `edit_token`. The phone stores it in `localStorage` and sends it on every later read or edit. Without it, you cannot read or change that order.
- **Passenger privacy:** a passenger can read or subscribe to only their own seat. Stored seat conditions and the full seat list (with health data) are crew-only; the public seat list returns layout only.

The crew passkey gate used to be frontend-only. It was moved to the server when passengers' phones began reaching the same server, because anyone on the Wi-Fi could otherwise have called the crew endpoints directly.

### 3.5 Rate limits (`express-rate-limit`, per IP, per minute)

| Endpoint group | Limit | Setting |
|---|---|---|
| Crew login | 10 | fixed |
| Place or edit an order | 60 | `ORDER_RATE_LIMIT` |
| AI suggestions | 6 | `AI_RATE_LIMIT` |

Counters live in memory and reset on restart. If every passenger shared one NAT address they would share one limit; on a normal LAN each phone has its own.

### 3.6 Realtime (`API/realtime/socket.js`)

The design rule: **REST is authoritative, WebSockets only announce.** Every change is an HTTP request. After the database commit succeeds, the server emits an event. A client that misses an event (bad Wi-Fi, a sleeping phone) loses nothing, because pages re-fetch from REST every time they reconnect.

| Room | Who joins | How |
|---|---|---|
| `crew` | Crew and admin | Handshake `auth: { token }` with a valid crew token |
| `seat:<id>` | The one passenger at that seat | `join:seat {seatId, token}` and the `edit_token` must match, acknowledged with `{ok}` |

| Event | Sent to | Meaning |
|---|---|---|
| `order:upserted` | `crew` and that seat's room | An order was created, edited, or changed status |
| `order:deleted` | `crew` and that seat's room | A seat was released |
| `menu:changed` | Everyone | Availability, stock, or the menu changed; clients re-fetch |

Privacy under load was checked: no passenger ever received another seat's order.

### 3.7 AI suggestions (optional)

```
Passenger taps "Suggest meals"
        |
POST /api/meal/recommend  { seatNumber, haulType, conditions[], selectedMeals[] }
        |
aiConfig.isAiConfigured()? --no--> 503 ai_not_configured  (UI shows a gentle note)
        | yes
recommendationModel: build the list of dishes this passenger could actually order
   (right class + haul, not sold out, no health conflict)
        |
geminiClient.getMealRecommendation(): prompt -> Gemini -> extractJson()
   up to 2 attempts if the reply is unreadable
        |
filter result: keep only meal ids that were in the list we sent
        |
{ recommendedMeals[ up to 3 ], summary, confidence }
```

Key properties:

- **Optional by design.** With no key set, the AI button hides, the admin page shows a banner, and every other feature works. `GET /api/features` tells the frontend which state it is in.
- **Never trusts the model on facts.** The server discards any `mealId` that was not in the menu it supplied, so the model cannot invent a dish or suggest one that is blocked.
- **Tolerant parsing.** `extractJson` accepts bare JSON, JSON in a markdown code fence, or JSON with a sentence around it. It rejects truncated or list-less replies rather than guessing.
- **Privacy.** The endpoint does not read stored seat data. It uses only the conditions sent in the request.
- **Configuration:** `GEMINI_API_KEY`, optional `GEMINI_MODEL`.

### 3.8 Images (`services/imageService.js`, `API/scripts/optimizeMenuImages.js`)

- Uploads go through `multer` (memory storage, 5 MB, one file, PNG/JPG/WebP).
- `sharp` first decodes the file to prove it is a real image, then writes a 640 px WebP and a 96 px thumbnail under `WEB/images/menu/` using a random UUID name. Originals are never served.
- Source photos supplied by the owner live in `assets/menu-originals/`. `npm run optimize-images` converts them. About 70 MB of originals became about 0.85 MB served.
- Static images are served with long cache headers and gzip is on for everything else.

### 3.9 Reports and export

- `models/reportModel.js` computes KPIs, per-category and per-dish demand, status counts, hourly order times, and stock used against stock available, all from SQL on demand.
- `services/exportService.js` builds a 4-sheet Excel workbook (`exceljs`) and a PDF (`pdfkit`). Names are written as plain strings, so a spreadsheet formula typed into a name stays as text.
- `qrController` and `networkService` produce the passenger QR code (SVG or PNG via `qrcode`) and list the machine's LAN addresses, best guess first. `PUBLIC_URL` overrides the guess.

---

## 4. Data architecture

### 4.1 Relationships

```
seats (313) --< seat_conditions >-- health_conditions --< condition_restrictions >-- restriction_tags
   |  \                                                                                     |
   |   seat_preferences (legacy columns + haul/meal fields)                   menu_item_tags
   |                                                                                        |
   +--(1:1)-- orders --< order_items >-- menu_items >-- menu_sections ----------------------+
                 |
                 +--< order_conditions    (snapshot of what was declared at order time)
```

### 4.2 Tables

| Table | Holds | Notable rule |
|---|---|---|
| `seats` | 313 seats of an A350-900 | First 1-6, Business 7-14, Economy 15-43 |
| `seat_preferences` | Legacy per-seat saved extras | The old 13 condition columns are unused; `haul_length` and meal fields are still read by the crew seat panel |
| `seat_conditions` | A seat's saved health conditions | Single source of truth for saved conditions |
| `health_conditions` | The 13 built-in plus custom conditions | Built-ins cannot be deleted; can be disabled |
| `restriction_tags` | Ingredient and nutrition tags (egg, dairy, high_sodium...) | 14 built-in plus custom |
| `condition_restrictions` | Which tags a condition forbids | The core of health blocking |
| `menu_sections` | Class x flight length x section name | 3 x 3 combinations |
| `menu_items` | 88 dishes | `category`, `is_available`, `stock_qty` (NULL = unlimited), `tags_reviewed`, `image_url` |
| `menu_item_tags` | Tags each dish carries | Keyword-inferred at first seed, then editable |
| `orders` | One live order per seat | `seat_id UNIQUE`; status check constraint; secret `edit_token` |
| `order_items` | Dishes in an order | Primary key `(order_id, category)` enforces one dish per category |
| `order_conditions` | Conditions declared at order time | Snapshot with no foreign key, so later renames or deletes do not rewrite history |
| `meta` | One-off migration flags | |

### 4.3 Integrity rules the database itself enforces

- One order per seat (`UNIQUE`), one dish per category per order (composite primary key).
- Status can only be `pending`, `preparing`, `prepared`, `delivered`, or `completed` (`CHECK`).
- Foreign keys are on. Deleting an order removes its items and conditions. A dish that is on any order cannot be deleted; the admin gets a 409 and is told to mark it unavailable instead.

### 4.4 The database is the source of truth

On first start, `menuCatalog.js` and `healthConditions.js` seed the tables. After that, **edits in the admin area are authoritative** and are never overwritten at startup. (One bug of this kind was fixed: startup used to reset admin-uploaded photos.) Never re-seed a running system by wiping tables; orders reference menu rows.

### 4.5 Files that live outside the database

| Path | What | In backups? |
|---|---|---|
| `DATABASE/catering.sqlite` (+ `-wal`, `-shm`) | The data | Yes, via `npm run backup` |
| `WEB/images/menu/*.webp`, `thumb/` | Dish photos, including admin uploads | **No.** Copy this folder yourself when moving machines |
| `DATABASE/backups/` | Backup files | n/a |

SQLite runs in WAL mode, so recent writes sit in the `-wal` file. **Never copy the `.sqlite` file by hand while the server runs.** `npm run backup` uses SQLite's online backup API and is safe at any time.

---

## 5. Business rules the system enforces

These all live on the server, in `models/orderModel.js` and `models/compatibilityModel.js`, in one transaction. The frontend repeats some of them only for a nicer experience; it is never the guard.

1. **The seat must exist, and the cabin class comes from the seat**, never from the client. Otherwise someone in 40C could claim First class.
2. **Declared conditions:** unique, active, and at most 5 (`MAX_CONDITIONS`).
3. **At least one dish, at most one per category** (snack, breakfast, lunch, dinner, beverage).
4. **Each dish must belong to that seat's class and flight length** and match the category it was submitted under.
5. **Not sold out:** the dish is available and portions used (other orders' items; the editing passenger's own pick is excluded) are below `stock_qty`.
6. **No health conflict:** if a dish carries any tag that a declared condition forbids, the order is refused with HTTP 422 and a readable reason, for example "Contains eggs: not suitable with Eggs."
7. **Editing:** only the holder of the `edit_token` may change an order (else 403), and only while it is `pending` (else 409).
8. **Status** can move between any two of the five states, so crew can undo a mistake.
9. After a successful order, the seat's saved conditions and flight length are mirrored so the crew seat map stays consistent.

**Safety caveat.** Allergen tags on the 88 seeded dishes were inferred by keyword from names and descriptions, and every one is flagged "needs review" in admin. The system blocks on these tags, so they are only as reliable as that review. Until a catering specialist signs them off, treat blocking as a helpful aid, not medical certification. The portal tells passengers with severe allergies to inform the crew.

---

## 6. Frontend architecture

No framework and no bundler. Each page is an HTML file that loads one entry module, which imports small shared modules. Browsers load them natively as ES modules.

| Page | Entry module | Audience |
|---|---|---|
| `index.html` | `roleSelect.js` | Everyone: pick Customer or Cabin Crew (passkey modal) |
| `order.html` | `order.js`, `orderApi.js`, `recommendApi.js` | Passengers, also the QR target |
| `a350.html` | `app.js`, `seatGrid.js`, `crewPanel.js` | Seat picker for passengers; `?mode=crew` for crew |
| `crew.html` | `crew.js`, `crewApi.js` | Crew order board |
| `admin.html` | `admin.js`, `adminMeals.js`, `adminConditions.js`, `adminReports.js`, `adminApi.js`, `adminUi.js` | Admin tabs: Meals, Health rules, Reports |
| `qr.html` | `qr.js` | Printable QR sheet and address picker |
| `menu.html` | `menu.js`, `menuApi.js` | Read-only dining menu |
| `fleet.html` | `home.js` | Aircraft chooser (only A350-900 is built) |

Shared modules: `api.js` (fetch wrapper), `crewAuth.js` and `crewNav.js` (token handling and the shared crew navigation bar), `util.js`, and `theme.js` (light/dark).

Conventions worth knowing:

- Every page has an `*Api.js` wrapper around `fetch`, so URL strings live in one place.
- Output is escaped consistently before it is placed in the page; this is the main XSS defence.
- Dark mode works through CSS variables switched by a `data-theme` attribute, starting from the system preference and remembered in `localStorage`. All hard-coded colours were replaced with variables, and contrast was audited across 13 pages in both themes.
- Layouts are mobile first, with one column for phones and a table on desktop that collapses to stacked cards on narrow screens. Checked from 340 px to 1920 px.
- Dish photos use `loading="lazy"` and `decoding="async"`, and the order page uses a 3:2 frame so photos are not squashed or blurred.
- Live pages re-render on socket events, debounced where heavy (reports refresh at most about every 1.5 s).

---

## 7. Infrastructure and deployment

### 7.1 Topology

```
                      +------------------------------+
                      |   Host laptop (Windows 11)   |
                      |   Node.js 22, port 3000      |
                      |   DATABASE/catering.sqlite   |
                      +---------------+--------------+
                                      |  private Wi-Fi / hotspot (WPA2/3)
              +-----------------------+------------------------+
              |                       |                        |
        Passenger phones       Crew tablets/laptops       Admin laptop
        http://<laptop-ip>:3000/order.html   (all just a browser)
                                      |
                                      | outbound HTTPS only, optional
                                      v
                          Google Gemini API
```

There is no server farm, hosted database, or CDN. The only outbound traffic is `npm install` and, if enabled, AI calls.

### 7.2 What runs where

| Item | Where | Notes |
|---|---|---|
| Node process | The host laptop | Started with `npm start`; `npm run dev` adds auto-restart for development |
| SQLite file | `DATABASE/` on the host | Git-ignored |
| Photos | `WEB/images/menu/` on the host | Served by Express |
| Secrets | `.env` on the host | Git-ignored; `.env.example` documents every setting |
| Passenger QR code | Generated on demand | Encodes `PUBLIC_URL` or the best-guess LAN address |

### 7.3 Configuration (`.env`)

| Variable | Default | Meaning |
|---|---|---|
| `GEMINI_API_KEY` | none | AI key; missing or `your-key-here` means AI is off |
| `GEMINI_MODEL` | `gemini-flash-lite-latest` | Gemini model id |
| `GEMINI_ALLOW_INSECURE_TLS` | off | Skip TLS checks for AI calls only (for SSL-inspecting proxies); prefer `NODE_EXTRA_CA_CERTS` |
| `CREW_PASSKEY` | `123490` | Crew and admin passkey. **Change it** |
| `HOST` | `0.0.0.0` | Bind address |
| `PORT` | `3000` | Port |
| `PUBLIC_URL` | auto-detected | Address embedded in the QR code |
| `MAX_CONDITIONS` | `5` | Maximum declared conditions |
| `ORDER_RATE_LIMIT` | `60` | Orders per IP per minute |
| `AI_RATE_LIMIT` | `6` | AI requests per IP per minute |
| `DATABASE_PATH` | `DATABASE/catering.sqlite` | Used by the tests to give each run a throwaway database |
| `NODE_ENV` | unset | Set to `production` for Express optimisations |

### 7.4 Setting up a new machine

1. Install Node 22 LTS (20.9 or newer) and Git.
2. `git clone https://github.com/ZypherMex/PJT-smart-flight-catering`, then `git checkout mainrepofrfr`.
3. `npm install`.
4. Copy `.env.example` to `.env`; set `CREW_PASSKEY` and, if wanted, the AI key.
5. `npm start`. Check the banner for the passenger URL and `AI meal suggestions: ON` or `MISSING`.
6. Open the port to the local network once (admin PowerShell):
   `netsh advfirewall firewall add rule name="Smart Catering 3000" dir=in action=allow protocol=TCP localport=3000 profile=private`
7. Sign in as crew, open **QR**, print the code.

### 7.5 Day-to-day operation

| Task | Command |
|---|---|
| Start | `npm start` |
| Develop with auto-restart | `npm run dev` |
| Back up the database (safe while running) | `npm run backup`, writes to `DATABASE/backups/` |
| Restore | Stop the server, copy the backup over `DATABASE/catering.sqlite`, delete the `-wal` and `-shm` files |
| Move to another laptop | A backup file plus a copy of `WEB/images/menu/` |
| Add or replace a dish photo | Upload in admin, or drop the original in `assets/menu-originals/` and run `npm run optimize-images` |
| Keep it running | A process manager such as `pm2 start API/server.js --name catering` |
| Logs | Standard output only |

On Windows, stop a stuck server with `taskkill //F //PID <pid>` using the PID from `netstat -ano`.

### 7.6 What is not in place

No CI/CD pipeline, containers, infrastructure as code, monitoring or alerting, log shipping, separate dev/staging/production environments, HTTPS, or release process. These are listed with priorities in `HANDOVER.md` sections 17 to 19.

---

## 8. Quality infrastructure

### 8.1 Two end-to-end suites, same 40 cases

`docs/TEST_PLAN.md` has 40 test cases in 9 sections. Both suites automate the same cases, with the same row numbers and the same file-per-section layout, and both share one `tests/shared/` (server + database helpers) and one `tests/fixtures/` (upload files):

```
 npm run test:selenium                         npm run test:playwright
        |                                              |
        v                                              v
 node:test runner  (3 files at a time)          @playwright/test (3 files at a time)
        |                                              |
        +-- tests/selenium/0N-*.test.js                +-- tests/playwright/0N-*.spec.js
                |                                              |
                +--> tests/selenium/support/driver.js          Playwright's own browser control
                |       Selenium WebDriver + headless Chrome   (no driver layer needed)
                |       viewports: desktop 1280x900, phone 390x844, tablet 820x1100
                |
                +--> tests/selenium/support/elements.js        (not needed: Playwright's
                |       click/type/wait helpers that retry      locators already retry)
                |
                +--> tests/shared/testServer.js  <-------------+  starts a real copy of the
                |       own port per file (41xx Selenium, 42xx Playwright)       server, own
                |       own throwaway SQLite under tests/.tmp/                   throwaway DB
                |
                +--> tests/shared/db.js  <----------------------+  direct SQLite seeding/reset
```

Run both, one after the other: `npm test`. `npm run test:selenium` / `npm run test:playwright` run just one. See `tests/selenium/README.md` and `tests/playwright/README.md` for the gotchas specific to each tool.

| Property | Detail |
|---|---|
| Tooling | `selenium-webdriver` 4.51 with Selenium Manager (downloads the matching chromedriver automatically) and Node's built-in test runner |
| Coverage | 40 test-plan rows across 9 files; row 37 (real phone scanning the QR) is skipped because it cannot be automated |
| Last run | 37 passed, 1 skipped, 0 failed, about 23 seconds |
| Isolation | Every file runs its own server on its own port with its own database; the real `DATABASE/` is never touched |
| Watching it | `HEADLESS=false node --test tests/selenium/02-passenger-ordering.test.js` |
| Concurrency | Capped at 3 files at once; running all 9 at once overloaded the dev laptop |

The AI tests start a second server with the AI key blanked, to test the "AI unavailable" state for real instead of faking it in the browser.

### 8.2 Earlier verification

Before the suite existed, each build phase was verified with throwaway scripts (Playwright, `socket.io-client`, direct `fetch`), run and deleted. Their results are recorded in `HANDOVER.md` section 16. They covered auth on every protected route, validation codes, health blocking, stock races, ownership tokens, realtime delivery and privacy, idempotent migrations, export contents, QR decoding, colour contrast, responsive layouts, and load.

### 8.3 Measured performance (localhost, one Node process, Windows laptop)

| Scenario | Result |
|---|---|
| 305 simultaneous live connections | Opened in about 236 ms |
| 300 passengers load the menu and order at the same instant | About 972 ms for the whole wave, order p95 385 ms, 0 failures |
| 300 simultaneous status changes | About 339 ms total |
| 120 people racing for 20 portions | Exactly 20 succeed, 100 get "sold out" |
| With 300 orders: crew list / report / Excel / PDF | 8 ms / 4 ms / 115 ms / 183 ms |

### 8.4 Not covered

A real phone on real Wi-Fi, other browsers, screen readers, long soak runs, 500 or more users, and a repeatable load test (the 300-passenger run was a one-off script).

---

## 9. Constraints, risks and scaling limits

| Constraint | Consequence | Way out |
|---|---|---|
| SQLite has one writer | Fine for hundreds of users; not for thousands or several servers | Move to PostgreSQL |
| One process on one machine | No failover; a crash disconnects clients, but they reconnect and re-sync, and nothing stored is lost | `pm2`, or a second machine with a shared database |
| Crew tokens and rate-limit counters are in memory | Everyone is signed out on restart | Signed tokens or a shared store |
| Plain HTTP | Tokens and health data are readable by anyone sniffing the Wi-Fi | Isolated WPA2/3 network, or a TLS reverse proxy |
| Shared crew passkey; admin equals crew | No per-person accountability | Per-user accounts and a separate admin role |
| Allergen tags unreviewed | Blocking is only as good as the tags | Human review before real use |
| No flight entity | Orders are not tied to a specific flight, and the passenger picks the flight length | Add flights and order history |

A full security audit (16 findings) and a 20-item technical-debt register are in `HANDOVER.md` sections 12 and 18.

---

## 10. Repository map

```
API/
  server.js            boot, banners, http + Socket.IO
  app.js               middleware stack and route mounting
  config.js            MAX_CONDITIONS
  db/                  connection.js, schema.sql, seed.js, migrate.js
  data/                seatGrid, aircraftFleet, menuCatalog, healthConditions, diningMatrix (legacy, still backs the randomize tool)
  routes/              one file per area
  controllers/         HTTP layer
  models/              SQL and business rules
  services/            geminiClient, aiConfig, imageService, exportService, networkService
  middleware/          crewAuth, errorHandler
  realtime/socket.js   rooms and emitters
  utils/               HttpError, images
  scripts/             backupDatabase.js, optimizeMenuImages.js
WEB/
  *.html               index, fleet, a350, menu, order, crew, admin, qr
  js/                  page modules and shared helpers
  css/                 style (base + dark theme), order, crew, admin, reports, qr
  images/menu/         36 dish photos (.webp) + thumb/
assets/menu-originals/ full-size source photos (not served)
DATABASE/              catering.sqlite (git-ignored) and backups/
docs/                  ARCHITECTURE, PROJECT_SUMMARY, HANDOVER, TEST_PLAN, cover_page.html
tests/
  selenium/            Selenium suite (9 files + support/)
  playwright/          Playwright suite, same 9 sections + support/
  shared/              testServer.js, db.js — used by both suites
  fixtures/            sample-dish.png, not-an-image.txt — used by both suites
.env.example           every setting, documented
```

About 8,500 lines of hand-written application code, plus the test suites.

---

## 11. API surface

Auth legend: **Public**, **Crew** (bearer token), **Owner** (`x-order-token`).

| Area | Endpoints |
|---|---|
| Crew session | `POST /api/crew/login` (Public, 10/min), `GET /api/crew/session` (Crew) |
| Layout | `GET /api/fleet`, `GET /api/seat-grid-config`, `GET /api/seats` (Public layout, Crew full), `GET /api/seats/:id` |
| Seat extras | `GET/PUT /api/seats/:id/preferences`, `POST /api/seats/randomize-preferences` (Crew) |
| Health | `GET /api/health-conditions` |
| Ordering | `GET /api/portal/menu`, `POST /api/orders`, `GET /api/orders/seat/:id` (Owner) |
| Crew orders | `GET /api/orders`, `PATCH /api/orders/:id/status`, `DELETE /api/orders/:id` (Crew) |
| AI | `POST /api/meal/recommend` (6/min), `GET /api/features` |
| QR / network | `GET /api/qr.svg`, `GET /api/qr.png`, `GET /api/server-info` (Crew) |
| Admin meals | `GET/POST /api/admin/meals`, `PUT/DELETE /api/admin/meals/:id`, `POST/DELETE /api/admin/meals/:id/image` |
| Admin rules | `GET/POST /api/admin/conditions`, `PUT/DELETE .../:id`, `POST/DELETE /api/admin/tags` |
| Reports | `GET /api/admin/reports/summary`, `GET /api/admin/export/orders.xlsx`, `.pdf` |
| Legacy | `GET /api/menu/:class/:haul` (the read-only Dining page) |

Status codes used: 400 bad input, 401 or 403 not allowed, 404 not found, 409 conflict (edit after preparing, delete a dish on an order), 422 health conflict, 429 rate limited, 502 AI failure, 503 AI not configured. The full table with request bodies is in `HANDOVER.md` section 9.

## Menu rules (changed 2026-12-09)

These replace any older description in this document.

- First and Business share one menu; Economy has its own. Duplicate copies of a dish are shown once.
- Flight length no longer limits dishes. The admin chooses which of breakfast, lunch and dinner are served; snacks and drinks are always offered.
- Alcohol is blocked unless the passenger selects "Wine". Wine cannot be combined with Halal and does not count towards the condition limit.
- Sodium tags are estimates from dish names and still need staff review.
- AI suggestions return a ranked list with reasons, with no score or confidence value.
