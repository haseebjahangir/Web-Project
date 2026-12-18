import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth, homeFor } from '../auth/AuthContext.jsx'
import { useAction } from '../lib/hooks.js'
import { SHOW_DEMO } from '../lib/api.js'
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '../components/DemoPanel.jsx'
import { Button, Field, Input, Panel } from '../components/ui.jsx'
import { useT } from '../lib/i18n.jsx'

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState(null)

  const [submit, busy] = useAction(async (e) => {
    e?.preventDefault()
    setError(null)
    try {
      const user = await login(form.email, form.password)
      navigate(location.state?.from || homeFor(user), { replace: true })
    } catch (err) {
      setError(err.message)
    }
  })

  return (
    <div className="mx-auto grid max-w-4xl gap-8 md:grid-cols-2">
      <div>
        <h1 className="text-3xl font-extrabold">{t('login.title')}</h1>
        <p className="mt-2 text-muted">{t('login.welcome')}</p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
          <Field label={t('login.email')} id="email">
            <Input id="email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          </Field>
          <Field label={t('login.password')} id="password">
            <Input id="password" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          </Field>
          {error && <p className="font-bold text-tomato" role="alert">{error}</p>}
          <Button type="submit" size="lg" busy={busy}>{t('auth.logIn')}</Button>
          <p className="text-muted">
            {t('login.new')} <Link to="/register" className="font-bold text-basil hover:underline">{t('login.create')}</Link>
          </p>
        </form>
      </div>

      {SHOW_DEMO && (
        <Panel className="self-start p-5">
          <h2 className="text-lg font-bold">Demo accounts</h2>
          <p className="mt-1 text-sm text-muted">Every demo password is <code className="rounded bg-crate px-1">{DEMO_PASSWORD}</code>. Pick one to fill the form.</p>
          <ul className="mt-3 flex flex-col">
            {DEMO_ACCOUNTS.map(([email, label]) => (
              <li key={email}>
                <button
                  type="button"
                  className="w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-leaf"
                  onClick={() => setForm({ email, password: DEMO_PASSWORD })}
                >
                  <span className="font-bold">{label}</span>
                  <span className="block text-muted">{email}</span>
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}
