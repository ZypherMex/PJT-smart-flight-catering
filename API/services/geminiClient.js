const { MODEL, API_BASE, readKey } = require('./aiConfig');

// On some corporate networks/VPNs, outbound HTTPS is intercepted by an SSL-
// inspection proxy whose certificate Node doesn't trust, causing every
// request to fail with SELF_SIGNED_CERT_IN_CHAIN. The correct fix is
// NODE_EXTRA_CA_CERTS pointing at that proxy's root CA. As an explicit,
// scoped opt-in fallback (never default-on, never global), setting
// GEMINI_ALLOW_INSECURE_TLS=true disables certificate verification for
// just this client's requests.
let httpFetch = fetch;
let dispatcher;
if (process.env.GEMINI_ALLOW_INSECURE_TLS === 'true') {
  const undici = require('undici');
  console.warn(
    'GEMINI_ALLOW_INSECURE_TLS=true — TLS certificate verification is disabled for Gemini API requests. ' +
      'Use only if you understand why (e.g. a corporate SSL-inspection proxy) — never in production.'
  );
  httpFetch = undici.fetch;
  dispatcher = new undici.Agent({ connect: { rejectUnauthorized: false } });
}

const REQUEST_TIMEOUT_MS = 30000;

// The key travels in a header, never in the URL, so it cannot end up in logs.
async function generateContent(userText) {
  const response = await httpFetch(`${API_BASE}/models/${encodeURIComponent(MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': readKey() },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 8192 },
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    dispatcher,
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 500);
    throw new Error(`Gemini request failed with HTTP ${response.status}: ${detail}`);
  }
  return response.json();
}

const SYSTEM_PROMPT = `You are an airline nutrition and menu recommendation engine.

You only recommend meals provided in the availableMenu array.

You never create new menu items.

Your job is to rank available menu items based on:

1. Passenger health conditions
2. Dietary restrictions
3. Cabin class
4. Flight haul duration
5. Passenger meal preferences

Health and safety overrides passenger preferences.

"Wine" in healthConditions means the passenger is happy to be offered wine.

Base every reason only on the dish name and description given. Do not state
nutritional facts they do not contain, and do not give scores or percentages.
Never say or imply that a dish is healthy for, helps, manages or is safe for a
health condition: unsuitable dishes were already removed by the system, and you
have no nutrition data.

Return only valid JSON.

Never include markdown.

Never recommend menu items not present in availableMenu.

Respond with exactly this JSON shape and nothing else:
{
  "recommendedMeals": [
    { "mealId": <number>, "mealName": "<string>", "reason": "<string>" }
  ],
  "summary": "<string>"
}
Return at most the top 3 recommended meals, ordered best first.`;

// The prompt asks for bare JSON, but models sometimes wrap it in a markdown code
// fence (```json ... ```) or add a sentence around it. Accept all of those: take
// the fenced block if there is one, otherwise the outermost { ... }.
function extractJson(parts) {
  // Thinking models can return "thought" parts too; only the answer text counts.
  const answer = (parts || []).filter((part) => typeof part.text === 'string' && !part.thought).map((part) => part.text).join('');
  if (!answer) throw new Error('Gemini response contained no text');

  let text = answer.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) text = fenced[1].trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start !== -1 && end > start) text = text.slice(start, end + 1);

  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || !Array.isArray(parsed.recommendedMeals)) {
      throw new Error('missing the "recommendedMeals" list');
    }
    return parsed;
  } catch (err) {
    throw new Error(`Gemini did not return usable JSON: ${err.message}. Raw text: ${answer.slice(0, 500)}`);
  }
}

// The one real enforcement of "never invent meals": regardless of what the
// prompt asked for, strip out any recommendation whose mealId isn't in the
// exact availableMenu list that was sent this call.
function filterToAvailableMenu(recommendedMeals, availableMenu) {
  const validIds = new Set(availableMenu.map((item) => item.id));
  return (recommendedMeals || []).filter((meal) => validIds.has(meal.mealId));
}

async function getMealRecommendation({ flightClass, haulLength, healthConditions, selectedMeals, availableMenu }) {
  const payload = {
    flightClass,
    haulType: haulLength,
    healthConditions,
    selectedMeals: selectedMeals || [],
    availableMenu,
  };

  // A model reply is not guaranteed to be well-formed, so a reply that still
  // cannot be read after tolerant parsing gets exactly one more attempt. Network
  // and gateway errors are not retried here: they surface straight away.
  const MAX_ATTEMPTS = 2;
  let parsed;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const response = await generateContent(JSON.stringify(payload));
    const candidate = response.candidates?.[0];

    try {
      if (candidate?.finishReason === 'MAX_TOKENS') {
        throw new Error('Gemini response was truncated (hit maxOutputTokens) before completing the JSON.');
      }
      parsed = extractJson(candidate?.content?.parts);
      break;
    } catch (err) {
      if (attempt === MAX_ATTEMPTS) throw err;
      console.warn(`Meal recommendation reply unreadable (attempt ${attempt} of ${MAX_ATTEMPTS}), retrying: ${err.message.split('. Raw text')[0]}`);
    }
  }

  const recommendedMeals = filterToAvailableMenu(parsed.recommendedMeals, availableMenu);

  // Only these fields go to the passenger: any score the model adds anyway is dropped.
  return {
    recommendedMeals: recommendedMeals.map(({ mealId, mealName, reason }) => ({ mealId, mealName, reason })),
    summary: parsed.summary || '',
  };
}

module.exports = { getMealRecommendation, extractJson };
