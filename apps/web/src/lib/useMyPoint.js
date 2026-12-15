// Where distances are measured from (#19): the signed-in user's own point (their map pin,
// else their sector centre), or this device's location, but only after they ask for it.
import { useCallback, useState } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'

export function useMyPoint() {
  const { user } = useAuth()
  const [device, setDevice] = useState(null)
  const [problem, setProblem] = useState(null)

  const askDevice = useCallback(() => {
    if (!navigator.geolocation) return setProblem('This browser cannot share its location.')
    setProblem(null)
    navigator.geolocation.getCurrentPosition(
      (pos) => setDevice({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => setProblem('Location is turned off for this site.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }, [])

  if (device) return { point: device, source: 'device', askDevice, problem }
  if (user?.point) return { point: user.point, source: 'profile', askDevice, problem }
  return { point: null, source: null, askDevice, problem }
}
