import { NavLink, Route, Routes } from "react-router-dom";
import { ComparePage } from "./pages/Compare";
import { DashboardPage } from "./pages/Dashboard";
import { ForecastPage } from "./pages/Forecast";
import { MarketsPage } from "./pages/Markets";
import { LibraryPage } from "./pages/Library";
import { PeoplePage } from "./pages/People";
import { ReportPage } from "./pages/Report";
import { SetupPage } from "./pages/Setup";

export function App() {
  return (
    <div className="shell">
      <header className="nav">
        <NavLink to="/" className="brand">
          <svg className="seal" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="6" fill="none" stroke="#00d4ff" strokeWidth="1.6" />
            <path d="M16 2v6M16 24v6M2 16h6M24 16h6" stroke="#00d4ff" strokeWidth="1.4" />
          </svg>
          <span>
            <span className="brand-name">POLITY</span>
            <span className="brand-sub">Command center</span>
          </span>
        </NavLink>
        <nav className="nav-links">
          <NavLink to="/" end>Launch</NavLink>
          <NavLink to="/library">Library</NavLink>
          <NavLink to="/compare">Compare</NavLink>
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<SetupPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/world/:id" element={<DashboardPage />} />
        <Route path="/world/:id/people" element={<PeoplePage />} />
        <Route path="/world/:id/people/:citizenId" element={<PeoplePage />} />
        <Route path="/world/:id/markets" element={<MarketsPage />} />
        <Route path="/world/:id/forecast" element={<ForecastPage />} />
        <Route path="/world/:id/report" element={<ReportPage />} />
      </Routes>
    </div>
  );
}
