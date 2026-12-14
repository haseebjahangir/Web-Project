import { Navigate } from 'react-router-dom'
import { Hourglass, XCircle } from 'lucide-react'
import { useAuth, homeFor } from '../auth/AuthContext.jsx'
import { Button } from '../components/ui.jsx'

export default function Pending() {
  const { user } = useAuth()
  if (user.isVerified) return <Navigate to={homeFor(user)} replace />
  const rejected = user.profile?.verificationStatus === 'REJECTED'
  const what = user.role === 'PROVIDER' ? 'post food' : 'request donations'

  return (
    <div className="mx-auto max-w-xl py-6">
      {rejected ? <XCircle size={36} className="text-tomato" /> : <Hourglass size={36} className="text-basil" />}
      <h1 className="mt-4 text-3xl font-extrabold">{rejected ? 'Verification not approved' : `We're checking ${user.displayName}`}</h1>
      {rejected ? (
        <p className="mt-3 text-lg">
          Reason given: <strong>{user.profile.rejectionReason}</strong>. Contact the FoodLoop admin with the missing details to try again.
        </p>
      ) : (
        <p className="mt-3 text-lg text-muted">
          An admin verifies every {user.role === 'PROVIDER' ? 'food provider' : 'welfare organization'} before they can {what}.
          This usually takes less than a day. We'll notify you here as soon as it's done.
        </p>
      )}
      <Button className="mt-6" variant="secondary" to="/browse">Look at current listings</Button>
    </div>
  )
}
