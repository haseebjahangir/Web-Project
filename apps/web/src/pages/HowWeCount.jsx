// The formulas behind every impact number, rendered from the shared constants.
import { CO2E_PER_KG, KG_PER_MEAL, KG_PER_UNIT } from '@foodloop/shared/impact'
import { PageHeader, Panel } from '../components/ui.jsx'

export default function HowWeCount() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <PageHeader kicker="Impact · Method" title="How we count" subtitle="Every impact number on FoodLoop comes from food that was actually collected, using these factors." />
      <Panel className="mt-6 space-y-5 p-6">
        <section>
          <h2 className="text-lg font-bold">What counts</h2>
          <p className="mt-1 text-muted">Only reservations where both sides confirmed the handover. Food that was listed, reserved or expired is not counted.</p>
        </section>
        <section>
          <h2 className="text-lg font-bold">Food kept out of the bin (kg)</h2>
          <p className="mt-1 text-muted">Quantity collected × a typical weight for the unit it was listed in:</p>
          <table className="mt-2 w-full max-w-sm text-sm">
            <tbody>
              {Object.entries(KG_PER_UNIT).map(([unit, kg]) => (
                <tr key={unit} className="border-b border-line"><td className="py-1">1 {unit === 'kg' ? 'kg' : unit.replace(/s$/, '')}</td><td className="py-1 text-right tabular">{kg} kg</td></tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-sm text-muted">Any other unit counts like a portion.</p>
        </section>
        <section>
          <h2 className="text-lg font-bold">Meals saved</h2>
          <p className="mt-1 text-muted">kg of food ÷ {KG_PER_MEAL} kg per meal, rounded down.</p>
        </section>
        <section>
          <h2 className="text-lg font-bold">CO₂e avoided (kg)</h2>
          <p className="mt-1 text-muted">
            kg of food × {CO2E_PER_KG}. The factor comes from the UN Food and Agriculture Organization's <em>Food Wastage Footprint</em> (2013):
            about 3.3 billion tonnes of CO₂e for 1.3 billion tonnes of food wasted, roughly 2.5 kg CO₂e per kg.
          </p>
        </section>
        <section>
          <h2 className="text-lg font-bold">Saved by families (Rs)</h2>
          <p className="mt-1 text-muted">For collected rescue deals: (normal price − rescue price) × quantity.</p>
        </section>
        <section>
          <h2 className="text-lg font-bold">"Tonight"</h2>
          <p className="mt-1 text-muted">From 4 pm Islamabad time today (before 4 pm, from 4 pm yesterday), by the server clock.</p>
        </section>
      </Panel>
    </div>
  )
}
