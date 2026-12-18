// Urdu / English (#21): pure helpers. The provider and hook are in i18n.jsx.
export const LANGUAGES = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'ur', label: 'اردو', dir: 'rtl' },
]
export const LANGUAGE_KEY = 'foodloop-language'

const known = (code) => LANGUAGES.some((l) => l.code === code)

/** The text for `key` in `lang`, else English, else the key; {name} placeholders filled from vars. */
export function translate(dicts, lang, key, vars) {
  const text = dicts[lang]?.[key] ?? dicts.en?.[key] ?? key
  return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text
}

export function dirFor(lang) {
  return LANGUAGES.find((l) => l.code === lang)?.dir ?? 'ltr'
}

export function readLanguage(storage) {
  try {
    const saved = storage?.getItem(LANGUAGE_KEY)
    return known(saved) ? saved : 'en'
  } catch {
    return 'en'
  }
}

export function applyLanguage(lang, root = document.documentElement) {
  root.lang = lang
  root.dir = dirFor(lang)
}

// Pages whose text is translated. Others stay English and left to right in Urdu mode,
// so their layout and punctuation never flip around English text.
const TRANSLATED_PATHS = new Set(['/', '/browse', '/login'])

/** The language and direction a page's content uses. */
export function pageLanguage(lang, path) {
  const l = lang !== 'en' && TRANSLATED_PATHS.has(path) ? lang : 'en'
  return { lang: l, dir: dirFor(l) }
}
