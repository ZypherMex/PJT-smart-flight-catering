# Bug Report: Smart Flight Catering

Compiled from the project owner's prompts of **8 to 10 December 2026** and from the defects found while fixing them. Each entry gives who found it, what was wrong, why, how it was fixed (with the commit on branch `fresh-start`) and how the fix is checked.

**Summary**

| | Count |
|---|---|
| Items raised by the project owner in prompts (R-01 to R-29, with R-26 split in two) | 30 |
| Of those: defects | 17 |
| Of those: missing features | 6 |
| Of those: changes of rule | 4 |
| Of those: a verification request, a design question, a reversed change | 3 |
| Defects found by the developer while fixing (D-01 to D-09) | 9 |
| Raised items with an automated check | 26 |
| Raised items checked by hand or by eye only (R-01, R-03, R-09, R-27) | 4 |
| Still open (section 4) | 4 |

**Severity scale.** *Critical*: unsafe for a passenger (wrong allergy or medical information). *High*: breaks a main flow or the cabin rules. *Medium*: confusing or wrong output but the flow still works. *Low*: appearance or convenience.

**How to read the "Check" column.** `U` = unit test (`tests/unit`), `P` = Playwright test, `S` = Selenium test, `M` = needs a manual check (see the checklist in [UNIT_TEST_REPORT.md](UNIT_TEST_REPORT.md)).

---

## 1. Problems reported by the project owner

### 1.1 Setup and network (8 Dec)

| ID | Prompt (8 Dec) | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-01 | Install failed; asked how to organise the npm links | Defect | High | `package-lock.json` pointed some packages at a private package-registry address that is not reachable from a normal network, so `npm ci` could not finish. | The lock file was rewritten to the public registry and the unused AI package removed (`2d4c053`) | M (run `npm ci` on a clean machine) |
| R-02 | "The scan is giving me localhost instead of my node ip address" | Defect | High | The QR code encoded the address the page was opened at, which is `localhost` on the laptop; a phone cannot reach that. | The QR code now builds the link from the laptop's network address (`6257e6d`) | P (`08-qr-network`), S |
| R-03 | "Looks out of place ... I want to center everything" | Defect | Low | The customer ordering page was left-aligned while the seat box was centred. | Page centred (`ebef3cb`) | M (visual) |
| R-04 | "Configure the layout ... to match the phone's dimensions" / "auto align with each phone's width" | Defect | Medium | The seat map used a fixed width, so it overflowed on narrow phones. | Seat map scales to the viewport width (`ebef3cb`) | S, P (row 40: no horizontal scrolling at a narrow width) |

### 1.2 Seat map (8 Dec)

| ID | Prompt | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-05 | "In the last row 43 there is AB DE, change it to CDEFG" | Defect | Medium | Row 43 was defined as A, B, D, E. | Row set to C to G (`499210e`) | U (`seat map: row 43 has seats C to G only`) |
| R-06 | "You didn't update these tho" (screenshot) | Defect | Medium | The code changed, but the seats table in an existing database still held the old row-43 seats, because the seats were only created the first time. | A start-up step now adds missing seats and removes the stale ones (`499210e`) | U (same test, on a database built by the start-up sequence) |

### 1.3 Menu and health rules (8 Dec to 9 Dec)

| ID | Prompt | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-07 | "How is chicken kebab allowed with high blood pressure?" | Defect | **Critical** | The keyword rules for the *high sodium* tag did not match "kebab", so a salty dish passed the health check. | Sodium rules widened and applied once to every unreviewed dish (`5e6d824`) | U (`chicken kebab is refused for high blood pressure`) |
| R-08 | "How is First and Business having two different menus? They are next to each other" | Defect | High | The two cabins were stored and shown as separate menus. | One shared First and Business menu (`5e6d824`) | U (`First and Business share one menu`), P |
| R-09 | "First and Business should have most menus unlocked even on a short fare" | Rule change | Medium | Short and medium haul menus were nearly empty for the premium cabins. | Menus filled for every cabin and flight length (`5e6d824`, `edf7a54`) | M (browse each tab) |
| R-10 | "Wine should be disabled by default ... add 'Wine' to Dietary and other; not with Halal, but with Vegan" | Rule change | High | Alcohol could be ordered with no opt-in. | Alcohol blocked until the passenger picks "Wine"; Wine and Halal refused together (`5e6d824`) | U (`alcohol is blocked unless the passenger chooses Wine`, `health limit ... wine and halal clash`), P |
| R-11 | "How do you know a short fare is snack, breakfast, lunch or dinner? Snack is allowed on all fares" | Defect | High | Served meals were fixed by flight length instead of being the admin's choice. | Admin chooses breakfast, lunch and dinner for the flight; snacks and drinks are always offered (`5e6d824`) | P (`05-admin`) |
| R-12 | "Check Suggest Meals is working with Gemini and not randomly guessing the confidence level" | Verification | Medium | Needed proof the suggestions come from the AI and are not invented. | Suggestions come from the Gemini call and are checked against real database rows; an unknown dish id is dropped (`f225d57`) | P (`07-ai-suggestions`) |
| R-13 | "Where are the juices?" / Emirates menu by short, medium and long haul with appetisers | Missing feature | High | Menu incomplete. | Real menu added by cabin, flight length and meal (about 364 dish rows merged, no duplicates, old menu kept) (`edf7a54`); juices and drinks added | U (menu courses), P |
| R-14 | "First max 5 meals; Business 1 or 2; two appetisers count as 1 meal; Economy 1 meal plus appetisers; add and remove food" | Missing feature | High | No limits and only one dish per category. | Cabin limits in `orderRules.js`; passengers can add and remove several dishes; same rules on screen and server (`edf7a54`) | U (8 tests), P (`10-order-rules`) |
| R-15 | "Don't implement similar food twice; separate short, medium and long haul sections; say First/Business only to Economy" | Rule change | Medium | Duplicate dishes would clutter the menu. | Duplicates skipped on import. The Economy preview was later replaced (see R-22) | U (`First and Business share one menu`) |

### 1.4 Photos and pages (9 Dec)

| ID | Prompt | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-16 | "I have added more images, update the website and tell me what is left" | Missing feature | Medium | 82 photos had names that did not match the site's naming, so no dish used them. | Converted to small WebP and thumbnails; dishes linked to photos by name at start-up; four mis-spelt names fixed (`8851f1f`) | U (`dish photos are matched by the dish name slug`) |
| R-17 | "Is the a350.html page even necessary?" | Design | Low | The customer seat picker duplicated the one on the order page. | `a350.html` is the crew seat map only; customers are sent to `order.html` (`8851f1f`) | P (`04-crew-dashboard`) |

### 1.5 Sessions, seats and orders (9 Dec)

| ID | Prompt | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-18 | "They should not select My order directly; it should say 'You haven't ordered anything', and 'completed' if completed" | Defect | High | "My Order" jumped straight to the remembered seat and could open an old finished order or the menu. | "My order" is a read-only view: "You haven't ordered anything yet", the live status, or "Completed ✓" (`e4d0954`) | P (`11-session-seats`: *My order says nothing is ordered, then shows the order and Completed*) |
| R-19 | "30G already placed orders yet it shows meal choice 'Not selected'; show the list of food ordered" | Defect | High | The crew panel read an old preference field, not the order. | The panel lists every dish ordered, grouped by meal, with the order status (`e4d0954`) | P (`crew seat details list what the seat ordered`) |
| R-20 | "I set the time of day to lunch and breakfast yet it says 'Not set'" | Defect | Medium | Time of day was a separate field nobody filled in. | It is now taken from the meals ordered, or from the meals the flight serves (`e4d0954`) | P (same test: `servedMeals`) |
| R-21 | "Other devices shouldn't affect that seat; no two devices with different names on the same seat" | Defect | **Critical** | Any device could open an unclaimed seat, and a finished order let anyone take it over. | One device per seat: the first device claims it (secret token); the second gets "already taken"; a completed order stays with its device (`e4d0954`) | U (2 tests), P (3 tests), S (`row 14`) |
| R-22 | "Why does Economy see the Business and First menus? Ensure they have their own menus" | Defect | High | A preview of premium dishes (added on an earlier request) appeared on the Economy order page. | Preview removed; Economy lists only Economy dishes (`e4d0954`) | U (`Economy passengers are not shown First or Business dishes`), P |
| R-23 | "Admin needs a reset button for all seats, next to Randomize, affecting everyone" | Missing feature | High | No way to start a new flight. | **Clear All Seats** (crew passkey, confirmation) removes all orders, claims and saved details; open phones return to the seat picker (`e4d0954`) | U (`Clear All Seats ...`), P |
| R-24 | "A print button for all orders on the Order Board, as a PDF" | Missing feature | Medium | PDF existed only in Admin. | **Print all orders (PDF)** on the Order board (`e4d0954`) | P (`06-reports-export` row 33 checks the PDF); the button itself is M |
| R-25 | "Seasonal Fruit and Cheese Board in Dinner doesn't make sense" | Defect | Medium | The public menu mixed desserts, cheese and fruit in the same row as main dishes. | Each meal is split by course: Main course, Desserts, Cheese, Chocolates (`e4d0954`) | U (`public menu ... carries each dish's course`) |

### 1.6 Allergens and suggestions (9 Dec)

| ID | Prompt | Type | Severity | What was wrong and why | Fix (commit) | Check |
|---|---|---|---|---|---|---|
| R-26a | "Look at the menus and tell me their specific allergens" | Missing feature | **Critical** | Dishes showed no allergen information. | Every dish card lists "Contains: ..." (`e4d0954`) | U (`every dish in the portal menu lists its allergens`) |
| R-26b | "Stir-fried noodles should contain soy. Did you even check all the menu?" | Defect | **Critical** | Allergens were guessed from keywords in the dish name; "stir-fried noodles" had no soy keyword. | All 174 dishes checked one by one and stored in `dishAllergens.js` (`804d2e4`) | U (`stir-fried vegetable noodles contain gluten, soy and sesame`, `every ... dish has a hand-checked entry`) |
| R-27 | "Tapping a suggestion should take me to the dish so I can see its picture" | Defect | Low | Suggestions showed only text. | Tapping scrolls to and highlights the dish; "Choose this" also scrolls to it (`804d2e4`) | M (visual) |
| R-28 | "Limit health conditions from 5 to 3" | Rule change | Medium | Limit was 5. | Limit is 3 on screen, server and random-seat tool; seats above it are trimmed once (`804d2e4`) | U (`health limit`), P and S (row 10) |
| R-29 | "Nope, reverse it" (Shellfish allergy) | Change reversed | Low | A separate Shellfish tag had been added. | Removed; prawns and lobster stay tagged as fish. It never reached a commit. | U (`prawns and lobster are tagged as fish`) |

---

## 2. Defects found by the developer while fixing

| ID | Found | Severity | Defect | Cause | Fix | Check |
|---|---|---|---|---|---|---|
| D-01 | Playwright rows 02, 03, 06 failed | High | After picking a seat, placing an order was refused ("already has an order"). | The live-update join step treated "no order yet" as "order released" and wiped the device's seat token. | Join and re-sync now accept a claimed seat and only release when an order really disappeared. | P (rows 11-13, 17, 30) |
| D-02 | Checking the first allergen list | High | Allergen keyword rules matched almost nothing ("Fish Machbous" had no fish). | Backslashes were lost when the rules were written (`\b` became `b`), so word boundaries and escapes were wrong. | Rules rewritten and checked on sample dishes. | U (allergen tests) |
| D-03 | Reviewing the first allergen list | High | Wrong tags: Tofu Poke Bowl as fish, Paneer Bhurji with eggs, Masala Dosa with dairy, eggs and gluten. | Keywords applied to descriptions without cooking knowledge. | Replaced by the dish-by-dish list (see R-26b). | U |
| D-04 | Playwright rows 16 and 28 | Medium | Tests used long-haul dishes while the flight was short haul. | The menu is now filtered by the flight's haul length. | Tests set the haul first. | P |
| D-05 | Playwright row 17 | Medium | 113 dishes counted as "blocked". | The premium-only preview cards looked blocked. | Preview removed (R-22); the test ignores only the alcohol card. | P, S |
| D-06 | Running the first real-database copy | Low | The copy showed no dishes. | The SQLite `-wal` and `-shm` files were not copied with the main file. | All three files copied for any inspection copy. | n/a (method) |
| D-07 | Re-running the suites after R-21 | Medium | Tests relied on a finished order freeing its seat for anyone. | That is the behaviour R-21 removed. | Tests reset orders and claims first; row 14 now expects "already taken". | P, S |
| D-08 | Re-running after the 3-condition change | Low | A typo (`'1)`) in the cap migration. | Hand edit of a SQL string. | Corrected before commit. | P, S, U |
| D-09 | Re-running Selenium | Low | Row 17 failed on one blocked card. | The "Wines, Beers and Spirits" card is blocked by design. | Test allows that card. | S |

---

## 3. Fixes with no automated check

These need a person: R-01, R-03, R-09 and R-27 have no automated check, and R-24's button (not the PDF it produces) is only checked by eye. They are in the manual checklist in the test report.

## 4. Still open at 10 December 2026

| ID | Item | Severity | Note |
|---|---|---|---|
| O-01 | About 59 dishes still have no photo (mostly wines and drinks) at the last check | Low | Drop the file into `assets/menu-originals/`, run `npm run optimize-images`, restart. |
| O-02 | Allergens are the developer's judgement, not reviewed by staff | **High** | Staff must review in Admin > Meals before any real use. |
| O-03 | Mustard, celery, lupin, molluscs and wine sulphites are not tracked | Medium | No tag exists for them. |
| O-04 | (Fixed) crew seat panel showed "Haul length: Not set" for a seat with no order | Low | Now shows the flight haul length. |
