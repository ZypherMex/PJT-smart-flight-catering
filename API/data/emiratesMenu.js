// Emirates menu by cabin, flight length and meal, from the cabin class menu
// reference guide. Added on top of the original menu (menuCatalog.js) by
// addEmiratesMenuOnce() in db/migrate.js: a dish that already exists for the
// same cabin, flight length and meal is skipped, never added twice.
//
// course: main | appetiser | dessert | side | bread | cheese | chocolate | drink | snack
// The ordering rules (API/models/orderRules.js) count `main` and `appetiser`
// dishes as meals; the rest are extras.

const main = (name, description, icon = 'chicken', dietaryTag) => ({ name, description, icon, course: 'main', dietaryTag });
const starter = (name, description, icon = 'salad', dietaryTag) => ({ name, description, icon, course: 'appetiser', dietaryTag });
const sweet = (name, description, icon = 'dessert') => ({ name, description, icon, course: 'dessert' });
const side = (name, description, icon = 'rice', dietaryTag) => ({ name, description, icon, course: 'side', dietaryTag });
const bread = (name, description) => ({ name, description, icon: 'bread', course: 'bread' });
const snack = (name, description, icon = 'sandwich', dietaryTag) => ({ name, description, icon, course: 'snack', dietaryTag });
const drink = (name, description, icon = 'cocktail') => ({ name, description, icon, course: 'drink' });

const CHEESE = { ...sweet('Cheese Board', 'Seasonal boutique cheeses served with crackers, grapes, dried fruits and nuts', 'cheese'), course: 'cheese' };
const CHOCOLATES = { ...sweet('Fine Luxury Chocolates', 'An assortment of fine luxury chocolates', 'chocolate'), course: 'chocolate' };
const FRUIT = sweet('Seasonal Fruit', 'An assortment of fresh cut fruit', 'fruit');
const MEZZE = starter('Traditional Arabic Mezze', 'A spread of local savoury dishes including houmous, tabouleh, muhammara, baba ghanouj, stuffed vine leaves and lamb kibbeh', 'dip');
const YOUR_SALAD = starter('Your Salad, Your Way', 'A salad of your choice with toppings including cucumber, cherry tomatoes, carrots, chicken schnitzel and bocconcini, tossed with French dressing or olive oil and balsamic vinegar', 'salad');
const CEREAL = main('Breakfast Cereal', 'Choice of cornflakes, Brookfarm muesli or granola', 'bread', 'vegetarian');

// The two "Lunch & Dinner" columns in the guide are the same dishes, so they
// are written once and added to both meals.
const lunchDinner = (items) => [
  { section: 'Lunch', items },
  { section: 'Dinner', items },
];

// ---------------------------------------------------------------- drinks
const JUICES = [
  drink('Orange Juice', 'Freshly served orange juice', 'juice'),
  drink('Pineapple Juice', 'Pineapple juice', 'juice'),
  drink('Apple Juice', 'Apple juice', 'juice'),
  drink('Mango Juice', 'Mango juice', 'juice'),
  drink('Tomato Juice', 'Tomato juice', 'juice'),
  drink('Soft Drinks', 'Cola, diet cola or lemonade', 'juice'),
  drink('Water', 'Still or sparkling water', 'juice'),
];
const MOCKTAILS = [
  drink('Virgin Mary', 'Made with spiced tomato juice, or tailored to request'),
  drink('Orange Fizz', 'Freshly squeezed orange juice and ginger ale'),
  drink('Tropical Twist', 'A blend of strawberry, mango, orange, pineapple and banana'),
  drink('Rose Iced Tea', 'Tea lightly sweetened with a hint of lime and rose'),
  drink('Virgin Mojito', 'Muddled fresh lime, mint and sugar, topped with a splash of soda'),
  drink('Mint Lemonade', 'Freshly squeezed lemon juice, garnished with mint leaves'),
];
const HOT_DRINKS = [
  drink('Coffee', 'Freshly brewed coffee, espresso, macchiato, Americano or cappuccino; decaffeinated also available', 'coffee'),
  drink('Tea', 'Ceylon, chamomile, Moroccan mint, Earl Grey or green tea', 'coffee'),
  drink('Masala Chai', 'Fine tea, milk and aromatic spices with a hint of ginger, pepper and cardamom; no added sugar', 'coffee'),
];
const FIRST_DRINKS = [
  ...JUICES,
  drink('Beetroot, Apple, Celery and Ginger Drink', 'A fresh juice blend', 'juice'),
  drink('Banana and Vanilla Smoothie', 'Banana and vanilla smoothie', 'juice'),
  drink('Fever-Tree Premium Mixers', 'Soda, ginger ale or tonic water', 'cocktail'),
  drink('Vitality Boost', 'A refreshing, nutrient-rich drink with no added sugar or preservatives; gluten-free and vegan', 'juice'),
  ...MOCKTAILS,
  ...HOT_DRINKS,
  drink('Emirati Coffee', 'Signature Emirati coffee served from a traditional dallah pot with dates', 'coffee'),
  drink('Speciality Tea by Dilmah', 'Gourmet blends including the exclusive Emirates Signature tea', 'coffee'),
  drink('Milk', 'Fresh full cream, skimmed or non-dairy milk', 'milk'),
];
const BUSINESS_DRINKS = [
  ...JUICES,
  drink('Fever-Tree Premium Mixers', 'Soda, ginger ale or tonic water', 'cocktail'),
  drink('Vitality Boost', 'A refreshing, nutrient-rich drink with no added sugar or preservatives; gluten-free and vegan', 'juice'),
  ...MOCKTAILS,
  drink('Tanqueray Alcohol-Free Gin', 'Available with preferred mocktails and mixers', 'cocktail'),
  ...HOT_DRINKS,
  drink('Milk', 'Fresh full cream or non-dairy milk', 'milk'),
];
const ECONOMY_DRINKS = [
  drink('Water', 'Still or sparkling water', 'juice'),
  drink('Mango Juice', 'Mango juice', 'juice'),
  drink('Tomato Juice', 'Tomato juice', 'juice'),
  drink('Mint Lemonade', 'Freshly squeezed lemon juice, garnished with mint leaves'),
  drink('Coffee', 'Freshly brewed coffee', 'coffee'),
  drink('Tea', 'A selection of teas', 'coffee'),
  drink('Masala Chai', 'Fine tea, milk and aromatic spices with a hint of ginger, pepper and cardamom; no added sugar', 'coffee'),
  { name: 'Wines, Beers and Spirits', description: 'A selection served with meals (non-alcoholic beer also offered on medium and long fares)', icon: 'wine', course: 'drink' },
];
const drinksSection = (items) => ({ section: 'Juices & Drinks', items });

// ------------------------------------------------------------------ menu
const EMIRATES_MENU = {
  First: {
    shortHaul: [
      {
        section: 'Breakfast',
        items: [
          drink('Lime Drink with Mint and Ginger', 'A fresh lime drink with mint and ginger', 'juice'),
          main('Mushroom Chilli Omelette', 'Served with masala chicken sausages and aloo mutter', 'egg'),
          main('Masala Dosa', 'Served with steamed rice cakes, sambar and assorted coconut chutney', 'rice', 'vegetarian'),
          main('Feta and Spinach Omelette', 'Served with grilled chicken medallion, lyonnaise potatoes, sautéed spinach and roasted tomato with pepper', 'egg'),
          main('Paneer Bhurji', 'Scrambled cottage cheese served with steamed green pea curry and vegetable samosa', 'egg', 'vegetarian'),
          CEREAL,
          bread('Paratha, Pav and Croissant', 'A basket of paratha, pav and croissant'),
          bread('Brown Seeded Roll and Pastries', 'Brown seeded roll, almond croissant, blueberry brioche and coffee croissant'),
        ],
      },
      ...lunchDinner([
        main('Dhaniya Murgh', 'Chicken in a spiced coriander gravy, served with green pea pulao and curried vegetables', 'chicken'),
        main('Bhindi Amchuri', 'Tangy okra served with sweetcorn pulao, spiced lotus stems and curried lentils with fenugreek', 'rice', 'vegetarian'),
        main('Pink Peppercorn-crusted Salmon Trout', 'Served with dill cream, steamed broccolini, carrots and salsify purée', 'fish'),
        main('Lamb Korma with Morels', 'Served with garlic polenta and tempered spinach with rocket', 'beef'),
        side('Parsi Dal with Steamed Rice', 'Lentil side dish with steamed rice', 'rice', 'vegetarian'),
        bread('Paratha, Pav and Garlic Bread', 'A bread basket'),
        sweet('Selection of Sweets', 'Angoori rasmalai with rabri and almond pistachio roll'),
        sweet('Chocolate Truffle Slice', 'Served with raspberry jellies'),
        FRUIT, CHEESE, CHOCOLATES,
      ]),
      {
        section: 'Appetisers',
        items: [
          starter('Superior Chicken Broth', 'With carrots, bamboo shoots and spring onions', 'soup'),
          MEZZE,
          starter('Cumin Prawns', 'Served with papaya salad and tamarind dressing', 'fish'),
          YOUR_SALAD,
        ],
      },
      drinksSection(FIRST_DRINKS),
    ],
    mediumHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Feta and Spinach Omelette', 'Served with grilled chicken medallion, lyonnaise potatoes, sautéed spinach and roasted tomato with pepper', 'egg'),
          main('Huevos Rancheros', 'Poached eggs served with spiced tomato sauce, corn bread, pinto beans, sour cream and jalapeños', 'egg'),
          main('Chebab', 'Emirati pancakes with cardamom and saffron, served with date syrup, cream cheese and fresh berries', 'waffle'),
          main('Coconut Oat and Chia Pudding', 'Served with mango and passion fruit compote', 'yoghurt', 'vegetarian'),
          CEREAL,
        ],
      },
      {
        section: 'Lunch',
        items: [
          main('Wagyu Beef Tenderloin', 'Premium Japanese A5 wagyu beef, pan seared and served with morel rosemary jus, carrot mille-feuille, potatoes anna and steamed asparagus', 'beef'),
          main('Lemon Chicken', 'Served with peppercorn cream, lyonnaise potatoes and sautéed spinach', 'chicken'),
          main('Prawn Machbous', 'King prawns marinated in a traditional Emirati spice blend, served with fragrant rice, roasted pine nuts and fried onions', 'fish'),
          main('Roasted Halibut', 'Served with creamy parsley sauce, braised leeks, caramelised fennel and linguine with chives', 'fish'),
          main('Quinoa Cakes with Lemon and Herbs', 'Served with chickpea, cucumber and tomato salad with lemon olive oil dressing', 'salad', 'vegetarian'),
          side('Buttered Baby Carrots', 'Buttered baby carrots', 'salad', 'vegetarian'),
          side('Roasted Potato Wedges', 'Served with freshly baked bread', 'rice', 'vegetarian'),
          sweet('Warm Turkish Baklawa', 'Served with kashta cream'),
          sweet('Chocolate Pecan Cake', 'Served with dark chocolate sauce and whipped ganache'),
          FRUIT, CHEESE, CHOCOLATES,
        ],
      },
      {
        section: 'Dinner',
        items: [
          main('Grilled Beef Tenderloin', 'Served with mustard jus, crushed Désirée potatoes and blanched asparagus', 'beef'),
          main('Mixed Grill', 'Chicken joojeh kabob, shish taouk and kofta kebab, served with tomato sauce and saffron rice', 'chicken'),
          main('Prawn Machbous', 'King prawns marinated in a traditional Emirati spice blend, served with fragrant rice, roasted pine nuts and fried onions', 'fish'),
          sweet('Chocolate Pecan Cake', 'A rich chocolate pecan cake'),
          FRUIT, CHEESE, CHOCOLATES,
        ],
      },
      {
        section: 'Appetisers',
        items: [
          starter('Cream of Broccoli Soup', 'Served with celery, sweetcorn, carrots and green beans', 'soup', 'vegetarian'),
          starter('Double Beef Consommé', 'Served with orzo, carrots, leeks and celery', 'soup'),
          MEZZE,
          starter('Poached Lobster Tail', 'Served with dill mayonnaise, Marie Rose sauce and Avruga caviar', 'fish'),
          starter('Miso-glazed Tofu', 'Served with carrot and orange dressing, seaweed salad, pickled daikon and spicy goji berries', 'tofu', 'vegetarian'),
          YOUR_SALAD,
        ],
      },
      drinksSection(FIRST_DRINKS),
    ],
    longHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Mozzarella and Basil Omelette', 'Served with pan-fried veal sausage, potato cake and cherry tomato ragout', 'egg'),
          main('Vegetable Frittata', 'Served with hollandaise, veal rashers, sautéed kale and shredded potatoes', 'egg'),
          main('Cinnamon French Toast', 'Served with maple syrup, whipped cream and candied pecans', 'waffle', 'vegetarian'),
          main('Assorted Deli Selection', 'Sliced veal rump, wagyu beef coppa, cured beef and roasted black garlic chicken with gouda, Comté, bocconcini, pickled cucumber, Taggiasca olives, tomato fondue and pumpernickel', 'antipasti'),
          main('Arabic Breakfast', 'Foul medames with tomato sauce and roasted pine nuts, chicken mortadella, haloumi with sesame, labneh makdous, stuffed cherry pepper and chilli, sliced cucumber, cheese-filled olives and fresh fruits', 'dip'),
          CEREAL,
        ],
      },
      ...lunchDinner([
        main('Seared Beef Tenderloin', 'Served with mustard jus, salsa verde, fingerling potatoes, blanched asparagus and sautéed patty pan squash', 'beef'),
        main('Lamb Salounah', 'Gulf-style braised lamb with vegetables, served with butter rice', 'beef'),
        main('Duo of Turkey', 'Butter-braised turkey and fried croquette, served with jus, cranberry compote, parsnip purée, truffle potato pavé, glazed carrots, broccolini and brussels sprouts', 'chicken'),
        main('Roasted Chicken with Herbs', 'Served with cherry tomato ragoût, tagliatelle and sautéed courgettes', 'chicken'),
        main('Stir-fried Tofu', 'Served with steamed rice, pak choi and lotus root', 'tofu', 'vegetarian'),
        main('Chicken Club Sandwich', 'Roasted chicken with turkey bacon, red leicester, yuzu mayonnaise, Dijon mustard, omelette and cherry tomatoes in toasted bread, served with coleslaw, tomato chutney and potato crisps', 'sandwich'),
        side('Roasted Pumpkin', 'Roasted pumpkin', 'salad', 'vegetarian'),
        side('Ratatouille', 'Served with freshly baked bread', 'salad', 'vegetarian'),
        sweet('Warm Date Cake', 'Served with caramel and vanilla cream'),
        sweet('White Chocolate and Peppermint Mousse Cake', 'Served with cranberry compote, pistachio sponge and candy cane'),
        sweet('Selection of Pastries', 'Snoubrieh, Turkish baklawa, maamoul, and baklawa with cashew nuts'),
        FRUIT, CHEESE, CHOCOLATES,
      ]),
      {
        section: 'Appetisers',
        items: [
          starter('Roasted Parsnip and Sweet Potato Soup', 'Topped with Greek yoghurt and coriander', 'soup', 'vegetarian'),
          starter('Tomato Consommé', 'With vegetable julienne', 'soup', 'vegetarian'),
          MEZZE,
          starter('Slow-cooked Lobster Tail', 'Sliced and served with beetroot cream, citrus emulsion, marinated tomato, red radish, Sevruga caviar, green apple and herb oil', 'fish'),
          starter('Heirloom Tomato Salad', 'With mango, pears, cucumber, quinoa and herb oil', 'salad', 'vegetarian'),
          YOUR_SALAD,
        ],
      },
      {
        section: 'Gourmet Cinema Snacks',
        items: [
          snack('Salted Popcorn', 'Classic salted popcorn', 'snack', 'vegetarian'),
          snack('Edamame', 'Blanched and served with rock salt and togarashi', 'tofu', 'vegetarian'),
          snack('Lobster Salad', 'With salmon roe and tobiko, served with a brioche bun', 'fish'),
          snack('Beef Sliders', 'Wagyu beef patties, cheddar and caramelised red onion in sesame potato buns', 'sandwich'),
          snack('Curried Prawn Skewers', 'Served with Japanese sesame sauce', 'fish'),
        ],
      },
      drinksSection(FIRST_DRINKS),
    ],
  },
  Business: {
    shortHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Mushroom Chilli Omelette', 'Served with masala chicken sausages and aloo mutter', 'egg'),
          main('Masala Dosa', 'Served with steamed rice cakes, sambar and assorted coconut chutney', 'rice', 'vegetarian'),
          main('Feta and Spinach Omelette', 'Served with grilled chicken medallion, lyonnaise potatoes, sautéed spinach and roasted tomato with pepper', 'egg'),
          bread('Paratha, Pav and Croissant', 'Paratha, pav and croissant'),
          bread('Sourdough Rye Bread and Blueberry Muffin', 'Sourdough rye bread and blueberry muffin'),
        ],
      },
      ...lunchDinner([
        starter('Cumin Prawns', 'Served with papaya salad and tamarind dressing', 'fish'),
        starter('Houmous and Muhammara', 'Houmous and muhammara', 'dip', 'vegetarian'),
        main('Mixed Grill', 'Mutton kakori kebab, chicken tikka and spicy chicken with garlic, served with Parsi dal and navratan pulao', 'chicken'),
        main('Adraki Gobi', 'Ginger-spiced cauliflower, served with carrot pulao and dal makhani', 'rice', 'vegetarian'),
        main('Roasted Chicken', 'Served with mushroom sauce, blanched asparagus and sautéed potatoes with butter and herbs', 'chicken'),
        bread('Paratha, Pav, Garlic Bread and Arabic Bread', 'A bread basket'),
        sweet('Selection of Sweets', 'Chocolate truffle cake with raspberry jelly and rasgulla with rabri and pistachios'),
        FRUIT, CHEESE, CHOCOLATES,
      ]),
      drinksSection(BUSINESS_DRINKS),
    ],
    mediumHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Feta and Spinach Omelette', 'Served with grilled chicken medallion, lyonnaise potatoes, sautéed spinach and roasted tomato', 'egg'),
          main('Huevos Rancheros', 'Poached eggs served with spiced tomato sauce, corn bread, pinto beans, jalapeños and sour cream', 'egg'),
          main('Chebab', 'Emirati pancakes with cardamom and saffron, served with date syrup and cream cheese', 'waffle'),
        ],
      },
      ...lunchDinner([
        starter('Cream of Mushroom Soup', 'With paprika straws', 'soup', 'vegetarian'),
        starter('Traditional Arabic Mezze', 'Houmous, tabouleh, moutabel, muhammara and lamb kibbeh', 'dip'),
        starter('Centre-cut Salmon with Grapefruit', 'Sliced and served with horseradish cream', 'fish'),
        main('Grilled Beef Tenderloin', 'Served with mustard jus, crushed Désirée potatoes and blanched asparagus', 'beef'),
        main('Mixed Grill', 'Chicken joojeh kabob, shish taouk and kofta kebab, served with tomato sauce and saffron rice', 'chicken'),
        main('Prawn Machbous', 'King prawns marinated in a traditional Emirati spice blend, served with fragrant rice, roasted pine nuts and fried onions', 'fish'),
        sweet('Chocolate Pecan Cake', 'A rich chocolate pecan cake'),
        FRUIT, CHEESE, CHOCOLATES,
      ]),
      drinksSection(BUSINESS_DRINKS),
    ],
    longHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Cheese and Chive Omelette', 'Served with pan-fried potato cakes, creamy spinach and roasted tomato with pepper', 'egg'),
          main('Vegetable Frittata', 'Served with hollandaise, roasted veal bacon, potato hash and sautéed kale', 'egg'),
          main('Cinnamon French Toast', 'Served with maple syrup, candied pecans and whipped cream', 'waffle', 'vegetarian'),
        ],
      },
      ...lunchDinner([
        starter('Roasted Parsnip and Sweet Potato Soup', 'Served with paprika straw', 'soup', 'vegetarian'),
        starter('Traditional Arabic Mezze', 'Houmous, tabouleh, moutabel, muhammara and lamb kibbeh', 'dip'),
        starter('Seafood Salad', 'Poached lobster tail with lemon olive oil and crabmeat with fennel, Sevruga caviar, sour cream and herb oil', 'fish'),
        main('Pan-fried Beef Tenderloin', 'Served with thyme jus, mashed potatoes and blanched broccoli', 'beef'),
        main('Roasted Turkey with Rosemary and Garlic', 'Served with cranberry jus lié, glazed carrots, baked fingerling potatoes and brussels sprouts', 'chicken'),
        main('Fish Machbous', 'Kingfish marinated in Middle Eastern spices and served with aromatic rice garnished with roasted pine nuts', 'fish'),
        main('Pan-fried Chicken Sandwich', 'With emmental, fried egg and tomato chilli jam, served with coleslaw and potato crisps', 'sandwich'),
        main('Tofu Poke Bowl', 'Sesame and sriracha marinated tofu with moghrabieh salad, sautéed oyster mushrooms, carrots, tomatoes, lettuce, potato salad and spring onion dressing', 'tofu', 'vegetarian'),
        main('Murgh Handi Lazeez', 'Chicken in a creamy onion gravy, served with steamed basmati rice', 'chicken'),
        main('Spinach, Mushroom and Feta Quiche', 'A savoury quiche', 'pie', 'vegetarian'),
        sweet('White Chocolate and Peppermint Mousse Cake', 'Served with cranberry compote, pistachio sponge and candy cane'),
        sweet('Raspberry Tonka Mousse Cake', 'With berry coulis'),
        sweet('Selection of Pastries', 'Chocolate caramel tart and blackcurrant éclair'),
        FRUIT, CHEESE, CHOCOLATES,
      ]),
      drinksSection(BUSINESS_DRINKS),
    ],
  },
  Economy: {
    shortHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Akuri', 'Spiced scrambled eggs served with chickpea curry and corn and spinach patties', 'egg'),
          main('Kadai Cholay', 'Curried chickpeas served with lentil-filled shortcrust pastry and spiced green peas with cashew nuts', 'rice', 'vegetarian'),
          bread('Laccha Paratha and Croissant', 'Offered with a selection of juices, masala chai and coffee'),
          bread('Pav', 'Soft bread roll'),
        ],
      },
      ...lunchDinner([
        starter('Aloo Chana Chaat', 'Tangy potatoes and black chickpeas with pomegranate seeds', 'salad', 'vegetarian'),
        main('Chicken Achari', 'Served with ghee rice', 'chicken'),
        main('Paneer Lazeez', 'Cottage cheese in a creamy onion gravy with nuts, served with jeera pulao', 'rice', 'vegetarian'),
        sweet('Rasmalai', 'With rabri and roasted pistachios'),
      ]),
      {
        section: 'Appetisers',
        items: [
          starter('Seasonal Fruit', 'An assortment of fresh cut fruit', 'fruit', 'vegetarian'),
          starter('Greek Yoghurt with Apricot Compote', 'Greek yoghurt with apricot compote', 'yoghurt', 'vegetarian'),
        ],
      },
      drinksSection(ECONOMY_DRINKS),
    ],
    mediumHaul: [
      {
        section: 'Breakfast',
        items: [
          starter('Fresh Seasonal Fruit', 'An assortment of fresh seasonal fruit', 'fruit', 'vegetarian'),
          starter('Natural Yoghurt', 'Natural yoghurt', 'yoghurt', 'vegetarian'),
          main('Cheese Omelette', 'Served with pan-fried chicken sausage, potato hash and sautéed mushrooms with tomato concassé', 'egg'),
          main('Crêpes with Custard', 'Served with berry compote and garnished with fried raisins, cashew nuts and pistachios', 'crepe', 'vegetarian'),
          main('Herbed Chicken Sandwich', 'With tomato and black olive chutney on rye and white bread', 'sandwich'),
          main('Red Leicester Sandwich', 'With tomato and black olive chutney on rye and white bread', 'sandwich', 'vegetarian'),
        ],
      },
      ...lunchDinner([
        starter('Baba Ghanouj with Orzo Salad', 'Baba ghanouj served with orzo salad', 'dip', 'vegetarian'),
        main('Chicken Momawash', 'Gulf-style rice with roasted chicken and mung beans, garnished with fried onions', 'chicken'),
        main('Braised Beef with Tomatoes', 'Served with basmati rice, roasted potatoes and red peppers', 'beef'),
        sweet('Mango Milk Cake', 'A soft mango milk cake'),
      ]),
      drinksSection(ECONOMY_DRINKS),
    ],
    longHaul: [
      {
        section: 'Breakfast',
        items: [
          main('Classic Omelette', 'Served with sautéed mushrooms, roasted potatoes and herbed tomato', 'egg', 'vegetarian'),
          main('French Toast', 'Served with spiced apple and date compote', 'waffle', 'vegetarian'),
        ],
      },
      ...lunchDinner([
        starter('Poached Prawns', 'With lemon and dill sour cream and apple salad with celeriac, walnut and raisins', 'fish'),
        main('Roasted Turkey with Rosemary and Garlic', 'Served with cranberry jus lié, glazed carrots, baked fingerling potatoes and brussels sprouts', 'chicken'),
        main('Lamb Salounah', 'Gulf-style braised lamb with vegetables, served with butter rice', 'beef'),
        sweet('White Chocolate and Peppermint Mousse Cake', 'Served with cranberry compote, pistachio sponge and candy cane'),
      ]),
      {
        section: 'Appetisers',
        items: [
          starter('Seasonal Fruit', 'An assortment of fresh cut fruit', 'fruit', 'vegetarian'),
          starter('Greek Yoghurt with Apricot Compote', 'Greek yoghurt with apricot compote', 'yoghurt', 'vegetarian'),
        ],
      },
      {
        section: 'Afternoon Tea',
        items: [
          snack('Afternoon Tea Sandwiches', 'Cream cheese with cucumber, roast beef with gherkins, cheddar with Branston pickles and smoked turkey with mustard', 'sandwich'),
          snack('Raisin Scones', 'Served with tea and coffee', 'bread', 'vegetarian'),
        ],
      },
      drinksSection(ECONOMY_DRINKS),
    ],
  },
};

module.exports = { EMIRATES_MENU };
