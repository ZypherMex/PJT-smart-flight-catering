// Read-only crew view of a seat: what the passenger chose, never editable.
// No save calls happen anywhere in this file.

import { getSeatPreferences } from './api.js';

const HAUL_LABELS = { shortHaul: 'Short Haul', mediumHaul: 'Medium Haul', longHaul: 'Long Haul' };
const TIME_LABELS = { breakfast: 'Breakfast', lunchDinner: 'Lunch/Dinner', eveningSnack: 'Evening/Snack' };
const STATUS_LABELS = { pending: 'Ordered', preparing: 'Preparing', prepared: 'Prepared', delivered: 'Delivered', completed: 'Completed' };
const CATEGORY_LABELS = { snack: 'Snack', breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', beverage: 'Drinks' };
const SERVICE_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
const GROUP_LABELS = [
  ['allergies', 'Allergies'],
  ['intolerances', 'Intolerances'],
  ['medicalConditions', 'Medical conditions'],
  ['other', 'Other'],
];
const CABIN_KEY_TO_TAG_CLASS = { first: 'cabin-first-tag', business: 'cabin-business-tag', economy: 'cabin-economy-tag' };

let currentSeatId = null;

function renderTags(items) {
  if (!items.length) return '<span class="crew-none">None</span>';
  return items.map((item) => `<span class="badge crew-tag">${item}</span>`).join(' ');
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

// What this seat actually ordered, grouped by meal.
function orderedHtml(order) {
  if (!order) return '<span class="crew-none">Nothing ordered yet</span>';
  const lines = Object.entries(CATEGORY_LABELS)
    .filter(([key]) => (order.items[key] || []).length)
    .map(([key, label]) => `<li><strong>${label}:</strong> ${order.items[key].map((item) => esc(item.name)).join(', ')}</li>`)
    .join('');
  return `<span class="crew-status${order.status === 'completed' ? ' is-completed' : ''}">${STATUS_LABELS[order.status] || order.status}</span>
    <ul class="crew-ordered">${lines}</ul>
    ${order.healthOverride ? '<strong class="crew-override">&#9888; Ordered despite health warnings</strong>' : ''}`;
}

// Time of day = the meal services this seat ordered; before any order, the
// meals the flight is serving.
function timeOfDayHtml(prefs) {
  if (prefs.order) {
    const meals = Object.keys(SERVICE_LABELS).filter((key) => (prefs.order.items[key] || []).length);
    if (meals.length) return meals.map((key) => SERVICE_LABELS[key]).join(', ');
  }
  if (prefs.mealTime) return TIME_LABELS[prefs.mealTime];
  const served = (prefs.servedMeals || []).map((key) => SERVICE_LABELS[key]).filter(Boolean);
  return served.length ? `${served.join(', ')} <small class="crew-none">(served on this flight)</small>` : '<span class="crew-none">Not set</span>';
}

function render(seatId, cabin, prefs) {
  const container = document.getElementById('panel');
  const tagClass = CABIN_KEY_TO_TAG_CLASS[cabin.key];

  container.innerHTML = `
    <div class="panel-header">
      <div><span class="panel-seat">${seatId}</span><span class="panel-class ${tagClass}">${cabin.name} Class</span></div>
      <button type="button" id="closePanelBtn" class="close-btn">&#10005; Close</button>
    </div>
    <div class="crew-summary">
      <div class="crew-row"><strong>Ordered meals</strong><span>${orderedHtml(prefs.order)}</span></div>
      <div class="crew-row"><strong>Haul length</strong><span>${HAUL_LABELS[prefs.haulLength || prefs.flightHaulLength] || '<span class="crew-none">Not set</span>'}</span></div>
      <div class="crew-row"><strong>Time of day</strong><span>${timeOfDayHtml(prefs)}</span></div>
      <div class="crew-row"><strong>Last updated</strong><span>${prefs.updatedAt || '<span class="crew-none">Never</span>'}</span></div>
    </div>
    <div class="pref-groups">${GROUP_LABELS.map(
      ([key, label]) => `<div class="pref-group"><h4>${label}</h4>${renderTags(prefs.checks[key] || [])}</div>`
    ).join('')}</div>
  `;

  document.getElementById('closePanelBtn').addEventListener('click', closeCrewPanel);
}

export async function openCrewPanel(seatId, cabin) {
  currentSeatId = seatId;
  const prefs = await getSeatPreferences(seatId);
  render(seatId, cabin, prefs);
}

export function closeCrewPanel() {
  currentSeatId = null;
  document.getElementById('panel').innerHTML =
    '<div class="panel-placeholder">Select a seat on the map above to view its saved meal, allergy and dining details.</div>';
  document.dispatchEvent(new CustomEvent('panel-closed'));
}

export function isCrewPanelOpenFor(seatId) {
  return currentSeatId === seatId;
}
