// The maps pull in Leaflet (~150 kB): load them only on pages that show one,
// behind a placeholder of the same size so nothing jumps when it arrives.
import { lazy, Suspense } from 'react'

const LiveMapImpl = lazy(() => import('./LiveMap.jsx'))
const MiniMapImpl = lazy(() => import('./MiniMap.jsx'))

function MapSkeleton({ className = '', mini }) {
  return (
    <div className={`${mini ? 'h-44' : ''} relative overflow-hidden bg-leaf/60 ${className}`} role="img" aria-label="Map loading">
      <div className="absolute inset-0 animate-pulse bg-[radial-gradient(circle,_rgba(30,77,59,.15)_1px,_transparent_1px)] [background-size:22px_22px] motion-reduce:animate-none" />
    </div>
  )
}

export function LiveMap(props) {
  return <Suspense fallback={<MapSkeleton className={props.className} />}><LiveMapImpl {...props} /></Suspense>
}

export function MiniMap(props) {
  return <Suspense fallback={<MapSkeleton mini className={props.className} />}><MiniMapImpl {...props} /></Suspense>
}
