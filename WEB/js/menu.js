import { getMenu } from './menuApi.js';

const ICON_GLYPHS = {
  dip: '🫓', chicken: '🍗', dumpling: '🥟', dessert: '🍮', chocolate: '🍫',
  champagne: '🍾', wine: '🍷', egg: '🍳', tofu: '🧈', waffle: '🧇',
  caviar: '🥄', soup: '🥣', antipasti: '🍖', salad: '🥗', beef: '🥩',
  fish: '🐟', tart: '🥧', fruit: '🍉', cheese: '🧀', noodles: '🍜',
  pie: '🥧', sandwich: '🥪', yoghurt: '🥛', crepe: '🥞', bread: '🍞',
  pizza: '🍕', rice: '🍚', cocktail: '🍹',
};

function glyphFor(icon) {
  return ICON_GLYPHS[icon] || '🍽️';
}

const DIETARY_LABELS = { vegetarian: 'Vegetarian', healthier: 'Healthier Meal' };

function renderDishCard(item) {
  const photo = item.imageUrl
    ? `<img src="${item.imageUrl}" alt="${item.name}">`
    : `<div class="dish-photo-placeholder icon-${item.icon}"><span>${glyphFor(item.icon)}</span></div>`;

  const badge = item.dietaryTag
    ? `<span class="badge dish-badge">${DIETARY_LABELS[item.dietaryTag] || item.dietaryTag}</span>`
    : '';

  return `<div class="dish-card">
    <div class="dish-photo">${photo}</div>
    <div class="dish-body">
      <div class="dish-name">${item.name}${badge}</div>
      ${item.description ? `<p class="dish-desc">${item.description}</p>` : ''}
      ${item.allergens && item.allergens.length ? `<p class="dish-allergens">Contains: ${item.allergens.join(', ')}</p>` : ''}
    </div>
  </div>`;
}

const COURSE_LABELS = {
  main: 'Main course',
  appetiser: 'Appetisers & Sides',
  bread: 'Bread',
  dessert: 'Desserts & Chocolates',
  cheese: 'Cheese',
  snack: 'Snacks',
  drink: 'Drinks',
};
// Courses shown under another course's heading.
const SHOWN_WITH = { side: 'appetiser', chocolate: 'dessert' };

function renderRow(items) {
  return `<div class="dish-row-wrap">
      <button type="button" class="dish-scroll-btn dish-scroll-prev" aria-label="Scroll left">&#8249;</button>
      <div class="dish-row">${items.map(renderDishCard).join('')}</div>
      <button type="button" class="dish-scroll-btn dish-scroll-next" aria-label="Scroll right">&#8250;</button>
    </div>`;
}

// A meal's dishes are split by course (main course, desserts, cheese...) so a
// cheese board or fruit never sits among the main dishes.
function renderSection(section) {
  const groups = new Map();
  for (const item of section.items) {
    const course = SHOWN_WITH[item.course] || item.course || 'main';
    if (!groups.has(course)) groups.set(course, []);
    groups.get(course).push(item);
  }
  const order = Object.keys(COURSE_LABELS);
  const courses = [...groups.keys()].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  const body =
    courses.length === 1
      ? renderRow(section.items)
      : courses.map((course) => `<h3 class="menu-course-title">${COURSE_LABELS[course] || course}</h3>${renderRow(groups.get(course))}`).join('');
  return `<section class="menu-section">
    <h2 class="menu-section-title">${section.sectionName}</h2>
    ${body}
  </section>`;
}

function wireScrollButtons(container) {
  container.querySelectorAll('.dish-row-wrap').forEach((wrap) => {
    const row = wrap.querySelector('.dish-row');
    wrap.querySelector('.dish-scroll-prev').addEventListener('click', () => {
      row.scrollBy({ left: -260, behavior: 'smooth' });
    });
    wrap.querySelector('.dish-scroll-next').addEventListener('click', () => {
      row.scrollBy({ left: 260, behavior: 'smooth' });
    });
  });
}

const state = { classType: 'First', haulLength: 'shortHaul' };

async function render() {
  const container = document.getElementById('menuContent');
  container.innerHTML = '<div class="panel-placeholder">Loading menu&hellip;</div>';
  try {
    const { sections } = await getMenu(state.classType, state.haulLength);
    if (!sections.length) {
      container.innerHTML = '<div class="panel-placeholder">No menu content available for this combination yet.</div>';
      return;
    }
    container.innerHTML = sections.map(renderSection).join('');
    wireScrollButtons(container);
  } catch (err) {
    console.error(err);
    container.innerHTML = '<div class="panel-placeholder">Failed to load menu. Is the server running?</div>';
  }
}

function wireTabs() {
  document.querySelectorAll('[data-class-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.classType = btn.getAttribute('data-class-type');
      document.querySelectorAll('[data-class-type]').forEach((b) => b.classList.toggle('active', b === btn));
      render();
    });
  });
  document.querySelectorAll('[data-haul-length]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.haulLength = btn.getAttribute('data-haul-length');
      document.querySelectorAll('[data-haul-length]').forEach((b) => b.classList.toggle('active', b === btn));
      render();
    });
  });
}

// Opened from "My order": show only the passenger's own cabin, and link back.
function applyLinkParams() {
  const params = new URLSearchParams(window.location.search);
  const pick = (attr, value) => {
    const buttons = [...document.querySelectorAll(`[${attr}]`)];
    const match = buttons.find((b) => b.getAttribute(attr) === value);
    if (match) buttons.forEach((b) => b.classList.toggle('active', b === match));
    return !!match;
  };
  if (pick('data-class-type', params.get('class'))) {
    state.classType = params.get('class');
    document.getElementById('classTabs').hidden = true;
  }
  if (pick('data-haul-length', params.get('haul'))) state.haulLength = params.get('haul');
  if (params.get('from') === 'my') {
    const back = document.querySelector('.topbar-nav a[href="order.html"]');
    back.href = 'order.html?my=1';
    back.textContent = 'My Order';
  }
}

wireTabs();
applyLinkParams();
render();
