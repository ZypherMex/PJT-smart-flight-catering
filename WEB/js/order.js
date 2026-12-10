import { escapeHtml } from './util.js';
import { ApiError, getHealthConditions, getSeatInfo, getPortalMenu, placeOrder, getMyOrder, getFlightSettings, claimSeat, releaseSeatClaim } from './orderApi.js';
import { recommendMeal } from './recommendApi.js';
import { getGridConfig, getAllSeats } from './api.js';
import { renderSeatMap, renderVerticalSeatMap } from './seatGrid.js';

const CATEGORY_LABELS = {
  snack: 'Appetisers & Snacks',
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
  beverage: 'Drinks',
};
const CATEGORIES = Object.keys(CATEGORY_LABELS);
// Wine is ordered as a beverage but shown in its own section at the end of the menu.
const WINE_LABEL = 'Wine & Champagne';
const GROUP_LABELS = {
  allergies: 'Allergies',
  intolerances: 'Intolerances',
  medicalConditions: 'Medical conditions',
  other: 'Dietary & other',
};
const STATUS_STEPS = [
  ['pending', 'Ordered'],
  ['preparing', 'Preparing'],
  ['prepared', 'Prepared'],
  ['delivered', 'Delivered'],
  ['completed', 'Completed'],
];
const STATUS_TEXT = {
  pending: 'Waiting for the crew to start. You can still change your order.',
  preparing: 'The crew is preparing your order. It can no longer be changed.',
  prepared: 'Your order is ready and on its way to your seat.',
  delivered: 'Delivered. Enjoy your meal!',
  completed: 'This order is complete. Enjoy your flight!',
};
const LOW_STOCK_THRESHOLD = 3;
const HAUL_LABELS = { shortHaul: 'Short-Haul', mediumHaul: 'Medium-Haul', longHaul: 'Long-Haul' };
const HAUL_ICONS = { shortHaul: '☀️', mediumHaul: '⛅', longHaul: '🌙' };

const $ = (id) => document.getElementById(id);

// localStorage can throw (private browsing, blocked storage) — the page must still work.
const store = {
  get(key) {
    try { return localStorage.getItem(key); } catch (err) { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(key, value); } catch (err) { /* ignore */ }
  },
  remove(key) {
    try { localStorage.removeItem(key); } catch (err) { /* ignore */ }
  },
};

const emptySelections = () => Object.fromEntries(CATEGORIES.map((category) => [category, []]));

const state = {
  seatId: null,
  seat: null,
  name: '',
  haul: 'shortHaul', // always the flight's admin-set value — see refreshFlightSettings()
  menuLocked: false,
  menuVisible: true, // optimistic default so there's no flash of "locked" before the first fetch resolves
  conditions: new Set(),
  healthOverride: false, // true: health conflicts warn instead of blocking
  selections: emptySelections(),
  menu: null,
  order: null,
  token: null,
  health: { maxConditions: 3, conditions: [] },
  notices: [],
  busy: false,
  ai: { loading: false, result: null, error: null },
  myMode: false, // true on the "My order" view: shows the order status only
  aiAvailable: null, // null until the server says; false when no AI key is set up
};

// The crew is actively on a non-pending order until it's completed — at that
// point the meal is done and the seat is free again for a new order, so it's
// no longer "locked" the way an order mid-prep is.
const ACTIVE_LOCKED_STATUSES = ['preparing', 'prepared', 'delivered'];
const isLocked = () => !!state.order && ACTIVE_LOCKED_STATUSES.includes(state.order.status);
const isCompleted = () => !!state.order && state.order.status === 'completed';
const selectedIds = () => Object.values(state.selections).flat();
const pickCount = () => selectedIds().length;
const isSelected = (item) => state.selections[item.category].includes(item.id);

const COURSE_LABELS = {
  main: 'Main course',
  appetiser: 'Appetisers & Sides',
  bread: 'Bread',
  dessert: 'Desserts & Chocolates',
  cheese: 'Cheese',
  snack: 'Snacks',
  drink: 'Drinks',
};
const COURSE_ORDER = Object.keys(COURSE_LABELS);
// Courses shown under another course's heading. Ordering limits still use the real course.
const SHOWN_WITH = { side: 'appetiser', chocolate: 'dessert' };
const headingOf = (item) => SHOWN_WITH[item.course] || item.course || 'main';
const SWEETS = ['dessert', 'cheese', 'chocolate'];

function selectedItems() {
  return selectedIds().map(findMenuItem).filter(Boolean);
}

// The same cabin limits the server enforces (API/models/orderRules.js), so the
// page can say no straight away instead of after the order is sent.
function mealUsage(items) {
  const count = (courses) => items.filter((item) => courses.includes(item.course || 'main')).length;
  const rules = state.menu && state.menu.rules;
  const mains = count(['main']);
  const appetisers = count(['appetiser']);
  let meals = rules && rules.lightMeals ? mains + Math.floor(appetisers / 2) : mains;
  if (rules && rules.countAllFood) meals = items.filter((item) => item.course !== 'drink').length;
  return { mains, appetisers, sweets: count(SWEETS), meals };
}

function rulesProblem(items) {
  const rules = state.menu && state.menu.rules;
  if (!rules) return null;
  const usage = mealUsage(items);
  if (rules.countAllFood) {
    return usage.meals > rules.maxMeals
      ? `Order is full. ${state.seat.classType} Class can order up to ${rules.maxMeals} food items on this flight. Remove one to add another.`
      : null;
  }
  if (usage.meals > rules.maxMeals) {
    return rules.lightMeals
      ? `Order is full. ${state.seat.classType} Class can order up to ${rules.maxMeals} meal${rules.maxMeals === 1 ? '' : 's'} on this flight. Two appetisers count as one meal. Remove a dish first.`
      : 'Order is full. Economy Class can order 1 meal at a time. Remove your main course first to change it.';
  }
  if (!rules.lightMeals && usage.appetisers > rules.appetiserLimit) {
    return `Economy Class can add up to ${rules.appetiserLimit} appetisers. Remove one first.`;
  }
  if (usage.sweets > Math.max(1, usage.meals)) {
    return 'Each meal comes with one dessert, cheese board or chocolates. Remove one first.';
  }
  return null;
}

// A message over the page, so it is seen wherever the passenger has scrolled to.
let popupTimer;
function showPopup(text) {
  let popup = $('orderPopup');
  if (!popup) {
    popup = document.createElement('div');
    popup.id = 'orderPopup';
    popup.className = 'op-popup';
    popup.setAttribute('role', 'alert');
    popup.addEventListener('click', () => { popup.hidden = true; });
    document.body.appendChild(popup);
  }
  popup.textContent = text;
  popup.hidden = false;
  clearTimeout(popupTimer);
  popupTimer = setTimeout(() => { popup.hidden = true; }, 4000);
}

function addItem(item) {
  const next = [...selectedItems(), item];
  const problem = rulesProblem(next);
  if (problem) {
    showPopup(problem);
    return false;
  }
  state.selections[item.category].push(item.id);
  setNotices([]);
  return true;
}

function removeItem(item) {
  state.selections[item.category] = state.selections[item.category].filter((id) => id !== item.id);
  setNotices([]);
}

const labelOf = (item) => (item.isWine ? WINE_LABEL : CATEGORY_LABELS[item.category]);

function findMenuItem(itemId) {
  if (!state.menu) return null;
  for (const group of state.menu.categories) {
    const item = group.items.find((candidate) => candidate.id === itemId);
    if (item) return item;
  }
  return null;
}

function friendlyError(err) {
  if (err instanceof ApiError) {
    if (err.status === 429) return 'Too many requests. Please wait a moment and try again.';
    return err.message;
  }
  return "Can't reach the server. Check your Wi-Fi connection and try again.";
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

function renderNotices() {
  $('notices').innerHTML = state.notices
    .map((notice) => `<div class="op-notice op-notice-${notice.type}">${escapeHtml(notice.text)}</div>`)
    .join('');
}

function setNotices(notices) {
  state.notices = notices;
  renderNotices();
}

function renderSeat() {
  const hasSeat = !!state.seat;
  $('seatForm').hidden = hasSeat;
  $('seatSummary').hidden = !hasSeat;
  $('detailSections').hidden = !hasSeat;
  if (!hasSeat) return;

  $('seatSummary').innerHTML = `
    <div>
      <div class="op-seat-id">Seat ${escapeHtml(state.seat.seatId)}</div>
      <span class="panel-class cabin-${state.seat.classType.toLowerCase()}-tag">${escapeHtml(state.seat.classType)} Class</span>
      ${state.name ? `<span class="op-seat-name">${escapeHtml(state.name)}</span>` : ''}
    </div>
    <button type="button" class="op-btn op-btn-ghost op-btn-small" id="changeSeatBtn">Change seat</button>`;
  $('changeSeatBtn').addEventListener('click', onChangeSeat);
}

// The flight's haul length is an admin setting, shown read-only — there is
// only ever one flight live at a time, so this isn't a passenger choice.
function flightBadgeHtml() {
  return `<span class="flight-badge flight-badge-${state.haul}">${HAUL_ICONS[state.haul]} ${HAUL_LABELS[state.haul]}</span>`;
}

// Whether the real ordering UI shows, or the "menu locked" card does instead.
// Three distinct situations share state.menuVisible === false: still locked
// (plain "available soon", no button); and just unlocked while this page was
// already open (a one-tap "Unlock Menu" transition, instead of the screen
// silently changing under the passenger — see refreshFlightSettings()).
function renderFlightState() {
  $('flightBadge').innerHTML = flightBadgeHtml(); // shown regardless of lock state

  const showLockedCard = !state.menuVisible;
  $('menuLockedCard').hidden = !showLockedCard;
  $('conditionsCard').hidden = showLockedCard;
  $('aiCard').hidden = showLockedCard;
  $('menuSection').hidden = showLockedCard;
  if (!showLockedCard) return;

  $('menuLockedCard').innerHTML = state.menuLocked
    ? `<h2>In-Flight Menu Available Soon</h2>
       <p class="op-sub">The cabin crew will open ordering shortly. This page updates on its own — no need to refresh.</p>`
    : `<h2>The menu is now available</h2>
       <p class="op-sub">Ordering has opened for this flight.</p>
       <button type="button" class="op-btn op-btn-block" id="unlockMenuBtn">Unlock Menu</button>`;
}

function onUnlockMenuClick() {
  state.menuVisible = true;
  renderFlightState();
  loadMenu();
}

// Fetched once at startup and kept current by the menu:changed socket event
// (the same broadcast an admin availability/stock change already triggers).
// Two changes in quick succession (e.g. an admin flips haul then locks, or a
// test restoring a setting right after changing it) can have their fetches
// resolve out of order — a later-sent response arriving after an earlier one
// would silently revert state to a stale value. Same request-id guard loadMenu()
// already uses for the identical reason.
let flightRequestId = 0;
async function refreshFlightSettings({ isLiveUpdate = false } = {}) {
  const requestId = ++flightRequestId;
  try {
    const settings = await getFlightSettings();
    if (requestId !== flightRequestId) return; // a newer refresh superseded this one
    state.haul = settings.haulLength;
    const wasLocked = state.menuLocked;
    state.menuLocked = settings.menuLocked;

    if (!isLiveUpdate) {
      state.menuVisible = !state.menuLocked; // a fresh load just reflects reality, no transition needed
    } else if (wasLocked && !state.menuLocked) {
      state.menuVisible = false; // newly unlocked: offer the tap-to-reveal transition, don't swap silently
    } else if (!wasLocked && state.menuLocked) {
      state.menuVisible = false; // admin re-locked it: hide the menu immediately
    }

    renderFlightState();
    if (isLiveUpdate && state.menuVisible) loadMenu(); // the meals served may also have changed
  } catch (err) {
    // Keep whatever was last known — the rest of the page still basically works.
  }
}

// "Wine" is a preference, so it does not use up one of the passenger's slots.
const conditionCount = () => [...state.conditions].filter((id) => id !== 'wine').length;
const EXCLUSIVE = { wine: 'halal', halal: 'wine' };

function renderConditions() {
  const groups = {};
  for (const condition of state.health.conditions) {
    (groups[condition.group] ||= []).push(condition);
  }

  $('conditionChips').innerHTML = Object.keys(GROUP_LABELS)
    .filter((group) => groups[group])
    .map(
      (group) => `<div class="op-chip-group">
        <div class="op-chip-title">${GROUP_LABELS[group]}</div>
        <div class="op-chips">${groups[group]
          .map((condition) => {
            const on = state.conditions.has(condition.id);
            return `<button type="button" class="op-chip${on ? ' is-on' : ''}" data-condition="${escapeHtml(condition.id)}" aria-pressed="${on}">${escapeHtml(condition.label)}</button>`;
          })
          .join('')}</div>
      </div>`
    )
    .join('');

  applyConditionCap();
}

function applyConditionCap() {
  const atCap = conditionCount() >= state.health.maxConditions;
  document.querySelectorAll('#conditionChips .op-chip').forEach((chip) => {
    const on = chip.classList.contains('is-on');
    const disabled = isLocked() || (atCap && !on && chip.getAttribute('data-condition') !== 'wine');
    chip.disabled = disabled;
  });
  $('conditionCounter').textContent = `${conditionCount()} of ${state.health.maxConditions} selected.`;
}

// The conflicts that actually stop a dish being ordered. With the override on,
// health conflicts only warn; alcohol still needs the "Wine" choice.
function blockingConflicts(item) {
  return state.healthOverride ? item.conflicts.filter((conflict) => conflict.conditionId === 'wine') : item.conflicts;
}

function onHealthOverrideChange(event) {
  if (isLocked()) {
    event.target.checked = state.healthOverride;
    return;
  }
  state.healthOverride = event.target.checked;
  setNotices([]);
  loadMenu(); // re-renders the cards, and removes newly blocked dishes when switched off
}

function renderAi() {
  const button = $('aiBtn');
  const out = $('aiResult');
  const { loading, result, error } = state.ai;

  // No AI key on the server: say so plainly instead of offering a button that cannot work.
  if (state.aiAvailable === false) {
    button.hidden = true;
    out.innerHTML = '<p class="op-empty">Meal suggestions are not available on this flight. Please choose from the menu below.</p>';
    return;
  }
  button.hidden = false;

  button.disabled = loading || isLocked();
  button.textContent = loading ? 'Thinking…' : result ? 'Suggest again' : 'Suggest meals for me';

  if (error) {
    out.innerHTML = `<div class="op-notice op-notice-error">${escapeHtml(error)}</div>`;
    return;
  }
  if (!result) {
    out.innerHTML = '';
    return;
  }

  const picks = result.recommendedMeals
    .map((meal) => ({ meal, item: findMenuItem(meal.mealId) }))
    .filter(({ item }) => item);
  const chosen = (item) => isSelected(item);

  out.innerHTML = `
    ${result.summary ? `<p class="op-ai-summary">${escapeHtml(result.summary)}</p>` : ''}
    <div class="op-ai-list">${picks
      .map(
        ({ meal, item }, index) => `<div class="op-ai-pick" data-ai-view="${item.id}" role="link" tabindex="0" title="Tap to see this dish in the menu">
          ${item.thumbUrl || item.imageUrl ? `<img class="op-ai-photo" src="${escapeHtml(item.thumbUrl || item.imageUrl)}" alt="" loading="lazy">` : ''}
          <div class="op-ai-head"><strong>${escapeHtml(item.name)}</strong><span class="badge badge-live">${index === 0 ? 'Top pick' : `Option ${index + 1}`}</span></div>
          <div class="op-ai-cat">${labelOf(item)}</div>
          <p>${escapeHtml(meal.reason)}</p>
          <span class="op-ai-viewhint">Tap to see it in the menu &darr;</span>
          <button type="button" class="op-btn op-btn-small${chosen(item) ? ' op-btn-ghost' : ''}" data-ai-choose="${item.id}" ${isLocked() ? 'disabled' : ''}>${chosen(item) ? 'Chosen ✓' : 'Choose this'}</button>
        </div>`
      )
      .join('')}</div>${picks.length ? '' : '<p class="op-empty">No suggestions this time. Please choose from the menu below.</p>'}`;
}

async function onAiClick() {
  if (state.ai.loading || isLocked()) return;
  state.ai = { loading: true, result: null, error: null };
  renderAi();
  try {
    const result = await recommendMeal({
      seatNumber: state.seatId,
      haulType: state.haul,
      conditions: [...state.conditions],
      selectedMeals: selectedIds(),
    });
    state.ai = { loading: false, result, error: null };
  } catch (err) {
    if (err instanceof ApiError && err.body && err.body.code === 'ai_not_configured') state.aiAvailable = false;
    state.ai = { loading: false, result: null, error: friendlyError(err) };
  }
  renderAi();
}

// Scrolls the menu to a dish's card and flashes it, so the passenger can see its photo.
function showDishInMenu(itemId) {
  const card = document.querySelector(`#menuCategories [data-item-id="${itemId}"]`);
  if (!card) return;
  const extra = card.closest('[data-meal-extra]');
  const category = extra ? extra.dataset.mealExtra : card.closest('[data-category-section]').dataset.categorySection;
  if (TAB_MEALS.includes(category)) showMealTab(category);
  card.scrollIntoView({ behavior: 'smooth', block: 'center' });
  card.classList.add('is-flash');
  setTimeout(() => card.classList.remove('is-flash'), 2200);
}

function onAiChoose(event) {
  const button = event.target.closest('[data-ai-choose]');
  if (!button) {
    // Tapping the suggestion itself jumps to that dish in the menu.
    const pick = event.target.closest('[data-ai-view]');
    if (pick) showDishInMenu(Number(pick.getAttribute('data-ai-view')));
    return;
  }
  if (isLocked()) return;
  const id = Number(button.getAttribute('data-ai-choose'));
  const item = findMenuItem(id);
  if (!item || blockingConflicts(item).length || item.soldOut || item.premiumOnly) return;
  if (!isSelected(item) && !addItem(item)) return;
  syncSelectionUI();
  renderAi();
  showDishInMenu(id);
}

function mealCard(item) {
  const selected = isSelected(item);
  const blocking = blockingConflicts(item);
  const conflict = blocking.length ? blocking[0].message : null;
  // Override on: the same reasons are shown, but the dish stays orderable.
  const warnings = blocking.length ? [] : item.conflicts.map((entry) => entry.message);
  const blocked = !!conflict || item.soldOut || !!item.premiumOnly;

  let note = '';
  if (item.premiumOnly) note = '<span class="op-meal-note op-note-premium">First &amp; Business Class only</span>';
  else if (conflict) note = `<span class="op-meal-note op-note-conflict">${escapeHtml(conflict)}</span>`;
  else if (item.soldOut) note = '<span class="op-meal-note op-note-soldout">Sold out</span>';
  else if (item.remaining !== null && item.remaining <= LOW_STOCK_THRESHOLD) {
    note = `<span class="op-meal-note op-note-low">Only ${item.remaining} left</span>`;
  }

  // The cards are large, so they use the full 640px photo. The 96px thumbnail is only for small lists.
  if (warnings.length) {
    note += `<span class="op-meal-note op-note-warning">&#9888; Warning: ${warnings.map(escapeHtml).join(' ')}</span>`;
  }

  const photo = item.imageUrl
    ? `<img src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy" decoding="async">`
    : '<span class="op-meal-placeholder">&#127860;</span>';
  const tag = item.dietaryTag === 'vegetarian' ? '<span class="badge op-meal-badge">Vegetarian</span>' : '';

  return `<button type="button" class="op-meal${selected ? ' is-selected' : ''}${blocked ? ' is-blocked' : ''}"
      data-item-id="${item.id}" data-category="${item.category}"
      aria-pressed="${selected}" ${blocked ? 'aria-disabled="true"' : ''}>
    <span class="op-meal-photo">${photo}<span class="op-meal-check" aria-hidden="true">&#10003;</span></span>
    <span class="op-meal-body">
      <span class="op-meal-name">${escapeHtml(item.name)}</span>
      ${tag}
      ${item.description ? `<span class="op-meal-desc">${escapeHtml(item.description)}</span>` : ''}
      ${item.allergens && item.allergens.length ? `<span class="op-meal-allergens">Contains: ${item.allergens.map(escapeHtml).join(', ')}</span>` : ''}
      ${note}
      ${blocked ? '' : `<span class="op-meal-action">${selected ? 'Remove' : 'Add'}</span>`}
    </span>
  </button>`;
}

// A category's dishes in menu order: main courses first, then appetisers, sides and so on.
function courseGroups(items) {
  const courses = [...new Set(items.map(headingOf))].sort(
    (a, b) => COURSE_ORDER.indexOf(a) - COURSE_ORDER.indexOf(b)
  );
  const available = items.filter((item) => !item.premiumOnly);
  const premium = items.filter((item) => item.premiumOnly);
  const block = (list) =>
    courses
      .filter((course) => list.some((item) => headingOf(item) === course))
      .map(
        (course) => `${course === 'drink' ? '' : `<h4 class="op-course">${COURSE_LABELS[course] || course}</h4>`}
        <div class="op-meal-grid">${list.filter((item) => headingOf(item) === course).map(mealCard).join('')}</div>`
      )
      .join('');
  return (
    block(available) +
    (premium.length
      ? `<div class="op-premium-head">First &amp; Business Class menu <span>These dishes are only served in First and Business Class.</span></div>${block(premium)}`
      : '')
  );
}

function renderTray() {
  const tray = $('orderTray');
  const rules = state.menu && state.menu.rules;
  if (!rules || !state.seat) {
    tray.innerHTML = '';
    return;
  }
  const items = selectedItems();
  const usage = mealUsage(items);
  const chosen = items.length
    ? `<ul class="op-tray-list">${items
        .map(
          (item) => `<li><span>${escapeHtml(item.name)}<small>${escapeHtml(labelOf(item))}</small></span>
            <button type="button" class="op-tray-remove" data-remove-id="${item.id}" ${isLocked() ? 'disabled' : ''} aria-label="Remove ${escapeHtml(item.name)}">Remove</button></li>`
        )
        .join('')}</ul>`
    : '<p class="op-empty">Nothing added yet. Tap a dish to add it.</p>';

  tray.innerHTML = `<div class="op-tray-head">
      <strong>${escapeHtml(state.seat.classType)} Class order</strong>
      <span class="op-tray-meals">${rules.countAllFood ? 'Food items' : 'Meals'} ${usage.meals} of ${rules.maxMeals}</span>
    </div>
    <ul class="op-tray-rules">${rules.lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>
    ${chosen}`;
}

// Breakfast, lunch and dinner sit behind tabs; which tabs exist is the admin's flight setting.
const TAB_MEALS = ['breakfast', 'lunch', 'dinner'];

function categorySection(group, hidden = false) {
  return `<section class="op-category" data-category-section="${group.category}"${hidden ? ' hidden' : ''}>
    <h3>${group.category === 'wine' ? WINE_LABEL : CATEGORY_LABELS[group.category]} <span class="op-optional">(add as many as your cabin allows, optional)</span></h3>
    ${group.items.length ? courseGroups(group.items) : '<p class="op-empty">Not offered on this flight or in your cabin.</p>'}
  </section>`;
}

// Appetisers and sides from the meals are listed together with the snacks, so
// there is one "Appetisers & Snacks" list. Only the open tab's dishes show.
const isStarter = (item) => item.course === 'appetiser' || item.course === 'side';

function snackSection(snacks, meals) {
  const listed = new Set(snacks.items.map((item) => item.name));
  const extras = meals.map((meal) => ({
    category: meal.category,
    items: meal.items.filter((item) => isStarter(item) && !listed.has(item.name)),
  }));
  const hasDishes = snacks.items.length || extras.some((meal) => meal.items.length);
  return `<section class="op-category" data-category-section="snack">
    <h3>${CATEGORY_LABELS.snack} <span class="op-optional">(add as many as your cabin allows, optional)</span></h3>
    ${
      hasDishes
        ? `<div class="op-meal-grid">${snacks.items.map(mealCard).join('')}${extras
            .map((meal) => `<div class="op-meal-extra" data-meal-extra="${meal.category}"${meal.category === state.mealTab ? '' : ' hidden'}>${meal.items.map(mealCard).join('')}</div>`)
            .join('')}</div>`
        : '<p class="op-empty">Not offered on this flight or in your cabin.</p>'
    }
  </section>`;
}

function showMealTab(category) {
  state.mealTab = category;
  document.querySelectorAll('#menuCategories [data-meal-extra]').forEach((extra) => {
    extra.hidden = extra.dataset.mealExtra !== category;
  });
  document.querySelectorAll('#menuCategories [data-meal-tab]').forEach((tab) => {
    const active = tab.dataset.mealTab === category;
    tab.setAttribute('aria-selected', String(active));
    document.querySelector(`#menuCategories [data-category-section="${tab.dataset.mealTab}"]`).hidden = !active;
  });
}

function renderMenu() {
  if (!state.menu) return;
  const meals = state.menu.categories.filter((group) => TAB_MEALS.includes(group.category));
  const others = state.menu.categories.filter((group) => !TAB_MEALS.includes(group.category));
  const beverages = others.find((group) => group.category === 'beverage');
  const wines = beverages ? beverages.items.filter((item) => item.isWine) : [];
  const sections = others.map((group) => (group === beverages ? { ...group, items: group.items.filter((item) => !item.isWine) } : group));
  if (wines.length) sections.push({ category: 'wine', items: wines });
  if (!meals.some((group) => group.category === state.mealTab)) state.mealTab = (meals.find((group) => group.items.length) || meals[0] || {}).category;
  const tabs = meals.length
    ? `<div class="op-meal-tabs" role="tablist">${meals
        .map(
          ({ category }) =>
            `<button type="button" role="tab" class="op-meal-tab" data-meal-tab="${category}" aria-selected="${category === state.mealTab}">${CATEGORY_LABELS[category]}</button>`
        )
        .join('')}</div>`
    : '';
  $('menuCategories').innerHTML =
    tabs +
    meals
      .map((group) => categorySection({ ...group, items: group.items.filter((item) => !isStarter(item)) }, group.category !== state.mealTab))
      .join('') +
    sections.map((group) => (group.category === 'snack' ? snackSection(group, meals) : categorySection(group))).join('');
  applyLockState();
  renderTray();
}

// Cheap in-place update after a tap — avoids rebuilding the cards (and reloading their images).
function syncSelectionUI() {
  document.querySelectorAll('#menuCategories .op-meal').forEach((card) => {
    const selected = state.selections[card.getAttribute('data-category')].includes(Number(card.getAttribute('data-item-id')));
    card.classList.toggle('is-selected', selected);
    card.setAttribute('aria-pressed', String(selected));
    const action = card.querySelector('.op-meal-action');
    if (action) action.textContent = selected ? 'Remove' : 'Add';
  });
  renderTray();
  renderActionBar();
}

function applyLockState() {
  $('healthOverride').disabled = isLocked();
  $('detailSections').classList.toggle('is-locked', isLocked());
  renderAi();
  applyConditionCap();
}

function renderStatus() {
  const card = $('statusCard');
  if (!state.order) {
    card.hidden = true;
    return;
  }
  const order = state.order;
  const currentIndex = STATUS_STEPS.findIndex(([status]) => status === order.status);

  const meals = CATEGORIES.flatMap((category) => order.items[category].map((item) => ({ category, item })))
    .map(({ category, item }) => {
      const photo = item.thumbUrl ? `<img src="${escapeHtml(item.thumbUrl)}" alt="" loading="lazy" decoding="async">` : '<span>&#127860;</span>';
      return `<li><span class="op-order-photo">${photo}</span>
        <span><span class="op-order-cat">${(findMenuItem(item.id) || {}).isWine ? WINE_LABEL : CATEGORY_LABELS[category]}</span><span class="op-order-name">${escapeHtml(item.name)}</span></span></li>`;
    })
    .join('');

  card.innerHTML = `
    <div class="op-status-head">
      <span class="op-ordered-badge">${order.status === 'completed' ? 'Completed' : 'Ordered'} &#10003;</span>
      <span class="op-status-seat">Seat ${escapeHtml(order.seatId)}</span>
    </div>
    <ol class="op-steps">${STATUS_STEPS.map(
      ([status, label], index) =>
        `<li class="${index < currentIndex ? 'is-done' : ''}${index === currentIndex ? ' is-current' : ''}"><span>${label}</span></li>`
    ).join('')}</ol>
    <p class="op-status-text">${STATUS_TEXT[order.status]}</p>
    <ul class="op-order-list">${meals}</ul>
    ${order.status === 'completed' && state.myMode ? '<p class="op-status-text op-status-reorder"><a class="op-btn op-btn-small" href="order.html">Order again</a></p>' : ''}
    ${order.status === 'completed' && !state.myMode ? '<p class="op-status-text op-status-reorder">Ready for another order? Choose below and tap <strong>Place New Order</strong>.</p>' : ''}`;
  card.hidden = false;
}

function renderActionBar() {
  const bar = $('actionBar');
  if (!state.seat) {
    bar.hidden = true;
    return;
  }
  bar.hidden = !state.menuVisible;
  if (bar.hidden) return;
  const count = pickCount();
  const button = $('placeOrderBtn');
  const locked = isLocked();

  button.textContent = state.busy ? 'Sending…' : isCompleted() ? 'Place New Order' : state.order ? 'Update Order' : 'Place Order';
  button.disabled = state.busy || locked || count === 0;
  $('actionSummary').textContent = locked
    ? 'Order locked — the crew is on it'
    : count === 0
      ? 'Select at least one item'
      : `${count} item${count === 1 ? '' : 's'} selected`;
}

function renderAll() {
  renderSeat();
  renderFlightState();
  renderConditions();
  renderMenu();
  renderAi();
  renderStatus();
  renderActionBar();
  renderNotices();
}

// ---------------------------------------------------------------------------
// Menu loading
// ---------------------------------------------------------------------------

let menuRequestId = 0;

// Items that stopped being orderable (new condition, sold out meanwhile) are
// dropped from the selection, and the passenger is told why.
function reconcileSelections() {
  const notices = [];
  for (const category of CATEGORIES) {
    state.selections[category] = state.selections[category].filter((itemId) => {
      const item = findMenuItem(itemId);
      if (!item || item.premiumOnly) return false;
      if (blockingConflicts(item).length) {
        notices.push({ type: 'warn', text: `Removed ${item.name}: ${blockingConflicts(item)[0].message}` });
        return false;
      }
      if (item.soldOut) {
        notices.push({ type: 'warn', text: `Removed ${item.name}: it just sold out.` });
        return false;
      }
      return true;
    });
  }
  if (notices.length) setNotices(notices);
}

async function loadMenu() {
  if (!state.seatId) return;
  const requestId = ++menuRequestId;
  try {
    const menu = await getPortalMenu({
      seat: state.seatId,
      conditions: [...state.conditions],
      token: state.token,
    });
    if (requestId !== menuRequestId) return; // a newer request superseded this one
    state.menu = menu;
    reconcileSelections();
    renderMenu();
    renderActionBar();
  } catch (err) {
    if (requestId !== menuRequestId) return;
    $('menuCategories').innerHTML = `<div class="panel-placeholder">${escapeHtml(friendlyError(err))}</div>`;
  }
}

// ---------------------------------------------------------------------------
// Seat + saved-order handling
// ---------------------------------------------------------------------------

function normalizeSeat(raw) {
  return String(raw || '').replace(/\s+/g, '').toUpperCase();
}

function hydrateFromOrder(order) {
  state.order = order;
  state.name = order.passengerName || state.name;
  state.haul = order.haulLength;
  state.conditions = new Set(order.conditions.map((condition) => condition.id));
  state.healthOverride = !!order.healthOverride;
  $('healthOverride').checked = state.healthOverride;
  state.selections = emptySelections();
  for (const category of CATEGORIES) {
    state.selections[category] = order.items[category].map((item) => item.id);
  }
}

function resetForSeat() {
  state.order = null;
  state.token = null;
  state.menu = null;
  state.conditions = new Set();
  state.healthOverride = false;
  $('healthOverride').checked = false;
  state.selections = emptySelections();
  setNotices([]);
}

async function submitSeat(rawSeat) {
  const seatId = normalizeSeat(rawSeat);
  const errorEl = $('seatError');
  errorEl.hidden = true;

  if (!seatId) {
    errorEl.textContent = 'Enter your seat number, for example 12A.';
    errorEl.hidden = false;
    return;
  }

  $('seatContinue').disabled = true;
  try {
    const seat = await getSeatInfo(seatId);
    const name = $('nameInput').value.trim() || store.get('meal.name') || '';
    // One device per seat: this fails with a 409 if another device holds it.
    const claim = await claimSeat(seat.seatId, store.get(`meal.token.${seat.seatId}`), name);
    resetForSeat();
    state.seatId = seat.seatId;
    state.seat = seat;
    state.name = name;
    store.set('meal.seat', seat.seatId);
    if (state.name) store.set('meal.name', state.name);

    state.token = claim.token;
    store.set(`meal.token.${seat.seatId}`, claim.token);
    try {
      const { order } = await getMyOrder(seat.seatId, state.token);
      hydrateFromOrder(order);
    } catch (err) {
      // 404 just means no order yet on this seat; anything else is a real problem.
      if (!(err instanceof ApiError && err.status === 404)) throw err;
    }

    renderAll();
    joinSeatRoom();
    await loadMenu();
  } catch (err) {
    errorEl.textContent =
      err instanceof ApiError && err.status === 404
        ? `We couldn't find seat ${seatId} on this aircraft. Check the number above your seat.`
        : friendlyError(err);
    errorEl.hidden = false;
  } finally {
    $('seatContinue').disabled = false;
  }
}

function onChangeSeat() {
  if (state.seatId && state.token && !state.order) {
    releaseSeatClaim(state.seatId, state.token); // never ordered: free the seat for someone else
    store.remove(`meal.token.${state.seatId}`);
  }
  state.seat = null;
  state.seatId = null;
  resetForSeat();
  store.remove('meal.seat');
  $('seatInput').value = '';
  renderAll();
  $('seatInput').focus();
}

// ---------------------------------------------------------------------------
// User actions
// ---------------------------------------------------------------------------

let conditionTimer = null;

function onConditionClick(event) {
  const chip = event.target.closest('[data-condition]');
  if (!chip || isLocked()) return;
  const id = chip.getAttribute('data-condition');

  if (state.conditions.has(id)) {
    state.conditions.delete(id);
  } else if (id === 'wine' || conditionCount() < state.health.maxConditions) {
    state.conditions.add(id);
    // Wine and Halal cannot go together: choosing one clears the other.
    const other = EXCLUSIVE[id];
    if (other && state.conditions.delete(other)) {
      const otherChip = $('conditionChips').querySelector(`[data-condition="${other}"]`);
      otherChip?.classList.remove('is-on');
      otherChip?.setAttribute('aria-pressed', 'false');
    }
  } else {
    return;
  }
  state.ai = { loading: false, result: null, error: null };
  renderAi();
  chip.classList.toggle('is-on', state.conditions.has(id));
  chip.setAttribute('aria-pressed', String(state.conditions.has(id)));
  applyConditionCap();

  // Debounced: a passenger ticking several conditions triggers one refresh, not several.
  clearTimeout(conditionTimer);
  conditionTimer = setTimeout(loadMenu, 250);
}

function onMealClick(event) {
  const card = event.target.closest('.op-meal');
  if (!card || isLocked()) return;
  const item = findMenuItem(Number(card.getAttribute('data-item-id')));
  if (!item || blockingConflicts(item).length || item.soldOut) return; // the reason is already shown on the card

  if (item.premiumOnly) return;
  if (isSelected(item)) removeItem(item);
  else if (!addItem(item)) return;
  syncSelectionUI();
}

function buildOrderBody() {
  return {
    seatId: state.seatId,
    passengerName: state.name || undefined,
    // No haulLength here — the server derives it from the flight settings itself.
    conditions: [...state.conditions],
    healthOverride: state.healthOverride,
    selections: Object.fromEntries(CATEGORIES.map((category) => [category, [...state.selections[category]]])),
  };
}

async function onPlaceOrder() {
  if (state.busy || isLocked() || pickCount() === 0) return;
  state.busy = true;
  setNotices([]);
  renderActionBar();

  try {
    const result = await placeOrder(buildOrderBody(), state.token);
    if (result.token) {
      state.token = result.token;
      store.set(`meal.token.${state.seatId}`, result.token);
    }
    state.order = result.order;
    joinSeatRoom();
    renderStatus();
    applyLockState();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (err) {
    await handleOrderError(err);
  } finally {
    state.busy = false;
    renderActionBar();
  }
}

async function handleOrderError(err) {
  if (err instanceof ApiError && err.status === 422 && Array.isArray(err.body.problems)) {
    // A meal stopped being orderable between choosing and sending (e.g. someone took the last one).
    const notices = err.body.problems.map((problem) => {
      state.selections[problem.category] = state.selections[problem.category].filter((id) => id !== problem.itemId);
      return { type: 'warn', text: `${problem.itemName}: ${problem.message}` };
    });
    await loadMenu();
    setNotices(notices);
    return;
  }
  if (err instanceof ApiError && err.status === 409) {
    try {
      const { order } = await getMyOrder(state.seatId, state.token);
      state.order = order;
      renderStatus();
      applyLockState();
    } catch (ignored) { /* the socket will bring the latest status */ }
  }
  setNotices([{ type: 'error', text: friendlyError(err) }]);
}

// ---------------------------------------------------------------------------
// Live updates
// ---------------------------------------------------------------------------

let socket = null;

function setLive(isLive) {
  const el = $('liveIndicator');
  el.textContent = isLive ? 'Live' : 'Reconnecting…';
  el.classList.toggle('is-live', isLive);
}

// The crew released this seat's order (or it vanished while the phone was offline).
function releaseOrder() {
  store.remove(`meal.token.${state.seatId}`);
  resetForSeat();
  setNotices([{ type: 'info', text: 'The cabin crew released your order. You can place a new one.' }]);
  renderAll();
  loadMenu();
}

// Events are only pushed while connected, so after every (re)join the page asks
// the server for the order's current state instead of trusting what it missed.
async function resyncOrder() {
  if (!state.seatId || !state.token) return;
  try {
    const { order } = await getMyOrder(state.seatId, state.token);
    state.order = order;
    renderStatus();
    applyLockState();
    renderActionBar();
  } catch (err) {
    // 404 with no order yet is normal (the seat is only claimed); it only means
    // "released" when an order that was there has vanished.
    if (err instanceof ApiError && (err.status === 403 || (err.status === 404 && state.order))) releaseOrder();
  }
}

function joinSeatRoom() {
  if (!socket || !socket.connected || !state.seatId || !state.token) return;
  socket.emit('join:seat', { seatId: state.seatId, token: state.token }, (ack) => {
    if (ack && ack.ok) resyncOrder();
    else if (state.order) releaseOrder(); // the token no longer matches an order: it was released
  });
}

function connectSocket() {
  if (typeof window.io !== 'function') {
    $('liveIndicator').textContent = 'Offline';
    return;
  }
  socket = window.io();
  socket.on('connect', () => {
    setLive(true);
    joinSeatRoom(); // also re-joins automatically after a Wi-Fi drop
  });
  socket.on('disconnect', () => setLive(false));

  socket.on('order:upserted', (order) => {
    if (order.seatId !== state.seatId) return;
    state.order = order;
    renderStatus();
    applyLockState();
    renderActionBar();
  });

  // The crew cleared the whole flight: forget this seat and start over.
  socket.on('session:reset', () => {
    if (state.myMode) {
      showNoOrder();
      return;
    }
    if (!state.seatId) return;
    store.remove(`meal.token.${state.seatId}`);
    onChangeSeat();
    setNotices([{ type: 'info', text: 'The cabin crew has reset the flight. Please choose your seat again.' }]);
  });

  socket.on('order:deleted', ({ seatId }) => {
    if (seatId === state.seatId) releaseOrder();
  });

  // Staff changed availability/stock/meals, or the admin changed the flight's
  // haul length or lock state — re-check both; refreshFlightSettings() reloads
  // the menu itself when that's still appropriate (see its own logic).
  socket.on('menu:changed', () => refreshFlightSettings({ isLiveUpdate: true }));
}

// ---------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------

// The QR is just this page's own address, same mechanism as qr.html — public
// endpoint, no crew auth, and always correct for whatever address this page
// was actually reached at.
function renderSeatPickerQr() {
  const url = `${window.location.origin}/order.html`;
  $('seatPickerQr').src = `/api/qr.svg?url=${encodeURIComponent(url)}`;
}

// The same public, unauthenticated map used by a350.html's customer picker —
// tapping a seat here does exactly what typing it and pressing Continue does.
// Two layouts are rendered from the same data: a wide horizontal map for
// tablet/desktop, and a top-to-bottom "plane from above" map for phones —
// a CSS media query shows exactly one of them (see order.css).
async function initSeatPicker() {
  renderSeatPickerQr();
  try {
    const [gridConfig, seats] = await Promise.all([getGridConfig(), getAllSeats()]);
    const onPick = (seatId) => {
      $('seatInput').value = seatId;
      submitSeat(seatId);
    };
    renderSeatMap(gridConfig, seats, onPick);
    renderVerticalSeatMap(gridConfig, seats, onPick);
  } catch (err) {
    const failed = '<div class="panel-placeholder">Could not load the seat map. You can still enter your seat number below.</div>';
    $('seatmap').innerHTML = failed;
    $('seatmapVertical').innerHTML = failed;
  }
}

// "My order": a read-only look at this device's own order. It never opens the
// menu: with no order it says so, with a finished one it says "Completed".
function showNoOrder() {
  state.order = null;
  $('statusCard').innerHTML = `
    <div class="op-status-head"><span class="op-ordered-badge op-badge-none">No order yet</span></div>
    <p class="op-status-text">You haven't ordered anything yet.</p>
    <p class="op-status-text"><a class="op-btn op-btn-small" href="order.html?pick=1">Order a meal</a></p>`;
  $('statusCard').hidden = false;
}

// The menu page opens on this passenger's own cabin when their seat is known.
async function showExploreMenu(seatId) {
  $('exploreCard').hidden = false;
  if (!seatId) return;
  try {
    const { classType } = await getSeatInfo(seatId);
    const params = new URLSearchParams({ from: 'my', class: classType, haul: state.haul || '' });
    $('exploreLink').href = `menu.html?${params}`;
  } catch (err) { /* the plain link still works */ }
}

async function showMyOrder() {
  state.myMode = true;
  $('seatCard').hidden = true;
  $('detailSections').hidden = true;
  $('actionBar').hidden = true;
  const seatId = store.get('meal.seat');
  const token = seatId && store.get(`meal.token.${seatId}`);
  showExploreMenu(seatId);
  if (!token) return showNoOrder();
  try {
    const { order } = await getMyOrder(seatId, token);
    state.seatId = seatId;
    state.token = token;
    state.order = order;
    renderStatus();
    joinSeatRoom();
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 403)) return showNoOrder();
    $('statusCard').innerHTML = `<p class="op-status-text">${escapeHtml(friendlyError(err))}</p>`;
    $('statusCard').hidden = false;
  }
}

function bindEvents() {
  $('seatContinue').addEventListener('click', () => submitSeat($('seatInput').value));
  $('seatInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitSeat($('seatInput').value);
  });
  $('nameInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitSeat($('seatInput').value);
  });
  $('menuLockedCard').addEventListener('click', (event) => {
    if (event.target.closest('#unlockMenuBtn')) onUnlockMenuClick();
  });
  $('conditionChips').addEventListener('click', onConditionClick);
  $('healthOverride').addEventListener('change', onHealthOverrideChange);
  $('menuCategories').addEventListener('click', onMealClick);
  $('menuCategories').addEventListener('click', (event) => {
    const tab = event.target.closest('[data-meal-tab]');
    if (tab) showMealTab(tab.dataset.mealTab);
  });
  $('orderTray').addEventListener('click', (event) => {
    const button = event.target.closest('[data-remove-id]');
    const item = button && findMenuItem(Number(button.getAttribute('data-remove-id')));
    if (!item || isLocked()) return;
    removeItem(item);
    syncSelectionUI();
    renderAi();
  });
  $('placeOrderBtn').addEventListener('click', onPlaceOrder);
  $('aiBtn').addEventListener('click', onAiClick);
  $('aiResult').addEventListener('click', onAiChoose);
  $('aiResult').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target.matches('[data-ai-view]')) onAiChoose(event);
  });
}

async function init() {
  bindEvents();
  $('nameInput').value = store.get('meal.name') || '';

  try {
    state.health = await getHealthConditions();
  } catch (err) {
    $('seatError').textContent = friendlyError(err);
    $('seatError').hidden = false;
  }
  await refreshFlightSettings();

  connectSocket();
  initSeatPicker();
  fetch('/api/features')
    .then((res) => res.json())
    .then((features) => {
      state.aiAvailable = !!features.aiSuggestions;
      renderAi();
    })
    .catch(() => {}); // unknown: leave the button, the server will answer if it is tried
  renderAll();

  const params = new URLSearchParams(window.location.search);
  const linkedSeat = params.get('seat');
  // ?pick=1 (the landing page's plain "Customer" link) means "show the seat
  // picker regardless of what's remembered" — a deliberate fresh start, not a
  // page reload. A reload carries no query string at all and still resumes
  // whatever seat was last used, which is what lets an in-progress order
  // survive a refresh. An explicit ?seat= (the map, or the "My Order" link)
  // always wins over both.
  const forcePicker = params.has('pick');
  const myOrderView = params.has('my');
  if (linkedSeat || forcePicker || myOrderView) window.history.replaceState(null, '', 'order.html'); // keep the address bar tidy

  if (myOrderView) {
    await showMyOrder();
    return;
  }

  if (linkedSeat) {
    $('seatInput').value = linkedSeat;
    await submitSeat(linkedSeat);
  } else if (!forcePicker) {
    const startSeat = store.get('meal.seat');
    if (startSeat) {
      $('seatInput').value = startSeat;
      await submitSeat(startSeat);
    }
  }
}

init();
