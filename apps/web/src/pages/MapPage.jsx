import { LiveMap } from '../components/map/LazyMaps.jsx'
import ImpactCounter from '../components/ImpactCounter.jsx'

// Full-screen live map of Islamabad.
export default function MapPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6">
      <h1 className="text-3xl font-extrabold text-basil">Islamabad, live</h1>
      <p className="mt-1 text-muted">Every pin is real activity on FoodLoop: food posted, organizations waiting, volunteers on the road.</p>
      <ImpactCounter className="mt-4" />
      <LiveMap className="mt-4 h-[70vh] min-h-[420px] rounded-2xl ring-1 ring-line" />
    </div>
  )
}
