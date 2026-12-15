import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, AlertTriangle, Radio, X } from 'lucide-react'

const ToastContext = createContext(() => {})

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const toast = useCallback((message, kind = 'success') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((t) => [...t, { id, message, kind }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500)
  }, [])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed bottom-4 left-1/2 z-50 flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 flex-col gap-2" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`flex items-start gap-3 rounded-lg px-4 py-3 text-sm shadow-lg ${
              t.kind === 'error' ? 'bg-tomato text-white' : t.kind === 'live' ? 'bg-basil text-white' : 'bg-ink text-white'
            }`}
          >
            {t.kind === 'error' ? <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              : t.kind === 'live' ? <Radio size={18} className="mt-0.5 shrink-0 text-sticker" aria-label="Live:" />
              : <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-sticker" />}
            <span className="flex-1">{t.message}</span>
            <button onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}
