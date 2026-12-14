import { Button } from '../components/ui.jsx'

export default function NotFound() {
  return (
    <div className="py-10">
      <h1 className="text-3xl font-extrabold">This page doesn't exist</h1>
      <p className="mt-2 text-muted">The link may be old, or the listing was removed.</p>
      <Button className="mt-6" to="/browse">See food available now</Button>
    </div>
  )
}
