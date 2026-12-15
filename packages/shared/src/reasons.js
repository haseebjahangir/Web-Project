// "Why this decision" (#6): turns an allocation score breakdown into plain sentences.
// parts come from scoreRequest() in apps/api/src/modules/allocation/scoring.js.

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth'];
const ordinal = (n) => ORDINALS[n - 1] ?? `${n}th`;
const plural = (n, one, many) => (n === 1 ? one : many);

export function explainAllocation({ name, parts, strikes = 0, requested, granted, rank, unit = 'portions' }) {
  const out = [];
  if (granted <= 0) out.push(`${name} got none: the food ran out before its turn.`);
  else if (granted >= requested) out.push(`${name} was served ${ordinal(rank)} and got all ${granted} ${unit} it asked for.`);
  else out.push(`${name} was served ${ordinal(rank)} and got ${granted} of ${requested}.`);

  out.push(parts.reach >= 1 ? 'Same sector as the pickup.' : 'A different sector from the pickup.');
  if (parts.fairness >= 0.7) out.push('Has received little food this week.');
  else if (parts.fairness <= 0.3) out.push('Has already received a lot this week.');
  out.push(parts.reliability >= 1 ? 'No missed pickups.' : `${strikes} missed ${plural(strikes, 'pickup', 'pickups')} recently.`);
  if (parts.capacityFit < 1) out.push('Can carry less than it asked for.');
  return out;
}
