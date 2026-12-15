// How FoodLoop counts its impact. Shown on the "How we count" page, so every
// number on screen can be traced to these factors and the database.

// Typical weight of one unit of food, by the unit the provider listed it in.
export const KG_PER_UNIT = { portions: 0.4, items: 0.15, boxes: 2, kg: 1 };
// One meal is taken as 0.4 kg of food.
export const KG_PER_MEAL = 0.4;
// Greenhouse gas avoided when 1 kg of food is eaten instead of wasted (kg CO2e).
export const CO2E_PER_KG = 2.5;

const round1 = (n) => Math.round(n * 10) / 10;

/** rows: collected food, each { unit, quantity, mode, price, originalPrice }. */
export function impactOf(rows) {
  let kg = 0;
  let rupeesSaved = 0;
  for (const r of rows) {
    kg += r.quantity * (KG_PER_UNIT[r.unit] ?? KG_PER_UNIT.portions);
    if (r.mode === 'RESCUE_DEAL' && r.originalPrice > r.price) rupeesSaved += (r.originalPrice - r.price) * r.quantity;
  }
  return {
    meals: Math.floor(kg / KG_PER_MEAL + 1e-9),
    kg: round1(kg),
    co2eKg: round1(kg * CO2E_PER_KG),
    rupeesSaved,
  };
}
