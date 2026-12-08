// Which meal categories this flight offers. Breakfast, lunch and dinner are the
// admin's choice (flight settings); snacks and drinks are always offered.
const db = require('../db/connection');

const MEAL_SERVICES = ['breakfast', 'lunch', 'dinner'];

function getMealServices() {
  const row = db.prepare('SELECT meal_services AS mealServices FROM flight_settings WHERE id = 1').get();
  const stored = row ? row.mealServices.split(',') : MEAL_SERVICES;
  return MEAL_SERVICES.filter((meal) => stored.includes(meal));
}

function getServedCategories() {
  return ['snack', ...getMealServices(), 'beverage'];
}

module.exports = { MEAL_SERVICES, getMealServices, getServedCategories };
