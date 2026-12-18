// "Follow" a provider or "Alert me" about a category: new food from them reaches you
// as a notification (and on your phone, if you turned that on).
import { useEffect, useState } from 'react'
import { BellPlus, BellRing } from 'lucide-react'
import { api, USE_MOCK } from '../lib/api.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { useToast } from './Toast.jsx'

const CAN_FOLLOW = ['RECIPIENT', 'ORGANIZATION']

/** what: { providerId } or { category }; label: who or what, for the button text. */
export default function FollowButton({ what, label, className = '' }) {
  const { user } = useAuth()
  const toast = useToast()
  const [on, setOn] = useState(null)
  const [busy, setBusy] = useState(false)
  const key = JSON.stringify(what)
  const allowed = user && CAN_FOLLOW.includes(user.role) && !USE_MOCK

  useEffect(() => {
    if (!allowed) return
    api.follows().then((f) => setOn(what.providerId ? f.providers.some((p) => p.id === what.providerId) : f.categories.includes(what.category))).catch(() => setOn(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, key])
  if (!allowed || on === null) return null

  const toggle = async () => {
    setBusy(true)
    try {
      if (on) { await api.unfollow(what); toast(`You won't be alerted about ${label} any more.`) }
      else { await api.follow(what); toast(`We'll tell you when ${label} posts food.`) }
      setOn(!on)
    } catch (e) {
      toast(e.message, 'error')
    } finally {
      setBusy(false)
    }
  }
  const Icon = on ? BellRing : BellPlus
  return (
    <button onClick={toggle} disabled={busy} aria-pressed={on}
      className={`nb-press inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-bold disabled:opacity-60 ${on ? 'bg-sticker text-ink' : 'bg-paper text-ink hover:bg-leaf'} ${className}`}>
      <Icon size={15} aria-hidden="true" /> {on ? 'Following' : what.category ? `Alert me about ${label}` : 'Follow'}
      {what.providerId && <span className="sr-only"> {label}</span>}
    </button>
  )
}
