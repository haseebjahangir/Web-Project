// The collection code as a QR code, so the provider can scan it instead of typing (#9).
import { useEffect, useRef } from 'react'

export default function QrCode({ value, size = 176, className = '' }) {
  const canvas = useRef(null)
  useEffect(() => {
    if (!canvas.current || !value) return
    let live = true
    // Loaded on demand: most pages never show a code.
    import('qrcode').then(({ default: QRCode }) => {
      if (live && canvas.current) QRCode.toCanvas(canvas.current, value, { width: size, margin: 1, color: { dark: '#16201c', light: '#ffffff' } }).catch(() => {})
    })
    return () => { live = false }
  }, [value, size])
  return <canvas ref={canvas} width={size} height={size} className={className} role="img" aria-label={`QR code for collection code ${value}`} />
}
