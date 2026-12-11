import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ENNEAGRAM_NAMES, JOBS, MBTI_TYPES } from "@polity/engine/catalog.ts";
import { classLabel } from "@polity/engine/people.ts";
import { getCitizen, getCitizens } from "../api";
import { REGION, marks, num } from "../format";

export function PeoplePage() {
  const { id = "", citizenId } = useParams();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [job, setJob] = useState("");
  const [mbti, setMbti] = useState("");
  const [enneagram, setEnneagram] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [rows, setRows] = useState<Awaited<ReturnType<typeof getCitizens>>["citizens"]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ q, job, mbti, enneagram, page: String(page), sort: "wealth" });
    getCitizens(id, params)
      .then((result) => {
        setRows(result.citizens);
        setTotal(result.total);
      })
      .catch((err: Error) => setError(err.message));
  }, [id, q, job, mbti, enneagram, page]);

  return (
    <main className="page">
      <h1 className="lede" style={{ fontSize: 42 }}>Census</h1>
      <p className="deck">Every living person is an agent. Filter by trade or temperament, then open a life.</p>
      {error && <div className="error">{error}</div>}
      <div className="filters">
        <input placeholder="Search a name" value={q} onChange={(event) => { setPage(1); setQ(event.target.value); }} />
        <select value={job} onChange={(event) => { setPage(1); setJob(event.target.value); }}>
          <option value="">All jobs</option>
          {JOBS.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          <option value="unemployed">Unemployed</option>
          <option value="retired">Retired</option>
          <option value="student">Student</option>
          <option value="child">Child</option>
        </select>
        <select value={mbti} onChange={(event) => { setPage(1); setMbti(event.target.value); }}>
          <option value="">All 16 types</option>
          {MBTI_TYPES.map((type) => <option key={type}>{type}</option>)}
        </select>
        <select value={enneagram} onChange={(event) => { setPage(1); setEnneagram(event.target.value); }}>
          <option value="">All enneagrams</option>
          {Object.entries(ENNEAGRAM_NAMES).map(([key, name]) => <option key={key} value={key}>{key} {name}</option>)}
        </select>
      </div>
      <div className={citizenId ? "dossier" : ""}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Name</th><th>Age</th><th>Work</th><th>Type</th><th>Wealth</th><th>Happiness</th></tr>
            </thead>
            <tbody>
              {rows.map((person) => (
                <tr key={person.id} className="click" onClick={() => navigate(`/world/${id}/people/${person.id}`)}>
                  <td>{person.name}</td>
                  <td className="num">{person.age}</td>
                  <td>{person.title}</td>
                  <td>{person.mbti} · {person.enneagram}</td>
                  <td className="num">{marks(person.wealth)}</td>
                  <td className="num">{num(person.happiness)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {citizenId && <CitizenCard worldId={id} citizenId={Number(citizenId)} />}
      </div>
      <div className="pager">
        <button className="ghost" type="button" onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
        <span>{total.toLocaleString("en-US")} people · page {page}</span>
        <button className="ghost" type="button" onClick={() => setPage((current) => current + 1)}>Next</button>
        <Link to={`/world/${id}`}>Back to the living view</Link>
      </div>
    </main>
  );
}

function CitizenCard({ worldId, citizenId }: { worldId: string; citizenId: number }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof getCitizen>> | null>(null);
  useEffect(() => {
    getCitizen(worldId, citizenId).then(setData).catch(() => setData(null));
  }, [worldId, citizenId]);
  if (!data) return <aside className="panel"><p>Opening the file…</p></aside>;
  const agent = data.agent;
  const traits = [
    ["Openness", agent.o],
    ["Conscientiousness", agent.c],
    ["Extraversion", agent.e],
    ["Agreeableness", agent.a],
    ["Neuroticism", agent.n],
  ];
  const needs = [
    ["Body", agent.phys],
    ["Safety", agent.safety],
    ["Belonging", agent.belonging],
    ["Esteem", agent.esteem],
    ["Purpose", agent.actualization],
  ];
  return (
    <aside className="panel">
      <h2>{agent.name}</h2>
      <p className="hint">{data.title} · age {Math.floor(agent.ageMonths / 12)} · {REGION[agent.region]} · {agent.mbti}, enneagram {agent.enneagram} {ENNEAGRAM_NAMES[agent.enneagram]}</p>
      {data.lines.map((line) => <p key={line} className="hint">{line}</p>)}
      <p className="hint">Wealth {marks(agent.wealth)} · income {marks(agent.income)} · class now {classLabel(agent.classNow)}, started {classLabel(agent.originClass)}</p>
      <p className="hint">Criminality {(agent.criminality * 100).toFixed(0)} · offenses {agent.crimesCommitted} · jailed {agent.timesJailed}{agent.prisonMonths > 0 ? ` · ${agent.prisonMonths} months left` : ""}</p>
      {traits.map(([label, value]) => (
        <div className="trait" key={label}><span>{label}</span><div className="bar"><i style={{ width: `${value}%` }} /></div><b className="num">{Math.round(Number(value))}</b></div>
      ))}
      {needs.map(([label, value]) => (
        <div className="trait" key={label}><span>{label}</span><div className="bar"><i style={{ width: `${value}%`, background: "#7fb9a4" }} /></div><b className="num">{Math.round(Number(value))}</b></div>
      ))}
      <p className="hint">
        {data.spouse ? <>Spouse: <Link to={`/world/${worldId}/people/${data.spouse.id}`}>{data.spouse.name}</Link>. </> : "Unmarried. "}
        {data.children.length ? <>Children: {data.children.map((child) => <Link key={child.id} to={`/world/${worldId}/people/${child.id}`}>{child.name} </Link>)}</> : "No children on record."}
      </p>
    </aside>
  );
}
