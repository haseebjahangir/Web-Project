import { describe, it, expect } from 'vitest'
import { providerPopup } from './popups.js'

const base = { name: 'Karachi Grill', area: 'G-9' }
const listing = (over = {}) => ({ id: 5, title: 'Chicken biryani', unit: 'portions', quantityAvailable: 40, category: 'Cooked meals', ...over })

describe('providerPopup', () => {
  it('shows an uploaded photo for a listing', () => {
    const html = providerPopup({ ...base, listings: [listing({ imageUrl: '/uploads/abc.jpg' })] })
    expect(html).toContain('<img src="/uploads/abc.jpg" alt="" class="fl-popup__photo"')
  })

  it('shows no image for a listing without a photo, and never a URL from elsewhere', () => {
    expect(providerPopup({ ...base, listings: [listing()] })).not.toContain('<img')
    expect(providerPopup({ ...base, listings: [listing({ imageUrl: 'javascript:alert(1)' })] })).not.toContain('<img')
    expect(providerPopup({ ...base, listings: [listing({ imageUrl: '/uploads/a.jpg" onerror="x' })] })).not.toContain('onerror="x')
  })
})
