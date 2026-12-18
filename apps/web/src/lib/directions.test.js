import { describe, it, expect } from 'vitest'
import { directionsUrl } from './directions.js'

describe('directionsUrl', () => {
  it('points Google Maps at the exact pin when the provider has one', () => {
    expect(directionsUrl({ lat: 33.6938, lng: 73.0652, address: 'Main Boulevard', area: 'F-7' }))
      .toBe('https://www.google.com/maps/dir/?api=1&destination=33.6938%2C73.0652&travelmode=driving')
  })
  it('falls back to the address and sector, in Islamabad', () => {
    expect(directionsUrl({ address: 'Main Boulevard', area: 'F-7' }))
      .toBe('https://www.google.com/maps/dir/?api=1&destination=Main%20Boulevard%2C%20F-7%2C%20Islamabad&travelmode=driving')
  })
  it('does not repeat the sector when the address already has it', () => {
    expect(directionsUrl({ address: 'Main Boulevard, I-8', area: 'I-8' }))
      .toBe('https://www.google.com/maps/dir/?api=1&destination=Main%20Boulevard%2C%20I-8%2C%20Islamabad&travelmode=driving')
  })
  it('gives no link when there is nothing to go to', () => {
    expect(directionsUrl({})).toBeNull()
    expect(directionsUrl(null)).toBeNull()
  })
})
