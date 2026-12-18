import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Bike, HandHeart, Store, User } from 'lucide-react'
import { useAuth, homeFor } from '../auth/AuthContext.jsx'
import { useAction } from '../lib/hooks.js'
import { AREAS } from '../lib/constants.js'
import LocationPicker from '../components/map/LocationPicker.jsx'
import { Button, Field, Input, Select } from '../components/ui.jsx'

const ROLE_OPTIONS = [
  ['RECIPIENT', User, 'I need food', 'Claim up to 3 free portions a day, or buy rescue deals. Start right away.'],
  ['ORGANIZATION', HandHeart, 'We run a welfare organization', 'Get first pick on donations for the people you serve. Verified by our admin.'],
  ['PROVIDER', Store, 'We have surplus food', 'Restaurants, bakeries, hotels, caterers. Verified before your first listing.'],
  ['VOLUNTEER', Bike, 'I want to help collect', 'Pick up food for organizations that cannot collect it themselves.'],
]

export default function Register() {
  const { register } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [form, setForm] = useState({
    role: params.get('role') || '', name: '', email: '', password: '', phone: '', area: '',
    businessName: '', address: '', orgName: '', regNo: '', capacity: '',
  })
  const [errors, setErrors] = useState({})
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const [submit, busy] = useAction(async (e) => {
    e.preventDefault()
    setErrors({})
    try {
      const user = await register(form)
      navigate(homeFor(user), { replace: true })
    } catch (err) {
      setErrors(err.details || { form: err.message })
    }
  })

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-3xl font-extrabold">Join FoodLoop</h1>
      <p className="mt-2 text-muted">Tell us how you'll use it. You can't change this later, so pick the one that fits.</p>

      <form onSubmit={submit} className="mt-8 flex flex-col gap-6" noValidate>
        <fieldset>
          <legend className="mb-3 font-bold">I am joining because…</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {ROLE_OPTIONS.map(([value, Icon, title, body]) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-3 rounded-lg border-2 border-ink p-4 transition-[box-shadow,transform] duration-100 motion-reduce:transition-none has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sticker ${
                  form.role === value ? '-translate-x-0.5 -translate-y-0.5 bg-sticker/30 shadow-nb' : 'bg-white hover:bg-leaf'
                }`}
              >
                <input type="radio" name="role" value={value} checked={form.role === value} onChange={set('role')} className="sr-only" />
                <Icon className={form.role === value ? 'text-basil' : 'text-muted'} size={22} />
                <span>
                  <span className="block font-bold">{title}</span>
                  <span className="block text-sm text-muted">{body}</span>
                </span>
              </label>
            ))}
          </div>
          {errors.role && <p className="mt-2 text-sm font-bold text-tomato">{errors.role}</p>}
        </fieldset>

        {form.role && (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" id="name" error={errors.name}>
                <Input id="name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
              </Field>
              <Field label="Phone" id="phone" hint="Providers may call you at pickup.">
                <Input id="phone" type="tel" autoComplete="tel" placeholder="03xx-xxxxxxx" value={form.phone} onChange={set('phone')} />
              </Field>
              <Field label="Email" id="reg-email" error={errors.email}>
                <Input id="reg-email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
              </Field>
              <Field label="Password" id="reg-password" error={errors.password} hint="At least 8 characters.">
                <Input id="reg-password" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password} />
              </Field>
              <Field label="Area" id="area" error={errors.area}>
                <Select id="area" value={form.area} onChange={set('area')} error={errors.area}>
                  <option value="">Choose your sector</option>
                  {AREAS.map((a) => <option key={a}>{a}</option>)}
                </Select>
              </Field>
            </div>

            {['PROVIDER', 'ORGANIZATION', 'VOLUNTEER'].includes(form.role) && form.area && (
              <Field label="Your location on the map" id="pin" error={errors.lat || errors.lng}>
                <LocationPicker
                  area={form.area}
                  value={form.lat != null ? { lat: form.lat, lng: form.lng } : null}
                  onChange={(p) => setForm((f) => ({ ...f, lat: p.lat, lng: p.lng }))}
                />
              </Field>
            )}

            {form.role === 'PROVIDER' && (
              <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
                <Field label="Business name" id="biz" error={errors.businessName}>
                  <Input id="biz" value={form.businessName} onChange={set('businessName')} error={errors.businessName} />
                </Field>
                <Field label="Pickup address" id="addr" error={errors.address}>
                  <Input id="addr" value={form.address} onChange={set('address')} error={errors.address} />
                </Field>
              </div>
            )}
            {form.role === 'ORGANIZATION' && (
              <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
                <Field label="Organization name" id="org" error={errors.orgName}>
                  <Input id="org" value={form.orgName} onChange={set('orgName')} error={errors.orgName} />
                </Field>
                <Field label="Registration number" id="reg" error={errors.regNo} hint="We check this before approving you.">
                  <Input id="reg" value={form.regNo} onChange={set('regNo')} error={errors.regNo} />
                </Field>
                <Field label="Portions you can collect per trip" id="cap" hint="Used to share donations fairly.">
                  <Input id="cap" type="number" min="1" value={form.capacity} onChange={set('capacity')} />
                </Field>
              </div>
            )}
            {form.role === 'VOLUNTEER' && (
              <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-2">
                <Field label="Portions you can carry" id="vcap" hint="Bike, car, or on foot: be realistic.">
                  <Input id="vcap" type="number" min="1" value={form.capacity} onChange={set('capacity')} />
                </Field>
              </div>
            )}

            {errors.form && <p className="font-bold text-tomato" role="alert">{errors.form}</p>}
            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" size="lg" busy={busy}>Create account</Button>
              <p className="text-muted">Already have one? <Link to="/login" className="font-bold text-basil hover:underline">Log in</Link></p>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
