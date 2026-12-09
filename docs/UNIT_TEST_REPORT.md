# Unit Test Report: Smart Flight Catering

**Run date:** 10 December 2026. **Branch:** `fresh-start`. **Executed by:** automated test runners (Node's built-in test runner for the unit tests, Playwright and Selenium for the browser tests). **Nothing in this report was tested by a person.** Section 7 is a manual checklist for a person to complete; its result columns are empty on purpose.

## 1. Scope

| Level | What it tests | Tool | Location | How to run |
|---|---|---|---|---|
| **Unit** | Business rules and data logic called directly, no web server and no browser | `node:test` (built into Node 22) | `tests/unit/` | `npm run test:unit` |
| End-to-end | The whole system through a real browser | Playwright | `tests/playwright/` | `npm run test:playwright` |
| End-to-end | The same behaviours with a second tool | Selenium | `tests/selenium/` | `npm run test:selenium` |

Before this report the project had only end-to-end tests. The unit suite was added now so that the rules behind the reported bugs (cabin limits, allergens, health blocks, seat ownership, clear-all) can be checked in milliseconds and pinpoint the failing function.

**Unit test design.** `tests/unit/support/seededDb.js` points the app at a throw-away SQLite file and runs the same start-up steps as `API/server.js` (seat table, menu import, migrations, tagging), so the models are tested against a database built the way a real one is. Real data is never touched.

## 2. Environment

| Item | Value |
|---|---|
| Machine | Windows 11 Home |
| Node.js | v22.14.0 |
| Database | SQLite through `better-sqlite3`, new temporary file per test file |
| Browser for E2E | Brave (Chromium) through Playwright; Selenium with its own driver |

## 3. Results at a glance

| Suite | Tests | Passed | Failed | Skipped | Time |
|---|---|---|---|---|---|
| Unit (`node:test`) | 31 | 31 | 0 | 0 | about 0.2 s |
| Playwright | 52 | 51 | 0 | 1 | about 15 s |
| Selenium | 38 | 37 | 0 | 1 | about 60 s |
| **Total** | **121** | **119** | **0** | **2** | |

The two skipped tests are the same manual step in each tool: scanning the QR code with a real phone on the same Wi-Fi. A browser cannot do that, so it is in the manual checklist (M-11).

## 4. Unit test cases and results

All results below are from the automated run. "Bug" links to [BUG_REPORT.md](BUG_REPORT.md).

### 4.1 Cabin ordering limits: `tests/unit/orderRules.test.js` (pure logic)

| ID | Test | Input | Expected | Result | Bug |
|---|---|---|---|---|---|
| U-01 | First Class limit | 5 mains, then 6 mains | 5 accepted, 6 refused | Pass | R-14 |
| U-02 | Business limit by flight length | 1 and 2 mains on short haul; 2 and 3 on long haul | Short: 1 ok, 2 refused. Medium and long: 2 ok, 3 refused | Pass | R-14 |
| U-03 | Business appetisers | 2 appetisers; main + 2 appetisers on short and long haul; 1 appetiser | 2 appetisers = 1 meal; main + 2 refused on short, accepted on long; 1 appetiser accepted | Pass | R-14 |
| U-04 | Economy | 1 and 2 mains; main + 2 appetisers; 3 appetisers | 1 main ok, 2 refused; main + 2 appetisers ok; 3 appetisers refused | Pass | R-14 |
| U-05 | Free extras | main + 6 snacks + 6 drinks + 4 sides + 3 bread (Economy) | Accepted | Pass | R-14 |
| U-06 | Sweets follow meals | 2 mains + 2 desserts; 1 main + 2 desserts (Business long haul) | First accepted, second refused | Pass | R-14 |
| U-07 | Dish with no course | 2 dishes with no course (Economy) | Counted as mains, so refused | Pass | R-14 |
| U-08 | Rule text | `getRules` for each cabin | 5, 2, 1 meals; Economy appetiser limit 2 | Pass | R-14 |

### 4.2 Allergens and health tags: `tests/unit/allergens.test.js` (no database)

| ID | Test | Expected | Result | Bug |
|---|---|---|---|---|
| U-09 | Stir-fried Vegetable Noodles | Tagged gluten, soy and sesame | Pass | R-26b |
| U-10 | Prawns and lobster | Tagged fish; no shellfish tag or Shellfish allergy exists | Pass | R-29 |
| U-11 | Masala Dosa | Not tagged dairy, egg or gluten | Pass | D-03 |
| U-12 | Champagne | Only the alcohol tag, whatever its tasting notes say | Pass | R-10 |
| U-13 | Dishes not on the hand-checked list | Keyword rules still tag almond (tree nut) and peanut | Pass | R-26a |
| U-14 | Hand-checked list contents | Every tag in it is a known allergen tag | Pass | R-26b |
| U-15 | **Completeness** | Every food and soft-drink dish in the Emirates menu has an entry in the hand-checked list | Pass | R-26b |
| U-16 | Condition rules | Vegetarian forbids meat, fish; Halal forbids pork, alcohol; Wine forbids nothing | Pass | R-10 |

### 4.3 Models on a seeded database: `tests/unit/database.test.js`

| ID | Test | Expected | Result | Bug |
|---|---|---|---|---|
| U-17 | Fresh database | File is the temp database; no orders | Pass | method |
| U-18 | Row 43 | Seats 43C to 43G exist; 43A and 43B do not | Pass | R-05, R-06 |
| U-19 | Condition limit | 3 conditions accepted; a 4th refused; Wine does not count; Wine + Halal refused | Pass | R-28, R-10 |
| U-20 | Chicken Kebab, high blood pressure | At least one *high sodium* conflict | Pass | R-07 |
| U-21 | Alcohol | Champagne conflicts with no conditions; no conflict once "Wine" is chosen | Pass | R-10 |
| U-22 | Peanut allergy | Chocolate Pecan Cake is blocked | Pass | R-26a |
| U-23 | Shared and separate menus | First list equals Business list; Economy has dishes the others lack | Pass | R-08 |
| U-24 | Economy portal menu | No `premiumOnly` dish; every dish is an Economy dish | Pass | R-22 |
| U-25 | Allergens in the menu | Every portal dish carries an `allergens` array; noodles have the Soy tag in the database | Pass | R-26a, R-26b |
| U-26 | Courses on the menu page | Public menu data has main and dessert courses; the Dinner section contains sweets as separate courses | Pass | R-25 |
| U-27 | Photo name matching | `dishSlug` gives `crepes-with-custard` and `beetroot-apple-celery-and-ginger-drink` | Pass | R-16 |
| U-28 | **One device per seat** | Claim returns a token; same token keeps it; another token gets 409 `seat_taken`; only the holder can release; seat is free after release | Pass | R-21 |
| U-29 | **Owner-only ordering** | Intruder gets 403; owner's order is stored; after the order is completed the seat still refuses others (claim 409, order 403) | Pass | R-21 |
| U-30 | **Limits at the model level** | Two Economy mains are refused with code `order_limit` | Pass | R-14 |
| U-31 | **Clear All Seats** | Orders, seat claims, seat conditions and seat preferences tables are all empty afterwards | Pass | R-23 |

## 5. Code coverage of the unit suite

Measured with `node --test --experimental-test-coverage`. This is line coverage of the unit suite only (the browser tests are not counted).

| File | Lines | Branches | Functions |
|---|---|---|---|
| `API/models/orderRules.js` | 100 % | 93 % | 100 % |
| `API/data/healthConditions.js` | 100 % | 100 % | 100 % |
| `API/data/dishAllergens.js` | 100 % | 100 % | 100 % |
| `API/models/allergens.js` | 100 % | 93 % | 100 % |
| `API/models/menuDishes.js` | 100 % | 80 % | 100 % |
| `API/db/migrate.js` | 92 % | 87 % | 94 % |
| `API/models/orderModel.js` | 84 % | 55 % | 79 % |
| `API/models/compatibilityModel.js` | 81 % | 100 % | 71 % |
| `API/models/menuModel.js` | 76 % | 100 % | 80 % |
| `API/models/healthConditionModel.js` | 68 % | 91 % | 71 % |
| `API/models/seatModel.js` | 45 % | 100 % | 33 % |
| **All files measured** | **92 %** | **82 %** | **91 %** |

The branch coverage of `orderModel.js` (55 %) is the weakest figure: the unit tests do not yet cover the "order is already being prepared" refusal, sold-out dishes, or health-conflict rejections at order time. The Playwright suite covers those from the browser side (rows 15, 16 and 17).

## 6. End-to-end results by area

Both browser suites follow the numbered rows of [TEST_PLAN.md](TEST_PLAN.md) and run against their own test server and database.

| Area | Playwright file | Selenium file | Result |
|---|---|---|---|
| Entry and access | `01-entry-access` | `01-entry-access` | Pass |
| Passenger ordering | `02-passenger-ordering` | `02-passenger-ordering` | Pass (row 14 now expects "already taken") |
| Health and safety | `03-health-safety` | `03-health-safety` | Pass |
| Crew dashboard | `04-crew-dashboard` | `04-crew-dashboard` | Pass |
| Admin | `05-admin` | `05-admin` | Pass |
| Reports and export | `06-reports-export` | `06-reports-export` | Pass |
| AI suggestions | `07-ai-suggestions` | `07-ai-suggestions` | Pass |
| QR and network | `08-qr-network` | `08-qr-network` | Pass (phone scan skipped) |
| Platform (dark mode, phone width) | `09-platform` | `09-platform` | Pass |
| Cabin limits (new) | `10-order-rules` | none | Pass |
| Sessions and seats (new) | `11-session-seats` | none | Pass |

## 7. Manual verification checklist (to be completed by a person)

These steps need a human eye or a real phone. **The "Tester result" and "Date / tester" columns are blank: fill them in only after performing the step.** Do not copy the automated results into them.

| ID | Steps | Expected | Bug | Tester result | Date / tester |
|---|---|---|---|---|---|
| M-01 | On a clean machine run `npm ci`, then `npm start` | Installs from the public registry, server starts | R-01 | | |
| M-02 | Open the site on the laptop, scan the QR code on `qr.html` with a phone on the same Wi-Fi | Phone opens the order page (not localhost) | R-02 | | |
| M-03 | Open the order page on two phones of different widths | Page centred; seat map fits the width; no sideways scrolling | R-03, R-04 | | |
| M-04 | On the menu page, open each cabin tab and each flight length | Every combination has Breakfast, Lunch, Dinner and Appetisers; no empty tabs | R-09, R-13 | | |
| M-05 | On the menu page, open First, Long Haul, Dinner | Mains, desserts, cheese and chocolates appear as separate labelled rows | R-25 | | |
| M-06 | As an Economy seat, open the order page | No First or Business dish is listed | R-22 | | |
| M-07 | On phone A pick seat 30G and place an order. On phone B pick 30G | Phone B is told the seat is taken and sees no menu | R-21 | | |
| M-08 | On a new device open the landing page and tap My Order | "You haven't ordered anything yet" | R-18 | | |
| M-09 | On phone A (with an order) tap My Order; then mark the order Completed in the crew board | Status shows, then "Completed ✓" | R-18 | | |
| M-10 | Crew seat map, tap 30G | Panel lists the dishes ordered, the order status and the meal times | R-19, R-20 | | |
| M-11 | Scan the QR code with a real phone camera (the skipped automated test) | Order page opens | R-02 | | |
| M-12 | Crew seat map: press **Clear All Seats**, confirm | All seats empty; open phones return to the seat picker | R-23 | | |
| M-13 | Order board: press **Print all orders (PDF)** | A PDF opens that lists every order | R-24 | | |
| M-14 | Order page: pick a condition set, press Suggest meals, tap a suggestion | Page scrolls to that dish and it flashes; photo visible | R-27 | | |
| M-15 | Open ten dishes at random on the order page | "Contains: ..." matches your own reading of the dish | R-26a, R-26b | | |
| M-16 | Select a 4th health condition | It cannot be selected; counter reads "3 of 3" | R-28 | | |
| M-17 | Declare high blood pressure and look at Chicken Kebab | Dish is greyed out with a sodium reason | R-07 | | |
| M-18 | Choose Halal, then try to choose Wine | Wine cannot be selected together with Halal | R-10 | | |

## 8. Traceability: reported problem to test

| Bug | Unit | Playwright | Selenium |
|---|---|---|---|
| R-05 / R-06 row 43 | U-18 | | |
| R-07 sodium | U-20 | row 16, 17 | row 16, 17 |
| R-08 shared menu | U-23 | | |
| R-10 wine | U-12, U-16, U-19, U-21 | row 17 | row 17 |
| R-14 cabin limits | U-01 to U-08, U-30 | `10-order-rules` (6 tests) | |
| R-21 one device per seat | U-28, U-29 | `11-session-seats` (3 tests), row 14 | row 14 |
| R-22 Economy menu | U-24 | `10-order-rules`, `11-session-seats` | |
| R-23 clear all | U-31 | `11-session-seats` | |
| R-25 courses | U-26 | | |
| R-26 allergens | U-09, U-15, U-25 | `11-session-seats` | |
| R-28 limit of 3 | U-19 | row 10 | row 10 |

## 9. Limitations of this testing

- The unit suite measures logic, not appearance; layout and colour need the manual checklist.
- The allergen tests prove the list is complete and consistent, not that every entry is medically correct. Staff must review it (BUG_REPORT O-02).
- Load was tested in an earlier phase (300 simulated passengers, 0 failures, from the architecture notes); it was not re-run for this report.
- The Selenium suite does not yet have the two newest files (`10`, `11`).
