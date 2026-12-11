import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { GOVERNMENTS, JOBS } from "@polity/engine/catalog.ts";
import { COUNTRY_PRESETS } from "@polity/engine/calibration.ts";
import { PRESETS, makeConfig, previewBrief } from "@polity/engine/config.ts";
import { SCENARIOS, configForScenario } from "@polity/engine/scenarios.ts";
import type { EconomyModel, GeographyKind, GovernmentId, IncomeTaxModel, SimConfig } from "@polity/engine/types.ts";
import { createWorld } from "../api";
import { Slider } from "../components/Charts";
import { InstitutionsForm } from "../components/InstitutionsForm";

const emptyEvents = { pandemics: true, disasters: true, wars: true, booms: true, recessions: true, intensity: 0.55 };

export function SetupPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const focusAi = params.get("panel") === "ai";
  const [presetId, setPresetId] = useState("custom");
  const [config, setConfig] = useState<SimConfig>(() => makeConfig({ name: "New Society" }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const notes = useMemo(() => previewBrief(config), [config]);
  useEffect(() => {
    if (params.get("preset") !== "ai-technocracy") return;
    const preset = PRESETS.find((item) => item.id === "ai-technocracy");
    if (!preset) return;
    setPresetId(preset.id);
    setConfig(structuredClone(preset.config));
  }, [params]);

  function applyPreset(id: string) {
    const preset = PRESETS.find((item) => item.id === id);
    setPresetId(id);
    if (preset) setConfig(structuredClone(preset.config));
  }

  function patch(partial: Partial<SimConfig>) {
    setPresetId("custom");
    setConfig((current) => makeConfig({ ...current, ...partial }));
  }

  async function launch() {
    setBusy(true);
    setError("");
    try {
      const world = await createWorld(config);
      navigate(`/world/${world.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not launch.");
      setBusy(false);
    }
  }

  return (
    <main className="page">
      {focusAi ? <h1 className="lede">Set how far the machines go.</h1> : <h1 className="lede">Choose the rules. The people do the rest.</h1>}
      <p className="deck">
        A society of individual lives — {JOBS.length} jobs, sixteen personality types, and the government you can actually name. Press go and it keeps living.
      </p>
      <div className="setup" style={{ marginTop: 28 }}>
        <aside className="preset-col">
          <button className={presetId === "custom" ? "preset on" : "preset"} onClick={() => setPresetId("custom")} type="button">
            <strong>Blank slate</strong>
            <span>Start from the mixed republic and change whatever you like.</span>
          </button>
          {PRESETS.map((preset) => (
            <button key={preset.id} className={presetId === preset.id ? "preset on" : "preset"} type="button" onClick={() => applyPreset(preset.id)}>
              <strong>{preset.name}</strong>
              <span>{preset.pitch}</span>
            </button>
          ))}
        </aside>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {error && <div className="error">{error}</div>}
          <section className="panel">
            <h2>Run mode</h2>
            <p className="hint">Sandbox invents a society. Backtest replays a historical episode against the bundled tape. Forward starts from a real date and projects the five markets.</p>
            <div className="modes">
              {([
                ["sandbox", "Sandbox", "Your rules, a fictional place."],
                ["backtest", "Backtest", "2008, the 1970s, COVID, tax reform, hyperinflation."],
                ["forward", "Forward", "Start from a country and a date, then project."],
              ] as const).map(([mode, title, blurb]) => (
                <button key={mode} type="button" className={config.mode === mode ? "preset on" : "preset"} onClick={() => patch({ mode, scenarioId: mode === "backtest" ? config.scenarioId : null })}>
                  <strong>{title}</strong>
                  <span>{blurb}</span>
                </button>
              ))}
            </div>
            {config.mode === "forward" && (
              <div className="notes">
                {COUNTRY_PRESETS.map((preset) => (
                  <button key={preset.id} type="button" className={config.calibrationId === preset.id ? "preset on" : "preset"} onClick={() => { setPresetId(preset.id); setConfig(structuredClone(preset.config)); }}>
                    <strong>{preset.config.name}</strong>
                    <span>{preset.pitch}</span>
                  </button>
                ))}
                <label className="field">
                  <span>Start date</span>
                  <input value={config.startDate} onChange={(event) => patch({ startDate: event.target.value })} />
                </label>
              </div>
            )}
            {config.mode === "backtest" && (
              <div className="notes">
                {SCENARIOS.map((scenario) => (
                  <button key={scenario.id} type="button" className={config.scenarioId === scenario.id ? "preset on" : "preset"} onClick={() => { setPresetId(scenario.id); setConfig(configForScenario(scenario.id, config.seed)); }}>
                    <strong>{scenario.name}</strong>
                    <span>{scenario.summary}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
          <section className="panel" id="ai-settings" style={{ order: focusAi ? -1 : 0 }}>
            <h2>AI</h2>
            <p className="hint">Leave capability at zero and the society runs without it. Automation replaces routine jobs. Augmentation raises the pay and output of skilled ones. Oversight is the human veto, and it matters most under an AI technocracy.</p>
            <div className="grid-2">
              <Slider label="AI capability" min={0} max={1} step={0.01} value={config.ai.capability} format={(v) => v.toFixed(2)} onChange={(capability) => patch({ ai: { ...config.ai, capability } })} />
              <Slider label="Improvement per month" min={0} max={0.02} step={0.001} value={config.ai.improvement} format={(v) => v.toFixed(3)} onChange={(improvement) => patch({ ai: { ...config.ai, improvement } })} />
              <Slider label="Adoption" min={0} max={1} step={0.01} value={config.ai.adoption} format={(v) => v.toFixed(2)} onChange={(adoption) => patch({ ai: { ...config.ai, adoption } })} />
              <Slider label="Automation vs augmentation" min={0} max={1} step={0.01} value={config.ai.automation} format={(v) => (v < 0.35 ? "Augment" : v > 0.65 ? "Automate" : v.toFixed(2))} onChange={(automation) => patch({ ai: { ...config.ai, automation } })} />
              <Slider label="Regulation" min={0} max={1} step={0.01} value={config.ai.regulation} format={(v) => v.toFixed(2)} onChange={(regulation) => patch({ ai: { ...config.ai, regulation } })} />
              <Slider label="Safety oversight" min={0} max={1} step={0.01} value={config.ai.safety} format={(v) => v.toFixed(2)} onChange={(safety) => patch({ ai: { ...config.ai, safety } })} />
              <Slider label="Corporate compute" min={0} max={1} step={0.01} value={config.ai.corporateOwnership} format={(v) => v.toFixed(2)} onChange={(corporateOwnership) => patch({ ai: { ...config.ai, corporateOwnership } })} />
              <Slider label="State compute" min={0} max={1} step={0.01} value={config.ai.stateOwnership} format={(v) => v.toFixed(2)} onChange={(stateOwnership) => patch({ ai: { ...config.ai, stateOwnership } })} />
              <Slider label="AI dividend" min={0} max={1} step={0.01} value={config.ai.dividend} format={(v) => v.toFixed(2)} onChange={(dividend) => patch({ ai: { ...config.ai, dividend } })} />
              <Slider label="AI tax" min={0} max={0.4} step={0.01} value={config.ai.aiTax} format={(v) => `${Math.round(v * 100)}%`} onChange={(aiTax) => patch({ ai: { ...config.ai, aiTax } })} />
              <Slider label="Human oversight" min={0} max={1} step={0.01} value={config.ai.oversight} format={(v) => v.toFixed(2)} onChange={(oversight) => patch({ ai: { ...config.ai, oversight } })} />
            </div>
          </section>
          <section className="panel">
            <h2>The founding</h2>
            <p className="hint">Name it, size it, and decide how long the book stays open.</p>
            <div className="grid-2">
              <label className="field">
                <span>Name</span>
                <input value={config.name} onChange={(event) => patch({ name: event.target.value })} />
              </label>
              <label className="field">
                <span>Seed</span>
                <input className="num" type="number" value={config.seed} onChange={(event) => patch({ seed: Number(event.target.value) })} />
              </label>
            </div>
            <div className="grid-2">
              <Slider label="Population" min={80} max={4000} step={20} value={config.population} format={(v) => v.toLocaleString("en-US")} onChange={(population) => patch({ population })} />
              <Slider label="Years" min={1} max={120} step={1} value={config.years} format={(v) => String(v)} onChange={(years) => patch({ years })} />
            </div>
            <label className="check">
              <input type="checkbox" checked={config.openEnded} onChange={(event) => patch({ openEnded: event.target.checked })} />
              Keep it alive after the horizon. A 24/7 society you can leave running.
            </label>
            <div className="grid-2">
              <Slider label="Starting inequality" min={0.2} max={0.7} step={0.01} value={config.inequality} format={(v) => `Gini ${v.toFixed(2)}`} onChange={(inequality) => patch({ inequality })} />
              <Slider label="Technology" min={0.08} max={0.92} step={0.01} value={config.technology} format={(v) => v.toFixed(2)} onChange={(technology) => patch({ technology })} />
            </div>
          </section>

          <section className="panel">
            <h2>Government</h2>
            <p className="hint">Institutions cap what the sliders can do. A dictatorship will not honor a free press.</p>
            <div className="gov-grid">
              {GOVERNMENTS.map((gov) => (
                <button key={gov.id} type="button" className={config.government === gov.id ? "gov-card on" : "gov-card"} onClick={() => patch({ government: gov.id as GovernmentId })}>
                  <b>{gov.name}</b>
                  <small>{gov.legitimacy}</small>
                </button>
              ))}
            </div>
            <p className="hint" style={{ marginTop: 12 }}>{GOVERNMENTS.find((gov) => gov.id === config.government)?.blurb}</p>
          </section>

          <section className="panel">
            <h2>Economy and tax</h2>
            <div className="segment" style={{ marginBottom: 12 }}>
              {(["free", "mixed", "planned"] as EconomyModel[]).map((model) => (
                <button key={model} type="button" className={config.economy === model ? "on" : ""} onClick={() => patch({ economy: model })}>
                  {model}
                </button>
              ))}
            </div>
            <div className="segment" style={{ marginBottom: 12 }}>
              {(["progressive", "flat", "regressive"] as IncomeTaxModel[]).map((model) => (
                <button key={model} type="button" className={config.taxation.incomeModel === model ? "on" : ""} onClick={() => patch({ taxation: { ...config.taxation, incomeModel: model } })}>
                  {model} income tax
                </button>
              ))}
            </div>
            <div className="grid-2">
              <Slider label="Income tax rate" min={0} max={0.65} step={0.01} value={config.taxation.incomeRate} format={(v) => `${Math.round(v * 100)}%`} onChange={(incomeRate) => patch({ taxation: { ...config.taxation, incomeRate } })} />
              <Slider label="Universal basic income" min={0} max={0.35} step={0.01} value={config.taxation.ubiShare} format={(v) => `${Math.round(v * 100)}% of wage`} onChange={(ubiShare) => patch({ taxation: { ...config.taxation, ubiShare } })} />
              <Slider label="Wealth tax, annual" min={0} max={0.06} step={0.001} value={config.taxation.wealthRate} format={(v) => `${(v * 100).toFixed(1)}%`} onChange={(wealthRate) => patch({ taxation: { ...config.taxation, wealthRate } })} />
              <Slider label="Consumption / VAT" min={0} max={0.35} step={0.01} value={config.taxation.consumptionRate} format={(v) => `${Math.round(v * 100)}%`} onChange={(consumptionRate) => patch({ taxation: { ...config.taxation, consumptionRate } })} />
              <Slider label="Land-value tax" min={0} max={0.06} step={0.001} value={config.taxation.landRate} format={(v) => `${(v * 100).toFixed(1)}%`} onChange={(landRate) => patch({ taxation: { ...config.taxation, landRate } })} />
              <Slider label="Corporate tax" min={0} max={0.5} step={0.01} value={config.taxation.corporateRate} format={(v) => `${Math.round(v * 100)}%`} onChange={(corporateRate) => patch({ taxation: { ...config.taxation, corporateRate } })} />
            </div>
          </section>

          <section className="panel">
            <h2>Laws and policy</h2>
            <div className="grid-2">
              <Slider label="Minimum wage" min={0} max={1} step={0.01} value={config.policies.minimumWage} format={(v) => (v === 0 ? "None" : `${Math.round(v * 100)}% of anchor`)} onChange={(minimumWage) => patch({ policies: { ...config.policies, minimumWage } })} />
              <Slider label="Welfare" min={0} max={1} step={0.01} value={config.policies.welfare} format={(v) => `${Math.round(v * 100)}`} onChange={(welfare) => patch({ policies: { ...config.policies, welfare } })} />
              <Slider label="Policing" min={0} max={1} step={0.01} value={config.policies.policing} format={(v) => `${Math.round(v * 100)}`} onChange={(policing) => patch({ policies: { ...config.policies, policing } })} />
              <Slider label="Freedom of speech" min={0} max={1} step={0.01} value={config.policies.speechFreedom} format={(v) => `${Math.round(v * 100)}`} onChange={(speechFreedom) => patch({ policies: { ...config.policies, speechFreedom } })} />
              <Slider label="Property rights" min={0} max={1} step={0.01} value={config.policies.propertyRights} format={(v) => `${Math.round(v * 100)}`} onChange={(propertyRights) => patch({ policies: { ...config.policies, propertyRights } })} />
              <Slider label="Immigration" min={0} max={1} step={0.01} value={config.policies.immigration} format={(v) => `${Math.round(v * 100)}`} onChange={(immigration) => patch({ policies: { ...config.policies, immigration } })} />
              <Slider label="Healthcare" min={0} max={1} step={0.01} value={config.policies.healthcare} format={(v) => `${Math.round(v * 100)}`} onChange={(healthcare) => patch({ policies: { ...config.policies, healthcare } })} />
              <Slider label="Education" min={0} max={1} step={0.01} value={config.policies.education} format={(v) => `${Math.round(v * 100)}`} onChange={(education) => patch({ policies: { ...config.policies, education } })} />
              <Slider label="Corruption" min={0} max={1} step={0.01} value={config.policies.corruption} format={(v) => `${Math.round(v * 100)}`} onChange={(corruption) => patch({ policies: { ...config.policies, corruption } })} />
            </div>
            <label className="check">
              <input type="checkbox" checked={config.allowRegimeChange} onChange={(event) => patch({ allowRegimeChange: event.target.checked })} />
              Institutions can fall. Unrest may replace the government.
            </label>
            <label className="check">
              <input type="checkbox" checked={config.allowPolicyDrift} onChange={(event) => patch({ allowPolicyDrift: event.target.checked })} />
              Elections may nudge tax and welfare a little around your baseline.
            </label>
          </section>

          <section className="panel">
            <h2>Land and shocks</h2>
            <div className="segment" style={{ marginBottom: 12 }}>
              {(["coastal", "island", "continental", "landlocked"] as GeographyKind[]).map((geography) => (
                <button key={geography} type="button" className={config.resources.geography === geography ? "on" : ""} onClick={() => patch({ resources: { ...config.resources, geography } })}>
                  {geography}
                </button>
              ))}
            </div>
            <div className="grid-2">
              <Slider label="Arable land" min={0} max={1} step={0.01} value={config.resources.arable} format={(v) => v.toFixed(2)} onChange={(arable) => patch({ resources: { ...config.resources, arable } })} />
              <Slider label="Minerals" min={0} max={1} step={0.01} value={config.resources.minerals} format={(v) => v.toFixed(2)} onChange={(minerals) => patch({ resources: { ...config.resources, minerals } })} />
              <Slider label="Energy" min={0} max={1} step={0.01} value={config.resources.energy} format={(v) => v.toFixed(2)} onChange={(energy) => patch({ resources: { ...config.resources, energy } })} />
              <Slider label="Water" min={0} max={1} step={0.01} value={config.resources.water} format={(v) => v.toFixed(2)} onChange={(water) => patch({ resources: { ...config.resources, water } })} />
              <Slider label="Climate stability" min={0} max={1} step={0.01} value={config.resources.climate} format={(v) => v.toFixed(2)} onChange={(climate) => patch({ resources: { ...config.resources, climate } })} />
              <Slider label="Urbanization" min={0} max={1} step={0.01} value={config.resources.urbanization} format={(v) => v.toFixed(2)} onChange={(urbanization) => patch({ resources: { ...config.resources, urbanization } })} />
              <Slider label="Shock intensity" min={0} max={1} step={0.01} value={config.events.intensity} format={(v) => v.toFixed(2)} onChange={(intensity) => patch({ events: { ...config.events, intensity } })} />
            </div>
            <div className="grid-3">
              {(["pandemics", "disasters", "wars", "booms", "recessions"] as const).map((key) => (
                <label key={key} className="check">
                  <input
                    type="checkbox"
                    checked={config.events[key]}
                    onChange={(event) => patch({ events: { ...emptyEvents, ...config.events, [key]: event.target.checked } })}
                  />
                  {key}
                </label>
              ))}
            </div>
          </section>

          <InstitutionsForm value={config.institutions} onChange={(institutions) => patch({ institutions })} />

          <section className="panel">
            <h2>What these rules will actually do</h2>
            <div className="notes">
              {notes.map((note) => (
                <p key={note.text} className={note.tone === "warn" ? "note warn" : "note"}>{note.text}</p>
              ))}
            </div>
          </section>

          <div className="go-bar">
            <p>
              {config.population.toLocaleString("en-US")} people · {config.openEnded ? "open-ended" : `${config.years} years`} · seed {config.seed}
            </p>
            <button className="go" type="button" disabled={busy} onClick={() => void launch()}>
              {busy ? "Founding…" : "Open the society"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
