# Postman collection

`smart-flight-catering.postman_collection.json` covers every `/api` route (54 requests, each with a status test).

## Use it
1. Start the server: `npm start` (default `http://localhost:3000`).
2. In Postman: Import, then pick the collection file.
3. Collection variables: change `baseUrl` if the port differs, and `crewPasskey` if you set `CREW_PASSKEY` in `.env` (default `123490`).
4. Run **1. Auth > Crew login** first. It saves `crewToken`, which every crew and admin request then sends as a Bearer token.
5. Run the folders in order (or use the Collection Runner). Later requests reuse values saved by earlier ones: `seatId`, `mealId`, `orderId`, `orderToken`, and so on.

## Notes
- Run it against a throwaway database to keep your real data clean: `DATABASE_PATH=some-test.sqlite PORT=3977 node API/server.js`.
- "Place order" needs a meal that suits the seat's cabin, so run **7. Admin > List meals** first if it returns 400.
- "Upload meal image" needs you to pick a file in Postman (the repo has `tests/fixtures/sample-dish.png`).
- "Recommend meal" accepts 200, or 503 when no Gemini key is set.
- Rate limits: login 10/min, orders 60/min, AI 6/min. Re-running the whole collection quickly can trip them (429).
- Crew tokens live in server memory, so restarting the server needs a fresh login.
