// Reads a collection code from the recipient's screen with the device camera (#9).
// The camera stops as soon as a code is found, the dialog closes, or the page changes.
import { useEffect, useRef, useState } from 'react'
import jsQR from 'jsqr'
import { X } from 'lucide-react'
import { codeFromQr } from '../lib/qr.js'

export default function QrScanner({ onCode, onClose }) {
  const video = useRef(null)
  const [problem, setProblem] = useState(null)

  useEffect(() => {
    let stream = null
    let timer = null
    let done = false
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })

    const scan = () => {
      const v = video.current
      if (done || !v || v.readyState < 2 || !v.videoWidth) return
      canvas.width = v.videoWidth
      canvas.height = v.videoHeight
      ctx.drawImage(v, 0, 0)
      const found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })
      const code = codeFromQr(found?.data)
      if (code) {
        done = true
        onCode(code)
      }
    }

    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        if (done) return stream.getTracks().forEach((t) => t.stop())
        video.current.srcObject = stream
        await video.current.play().catch(() => {})
        timer = setInterval(scan, 125) // about 8 times a second
      } catch {
        setProblem('Camera not available, type the code instead.')
      }
    })()

    return () => {
      done = true
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [onCode])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Scan collection code">
      <div className="w-full max-w-sm rounded-2xl bg-paper p-4 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <p className="font-display text-lg font-bold">Scan the code</p>
          <button onClick={onClose} aria-label="Close scanner" className="rounded p-1 hover:bg-crate"><X size={20} /></button>
        </div>
        {problem ? (
          <p className="rounded-lg bg-crate p-4 font-bold" role="alert">{problem}</p>
        ) : (
          <>
            <video ref={video} className="aspect-square w-full rounded-lg bg-black object-cover" muted playsInline />
            <p className="mt-2 text-sm text-muted">Point the camera at the QR code on the recipient's phone.</p>
          </>
        )}
      </div>
    </div>
  )
}
