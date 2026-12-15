// Popups for what other people are doing on FoodLoop right now (#8).
import { useRef } from 'react'
import { USE_MOCK, lastChangeTime } from '../lib/api.js'
import { useLive } from '../lib/live.js'
import { createThrottle, messageFor } from '../lib/liveMessages.js'
import { useToast } from './Toast.jsx'

const TYPES = ['listing.posted', 'reservation.made', 'allocation.decided', 'task.picked_up', 'handover.confirmed']
const OWN_ACTION_MS = 2000 // an event this soon after our own change is almost certainly ours

function LiveToastsInner() {
  const toast = useToast()
  const throttle = useRef(createThrottle(3000)).current
  useLive((event) => {
    if (Date.now() - lastChangeTime() < OWN_ACTION_MS) return
    const message = messageFor(event)
    if (message) throttle(() => toast(message, 'live'))
  }, TYPES)
  return null
}

export default function LiveToasts() {
  return USE_MOCK ? null : <LiveToastsInner />
}
