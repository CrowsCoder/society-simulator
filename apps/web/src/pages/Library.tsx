import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { deleteWorld, listWorlds, type WorldSummary } from "../api";
import { num, pct } from "../format";

export function LibraryPage() {
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);

  function refresh() {
    listWorlds().then((result) => setWorlds(result.worlds)).catch((err: Error) => setError(err.message));
  }

  useEffect(() => { refresh(); }, []);

  function toggle(id: string) {
    setPicked((current) => current.includes(id) ? current.filter((item) => item !== id) : current.concat(id).slice(0, 4));
  }

  return (
    <main className="page">
      <h1 className="lede">The shelf</h1>
      <p className="deck">Every society you launch is saved here and keeps running until you pause it or it reaches its horizon.</p>
      {error && <div className="error">{error}</div>}
      <div className="speeds" style={{ margin: "16px 0" }}>
        <Link className="go" to={picked.length >= 2 ? `/compare?ids=${picked.join(",")}` : "/compare"}>Compare selected</Link>
      </div>
      <div className="cards">
        {worlds.map((world) => (
          <article key={world.id} className="world-card">
            <span className={`pill ${world.status}`}>{world.status}</span>
            <h2 style={{ fontFamily: "var(--serif)", fontSize: 28 }}>{world.name}</h2>
            <p className="hint">{world.governmentName} · {world.clock.label} · seed {world.seed}</p>
            <p className="num">{num(world.population)} people · Gini {world.gini.toFixed(2)} · {pct(world.unemployment)} unemployed</p>
            <div className="speeds">
              <Link className="ghost" to={`/world/${world.id}`}>Open</Link>
              <Link className="ghost" to={`/world/${world.id}/report`}>Briefing</Link>
              <button className="ghost" type="button" onClick={() => toggle(world.id)}>{picked.includes(world.id) ? "Selected" : "Select"}</button>
              <button className="ghost" type="button" onClick={() => void deleteWorld(world.id).then(refresh)}>Delete</button>
            </div>
          </article>
        ))}
        {!worlds.length && <p className="deck">Nothing on the shelf yet. Launch a society from the first page.</p>}
      </div>
    </main>
  );
}
