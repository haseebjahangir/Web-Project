import { describe, it, expect } from 'vitest'
import { categoryFromPredictions } from './photoCategory.js'

const p = (className, probability) => ({ className, probability })

describe('categoryFromPredictions', () => {
  it('maps what the classifier sees to a FoodLoop category', () => {
    expect(categoryFromPredictions([p('bagel, beigel', 0.62)])).toBe('Bakery')
    expect(categoryFromPredictions([p('French loaf', 0.4)])).toBe('Bakery')
    expect(categoryFromPredictions([p('pizza, pizza pie', 0.9)])).toBe('Cooked meals')
    expect(categoryFromPredictions([p('plate', 0.3), p('carbonara', 0.25)])).toBe('Cooked meals')
    expect(categoryFromPredictions([p('banana', 0.8)])).toBe('Fruit & vegetables')
    expect(categoryFromPredictions([p('Granny Smith', 0.5)])).toBe('Fruit & vegetables')
    expect(categoryFromPredictions([p('ice cream, icecream', 0.7)])).toBe('Desserts')
    expect(categoryFromPredictions([p('espresso', 0.5)])).toBe('Drinks')
    expect(categoryFromPredictions([p('pop bottle, soda bottle', 0.4)])).toBe('Drinks')
  })

  it('adds up evidence across guesses: several weak fruit guesses beat one weak bread guess', () => {
    expect(categoryFromPredictions([p('bagel', 0.2), p('orange', 0.18), p('lemon', 0.15)])).toBe('Fruit & vegetables')
  })

  it('says nothing when unsure or when it is not food', () => {
    expect(categoryFromPredictions([p('banana', 0.08)])).toBeNull()
    expect(categoryFromPredictions([p('tabby, tabby cat', 0.9)])).toBeNull()
    expect(categoryFromPredictions([])).toBeNull()
    expect(categoryFromPredictions(undefined)).toBeNull()
  })
})
