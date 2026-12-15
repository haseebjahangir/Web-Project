// A small illustration per food category, shown where a listing has no photo (#7).
// Flat shapes in the FoodLoop palette; decorative, so hidden from screen readers.

const C = { basil: '#1e4d3b', leaf: '#dcebd5', sticker: '#ffce3a', tomato: '#d33a2c', kraft: '#ead9bb', kraftInk: '#6b4f22', white: '#ffffff' }

const ART = {
  'Cooked meals': (
    <>
      <ellipse cx="32" cy="44" rx="22" ry="6" fill={C.kraftInk} opacity=".2" />
      <path d="M10 32h44a22 14 0 0 1-44 0z" fill={C.basil} />
      <path d="M14 32c2-8 10-12 18-12s16 4 18 12z" fill={C.sticker} />
      <circle cx="24" cy="26" r="2" fill={C.tomato} /><circle cx="34" cy="24" r="2" fill={C.white} /><circle cx="40" cy="28" r="2" fill={C.tomato} />
      <path d="M26 14c0-3 3-3 3-6M34 14c0-3 3-3 3-6" stroke={C.basil} strokeWidth="2" fill="none" strokeLinecap="round" opacity=".5" />
    </>
  ),
  Bakery: (
    <>
      <path d="M8 40c0-14 11-22 24-22s24 8 24 22c0 3-2 4-4 4H12c-2 0-4-1-4-4z" fill={C.kraft} stroke={C.kraftInk} strokeWidth="2" />
      <path d="M20 26l4 10M30 22l2 12M40 24l-2 11" stroke={C.kraftInk} strokeWidth="2.5" strokeLinecap="round" />
    </>
  ),
  'Fruit & vegetables': (
    <>
      <circle cx="24" cy="38" r="13" fill={C.tomato} />
      <circle cx="42" cy="40" r="11" fill={C.sticker} />
      <path d="M24 25c0-5 3-8 7-9" stroke={C.basil} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M31 16c5-1 8 2 8 5-5 1-8-1-8-5z" fill={C.basil} />
    </>
  ),
  Dairy: (
    <>
      <path d="M22 18h20l4 8v26a3 3 0 0 1-3 3H21a3 3 0 0 1-3-3V26z" fill={C.white} stroke={C.basil} strokeWidth="2" />
      <path d="M22 12h20v6H22z" fill={C.basil} />
      <path d="M18 34h28v10H18z" fill={C.leaf} />
      <circle cx="32" cy="39" r="3" fill={C.basil} />
    </>
  ),
  'Packaged food': (
    <>
      <path d="M12 24l20-8 20 8v22l-20 8-20-8z" fill={C.kraft} stroke={C.kraftInk} strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 24l20 8 20-8M32 32v22" stroke={C.kraftInk} strokeWidth="2" fill="none" />
      <path d="M22 20l20 8" stroke={C.tomato} strokeWidth="3" />
    </>
  ),
  Drinks: (
    <>
      <path d="M20 16h24l-4 38H24z" fill={C.leaf} stroke={C.basil} strokeWidth="2" strokeLinejoin="round" />
      <path d="M22 30h20l-2 24H24z" fill={C.sticker} />
      <path d="M36 16l6-8" stroke={C.tomato} strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  Desserts: (
    <>
      <path d="M16 34h32l-4 18H20z" fill={C.kraft} stroke={C.kraftInk} strokeWidth="2" strokeLinejoin="round" />
      <path d="M14 34c0-9 8-16 18-16s18 7 18 16z" fill={C.white} stroke={C.basil} strokeWidth="2" />
      <circle cx="32" cy="15" r="4" fill={C.tomato} />
    </>
  ),
}

export default function CategoryArt({ category, className = '' }) {
  return (
    <svg viewBox="0 0 64 64" className={`bg-crate ${className}`} aria-hidden="true" focusable="false">
      {ART[category] ?? ART['Packaged food']}
    </svg>
  )
}

/** A listing's photo, or its category art when there is none (or it fails to load). */
export function ListingImage({ listing, className = '' }) {
  if (listing.photo) {
    return <img src={listing.photo} alt="" loading="lazy" className={`bg-crate object-cover ${className}`} onError={(e) => { e.currentTarget.style.display = 'none' }} />
  }
  return <CategoryArt category={listing.category} className={className} />
}
