# Feature: Order Despite Health Warnings

**Added:** December 2026, Smart Flight Catering.

## 1. What it is

A switch on the order page, in the **Health conditions** card, labelled **"Don't let my health conditions get in the way of my food preferences"**. It is **off by default**.

Normally, a dish that clashes with a passenger's declared condition is greyed out and cannot be ordered. With the switch on, the passenger still sees the risk but makes the choice themselves.

## 2. Why

Some passengers know their own limits: a mild intolerance, a diet they relax on a long flight, or a condition they manage with medication. Blocking the dish takes the decision away from them. The feature gives it back while keeping the warning visible to the passenger and the cabin crew.

## 3. How it behaves

| | Switch off (default) | Switch on |
|---|---|---|
| Dish that clashes with a condition | Greyed out with the reason | Can be added; shows an orange **Warning** with the same reason |
| "Contains: ..." allergen line | Shown | Shown |
| Server | Refuses the order | Accepts the order and records that the override was used |
| Order board (crew) | Shows the conditions | Also shows **"Ordered despite health warnings"** in red |
| Seat panel (crew) | Shows the order | Also shows the red warning |
| Orders PDF and Excel | Lists the conditions | Adds "(ordered despite warnings)" after them |

Switching it off again removes any clashing dish already chosen and tells the passenger why.

**What the switch does not change**
- **Alcohol** still needs the "Wine" choice. That is an opt-in, not a health condition.
- **Sold-out** dishes and **cabin meal limits** still apply.
- **AI suggestions** still recommend only dishes that are safe for the declared conditions.
- It applies to every entry in the Health conditions card, including Halal and Vegetarian / vegan.

## 4. How to use it

**Passenger**
1. Choose your seat.
2. Select your health conditions (up to 3).
3. Turn the switch on.
4. Read the warning on any dish before adding it, then place the order.

**Crew**
When an order shows "Ordered despite health warnings", confirm with the passenger before serving, especially for allergies.

## 5. How it is built

| Part | Change | File |
|---|---|---|
| Database | New column `orders.health_override` (0 or 1). Existing databases get it automatically at start-up | `API/db/schema.sql`, `API/db/migrate.js` |
| API | `POST /api/orders` accepts `healthOverride: true`. Only the exact value `true` turns it on | `API/controllers/orderController.js` |
| Order rules | With the override, health conflicts no longer reject the order; the alcohol conflict still does | `API/models/orderModel.js` |
| Order page | The switch, the warning style, and the same blocking rule as the server | `WEB/order.html`, `WEB/js/order.js`, `WEB/css/order.css` |
| Crew screens | Red flag on the order board and the seat panel | `WEB/js/crew.js`, `WEB/js/crewPanel.js` |
| Export | Note added to the conditions column | `API/services/exportService.js` |

Example request:

```json
{
  "seatId": "7A",
  "conditions": ["egg_allergy"],
  "healthOverride": true,
  "selections": { "lunch": [123] }
}
```

The server checks the rule itself, so the browser cannot skip it: without `healthOverride`, a clashing dish is rejected with HTTP 422.

## 6. Testing

Two automated Playwright tests in `tests/playwright/11-session-seats.spec.js`:

| Test | Checks |
|---|---|
| The switch warns instead of blocking, and the crew is told | With an egg allergy, egg dishes are blocked; switch on shows a warning and unblocks them; switch off blocks them again; an order placed with it on is flagged for the crew |
| The server rules | Without the override a clashing dish returns 422; with it the dish is accepted (201); alcohol is still refused |

Last run: 53 Playwright tests passed and 1 skipped (the manual phone scan); 31 unit tests passed.

## 7. Safety note

This feature lets a passenger order food that may harm them, including a listed allergen. The warning and the crew flag reduce the risk but do not remove it. Before any real use, an airline would need to decide whether severe allergies should be excluded from the override, and whether the passenger must confirm in an extra step.
