# Postman tests

| File | What it is |
|---|---|
| `smart-flight-catering.testing-phases.postman_collection.json` | Full test suite, Phase 0 to Phase 10 |
| `data/menu-cases.json` | Input rows for the data-driven phase |
| `smart-flight-catering.postman_collection.json` | Quick reference: one status check per route |

## Testing phases

| Phase | Level | What it checks |
|---|---|---|
| 0. Setup | - | Signs in, picks free seats, creates test dishes and health rules |
| 1. Foundations | Beginner | Smoke tests: status codes and content types |
| 2. Response validation | Beginner | JSON schemas, data types, hidden fields |
| 3. CRUD and chaining | Intermediate | Create, read, update, delete, reusing saved values |
| 4. Security | Intermediate | Crew-only routes, forged tokens, SQL injection |
| 5. Negative and boundary | Intermediate | Bad input and values on either side of each limit |
| 6. Business rules | Advanced | One device per seat, allergen blocking, meal limits, stock, menu lock |
| 7. End-to-end | Advanced | An order from the seat, through the crew board, to reports and exports |
| 8. Data-driven | Advanced | One request run against many inputs |
| 9. Advanced | Advanced | Response times, compression, caching, AI endpoint, rate limiting |
| 10. Cleanup | - | Deletes test data and restores the flight settings |

## Run in Postman

1. Start the server on a test database so your real data is untouched:
   `DATABASE_PATH=test.sqlite npm start` (PowerShell: `$env:DATABASE_PATH="test.sqlite"; npm start`)
2. In Postman choose **Import** and pick the testing-phases collection.
3. Open the collection and press **Run**. Keep the folders in order.
4. For the two photo upload requests (Phase 3 and Phase 5), select the file from `tests/fixtures/` in the Body tab.
5. For Phase 8, run that folder alone and choose `data/menu-cases.json` as the data file.

If you changed the port or `CREW_PASSKEY`, update the `baseUrl` and `crewPasskey` collection variables.

Phase 9 ends by triggering the login rate limit, so wait one minute before running again.

## Run from the command line

From the project folder, with the server running:

```
npx newman@6 run docs/postman/smart-flight-catering.testing-phases.postman_collection.json
npx newman@6 run docs/postman/smart-flight-catering.testing-phases.postman_collection.json --folder "Phase 8 - Data-driven tests" -d docs/postman/data/menu-cases.json
```
