import { useState } from 'react'
import { api } from '../../lib/api.js'
import { useApi } from '../../lib/hooks.js'
import { ROLE_LABELS } from '../../lib/constants.js'
import { useAuth } from '../../auth/AuthContext.jsx'
import { useToast } from '../../components/Toast.jsx'
import { Button, Input, Loading, PageHeader, Select, StatusPill } from '../../components/ui.jsx'

export default function Users() {
  const { user: me } = useAuth()
  const toast = useToast()
  const [role, setRole] = useState('')
  const [q, setQ] = useState('')
  const { data, loading } = useApi(() => api.users(), [])

  const update = async (u, body, msg) => {
    try { await api.updateUser(u.id, body); toast(msg) } catch (e) { toast(e.message, 'error') }
  }

  if (loading && !data) return <Loading />
  const items = (data?.items || [])
    .filter((u) => !role || u.role === role)
    .filter((u) => !q || (u.displayName + u.email).toLowerCase().includes(q.toLowerCase()))

  return (
    <div>
      <PageHeader kicker="Admin · People" title="Users" subtitle="Suspend accounts that misuse FoodLoop, or clear missed-pickup strikes after a genuine mistake." />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <Input placeholder="Search name or email" aria-label="Search users" value={q} onChange={(e) => setQ(e.target.value)} className="sm:max-w-xs" />
        <Select aria-label="Filter by role" value={role} onChange={(e) => setRole(e.target.value)} className="sm:max-w-xs">
          <option value="">All roles</option>
          {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </div>
      <div className="overflow-x-auto nb rounded-lg bg-paper">
        <table className="w-full min-w-[44rem] text-left">
          <thead className="border-b border-line text-sm text-muted">
            <tr>
              <th className="px-4 py-3 font-normal">Name</th>
              <th className="px-4 py-3 font-normal">Role</th>
              <th className="px-4 py-3 font-normal">Area</th>
              <th className="px-4 py-3 font-normal">Status</th>
              <th className="px-4 py-3 font-normal">Strikes</th>
              <th className="px-4 py-3 font-normal"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((u) => (
              <tr key={u.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3"><p className="font-bold">{u.displayName}</p><p className="text-sm text-muted">{u.email}</p></td>
                <td className="px-4 py-3">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-3">{u.area}</td>
                <td className="px-4 py-3">
                  {u.status === 'SUSPENDED' ? <StatusPill status="SUSPENDED" />
                    : u.profile?.verificationStatus && u.profile.verificationStatus !== 'APPROVED' ? <StatusPill status={u.profile.verificationStatus} label={u.profile.verificationStatus === 'REJECTED' ? 'Rejected' : undefined} />
                      : u.isBlocked ? <StatusPill status="NO_SHOW" label="Paused (strikes)" /> : <StatusPill status="ACTIVE" label="Active" />}
                </td>
                <td className="tabular px-4 py-3">{u.strikeCount || 0}</td>
                <td className="px-4 py-3 text-right">
                  {u.id !== me.id && (
                    <div className="flex justify-end gap-2">
                      {(u.strikeCount > 0 || u.isBlocked) && (
                        <Button size="sm" variant="ghost" onClick={() => update(u, { clearStrikes: true }, 'Strikes cleared')}>Clear strikes</Button>
                      )}
                      {u.status === 'SUSPENDED' ? (
                        <Button size="sm" variant="secondary" onClick={() => update(u, { status: 'ACTIVE' }, `${u.displayName} reactivated`)}>Reactivate</Button>
                      ) : (
                        <Button size="sm" variant="danger" onClick={() => window.confirm(`Suspend ${u.displayName}? They won't be able to log in.`) && update(u, { status: 'SUSPENDED' }, `${u.displayName} suspended`)}>Suspend</Button>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
