import type { HealthSystem, InstitutionsConfig } from "@polity/engine/institutions.ts";
import { Slider } from "./Charts";

const SYSTEMS: { id: HealthSystem; label: string }[] = [
  { id: "single_payer", label: "Single payer" },
  { id: "employer", label: "Employer + public" },
  { id: "bismarck", label: "Bismarck" },
  { id: "out_of_pocket", label: "Out of pocket" },
];

export function InstitutionsForm({ value, onChange }: { value: InstitutionsConfig; onChange: (next: InstitutionsConfig) => void }) {
  const set = (next: InstitutionsConfig) => onChange(next);
  return (
    <section className="panel" id="institutions">
      <h2>Healthcare, insurance, and the rest of the real economy</h2>
      <p className="fine">Neutral numbers leave a blank sandbox on the old path. Country presets fill in a 2026 United States, a 2007 housing boom, Germany, Japan, and Brazil.</p>

      <h3>Healthcare</h3>
      <div className="segment" style={{ marginBottom: 12 }}>
        {SYSTEMS.map((item) => (
          <button key={item.id} type="button" className={value.healthcare.system === item.id ? "on" : ""} onClick={() => set({ ...value, healthcare: { ...value.healthcare, system: item.id } })}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="grid-2">
        <Slider label="Coverage" min={0} max={1} step={0.01} value={value.healthcare.coverage} format={pct} onChange={(coverage) => set({ ...value, healthcare: { ...value.healthcare, coverage } })} />
        <Slider label="Hospital capacity" min={0.2} max={1.8} step={0.01} value={value.healthcare.capacity} format={num} onChange={(capacity) => set({ ...value, healthcare: { ...value.healthcare, capacity } })} />
        <Slider label="Health workforce" min={0.2} max={1.8} step={0.01} value={value.healthcare.workforce} format={num} onChange={(workforce) => set({ ...value, healthcare: { ...value.healthcare, workforce } })} />
        <Slider label="Drug prices" min={0.4} max={2.2} step={0.01} value={value.healthcare.drugPrices} format={num} onChange={(drugPrices) => set({ ...value, healthcare: { ...value.healthcare, drugPrices } })} />
        <Slider label="Chronic illness" min={0} max={0.45} step={0.01} value={value.healthcare.chronic} format={pct} onChange={(chronic) => set({ ...value, healthcare: { ...value.healthcare, chronic } })} />
        <Slider label="Mental illness" min={0} max={0.35} step={0.01} value={value.healthcare.mental} format={pct} onChange={(mental) => set({ ...value, healthcare: { ...value.healthcare, mental } })} />
        <Slider label="Addiction" min={0} max={0.25} step={0.01} value={value.healthcare.addiction} format={pct} onChange={(addiction) => set({ ...value, healthcare: { ...value.healthcare, addiction } })} />
      </div>

      <h3>Insurance</h3>
      <div className="grid-2">
        <Slider label="Health take-up" min={0} max={1} step={0.01} value={value.insurance.healthTakeup} format={pct} onChange={(healthTakeup) => set({ ...value, insurance: { ...value.insurance, healthTakeup } })} />
        <Slider label="Life take-up" min={0} max={1} step={0.01} value={value.insurance.lifeTakeup} format={pct} onChange={(lifeTakeup) => set({ ...value, insurance: { ...value.insurance, lifeTakeup } })} />
        <Slider label="Property take-up" min={0} max={1} step={0.01} value={value.insurance.propertyTakeup} format={pct} onChange={(propertyTakeup) => set({ ...value, insurance: { ...value.insurance, propertyTakeup } })} />
        <Slider label="Unemployment take-up" min={0} max={1} step={0.01} value={value.insurance.unemploymentTakeup} format={pct} onChange={(unemploymentTakeup) => set({ ...value, insurance: { ...value.insurance, unemploymentTakeup } })} />
        <Slider label="Opening reserves" min={0.2} max={1.8} step={0.01} value={value.insurance.reserves} format={num} onChange={(reserves) => set({ ...value, insurance: { ...value.insurance, reserves } })} />
      </div>

      <h3>Retirement</h3>
      <div className="grid-2">
        <Slider label="Payroll tax" min={0} max={0.2} step={0.001} value={value.retirement.payrollTax} format={pct} onChange={(payrollTax) => set({ ...value, retirement: { ...value.retirement, payrollTax } })} />
        <Slider label="Benefit replacement" min={0} max={0.8} step={0.01} value={value.retirement.replacement} format={pct} onChange={(replacement) => set({ ...value, retirement: { ...value.retirement, replacement } })} />
        <Slider label="Retirement age" min={55} max={72} step={1} value={value.retirement.retirementAge} format={(v) => `${Math.round(v)}`} onChange={(retirementAge) => set({ ...value, retirement: { ...value.retirement, retirementAge } })} />
        <Slider label="Private saving" min={0} max={0.2} step={0.01} value={value.retirement.privateSave} format={pct} onChange={(privateSave) => set({ ...value, retirement: { ...value.retirement, privateSave } })} />
        <Slider label="Trust fund, years" min={0} max={8} step={0.1} value={value.retirement.trustFundYears} format={num} onChange={(trustFundYears) => set({ ...value, retirement: { ...value.retirement, trustFundYears } })} />
      </div>

      <h3>Housing</h3>
      <div className="grid-2">
        <Slider label="Ownership" min={0} max={1} step={0.01} value={value.housing.ownership} format={pct} onChange={(ownership) => set({ ...value, housing: { ...value.housing, ownership } })} />
        <Slider label="Loan to value" min={0.4} max={1.05} step={0.01} value={value.housing.ltv} format={pct} onChange={(ltv) => set({ ...value, housing: { ...value.housing, ltv } })} />
        <Slider label="Lending standards" min={0} max={1} step={0.01} value={value.housing.standards} format={num} onChange={(standards) => set({ ...value, housing: { ...value.housing, standards } })} />
        <Slider label="Bubble" min={0} max={1} step={0.01} value={value.housing.bubble} format={num} onChange={(bubble) => set({ ...value, housing: { ...value.housing, bubble } })} />
        <Slider label="Construction" min={0.4} max={1.6} step={0.01} value={value.housing.construction} format={num} onChange={(construction) => set({ ...value, housing: { ...value.housing, construction } })} />
      </div>

      <h3>Energy</h3>
      <div className="grid-2">
        <Slider label="Oil supply shock" min={0} max={1} step={0.01} value={value.energy.supplyShock} format={num} onChange={(supplyShock) => set({ ...value, energy: { ...value.energy, supplyShock } })} />
        <Slider label="Food shock" min={0} max={1} step={0.01} value={value.energy.foodShock} format={num} onChange={(foodShock) => set({ ...value, energy: { ...value.energy, foodShock } })} />
        <Slider label="Oil pass-through" min={0} max={0.6} step={0.01} value={value.energy.oilCpiWeight} format={num} onChange={(oilCpiWeight) => set({ ...value, energy: { ...value.energy, oilCpiWeight } })} />
        <Slider label="Food pass-through" min={0} max={0.4} step={0.01} value={value.energy.foodCpiWeight} format={num} onChange={(foodCpiWeight) => set({ ...value, energy: { ...value.energy, foodCpiWeight } })} />
      </div>

      <h3>Bonds and the dollar</h3>
      <div className="grid-2">
        <Slider label="Term premium" min={0} max={0.04} step={0.001} value={value.bonds.termPremium} format={pct} onChange={(termPremium) => set({ ...value, bonds: { ...value.bonds, termPremium } })} />
        <Slider label="Inflation beta" min={0} max={1} step={0.01} value={value.bonds.inflationBeta} format={num} onChange={(inflationBeta) => set({ ...value, bonds: { ...value.bonds, inflationBeta } })} />
        <Slider label="Fiscal beta" min={0} max={0.06} step={0.001} value={value.bonds.fiscalBeta} format={num} onChange={(fiscalBeta) => set({ ...value, bonds: { ...value.bonds, fiscalBeta } })} />
        <Slider label="Dollar beta" min={0} max={1.5} step={0.01} value={value.bonds.dollarBeta} format={num} onChange={(dollarBeta) => set({ ...value, bonds: { ...value.bonds, dollarBeta } })} />
        <Slider label="Import share" min={0} max={0.4} step={0.01} value={value.bonds.importShare} format={pct} onChange={(importShare) => set({ ...value, bonds: { ...value.bonds, importShare } })} />
      </div>

      <h3>Information and trust</h3>
      <div className="grid-2">
        <Slider label="Media concentration" min={0} max={1} step={0.01} value={value.media.concentration} format={num} onChange={(concentration) => set({ ...value, media: { ...value.media, concentration } })} />
        <Slider label="Misinformation" min={0} max={1} step={0.01} value={value.media.misinfo} format={num} onChange={(misinfo) => set({ ...value, media: { ...value.media, misinfo } })} />
        <Slider label="Institutional trust" min={0} max={1} step={0.01} value={value.media.trust} format={num} onChange={(trust) => set({ ...value, media: { ...value.media, trust } })} />
      </div>

      <h3>Climate</h3>
      <div className="grid-2">
        <Slider label="Warming, °C" min={0} max={3} step={0.1} value={value.climate.warming} format={num} onChange={(warming) => set({ ...value, climate: { ...value.climate, warming } })} />
        <Slider label="Extra disasters / year" min={0} max={1} step={0.01} value={value.climate.disasterFrequency} format={num} onChange={(disasterFrequency) => set({ ...value, climate: { ...value.climate, disasterFrequency } })} />
      </div>
    </section>
  );
}

function pct(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

function num(value: number): string {
  return value.toFixed(2);
}
