import { Link } from 'react-router-dom'
import { ArrowRight, HandHeart, Store, Bike, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api.js'
import { useApi } from '../lib/hooks.js'
import { useAuth, homeFor } from '../auth/AuthContext.jsx'
import DeadlineTag from '../components/DeadlineTag.jsx'
import { Button, ModeBadge } from '../components/ui.jsx'
import LiveMap from '../components/map/LiveMap.jsx'
import ImpactCounter from '../components/ImpactCounter.jsx'

export default function Landing() {
  const { user } = useAuth()
  const { data } = useApi(() => api.listings({ sort: 'deadline' }), [], { interval: 20000 })
  const live = (data?.items || []).slice(0, 4)
  const totalLeft = (data?.items || []).reduce((s, l) => s + l.quantityAvailable, 0)

  return (
    <div className="flex flex-col gap-16 sm:gap-24">
      {/* Hero: the city, live. Food lights up, organizations pulse, volunteers move. */}
      <section className="flex flex-col gap-4">
        <div className="relative">
          <LiveMap className="h-[60vh] min-h-[360px] rounded-3xl shadow-xl ring-1 ring-line lg:h-[calc(100vh-8rem)] lg:min-h-[560px]" scrollWheelZoom={false}
            bannerClassName="left-1/2 top-2 w-[min(32rem,calc(100%-1rem))] -translate-x-1/2 lg:bottom-12 lg:left-4 lg:top-auto lg:w-[24rem] lg:translate-x-0" />
          <div className="pointer-events-none absolute inset-x-4 top-4 z-10 hidden lg:block">
            <div className="pointer-events-auto max-w-md rounded-2xl bg-white/95 p-5 shadow-lg ring-1 ring-line backdrop-blur">
              <h1 className="text-3xl font-extrabold leading-[1.05]">Good food is leaving Islamabad's kitchens tonight.</h1>
              <p className="mt-3 text-muted">Watch it being rescued, live. Every pin is a real restaurant, organization or volunteer on FoodLoop.</p>
              <div className="mt-4 flex flex-wrap gap-3">
              <Button to="/browse" size="lg">Find food near you</Button>
              {user ? (
                <Button to={homeFor(user)} size="lg" variant="secondary">Go to your dashboard</Button>
              ) : (
                <Button to="/register?role=PROVIDER" size="lg" variant="secondary">Post surplus food</Button>
              )}
            </div>
            </div>
          </div>
          <ImpactCounter className="absolute bottom-10 right-4 z-10 hidden w-[34rem] lg:block" />
        </div>
        <div className="lg:hidden">
          <ImpactCounter />
          <h1 className="mt-6 text-3xl font-extrabold leading-[1.05] sm:text-4xl">Good food is leaving Islamabad's kitchens tonight.</h1>
          <p className="mt-3 text-muted">Watch it being rescued, live. Every pin is a real restaurant, organization or volunteer on FoodLoop.</p>
          <div className="mt-5 flex flex-wrap gap-3">
              <Button to="/browse" size="lg">Find food near you</Button>
              {user ? (
                <Button to={homeFor(user)} size="lg" variant="secondary">Go to your dashboard</Button>
              ) : (
                <Button to="/register?role=PROVIDER" size="lg" variant="secondary">Post surplus food</Button>
              )}
            </div>
        </div>
      </section>

      {/* What is about to be wasted, right now */}
      <section className="pegboard min-w-0 rounded-2xl p-3 shadow-[inset_0_2px_0_rgb(255_255_255/0.08)] sm:p-5">
          <div className="mb-3 flex items-baseline justify-between px-1 text-white">
            <h2 className="text-lg font-bold">Closing soonest</h2>
            <p className="tabular text-sm text-white/75">{totalLeft} portions waiting</p>
          </div>
          {data && live.length === 0 && (
            <p className="rounded-xl bg-white px-4 py-6 text-muted">Nothing listed right now. New food usually appears after lunch and after 9 pm.</p>
          )}
          <ul className="flex flex-col gap-2.5">
            {live.map((l, i) => (
              <li key={l.id}>
                <Link
                  to={`/listings/${l.id}`}
                  className="group flex items-center gap-4 rounded-xl bg-white p-3 transition-transform hover:-translate-y-0.5 motion-reduce:hover:translate-y-0"
                >
                  <DeadlineTag deadline={l.deadline} left={l.quantityAvailable} unit={l.unit} tilt={i % 2 === 0} className="w-28 shrink-0 sm:w-32" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold group-hover:text-basil">{l.title}</p>
                    <p className="mb-1.5 truncate text-sm text-muted">{l.provider.name}, {l.area}</p>
                    <ModeBadge listing={l} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/browse" className="mt-3 inline-block px-1 font-bold text-sticker underline-offset-4 hover:underline">See all listings</Link>
      </section>

      {/* How it works: a real sequence, so it is numbered */}
      <section>
        <h2 className="text-2xl font-bold">How food moves through FoodLoop</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {[
            ['A provider posts what is left', 'Quantity, pickup deadline, allergens and handling notes. Regulars set a schedule once and FoodLoop drafts the listing every evening.'],
            ['Someone reserves a share', 'Portions are held for 15 minutes while they confirm. Two people can never get the same portion.'],
            ['It is collected and confirmed', 'The provider checks a 6-digit collection code, the recipient confirms they got it, and the meal is counted as rescued.'],
          ].map(([title, body], i) => (
            <li key={title} className="relative">
              {i < 2 && <span className="absolute left-14 right-0 top-6 hidden border-t-2 border-dashed border-basil/30 md:block" aria-hidden="true" />}
              <p className="tabular sticker-lift relative flex h-12 w-12 items-center justify-center rounded-full bg-sticker font-display text-2xl font-extrabold text-ink">{i + 1}</p>
              <h3 className="mt-4 text-lg font-bold">{title}</h3>
              <p className="mt-1 text-muted">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Who gets what: the answer to "if it's free, who is it for?" */}
      <section className="grid gap-6 md:grid-cols-2">
        <Link
          to="/browse?mode=DONATION"
          className="group block rounded-2xl bg-basil p-6 text-white transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-offset-4 sm:p-8"
        >
          <HandHeart size={28} className="text-sticker" aria-hidden="true" />
          <h2 className="mt-3 text-2xl font-bold">Free donations</h2>
          <p className="mt-2 text-white/85">
            Verified welfare organizations get the first hour on every donation, because they already know who needs food
            and can carry larger amounts. After that, anyone can claim up to 3 free portions a day.
          </p>
          <p className="mt-4 inline-flex items-center gap-1 font-bold text-sticker">
            See free food now <ArrowRight size={18} aria-hidden="true" className="transition group-hover:translate-x-1" />
          </p>
        </Link>
        <Link
          to="/browse?mode=RESCUE_DEAL"
          className="group block rounded-2xl bg-sticker p-6 text-ink transition hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-offset-4 sm:p-8"
        >
          <Store size={28} aria-hidden="true" />
          <h2 className="mt-3 text-2xl font-bold">Rescue deals</h2>
          <p className="mt-2 text-ink/80">
            Providers can sell surplus at least 50% off instead of giving it away. You reserve online and pay cash at
            pickup. FoodLoop never handles money.
          </p>
          <p className="mt-4 inline-flex items-center gap-1 font-bold text-basil">
            See rescue deals now <ArrowRight size={18} aria-hidden="true" className="transition group-hover:translate-x-1" />
          </p>
        </Link>
      </section>

      <section className="grid gap-8 border-t border-line pt-10 md:grid-cols-3">
        <div>
          <Store className="text-basil" />
          <h3 className="mt-2 font-bold">For restaurants and bakeries</h3>
          <p className="mt-1 text-muted">Post in 20 seconds, or schedule it. Quantities update themselves as people reserve.</p>
          <Link to="/register?role=PROVIDER" className="mt-2 inline-block font-bold text-basil hover:underline">Register your business</Link>
        </div>
        <div>
          <Bike className="text-basil" />
          <h3 className="mt-2 font-bold">For volunteers</h3>
          <p className="mt-1 text-muted">Pick up food for organizations that can't collect it themselves, near where you are.</p>
          <Link to="/register?role=VOLUNTEER" className="mt-2 inline-block font-bold text-basil hover:underline">Become a volunteer</Link>
        </div>
        <div>
          <ShieldCheck className="text-basil" />
          <h3 className="mt-2 font-bold">Food safety</h3>
          <p className="mt-1 text-muted">
            Providers stay responsible for what they list. FoodLoop records times and handling notes, closes listings at
            their deadline, and lets anyone report a problem.
          </p>
        </div>
      </section>
    </div>
  )
}
