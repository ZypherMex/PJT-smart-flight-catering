// Initial health-condition rules. Seeded once into the DB; after that the
// database (managed from the admin area) is the source of truth.
//
// Condition ids deliberately equal the old seat_preferences column names so the
// one-time migration can copy existing selections across by id.

const { DISH_ALLERGENS } = require('./dishAllergens');

const RESTRICTION_TAGS = [
  { tag: 'peanut', label: 'Peanuts', kind: 'ingredient' },
  { tag: 'tree_nut', label: 'Tree nuts', kind: 'ingredient' },
  { tag: 'egg', label: 'Eggs', kind: 'ingredient' },
  { tag: 'dairy', label: 'Dairy', kind: 'ingredient' },
  { tag: 'gluten', label: 'Gluten', kind: 'ingredient' },
  { tag: 'soy', label: 'Soy', kind: 'ingredient' },
  { tag: 'sesame', label: 'Sesame', kind: 'ingredient' },
  { tag: 'meat', label: 'Meat', kind: 'ingredient' },
  { tag: 'fish', label: 'Fish', kind: 'ingredient' },
  { tag: 'pork', label: 'Pork', kind: 'ingredient' },
  { tag: 'alcohol', label: 'Alcohol', kind: 'ingredient' },
  { tag: 'high_sugar', label: 'Sugar', kind: 'nutrition' },
  { tag: 'high_sodium', label: 'Sodium', kind: 'nutrition' },
  { tag: 'high_fat', label: 'Fat', kind: 'nutrition' },
];

const BUILTIN_CONDITIONS = [
  { id: 'peanut_allergy', label: 'Peanuts', group: 'allergies', forbids: ['peanut', 'tree_nut'] },
  { id: 'egg_allergy', label: 'Eggs', group: 'allergies', forbids: ['egg'] },
  { id: 'milk_allergy', label: 'Milk / dairy', group: 'allergies', forbids: ['dairy'] },
  { id: 'sesame_allergy', label: 'Sesame', group: 'allergies', forbids: ['sesame'] },
  { id: 'soy_allergy', label: 'Soy', group: 'allergies', forbids: ['soy'] },
  { id: 'lactose_gluten_intolerance', label: 'Lactose / Gluten intolerance', group: 'intolerances', forbids: ['dairy', 'gluten'] },
  { id: 'diabetes', label: 'Diabetes', group: 'medicalConditions', forbids: ['high_sugar'] },
  { id: 'high_blood_pressure', label: 'High blood pressure', group: 'medicalConditions', forbids: ['high_sodium'] },
  { id: 'high_cholesterol', label: 'High cholesterol', group: 'medicalConditions', forbids: ['high_fat'] },
  { id: 'heart_disease', label: 'Heart disease', group: 'medicalConditions', forbids: ['high_fat', 'high_sodium'] },
  { id: 'kidney_disease', label: 'Kidney disease', group: 'medicalConditions', forbids: ['high_sodium'] },
  { id: 'vegetarian_vegan', label: 'Vegetarian / vegan', group: 'other', forbids: ['meat', 'fish', 'egg'] },
  { id: 'halal', label: 'Halal', group: 'other', forbids: ['pork', 'alcohol'] },
  // An opt-in, not a restriction: alcohol stays blocked until this is chosen.
  { id: 'wine', label: 'Wine', group: 'other', forbids: [] },
];

// Keyword rules matched against "name + description". These are *inferred*
// defaults, deliberately conservative (when a dish plausibly contains an
// allergen, it is tagged) and flagged "needs review" until staff confirm them.
const TAG_RULES = {
  peanut: /peanut|groundnut/,
  tree_nut: /almond|pistachio|hazelnut|macadamia|walnut|cashew|pecan|frangipane|baklawa|baklava|praline|marzipan|pesto|\bnuts?\b/,
  egg: /\begg|omelette|frittata|bayd|anglaise|frangipane|waffle|cr[eê]pe|mousse|quiche|custard|cake|muffin|brioche|meringue|mayonnaise|aioli|french toast|rancheros|akuri|burji|bhurji|pancake|tonka|mfarakeh/,
  dairy: /paneer|feta|rasmalai|rabri|halloumi|haloumi|labneh|scone|cheese|mozzarella|parmesan|cream|yoghurt|yogurt|milk|butter|beurre|ashta|mousse|waffle|cr[eê]pe|omelette|anglaise|chocolate|ganache|kunafe|frangipane|custard|quiche|korma|ghee|latte|cappuccino|red leicester|cake|muffin|baklawa|croissant|brioche|pudding|smoothie|lazeez|akuri|burji|bhurji|mfarakeh/,
  gluten: /bread|\bpav\b|toast|sandwich|\brye\b|waffle|cr[eê]pe|noodle|\bpie\b|\btart\b|maamoul|frangipane|pizza|pastry|pastries|biscuit|blini|melba|cracker|barley|fatayer|spring roll|kunafe|crumble|scone|muffin|cake|croissant|brioche|paratha|naan|\broll\b|quiche|baklawa|baklava|orzo|couscous|pasta|dumpling|cereal|granola|\boat|wheat|flour|dosa|\bbun\b|slider|pancake|momawash/,
  soy: /\bsoy|tofu|bean curd|edamame|miso|teriyaki/,
  sesame: /sesame|tahini|houmous|hummus|baba ghanou|zaatar|za'atar|muhammara|mezze|arabic dips/,
  meat: /mutton|veal|mortadella|coppa|tikka|kabob|joojeh|shish|momawash|murgh|salounah|chicken|beef|lamb|turkey|sausage|chipolata|bresaola|wagyu|kebab|rasher|\bham\b|bacon|\bmeat\b|kofta|chebab|deli|slider|mixed grill|achari|handi|dhaniya/,
  fish: /halibut|lobster|kingfish|crab|prawn|shrimp|seafood|salmon|trout|caviar|\bfish\b|tuna|anchov|sardine|\bcod\b|scallop|mussel|oyster|langoustine/,
  pork: /\bpork\b|bacon|\bham\b|pancetta|mortadella|coppa/,
  alcohol: /champagne|\bwine\b|\bport\b/,
  high_sugar: /compote|jell(y|ies)|caramel|syrup|maamoul|waffle|mousse|ganache|chocolate|cake|baklawa|rasmalai|pudding|custard|\bjuice|lemonade|smoothie|\bdate/,
  high_sodium: /kebab|kofta|soup|sandwich|noodle|marinad|paella|houmous|hummus|\bjus\b|bresaola|caviar|sausage|chipolata|rasher|cheese|pizza|\bpie\b|soy chilli|antipasti|zaatar|broth|consomm|deli|slider|miso|chaat|achari/,
  high_fat: /cheese|cream|butter|beurre|\bpie\b|ganache|pizza|frangipane|waffle|korma|lazeez|ghee|fried|mixed grill/,
};

// The tags shown to passengers as "Contains: ..." on every dish.
const ALLERGEN_TAGS = ['peanut', 'tree_nut', 'egg', 'dairy', 'gluten', 'soy', 'sesame', 'fish'];

const ICON_TAGS = {
  champagne: ['alcohol'],
  wine: ['alcohol'],
  dessert: ['high_sugar'],
  tart: ['high_sugar'],
  chocolate: ['high_sugar'],
};

function inferItemTags({ name, description, icon }) {
  // Wine/champagne descriptions are tasting notes ("hint of toast"), not
  // ingredients, so ingredient keyword rules must not run on them.
  if (icon === 'champagne' || icon === 'wine') return ['alcohol'];

  const text = `${name} ${description || ''}`.toLowerCase();
  const tags = new Set(ICON_TAGS[icon] || []);
  for (const [tag, pattern] of Object.entries(TAG_RULES)) {
    if (pattern.test(text)) tags.add(tag);
  }
  // Dishes on the real menu have hand-checked allergens that replace the keyword guess.
  const curated = DISH_ALLERGENS.get(String(name).trim().toLowerCase());
  if (curated) {
    for (const tag of ALLERGEN_TAGS) tags.delete(tag);
    for (const tag of curated) tags.add(tag);
  }
  return [...tags];
}

module.exports = { RESTRICTION_TAGS, BUILTIN_CONDITIONS, ALLERGEN_TAGS, inferItemTags };
