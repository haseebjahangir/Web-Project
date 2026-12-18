// One account per browser: the server keeps the session in one cookie that every tab
// shares, so when a tab logs in, logs out or switches account, the other tabs must
// follow, or they would show one person while acting as another.
const NAME = 'foodloop-auth'

export function createAuthSync(Channel = typeof BroadcastChannel === 'undefined' ? null : BroadcastChannel) {
  const channel = Channel ? new Channel(NAME) : null
  return {
    announce(kind) {
      try { channel?.postMessage(kind) } catch { /* closed: nothing to tell */ }
    },
    /** fn(kind) runs when another tab logged in or out; returns an unsubscribe. */
    onChange(fn) {
      if (!channel) return () => {}
      const listener = (e) => fn(e.data)
      channel.addEventListener('message', listener)
      return () => channel.removeEventListener('message', listener)
    },
    close() {
      channel?.close()
    },
  }
}
