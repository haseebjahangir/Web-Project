// Collection codes travel as QR codes (#9): only a bare 6-digit code is accepted from a scan.
export function codeFromQr(text) {
  const t = typeof text === 'string' ? text.trim() : ''
  return /^\d{6}$/.test(t) ? t : null
}
