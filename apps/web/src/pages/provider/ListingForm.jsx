import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { api, USE_MOCK } from '../../lib/api.js'
import { useAction } from '../../lib/hooks.js'
import { ALLERGENS, CATEGORIES, DIETARY, UNITS } from '../../lib/constants.js'
import { fromLocalInput, serverNow, toLocalInput } from '../../lib/time.js'
import { useToast } from '../../components/Toast.jsx'
import { Button, ChipGroup, Field, Input, Loading, PageHeader, Select, Textarea } from '../../components/ui.jsx'
import CategoryArt from '../../components/CategoryArt.jsx'
import { suggestCategory } from '@foodloop/shared'
import { suggestCategoryFromPhoto } from '../../lib/photoCategory.js'

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_MAX = 2 * 1024 * 1024

const defaultDeadline = () => toLocalInput(new Date(serverNow() + 2 * 3600000).toISOString())

export default function ListingForm() {
  const { id } = useParams()
  const editing = !!id
  const navigate = useNavigate()
  const toast = useToast()
  const [loaded, setLoaded] = useState(!editing)
  const [status, setStatus] = useState('ACTIVE')
  const [form, setForm] = useState({
    title: '', description: '', category: CATEGORIES[0], mode: 'DONATION', price: '', originalPrice: '',
    quantityTotal: 10, unit: 'portions', deadline: defaultDeadline(), dietary: ['Halal'], allergens: [], handlingNotes: '',
  })
  const [errors, setErrors] = useState({})
  const [photo, setPhoto] = useState(null) // { file, url } chosen now, or { url } already saved
  useEffect(() => () => { if (photo?.file) URL.revokeObjectURL(photo.url) }, [photo])
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  // The category follows the name ("Chicken biryani" → Cooked meals) until the provider picks one.
  const [categoryPicked, setCategoryPicked] = useState(editing)
  const [suggested, setSuggested] = useState(false) // false, 'name' or 'photo'
  const [lookingAtPhoto, setLookingAtPhoto] = useState(false)
  // Read after the photo check finishes, which may be after the provider picked or typed.
  const latest = useRef({})
  latest.current = { categoryPicked, suggested }
  const setTitle = (title) => {
    const guess = categoryPicked ? null : suggestCategory(title)
    setForm((f) => ({ ...f, title, ...(guess && { category: guess }) }))
    if (!categoryPicked) setSuggested(guess ? 'name' : false)
  }
  // The name wins over the photo: only suggest from the photo when nothing else decided.
  const suggestFromPhoto = async (url) => {
    if (categoryPicked || suggested === 'name') return
    setLookingAtPhoto(true)
    const guess = await suggestCategoryFromPhoto(url)
    setLookingAtPhoto(false)
    if (!guess || latest.current.categoryPicked || latest.current.suggested === 'name') return
    set('category', guess)
    setSuggested('photo')
  }

  useEffect(() => {
    if (!editing) return
    api.listing(id).then(({ listing: l }) => {
      setStatus(l.status)
      if (l.photo) setPhoto({ url: l.photo })
      setForm({
        title: l.title, description: l.description, category: l.category, mode: l.mode,
        price: l.price || '', originalPrice: l.originalPrice || '', quantityTotal: l.quantityTotal, unit: l.unit,
        deadline: toLocalInput(l.deadline, l.timezone), dietary: l.dietary, allergens: l.allergens, handlingNotes: l.handlingNotes,
      })
      setLoaded(true)
    })
  }, [id, editing])

  const [submit, busy] = useAction(async (e) => {
    e.preventDefault()
    setErrors({})
    const payload = {
      ...form,
      quantityTotal: Number(form.quantityTotal),
      price: Number(form.price) || 0,
      originalPrice: Number(form.originalPrice) || null,
      deadline: fromLocalInput(form.deadline),
    }
    try {
      if (editing) {
        await api.updateListing(id, payload)
        const uploaded = await savePhoto(id)
        if (uploaded) toast('Changes saved')
        navigate(status === 'DRAFT' ? '/provider' : `/provider/listings/${id}`)
      } else {
        const { listing } = await api.createListing(payload)
        const uploaded = await savePhoto(listing.id)
        if (uploaded) toast(`"${listing.title}" is live`)
        navigate(`/provider/listings/${listing.id}`)
      }
    } catch (err) {
      setErrors(err.details || { form: err.message })
    }
  })

  // The listing is saved first; a failed photo upload never loses the listing.
  async function savePhoto(listingId) {
    if (!photo?.file) return true
    try {
      await api.uploadListingImage(listingId, photo.file)
      return true
    } catch (err) {
      toast(`Listing saved, but the photo was not: ${err.message}`, 'error')
      return false
    }
  }

  const choosePhoto = (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!PHOTO_TYPES.includes(file.type)) return setErrors((x) => ({ ...x, photo: 'Choose a JPEG, PNG or WebP image.' }))
    if (file.size > PHOTO_MAX) return setErrors((x) => ({ ...x, photo: 'Images must be 2 MB or smaller.' }))
    setErrors(({ photo: _, ...rest }) => rest)
    const url = URL.createObjectURL(file)
    setPhoto({ file, url })
    suggestFromPhoto(url)
  }

  if (!loaded) return <Loading />
  const saving = form.originalPrice && form.price ? Math.round((1 - form.price / form.originalPrice) * 100) : null

  return (
    <div className="max-w-2xl">
      <PageHeader kicker="Provider · Listing"
        title={editing ? 'Edit listing' : 'Post surplus food'}
        subtitle={editing ? 'Quantities that are already reserved stay reserved.' : 'Only the essentials. Everything else is optional.'}
      />
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        {!editing && (
          <fieldset>
            <legend className="mb-2 font-bold">How do you want to pass it on?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['DONATION', 'Donate it free', 'Welfare organizations get first pick, then individuals.'],
                ['RESCUE_DEAL', 'Sell it at a discount', 'At least 50% off. Buyers pay cash at pickup.'],
              ].map(([value, title, body]) => (
                <label key={value} className={`cursor-pointer rounded-lg border-2 border-ink p-4 transition-[box-shadow,transform] duration-100 motion-reduce:transition-none has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-sticker ${form.mode === value ? '-translate-x-0.5 -translate-y-0.5 bg-sticker/30 shadow-nb' : 'bg-paper hover:bg-leaf'}`}>
                  <input type="radio" name="mode" className="sr-only" checked={form.mode === value} onChange={() => set('mode', value)} />
                  <span className="block font-bold">{title}</span>
                  <span className="block text-sm text-muted">{body}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <Field label="What is it?" id="title" error={errors.title}>
          <Input id="title" placeholder="e.g. Chicken biryani" value={form.title} onChange={(e) => setTitle(e.target.value)} error={errors.title} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Quantity" id="qty" error={errors.quantityTotal}>
            <Input id="qty" type="number" min="1" value={form.quantityTotal} onChange={(e) => set('quantityTotal', e.target.value)} error={errors.quantityTotal} />
          </Field>
          <Field label="Unit" id="unit">
            <Select id="unit" value={form.unit} onChange={(e) => set('unit', e.target.value)}>
              {UNITS.map((u) => <option key={u}>{u}</option>)}
            </Select>
          </Field>
          <Field label="Category" id="cat" error={errors.category} hint={lookingAtPhoto ? 'Looking at the photo to suggest a category…' : suggested ? `Suggested from the ${suggested}. Change it if it is wrong.` : undefined}>
            <Select id="cat" value={form.category} onChange={(e) => { set('category', e.target.value); setCategoryPicked(true); setSuggested(false) }}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </Select>
          </Field>
        </div>

        <Field label="Collect before (Islamabad time)" id="deadline" error={errors.deadline} hint="When the food stops being good to eat or you close.">
          <Input id="deadline" type="datetime-local" value={form.deadline} onChange={(e) => set('deadline', e.target.value)} error={errors.deadline} />
        </Field>

        {form.mode === 'RESCUE_DEAL' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Normal price per unit (Rs)" id="orig" error={errors.originalPrice}>
              <Input id="orig" type="number" min="1" value={form.originalPrice} onChange={(e) => set('originalPrice', e.target.value)} error={errors.originalPrice} />
            </Field>
            <Field label="Rescue price per unit (Rs)" id="price" error={errors.price} hint={saving !== null && saving > 0 ? `${saving}% off` : 'At least 50% off.'}>
              <Input id="price" type="number" min="1" value={form.price} onChange={(e) => set('price', e.target.value)} error={errors.price} />
            </Field>
          </div>
        )}

        <div>
          <p className="mb-2 font-bold">Dietary</p>
          <ChipGroup name="Dietary" options={DIETARY} value={form.dietary} onChange={(v) => set('dietary', v)} />
        </div>
        <div>
          <p className="mb-2 font-bold">Contains</p>
          <ChipGroup name="Allergens" options={ALLERGENS} value={form.allergens} onChange={(v) => set('allergens', v)} />
        </div>

        {!USE_MOCK && (
          <div>
            <p className="mb-2 font-bold">Photo (optional)</p>
            <div className="flex items-center gap-4">
              {photo
                ? <img src={photo.url} alt="Preview of the listing photo" className="h-20 w-20 rounded-lg object-cover ring-1 ring-line" />
                : <CategoryArt category={form.category} className="h-20 w-20 rounded-lg ring-1 ring-line" />}
              <div>
                <label htmlFor="photo" className="nb-press inline-flex cursor-pointer rounded-md bg-paper px-3 py-2 text-sm font-bold hover:bg-leaf focus-within:ring-2 focus-within:ring-basil">
                  {photo ? 'Choose another photo' : 'Add a photo'}
                  <input id="photo" type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choosePhoto} aria-describedby="photo-hint" />
                </label>
                <p id="photo-hint" className="mt-1 text-xs text-muted">JPEG, PNG or WebP, up to 2 MB. Without one, people see an illustration of the category.</p>
                {errors.photo && <p className="mt-1 text-sm font-bold text-tomato" role="alert">{errors.photo}</p>}
              </div>
            </div>
          </div>
        )}

        <Field label="Description (optional)" id="desc">
          <Textarea id="desc" placeholder="When it was cooked, how it's packed" value={form.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Handling notes (optional)" id="notes" hint="Storage or reheating instructions shown to everyone who reserves.">
          <Textarea id="notes" value={form.handlingNotes} onChange={(e) => set('handlingNotes', e.target.value)} />
        </Field>

        {errors.form && <p className="font-bold text-tomato" role="alert">{errors.form}</p>}
        <div className="flex gap-3">
          <Button type="submit" size="lg" busy={busy}>{editing ? 'Save changes' : 'Publish listing'}</Button>
          <Button type="button" variant="ghost" size="lg" onClick={() => navigate(-1)}>Cancel</Button>
        </div>
      </form>
    </div>
  )
}
