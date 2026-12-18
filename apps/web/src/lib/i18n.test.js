import { describe, it, expect } from 'vitest'
import { translate, dirFor, readLanguage, applyLanguage, LANGUAGES, pageLanguage } from './i18n.js'

const en = { hello: 'Hello {name}', only: 'English only' }
const ur = { hello: 'سلام {name}' }

describe('translate', () => {
  it('uses the chosen language and fills in values', () => {
    expect(translate({ en, ur }, 'ur', 'hello', { name: 'Hamza' })).toBe('سلام Hamza')
    expect(translate({ en, ur }, 'en', 'hello', { name: 'Hamza' })).toBe('Hello Hamza')
  })

  it('falls back to English, then to the key itself', () => {
    expect(translate({ en, ur }, 'ur', 'only')).toBe('English only')
    expect(translate({ en, ur }, 'ur', 'missing.key')).toBe('missing.key')
  })
})

describe('language settings', () => {
  it('Urdu is right to left, English left to right', () => {
    expect(dirFor('ur')).toBe('rtl')
    expect(dirFor('en')).toBe('ltr')
    expect(LANGUAGES.map((l) => l.code)).toEqual(['en', 'ur'])
  })

  it('reads a saved choice and ignores anything unknown', () => {
    expect(readLanguage({ getItem: () => 'ur' })).toBe('ur')
    expect(readLanguage({ getItem: () => 'fr' })).toBe('en')
    expect(readLanguage({ getItem: () => { throw new Error('blocked') } })).toBe('en')
  })

  it('sets lang and dir on the page', () => {
    const root = { lang: 'en', dir: 'ltr' }
    applyLanguage('ur', root)
    expect(root).toEqual({ lang: 'ur', dir: 'rtl' })
  })
})

describe('pageLanguage', () => {
  it('translated pages follow Urdu; the rest stay English, left to right', () => {
    expect(pageLanguage('ur', '/')).toEqual({ lang: 'ur', dir: 'rtl' })
    expect(pageLanguage('ur', '/browse')).toEqual({ lang: 'ur', dir: 'rtl' })
    expect(pageLanguage('ur', '/login')).toEqual({ lang: 'ur', dir: 'rtl' })
    expect(pageLanguage('ur', '/provider/new')).toEqual({ lang: 'en', dir: 'ltr' })
    expect(pageLanguage('ur', '/story/4')).toEqual({ lang: 'en', dir: 'ltr' })
    expect(pageLanguage('en', '/browse')).toEqual({ lang: 'en', dir: 'ltr' })
  })
})
