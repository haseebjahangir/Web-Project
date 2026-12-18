// Urdu / English (#21): the language provider, useT() and the header switch.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import en from '../locales/en.js'
import ur from '../locales/ur.js'
import { LANGUAGES, LANGUAGE_KEY, applyLanguage, readLanguage, translate } from './i18n.js'

const DICTS = { en, ur }
const LanguageContext = createContext({ lang: 'en', setLang: () => {}, t: (k, v) => translate(DICTS, 'en', k, v) })

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(() => readLanguage(typeof localStorage === 'undefined' ? null : localStorage))
  useEffect(() => { applyLanguage(lang) }, [lang])
  const setLang = useCallback((next) => {
    setLangState(next)
    try { localStorage.setItem(LANGUAGE_KEY, next) } catch { /* private mode: still switches for this visit */ }
  }, [])
  const t = useCallback((key, vars) => translate(DICTS, lang, key, vars), [lang])
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

/** t(key, vars) for the current language; English when a key has no translation. */
export function useT() {
  return useContext(LanguageContext).t
}

export function useLanguage() {
  return useContext(LanguageContext)
}

/** The header switch: shows the other language's name, in that language. */
export function LanguageSwitch({ className = '' }) {
  const { lang, setLang, t } = useLanguage()
  const other = LANGUAGES.find((l) => l.code !== lang)
  return (
    <button type="button" onClick={() => setLang(other.code)} lang={other.code}
      aria-label={`${t('lang.label')}: ${other.label}`}
      className={`flex h-10 items-center rounded-md px-2 font-bold hover:bg-leaf ${className}`}>
      {other.label}
    </button>
  )
}
