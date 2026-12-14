// Demo data for the Islamabad pilot. Every person and business here is fictional.
// All demo accounts use the password "demo1234" (mock mode only).

const MIN = 60000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

// Small deterministic random generator so the demo looks the same every reset.
function rng(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

export function buildSeed(nowMs) {
  const rand = rng(42)
  const iso = (ms) => new Date(ms).toISOString()
  let n = 1
  const id = (p) => `${p}_${n++}`

  const users = [
    { id: 'u_admin', name: 'Platform Admin', email: 'admin@foodloop.pk', role: 'ADMIN', area: 'F-7' },
    {
      id: 'u_grill', name: 'Imran Qureshi', email: 'grill@demo.pk', role: 'PROVIDER', area: 'G-9',
      profile: { businessName: 'Karachi Grill House', address: 'Karachi Company, G-9 Markaz', verificationStatus: 'APPROVED' },
    },
    {
      id: 'u_bakery', name: 'Hina Farooq', email: 'bakery@demo.pk', role: 'PROVIDER', area: 'F-7',
      profile: { businessName: 'Daily Bread Bakery', address: 'Jinnah Super, F-7 Markaz', verificationStatus: 'APPROVED' },
    },
    {
      id: 'u_hotel', name: 'Kamran Ali', email: 'hotel@demo.pk', role: 'PROVIDER', area: 'Blue Area',
      profile: { businessName: 'Margalla View Banquets', address: 'Jinnah Avenue, Blue Area', verificationStatus: 'PENDING' },
    },
    {
      id: 'u_hope', name: 'Saima Khan', email: 'hope@demo.pk', role: 'ORGANIZATION', area: 'I-8',
      profile: { orgName: 'Hope Community Food Bank', regNo: 'ICT-WEL-2291', capacity: 80, verificationStatus: 'APPROVED' },
    },
    {
      id: 'u_rizq', name: 'Ahsan Malik', email: 'rizq@demo.pk', role: 'ORGANIZATION', area: 'G-9',
      profile: { orgName: 'Rizq Neighbourhood Kitchen', regNo: 'ICT-WEL-3310', capacity: 40, verificationStatus: 'APPROVED' },
    },
    {
      id: 'u_sahara', name: 'Nadia Shah', email: 'sahara@demo.pk', role: 'ORGANIZATION', area: 'F-10',
      profile: { orgName: 'Sahara Welfare Trust', regNo: 'ICT-WEL-4102', capacity: 60, verificationStatus: 'PENDING' },
    },
    { id: 'u_ayesha', name: 'Ayesha Raza', email: 'ayesha@demo.pk', role: 'RECIPIENT', area: 'G-9' },
    { id: 'u_bilal', name: 'Bilal Ahmed', email: 'bilal@demo.pk', role: 'RECIPIENT', area: 'F-7' },
    { id: 'u_usman', name: 'Usman Tariq', email: 'usman@demo.pk', role: 'VOLUNTEER', area: 'G-9', profile: { capacity: 40 } },
    { id: 'u_sana', name: 'Sana Iqbal', email: 'sana@demo.pk', role: 'VOLUNTEER', area: 'F-7', profile: { capacity: 25 } },
  ].map((u) => ({
    password: 'demo1234',
    phone: '0300-0000000',
    status: 'ACTIVE',
    strikes: [],
    blockedUntil: null,
    createdAt: iso(nowMs - 40 * DAY),
    profile: {},
    ...u,
  }))

  const providerArea = { u_grill: 'G-9', u_bakery: 'F-7', u_hotel: 'Blue Area' }
  const providerAddress = {
    u_grill: 'Karachi Company, G-9 Markaz',
    u_bakery: 'Jinnah Super, F-7 Markaz',
  }

  const listing = (o) => ({
    id: id('l'),
    description: '',
    unit: 'portions',
    dietary: ['Halal'],
    allergens: [],
    handlingNotes: '',
    timezone: 'Asia/Karachi',
    price: 0,
    originalPrice: null,
    quantityReserved: 0,
    quantityCollected: 0,
    quantityExpired: 0,
    status: 'ACTIVE',
    windowClosed: false,
    templateId: null,
    photo: null,
    area: providerArea[o.providerId],
    address: providerAddress[o.providerId],
    ...o,
  })

  // ---- Live listings (relative to "now" so the demo always has something happening) ----
  const biryani = listing({
    providerId: 'u_grill', title: 'Chicken biryani', category: 'Cooked meals', mode: 'DONATION',
    description: 'Lunch buffet surplus, cooked at 1 pm. Packed in foil trays of 1 portion each.',
    handlingNotes: 'Keep hot or refrigerate within 2 hours. Reheat fully before eating.',
    quantityTotal: 40, quantityAvailable: 40,
    listedAt: iso(nowMs - 20 * MIN), deadline: iso(nowMs + 3 * HOUR),
  })
  const bread = listing({
    providerId: 'u_bakery', title: 'Whole-wheat bread loaves', category: 'Bakery', mode: 'RESCUE_DEAL',
    description: 'Baked this morning. Still soft, best toasted tomorrow.',
    unit: 'items', dietary: ['Halal', 'Vegetarian'], allergens: ['Gluten'],
    price: 60, originalPrice: 150,
    quantityTotal: 20, quantityAvailable: 14, quantityReserved: 2, quantityCollected: 4,
    listedAt: iso(nowMs - 2 * HOUR), deadline: iso(nowMs + 100 * MIN), windowClosed: true,
  })
  const croissants = listing({
    providerId: 'u_bakery', title: 'Butter croissants', category: 'Bakery', mode: 'DONATION',
    unit: 'items', dietary: ['Halal', 'Vegetarian'], allergens: ['Gluten', 'Dairy', 'Eggs'],
    quantityTotal: 12, quantityAvailable: 2, quantityReserved: 10,
    listedAt: iso(nowMs - 3 * HOUR), deadline: iso(nowMs + 50 * MIN), windowClosed: true,
  })
  const daal = listing({
    providerId: 'u_grill', title: 'Daal chawal', category: 'Cooked meals', mode: 'DONATION',
    description: 'Yellow daal with plain rice, packed separately.',
    dietary: ['Halal', 'Vegetarian', 'Vegan'],
    handlingNotes: 'Collect in your own container if possible.',
    quantityTotal: 30, quantityAvailable: 30,
    listedAt: iso(nowMs - 4 * HOUR), deadline: iso(nowMs + 12 * MIN), windowClosed: true,
  })
  const fruit = listing({
    providerId: 'u_bakery', title: 'Seasonal fruit boxes', category: 'Fruit & vegetables', mode: 'RESCUE_DEAL',
    description: 'Oranges, guavas and bananas. A few bruised pieces, all edible.',
    unit: 'boxes', dietary: ['Halal', 'Vegetarian', 'Vegan'],
    price: 200, originalPrice: 500,
    quantityTotal: 8, quantityAvailable: 8,
    listedAt: iso(nowMs - 30 * MIN), deadline: iso(nowMs + 5 * HOUR), windowClosed: true,
  })
  const sandwiches = listing({
    providerId: 'u_grill', title: 'Mixed chicken sandwiches', category: 'Cooked meals', mode: 'DONATION',
    allergens: ['Gluten', 'Eggs'],
    handlingNotes: 'Contains mayonnaise. Keep refrigerated.',
    quantityTotal: 15, quantityAvailable: 13, quantityReserved: 2,
    listedAt: iso(nowMs - 2 * HOUR), deadline: iso(nowMs + 150 * MIN), windowClosed: true,
  })
  const kheer = listing({
    providerId: 'u_grill', title: 'Kheer cups', category: 'Desserts', mode: 'RESCUE_DEAL',
    dietary: ['Halal', 'Vegetarian'], allergens: ['Dairy', 'Nuts'],
    price: 50, originalPrice: 120, unit: 'items',
    quantityTotal: 24, quantityAvailable: 24,
    listedAt: iso(nowMs - 10 * MIN), deadline: iso(nowMs + 6 * HOUR), windowClosed: true,
  })

  // ---- Recurring template + tonight's draft it produced ----
  const template = {
    id: 'tpl_1', providerId: 'u_bakery', title: 'End-of-day bread', category: 'Bakery', mode: 'DONATION',
    unit: 'items', quantity: 20, dietary: ['Halal', 'Vegetarian'], allergens: ['Gluten'],
    price: 0, originalPrice: null, handlingNotes: 'Bring a bag.',
    postAt: '22:00', pickupMinutes: 90, days: [0, 1, 2, 3, 4, 5, 6], active: true, lastPostedOn: null,
  }
  const draft = listing({
    providerId: 'u_bakery', title: 'End-of-day bread', category: 'Bakery', mode: 'DONATION',
    unit: 'items', dietary: ['Halal', 'Vegetarian'], allergens: ['Gluten'], handlingNotes: 'Bring a bag.',
    quantityTotal: 20, quantityAvailable: 20, status: 'DRAFT', templateId: 'tpl_1',
    listedAt: iso(nowMs - 5 * MIN), deadline: iso(nowMs + 95 * MIN),
  })

  const listings = [biryani, bread, croissants, daal, fruit, sandwiches, kheer, draft]
  const reservations = []
  const tasks = []

  const res = (o) => {
    const r = {
      id: id('r'), status: 'HELD', score: null, needsVolunteer: false, code: null, codeAttempts: 0,
      providerConfirmed: false, recipientConfirmed: false, rejectReason: null,
      createdAt: iso(nowMs - 10 * MIN), expiresAt: null, confirmedAt: null, collectedAt: null, ...o,
    }
    reservations.push(r)
    return r
  }

  // Organizations queued in the biryani priority window (allocation demo).
  res({ listingId: biryani.id, requesterId: 'u_hope', quantity: 25, status: 'QUEUED', createdAt: iso(nowMs - 15 * MIN) })
  res({ listingId: biryani.id, requesterId: 'u_rizq', quantity: 20, status: 'QUEUED', createdAt: iso(nowMs - 12 * MIN) })
  // Ayesha holds 2 loaves (hold timer demo).
  res({ listingId: bread.id, requesterId: 'u_ayesha', quantity: 2, status: 'HELD', expiresAt: iso(nowMs + 9 * MIN) })
  // Ayesha confirmed 2 sandwiches, self-collect.
  res({
    listingId: sandwiches.id, requesterId: 'u_ayesha', quantity: 2, status: 'CONFIRMED', code: '482913',
    confirmedAt: iso(nowMs - 30 * MIN), createdAt: iso(nowMs - 40 * MIN),
  })
  // Hope food bank: 10 croissants, volunteer Usman accepted.
  const hopeCroissant = res({
    listingId: croissants.id, requesterId: 'u_hope', quantity: 10, status: 'CONFIRMED', code: '715304',
    needsVolunteer: true, confirmedAt: iso(nowMs - 2 * HOUR), createdAt: iso(nowMs - 150 * MIN),
  })
  tasks.push({
    id: id('t'), reservationId: hopeCroissant.id, volunteerId: 'u_usman', status: 'ACCEPTED',
    createdAt: iso(nowMs - 2 * HOUR), acceptedAt: iso(nowMs - 100 * MIN), pickedUpAt: null, deliveredAt: null,
  })

  // ---- 14 days of history so the dashboard has shape ----
  const titles = {
    u_grill: [['Chicken karahi', 'Cooked meals'], ['Vegetable pulao', 'Cooked meals'], ['Chapli kebab rolls', 'Cooked meals']],
    u_bakery: [['Dinner rolls', 'Bakery'], ['Chocolate muffins', 'Desserts'], ['Naan', 'Bakery'], ['Milk packs', 'Dairy']],
  }
  const requesters = ['u_hope', 'u_rizq', 'u_ayesha', 'u_bilal']
  const volunteers = ['u_usman', 'u_sana']
  for (let d = 14; d >= 1; d--) {
    const perDay = 2 + Math.floor(rand() * 3)
    for (let k = 0; k < perDay; k++) {
      const providerId = rand() < 0.55 ? 'u_grill' : 'u_bakery'
      const [title, category] = titles[providerId][Math.floor(rand() * titles[providerId].length)]
      const total = 10 + Math.floor(rand() * 30)
      const collected = Math.round(total * (0.55 + rand() * 0.4))
      const listedAt = nowMs - d * DAY - (6 + k * 3) * HOUR
      const mode = rand() < 0.65 ? 'DONATION' : 'RESCUE_DEAL'
      const l = listing({
        providerId, title, category, mode, price: mode === 'DONATION' ? 0 : 80, originalPrice: mode === 'DONATION' ? null : 200,
        quantityTotal: total, quantityAvailable: 0, quantityCollected: collected, quantityExpired: total - collected,
        listedAt: iso(listedAt), deadline: iso(listedAt + 3 * HOUR), status: 'EXPIRED', windowClosed: true,
      })
      listings.push(l)
      // Split the collected amount across one or two reservations.
      let left = collected
      const parts = rand() < 0.5 ? 1 : 2
      for (let p = 0; p < parts && left > 0; p++) {
        // The last share goes to an organization so individual daily caps don't skew the history.
        const requesterId = p === parts - 1 ? (rand() < 0.5 ? 'u_hope' : 'u_rizq') : requesters[Math.floor(rand() * requesters.length)]
        const isOrg = requesterId === 'u_hope' || requesterId === 'u_rizq'
        const q = p === parts - 1 ? left : Math.ceil(left / 2)
        const qty = isOrg ? q : Math.min(q, 3)
        left -= qty
        const r = res({
          listingId: l.id, requesterId, quantity: qty, status: 'COLLECTED', code: '000000',
          providerConfirmed: true, recipientConfirmed: true, needsVolunteer: isOrg && rand() < 0.6,
          createdAt: iso(listedAt + 20 * MIN), confirmedAt: iso(listedAt + 25 * MIN), collectedAt: iso(listedAt + 90 * MIN),
        })
        if (r.needsVolunteer) {
          tasks.push({
            id: id('t'), reservationId: r.id, volunteerId: volunteers[Math.floor(rand() * 2)], status: 'DELIVERED',
            createdAt: iso(listedAt + 25 * MIN), acceptedAt: iso(listedAt + 35 * MIN),
            pickedUpAt: iso(listedAt + 60 * MIN), deliveredAt: iso(listedAt + 90 * MIN),
          })
        }
      }
      // Anything we couldn't assign counts as expired to keep totals honest.
      if (left > 0) {
        l.quantityCollected -= left
        l.quantityExpired += left
      }
    }
  }

  const reports = [
    {
      id: id('rep'), listingId: fruit.id, reporterId: 'u_bilal', type: 'MISDESCRIBED',
      description: 'Photo shows apples but the description says oranges and guavas. Which is it?',
      status: 'OPEN', createdAt: iso(nowMs - 25 * MIN), resolution: null, resolvedById: null,
    },
  ]

  const notifications = [
    { id: id('n'), userId: 'u_bakery', message: 'Your "End-of-day bread" listing is ready as a draft. Check the quantity and publish it.', link: '/provider', read: false, createdAt: iso(nowMs - 5 * MIN) },
    { id: id('n'), userId: 'u_ayesha', message: 'You are holding 2 loaves of bread. Confirm pickup before the hold runs out.', link: '/me/reservations', read: false, createdAt: iso(nowMs - 10 * MIN) },
    { id: id('n'), userId: 'u_usman', message: 'You accepted a pickup: 10 butter croissants for Hope Community Food Bank.', link: '/volunteer', read: true, createdAt: iso(nowMs - 100 * MIN) },
    { id: id('n'), userId: 'u_admin', message: '2 accounts are waiting for verification.', link: '/admin/verifications', read: false, createdAt: iso(nowMs - 60 * MIN) },
  ]

  return { users, listings, reservations, tasks, templates: [template], reports, notifications, audit: [], seq: n }
}
