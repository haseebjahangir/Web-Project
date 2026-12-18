// Chat about one pickup, between the person collecting, the provider and the volunteer.
// Opens in place; new messages arrive live (private event) with a slow poll as backup.
import { useCallback, useEffect, useRef, useState } from 'react'
import { MessageCircle, Send } from 'lucide-react'
import { api, USE_MOCK } from '../lib/api.js'
import { useLive } from '../lib/live.js'
import { formatTime } from '../lib/time.js'
import { useToast } from './Toast.jsx'

export default function Chat({ reservationId, className = '' }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef(null)

  const load = useCallback(() => {
    if (USE_MOCK) return setMessages([])
    return api.messages(reservationId).then((r) => setMessages(r.messages)).catch(() => {})
  }, [reservationId])
  useEffect(() => {
    if (!open) return
    load()
    const id = setInterval(load, 15000)
    return () => clearInterval(id)
  }, [open, load])
  useLive((e) => { if (open && e.data?.reservationId === reservationId) load() }, ['message.new'])
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }) }, [messages])

  const send = async (e) => {
    e.preventDefault()
    if (!text.trim()) return
    setBusy(true)
    try {
      const { message } = await api.sendMessage(reservationId, text)
      setMessages((m) => [...(m ?? []), message])
      setText('')
    } catch (err) {
      toast(err.message, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={className}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="nb-press inline-flex items-center gap-1.5 rounded-md bg-paper px-3 py-1.5 text-sm font-bold text-ink hover:bg-leaf">
        <MessageCircle size={15} aria-hidden="true" /> {open ? 'Hide chat' : 'Chat about this pickup'}
      </button>
      {open && (
        <div className="nb mt-2 rounded-lg bg-paper">
          <ol ref={list} className="flex max-h-64 flex-col gap-2 overflow-y-auto p-3" aria-live="polite" aria-label="Messages">
            {messages === null && <li className="text-sm text-muted">Loading…</li>}
            {messages?.length === 0 && <li className="text-sm text-muted">No messages yet. Say when you'll arrive, or where to meet.</li>}
            {messages?.map((m) => (
              <li key={m.id} className={`max-w-[85%] rounded-lg border-2 border-ink px-3 py-1.5 text-sm ${m.mine ? 'self-end bg-leaf' : 'self-start bg-crate'}`}>
                {!m.mine && <span className="block text-xs font-bold text-muted">{m.from.name}</span>}
                <span className="whitespace-pre-wrap break-words">{m.body}</span>
                <span className="mt-0.5 block text-right text-[11px] text-muted">{formatTime(m.createdAt)}</span>
              </li>
            ))}
          </ol>
          <form onSubmit={send} className="flex gap-2 border-t-2 border-ink p-2">
            <label htmlFor={`chat-${reservationId}`} className="sr-only">Message</label>
            <input id={`chat-${reservationId}`} value={text} onChange={(e) => setText(e.target.value)} maxLength={500}
              placeholder="Write a message…" className="min-w-0 flex-1 rounded-md border-2 border-ink bg-paper px-2 py-1.5 text-sm focus:outline-none focus-visible:shadow-nb-sm" />
            <button type="submit" disabled={busy || !text.trim()} aria-label="Send message"
              className="nb-press rounded-md bg-basil px-3 text-white disabled:opacity-50"><Send size={16} aria-hidden="true" /></button>
          </form>
        </div>
      )}
    </div>
  )
}
