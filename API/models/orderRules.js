// How much each cabin may order at once. The numbers live here so they are
// easy to change.
//
//   First    up to 5 food items per passenger (every dish counts), drinks free
//   Business 1 or 2 full meals depending on flight length, plus snacks, light
//            bites and drinks; two appetisers can stand in for one meal
//   Economy  1 meal per order, plus appetisers
//
// In Business and Economy a "meal" is a main course. Two appetisers (Business)
// count as one meal, a "light meal". Sides, bread, snacks and drinks are free extras; each
// meal comes with one dessert, cheese board or chocolates.
const MEAL_LIMITS = {
  First: { shortHaul: 5, mediumHaul: 5, longHaul: 5 },
  Business: { shortHaul: 1, mediumHaul: 2, longHaul: 2 },
  Economy: { shortHaul: 1, mediumHaul: 1, longHaul: 1 },
};
const ECONOMY_APPETISER_LIMIT = 2;
const SWEET_COURSES = ['dessert', 'cheese', 'chocolate'];

const courseOf = (dish) => dish.course || 'main';

function getRules(classType, haulLength) {
  const maxMeals = (MEAL_LIMITS[classType] || MEAL_LIMITS.Economy)[haulLength] || 1;
  const economy = classType === 'Economy';
  const countAllFood = classType === 'First';
  const lines = countAllFood
    ? [`Up to ${maxMeals} food items on this flight`, 'Drinks are unlimited']
    : economy
    ? ['1 meal per order, plus up to 2 appetisers', 'Snacks and drinks are always included']
    : [
        `Up to ${maxMeals} meal${maxMeals === 1 ? '' : 's'} on this flight`,
        'Two appetisers count as one light meal',
        'Snacks and drinks are unlimited',
      ];
  return { classType, haulLength, maxMeals, countAllFood, lightMeals: !economy, appetiserLimit: economy ? ECONOMY_APPETISER_LIMIT : null, lines };
}

function mealCounts(dishes) {
  const mains = dishes.filter((dish) => courseOf(dish) === 'main').length;
  const appetisers = dishes.filter((dish) => courseOf(dish) === 'appetiser').length;
  const sweets = dishes.filter((dish) => SWEET_COURSES.includes(courseOf(dish))).length;
  return { mains, appetisers, sweets };
}

// Returns a list of plain-language problems (empty when the order is fine).
function checkOrderRules(classType, haulLength, dishes) {
  const rules = getRules(classType, haulLength);
  const { mains, appetisers, sweets } = mealCounts(dishes);
  const problems = [];

  if (rules.countAllFood) {
    const food = dishes.filter((dish) => courseOf(dish) !== 'drink').length;
    if (food > rules.maxMeals) {
      problems.push(`${classType} Class can order up to ${rules.maxMeals} food items on this flight. Drinks don't count. Remove a dish to continue.`);
    }
    return problems;
  }

  if (rules.lightMeals) {
    const used = mains + Math.floor(appetisers / 2);
    if (used > rules.maxMeals) {
      problems.push(
        `${classType} Class can order up to ${rules.maxMeals} meal${rules.maxMeals === 1 ? '' : 's'} on this flight. ` +
          'Two appetisers count as one meal. Remove a dish to continue.'
      );
    }
  } else {
    if (mains > rules.maxMeals) {
      problems.push('Economy Class can order 1 meal at a time. Remove a main course to continue.');
    }
    if (appetisers > rules.appetiserLimit) {
      problems.push(`Economy Class can add up to ${rules.appetiserLimit} appetisers. Remove one to continue.`);
    }
  }

  const mealsUsed = rules.lightMeals ? mains + Math.floor(appetisers / 2) : mains;
  const sweetLimit = Math.max(1, mealsUsed);
  if (sweets > sweetLimit) {
    problems.push(`Each meal comes with one dessert, cheese board or chocolates. You can have ${sweetLimit}; remove one to continue.`);
  }
  return problems;
}

module.exports = { MEAL_LIMITS, SWEET_COURSES, getRules, checkOrderRules };
