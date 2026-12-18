// Confetti for the moments that matter: food handed over and received. Loaded on
// demand (it is only needed then) and skipped for people who prefer less motion.
const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const loadConfetti = async () => (await import('canvas-confetti')).default

const COLORS = ['#ffce3a', '#1e4d3b', '#d33a2c', '#dcebd5', '#16201c']

/** Resolves true if confetti fired. Never throws: a celebration is optional. */
export async function celebrate({ reducedMotion = prefersReducedMotion(), load = loadConfetti } = {}) {
  if (reducedMotion) return false
  try {
    const fire = await load()
    const base = { particleCount: 70, spread: 70, startVelocity: 42, colors: COLORS, disableForReducedMotion: true }
    fire({ ...base, angle: 60, origin: { x: 0, y: 0.75 } })
    fire({ ...base, angle: 120, origin: { x: 1, y: 0.75 } })
    return true
  } catch {
    return false
  }
}
