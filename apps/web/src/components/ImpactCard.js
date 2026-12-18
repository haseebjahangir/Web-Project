// A square image a provider can post on social media (#11): their month on FoodLoop.
const C = { basil: '#1e4d3b', leaf: '#dcebd5', sticker: '#ffce3a', ink: '#16201c', crate: '#f3f5f2', muted: '#55615c' }
const nf = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 })

function logo(ctx, x, y, s) {
  const k = s / 32
  const P = (a, b) => [x + a * k, y + b * k]
  ctx.fillStyle = C.sticker
  ctx.beginPath()
  ctx.moveTo(...P(6, 4)); ctx.lineTo(...P(20, 4)); ctx.lineTo(...P(28, 12)); ctx.lineTo(...P(28, 26))
  ctx.quadraticCurveTo(...P(28, 28), ...P(26, 28)); ctx.lineTo(...P(6, 28)); ctx.quadraticCurveTo(...P(4, 28), ...P(4, 26))
  ctx.lineTo(...P(4, 6)); ctx.quadraticCurveTo(...P(4, 4), ...P(6, 4)); ctx.fill()
  ctx.fillStyle = C.basil
  ctx.beginPath(); ctx.arc(...P(20, 10), 2.5 * k, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = C.basil; ctx.lineWidth = 3 * k; ctx.lineCap = 'round'
  ctx.beginPath(); ctx.arc(...P(16, 17), 6 * k, Math.PI, Math.PI * 1.5, true); ctx.stroke()
}

/** Draws a 1080×1080 card. impact: { meals, kg, co2eKg }; month: ISO date inside the month. */
export function drawImpactCard(canvas, { name, impact, month }) {
  const W = 1080
  canvas.width = W
  canvas.height = W
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = C.basil
  ctx.fillRect(0, 0, W, W)
  ctx.fillStyle = C.crate
  ctx.beginPath(); ctx.roundRect(60, 60, W - 120, W - 120, 48); ctx.fill()

  logo(ctx, 110, 104, 96)
  ctx.fillStyle = C.basil
  ctx.font = '800 54px "Bricolage Grotesque", system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillText('FoodLoop', 224, 152)

  const when = new Intl.DateTimeFormat('en-PK', { month: 'long', year: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(month))
  ctx.fillStyle = C.muted
  ctx.font = '700 40px "Atkinson Hyperlegible", system-ui, sans-serif'
  ctx.fillText(when, 120, 290)

  ctx.fillStyle = C.ink
  // A long name shrinks so it never runs into the big number below it.
  const size = fitFontSize(ctx, `${name} rescued`, W - 240, 2)
  ctx.font = `800 ${size}px "Bricolage Grotesque", system-ui, sans-serif`
  wrap(ctx, `${name} rescued`, 120, 380 - (64 - size), W - 240, Math.round(size * 1.18))
  ctx.fillStyle = C.basil
  ctx.font = '800 220px "Bricolage Grotesque", system-ui, sans-serif'
  ctx.fillText(nf.format(impact.meals), 112, 560)
  ctx.fillStyle = C.ink
  ctx.font = '800 64px "Bricolage Grotesque", system-ui, sans-serif'
  ctx.fillText('meals with FoodLoop', 120, 710)

  ctx.fillStyle = C.leaf
  ctx.beginPath(); ctx.roundRect(120, 790, W - 240, 150, 28); ctx.fill()
  ctx.fillStyle = C.basil
  ctx.font = '700 44px "Atkinson Hyperlegible", system-ui, sans-serif'
  ctx.fillText(`${nf.format(impact.kg)} kg of food · ${nf.format(impact.co2eKg)} kg CO₂e avoided`, 160, 865, W - 320)
}

function lineCount(ctx, text, max) {
  let lines = 1
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > max && line) { lines += 1; line = word } else line = next
  }
  return lines
}

/** The largest headline size (64px down to 32px) at which text wraps into at most maxLines. */
export function fitFontSize(ctx, text, max, maxLines) {
  for (let size = 64; size > 32; size -= 4) {
    ctx.font = `800 ${size}px "Bricolage Grotesque", system-ui, sans-serif`
    if (lineCount(ctx, text, max) <= maxLines) return size
  }
  return 32
}

function wrap(ctx, text, x, y, max, lh) {
  let line = ''
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > max && line) {
      ctx.fillText(line, x, y)
      line = word
      y += lh
    } else line = next
  }
  ctx.fillText(line, x, y)
}
