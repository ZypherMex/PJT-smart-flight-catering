// The AI meal suggestions need a Gemini API key in .env. The rest of
// the system never depends on it: without one, suggestions are simply switched
// off and everything else works as normal.

const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const PLACEHOLDERS = new Set(['', 'your-key-here']);

function readKey() {
  return (process.env.GEMINI_API_KEY || '').trim();
}

function isAiConfigured() {
  return !PLACEHOLDERS.has(readKey());
}

// Safe to log or show: says where requests go, never the key itself.
function describeAi() {
  return `model ${MODEL} via ${new URL(API_BASE).host}`;
}

module.exports = { MODEL, API_BASE, readKey, isAiConfigured, describeAi };
