// Category suggested from a listing's title (#15). Checked in order, so a more specific
// word wins: "kebab rolls" are a meal, "dinner rolls" are bakery, "mango lassi" a drink.
const RULES = [
  ['Drinks', /\b(lassi|juice|chai|tea|coffee|water|soda|shake|smoothie|sharbat|drinks?)\b/],
  ['Desserts', /\b(kheer|halwa|gulab|jamun|jalebi|ice ?cream|desserts?|mithai|sweets?|custard|firni|kulfi|brownies?|trifle|zarda)\b/],
  ['Cooked meals', /\b(biryani|pulao|karahi|daal|dal|chawal|curry|qorma|korma|nihari|haleem|kebabs?|kababs?|chapli|tikka|shawarma|sandwich(es)?|burgers?|pizzas?|pasta|chicken|mutton|beef|sabzi|salan|meals?|rice|aloo|chana|keema|qeema)\b/],
  ['Bakery', /\b(bread|naan|nan|buns?|rolls?|croissants?|cakes?|muffins?|cookies|pastr(y|ies)|loa(f|ves)|rusks?|bakery|baguettes?|parathas?|rotis?|donuts?)\b/],
  ['Dairy', /\b(milk|yogh?urt|dahi|cheese|paneer|cream|dairy)\b/],
  ['Fruit & vegetables', /\b(fruits?|apples?|bananas?|oranges?|mangoe?s?|vegetables?|veg|veggies|tomato(es)?|potato(es)?|onions?|salads?|guavas?|grapes|carrots?|spinach)\b/],
  ['Packaged food', /\b(packs?|packets?|packaged|noodles|chips|cereal|canned|tins?|biscuits?|crackers)\b/],
];

/** The likely category for a title, or null when no rule matches. */
export function suggestCategory(title) {
  const t = String(title ?? '').toLowerCase();
  if (!t.trim()) return null;
  for (const [category, re] of RULES) if (re.test(t)) return category;
  return null;
}
