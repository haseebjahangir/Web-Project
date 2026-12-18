import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api } from '../../lib/api.js'
import { useAction, useApi } from '../../lib/hooks.js'
import { formatDateTime } from '../../lib/time.js'
import { ROLE_LABELS } from '../../lib/constants.js'
import { useToast } from '../../components/Toast.jsx'
import { Button, EmptyState, Input, Loading, PageHeader, Panel, StatusPill } from '../../components/ui.jsx'

function Applicant({ u }) {
  const toast = useToast()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState(null)
  const [approve, approving] = useAction(async () => {
    try { await api.approve(u.id); toast(`${u.displayName} is verified`) } catch (e) { toast(e.message, 'error') }
  })
  const [reject, rejectBusy] = useAction(async (e) => {
    e.preventDefault()
    try { await api.reject(u.id, reason); toast(`${u.displayName} was not approved`) } catch (err) { setError(err.details?.reason || err.message) }
  })

  return (
    <Panel className="p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted">{ROLE_LABELS[u.role]}</p>
          <p className="text-xl font-bold">{u.displayName}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Contact</dt><dd>{u.name} · {u.email} · {u.phone}</dd>
            <dt className="text-muted">Area</dt><dd>{u.area}</dd>
            {u.profile.address && (<><dt className="text-muted">Address</dt><dd>{u.profile.address}</dd></>)}
            {u.profile.regNo && (<><dt className="text-muted">Registration</dt><dd className="font-bold">{u.profile.regNo}</dd></>)}
            {u.profile.capacity && u.role === 'ORGANIZATION' && (<><dt className="text-muted">Capacity</dt><dd>{u.profile.capacity} portions per trip</dd></>)}
            <dt className="text-muted">Signed up</dt><dd>{formatDateTime(u.createdAt)}</dd>
          </dl>
        </div>
        {u.profile.verificationStatus === 'PENDING' ? (
          <div className="flex gap-2">
            <Button busy={approving} onClick={approve}>Approve</Button>
            <Button variant="secondary" onClick={() => setRejecting((r) => !r)}>Reject</Button>
          </div>
        ) : (
          <StatusPill status={u.profile.verificationStatus} label={u.profile.verificationStatus === 'REJECTED' ? 'Rejected' : undefined} />
        )}
      </div>
      {rejecting && (
        <form onSubmit={reject} className="mt-4 flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:items-start">
          <div className="flex-1">
            <label htmlFor={`reason-${u.id}`} className="sr-only">Reason</label>
            <Input id={`reason-${u.id}`} placeholder="Reason, shown to the applicant" value={reason} onChange={(e) => setReason(e.target.value)} error={error} />
            {error && <p className="mt-1 text-sm font-bold text-tomato">{error}</p>}
          </div>
          <Button type="submit" variant="danger" busy={rejectBusy}>Send rejection</Button>
        </form>
      )}
    </Panel>
  )
}

export default function Verifications() {
  const [status, setStatus] = useState('PENDING')
  const { data, loading } = useApi(() => api.verifications(status), [status])
  const items = data?.items || []
  const tab = (s, label) => (
    <button role="tab" aria-selected={status === s} onClick={() => setStatus(s)}
      className={`nb-press rounded-md px-4 py-2 font-bold ${status === s ? 'bg-basil text-white' : 'bg-paper'}`}>
      {label}
    </button>
  )

  return (
    <div className="max-w-3xl">
      <PageHeader kicker="Admin · Trust" title="Verifications" subtitle="Providers and welfare organizations can't post or request food until you approve them. Check the business or registration number first." />
      <div className="mb-6 flex gap-2" role="tablist">{tab('PENDING', 'Waiting')}{tab('APPROVED', 'Approved')}{tab('REJECTED', 'Rejected')}</div>
      {loading && !data ? <Loading /> : items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title={status === 'PENDING' ? 'No one is waiting' : 'Nothing here yet'}>
          {status === 'PENDING' && 'New providers and organizations appear here when they sign up.'}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">{items.map((u) => <Applicant key={u.id} u={u} />)}</div>
      )}
    </div>
  )
}
