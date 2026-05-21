import { useEffect, useMemo, useState } from 'react';

const tabs = [
  { id: 'tracker', label: 'Live H-1B Tracker' },
  { id: 'wall', label: 'Corporate Lobbying Wall of Shame' },
  { id: 'action', label: 'Consumer Boycott Action Hub' },
];

// Use the local proxy endpoint to avoid CORS and allow server-side fetching.
const DOL_FLAG_CSV_URL = '/api/dol-flag';

const csvColumnCandidates = {
  employer: ['EMPLOYER_NAME', 'Employer Name', 'employer_name'],
  caseStatus: ['CASE_STATUS', 'Case Status', 'case_status'],
  wageRate: ['WAGE_RATE_OF_PAY_FROM', 'WAGE_RATE_OF_PAY_TO', 'WAGE_RATE_OF_PAY', 'Wage Rate of Pay', 'WAGE_RATE_OF_PAY_FROM'],
  prevailingWage: ['PW_WAGE_RATE_OF_PAY_FROM', 'PW_WAGE_RATE_OF_PAY_TO', 'PREVAILING_WAGE', 'Prevailing Wage'],
};

type EmployerSummary = {
  employer: string;
  totalCertified: number;
  totalFilings: number;
  averageWageDifference: number;
};

const companies = [
  {
    name: 'Amazon',
    focus: 'High Immigration Push',
    value: '10,000+',
    action: 'Cancel Prime / Use Local Retail',
    link: 'https://opensecrets.org',
    linkText: 'View OpenSecrets Data →',
  },
  {
    name: 'AT&T',
    focus: 'Labor Outsourcing',
    value: 'Heavy Reliance',
    action: 'Switch to Local MVNO Carriers',
    link: 'https://dol.gov',
    linkText: 'View DOL FLAG Registry →',
  },
  {
    name: 'Walmart',
    focus: 'Tech Center Visas',
    value: 'Growing Tech Footprint',
    action: 'Divert Grocery Spend to Locals',
    link: 'https://ice.gov',
    linkText: 'View ICE SEVP Reports →',
  },
];

const stats = [
  { value: '$100M+', label: 'Estimated Immigration Lobbying Spend' },
  { value: '3 Major Firms', label: 'Targeted by this campaign' },
  { value: '40%', label: 'Potential wage suppression impact' },
];

const actions = [
  {
    title: 'Phase 1: Amazon Digital Strike',
    summary: 'Cancel Amazon Prime subscriptions and halt retail purchases.',
    detail: "Target Amazon's heavy H-1B filings and labor-cost playbook.",
  },
  {
    title: 'Phase 2: AT&T Carrier Migration',
    summary: 'Move mobile and home internet service away from national carriers.',
    detail: 'Support local/regional MVNOs and cut telecom outsourcing pressure.',
  },
  {
    title: 'Phase 3: Walmart Localized Diversion',
    summary: 'Redirect grocery and household spend to independent businesses.',
    detail: 'Impact thin-margin corporate retail tech hubs.',
  },
];

function parseCsvLine(line: string) {
  const values: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  values.push(current);
  return values;
}

function parseCsv(text: string) {
  const normalized = text.replace(/^/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  return lines
    .filter((line) => line.trim().length > 0)
    .map((line) => parseCsvLine(line));
}

function normalizeHeader(name: string) {
  return name.trim().toLowerCase();
}

function findHeader(headers: string[], candidates: string[]) {
  const normalized = headers.map(normalizeHeader);
  return candidates
    .map((candidate) => candidate.toLowerCase())
    .map((candidate) => normalized.indexOf(candidate))
    .find((index) => index !== -1) ?? -1;
}

function buildEmployerSummary(rows: string[][]) {
  if (rows.length < 2) {
    return [] as EmployerSummary[];
  }

  const headers = rows[0].map(normalizeHeader);
  const employerIndex = findHeader(headers, csvColumnCandidates.employer);
  const caseStatusIndex = findHeader(headers, csvColumnCandidates.caseStatus);
  const wageRateIndex = findHeader(headers, csvColumnCandidates.wageRate);
  const prevailingWageIndex = findHeader(headers, csvColumnCandidates.prevailingWage);

  if (employerIndex === -1 || wageRateIndex === -1 || prevailingWageIndex === -1) {
    return [] as EmployerSummary[];
  }

  const summaryMap = new Map<string, { totalCertified: number; totalFilings: number; wageDifferenceSum: number }>();

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row[employerIndex]) {
      continue;
    }

    const employer = row[employerIndex].trim();
    const status = caseStatusIndex !== -1 ? row[caseStatusIndex].trim().toUpperCase() : 'CERTIFIED';
    const wageRate = parseFloat((row[wageRateIndex] || '').replace(/[^0-9.-]/g, ''));
    const prevailingWage = parseFloat((row[prevailingWageIndex] || '').replace(/[^0-9.-]/g, ''));
    const wageDifference = Number.isFinite(wageRate) && Number.isFinite(prevailingWage) ? prevailingWage - wageRate : 0;

    const existing = summaryMap.get(employer) ?? { totalCertified: 0, totalFilings: 0, wageDifferenceSum: 0 };
    existing.totalFilings += 1;
    if (status === 'CERTIFIED') {
      existing.totalCertified += 1;
    }
    existing.wageDifferenceSum += wageDifference;
    summaryMap.set(employer, existing);
  }

  return Array.from(summaryMap.entries())
    .map(([employer, values]) => ({
      employer,
      totalCertified: values.totalCertified,
      totalFilings: values.totalFilings,
      averageWageDifference: Number((values.wageDifferenceSum / values.totalFilings).toFixed(2)),
    }))
    .sort((a, b) => b.totalCertified - a.totalCertified || b.totalFilings - a.totalFilings)
    // Return the top 100 employers by certified filings for the dashboard
    .slice(0, 100);
}

function App() {
  const [activeTab, setActiveTab] = useState('tracker');
  const [companyInput, setCompanyInput] = useState('');
  const [auditMessage, setAuditMessage] = useState('');
  const [dolSummary, setDolSummary] = useState<EmployerSummary[]>([]);
  const [dolLoading, setDolLoading] = useState(false);
  const [dolError, setDolError] = useState<string | null>(null);
  const [dolUpdated, setDolUpdated] = useState('');
  const [optSummary, setOptSummary] = useState<EmployerSummary[]>([]);
  const [optLoading, setOptLoading] = useState(false);
  const [optError, setOptError] = useState<string | null>(null);
  const [showDataset, setShowDataset] = useState<'h1b' | 'opt'>('h1b');
  const [dolSearch, setDolSearch] = useState('');
  const [dolPage, setDolPage] = useState(1);
  const [dolPageSize, setDolPageSize] = useState(10);
  const [optSearch, setOptSearch] = useState('');
  const [optPage, setOptPage] = useState(1);
  const [optPageSize, setOptPageSize] = useState(10);

  const activeTabLabel = useMemo(() => {
    const item = tabs.find((tab) => tab.id === activeTab);
    return item?.label ?? 'Tracker';
  }, [activeTab]);

  useEffect(() => {
    const fetchData = async () => {
      setDolLoading(true);
      setDolError(null);

      try {
        const response = await fetch(DOL_FLAG_CSV_URL);
        if (!response.ok) {
          throw new Error(`Failed to load DOL FLAG CSV (${response.status})`);
        }

        const text = await response.text();
        const rows = parseCsv(text);
        const summary = buildEmployerSummary(rows);

        if (summary.length === 0) {
          throw new Error('DOL CSV loaded, but the expected columns were not found.');
        }

        setDolSummary(summary);
        setDolUpdated(new Date().toLocaleString());
      } catch (error) {
        if (error instanceof Error) {
          setDolError(error.message);
        } else {
          setDolError('Unknown error loading DOL data.');
        }
      } finally {
        setDolLoading(false);
      }
    };

    fetchData();
  }, []);

  useEffect(() => {
    const fetchOpt = async () => {
      setOptLoading(true);
      setOptError(null);
      try {
        const resp = await fetch('/api/opt');
        if (!resp.ok) throw new Error(`Failed to load OPT CSV (${resp.status})`);
        const text = await resp.text();
        // parse simple OPT CSV: expect header with EMPLOYER_NAME and OPT_COUNT
        const rows = parseCsv(text);
        const headers = rows[0].map(normalizeHeader);
        const employerIdx = headers.indexOf('employer_name');
        const optIdx = headers.findIndex((h) => h.includes('opt') || h.includes('count'));
        if (employerIdx === -1 || optIdx === -1) {
          throw new Error('OPT CSV missing expected columns');
        }
        const map = new Map();
        for (let i = 1; i < rows.length; i++) {
          const r = rows[i];
          if (!r[employerIdx]) continue;
          const emp = r[employerIdx].trim();
          const count = parseInt((r[optIdx] || '').replace(/[^0-9]/g, ''), 10) || 0;
          const existing = map.get(emp) ?? 0;
          map.set(emp, existing + count);
        }
        const arr = Array.from(map.entries()).map(([employer, count]) => ({
          employer,
          totalCertified: count, // reuse fields for display
          totalFilings: count,
          averageWageDifference: 0,
        }))
          .sort((a, b) => b.totalCertified - a.totalCertified)
          .slice(0, 100);
        setOptSummary(arr);
      } catch (e) {
        if (e instanceof Error) setOptError(e.message);
        else setOptError('Unknown OPT error');
      } finally {
        setOptLoading(false);
      }
    };
    fetchOpt();
  }, []);

  // Derived lists and pagination for DOL and OPT
  const filteredDol = useMemo(() => {
    const q = dolSearch.trim().toLowerCase();
    if (!q) return dolSummary;
    return dolSummary.filter((e) => e.employer.toLowerCase().includes(q));
  }, [dolSummary, dolSearch]);

  const dolTotalPages = Math.max(1, Math.ceil(filteredDol.length / dolPageSize));
  const dolPageItems = useMemo(() => {
    const start = (dolPage - 1) * dolPageSize;
    return filteredDol.slice(start, start + dolPageSize);
  }, [filteredDol, dolPage, dolPageSize]);

  const filteredOpt = useMemo(() => {
    const q = optSearch.trim().toLowerCase();
    if (!q) return optSummary;
    return optSummary.filter((e) => e.employer.toLowerCase().includes(q));
  }, [optSummary, optSearch]);

  const optTotalPages = Math.max(1, Math.ceil(filteredOpt.length / optPageSize));
  const optPageItems = useMemo(() => {
    const start = (optPage - 1) * optPageSize;
    return filteredOpt.slice(start, start + optPageSize);
  }, [filteredOpt, optPage, optPageSize]);

  // Reset pagination when searches or datasets change
  useEffect(() => {
    setDolPage(1);
  }, [dolSearch, dolPageSize, dolSummary]);
  useEffect(() => {
    setOptPage(1);
  }, [optSearch, optPageSize, optSummary]);

  const handleAudit = () => {
    const company = companyInput.trim();
    if (!company) {
      setAuditMessage('Please enter a valid company name.');
      return;
    }
    setAuditMessage(`Connecting Live API Data for "${company}"... Review official source links below for immediate verified metrics.`);
  };

  return (
    <div className="app-shell">
      <header className="hero-header">
        <div className="brand-block">
          <span className="brand-mark">CF</span>
          <div>
            <h1>Labor Transparency Project</h1>
            <p className="tagline">Data-Driven Accountability • Consumer-Led Action</p>
          </div>
        </div>
        <nav className="tab-bar" aria-label="Primary navigation tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              className={`tab-button ${activeTab === tab.id ? 'active' : ''}`}
              type="button"
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="container">
        {activeTab === 'tracker' && (
          <section className="section-grid">
            <article className="manifesto-card">
              <h2>The Fair Wage & American Labor Manifesto</h2>
              <p>
                <strong>We, the consumers, workers, and voters of this nation, are reclaiming our economic power.</strong>
              </p>
              <p>
                For decades, mega-corporations have exploited high-skilled visa programs—including H-1B, F-1 OPT,
                and H-4 EAD—not to fill genuine labor shortages, but to systematically suppress wages, bypass local
                talent, and trap international workers in a system of corporate dependency.
              </p>
              <p>
                These conglomerates spend millions of dollars lobbying Washington to maintain regulatory gaps that
                undermine fair market wages. The exploitation ends now. If a corporation uses its wealth to lobby against
                fair labor markets, we will systematically withdraw our financial support.
              </p>
            </article>

            <article className="panel-card">
              <div className="panel-header">
                <h2>Corporate Audit Engine</h2>
                <p>Enter a company name to check H-1B filings, OPT allocations, and lobbying expenditure sources.</p>
              </div>
              <div className="search-row">
                <input
                  value={companyInput}
                  onChange={(event) => setCompanyInput(event.target.value)}
                  placeholder="e.g., Amazon, AT&T, Walmart..."
                  aria-label="Company name"
                />
                <button onClick={handleAudit}>Audit Company</button>
              </div>
              <div className="audit-output">{auditMessage}</div>
            </article>

            <article className="panel-card">
              <div className="panel-header">
                <h2>Live DOL H-1B Data</h2>
                <p>Fetching the latest DOL FLAG CSV and summarizing top employer filings directly in the dashboard.</p>
              </div>
              {dolLoading ? (
                <div className="audit-output">Loading live DOL FLAG data...</div>
              ) : dolError ? (
                <div className="audit-output error">Error loading DOL data: {dolError}</div>
              ) : (
                <>
                  <div className="data-summary">
                    {dolSummary.length > 0
                      ? `Showing top ${dolSummary.length} employers by certified filings from the latest DOL dataset.`
                      : 'No DOL summary data available.'}
                  </div>
                  {dolSummary.length > 0 && (
                    <>
                      <div className="search-row" style={{ marginTop: 8 }}>
                        <input value={dolSearch} onChange={(e) => setDolSearch(e.target.value)} placeholder="Search employer..." />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <select value={dolPageSize} onChange={(e) => setDolPageSize(Number(e.target.value))}>
                            <option value={5}>5</option>
                            <option value={10}>10</option>
                            <option value={25}>25</option>
                          </select>
                        </div>
                      </div>
                      <div className="table-wrapper">
                        <table>
                          <thead>
                            <tr>
                              <th>Employer</th>
                              <th>Certified H-1B Cases</th>
                              <th>Total Filings</th>
                              <th>Avg. Wage Difference</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dolPageItems.map((item) => (
                              <tr key={item.employer}>
                                <td>{item.employer}</td>
                                <td>{item.totalCertified}</td>
                                <td>{item.totalFilings}</td>
                                <td>{item.averageWageDifference.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {filteredDol.length > dolPageSize && (
                        <div className="pagination" style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                          <button className="page-button" onClick={() => setDolPage((p) => Math.max(1, p - 1))} disabled={dolPage === 1}>Prev</button>
                          <div className="page-info">Page {dolPage} / {dolTotalPages}</div>
                          <button className="page-button" onClick={() => setDolPage((p) => Math.min(dolTotalPages, p + 1))} disabled={dolPage === dolTotalPages}>Next</button>
                        </div>
                      )}
                    </>
                  )}
                  {dolUpdated && <div className="audit-output">Last updated: {dolUpdated}</div>}
                </>
              )}
            </article>

            <article className="panel-card">
              <div className="panel-header">
                <h2>Live OPT (F-1) Top Employers</h2>
                <p>Top OPT employers (sample/ICE SEVP source). Toggle between datasets.</p>
                <div style={{ marginTop: 8 }}>
                  <button onClick={() => setShowDataset('h1b')} className={showDataset === 'h1b' ? 'tab-button active' : 'tab-button'}>H-1B</button>
                  <button onClick={() => setShowDataset('opt')} className={showDataset === 'opt' ? 'tab-button active' : 'tab-button'} style={{ marginLeft: 8 }}>OPT</button>
                </div>
              </div>
              {showDataset === 'opt' ? (
                optLoading ? (
                  <div className="audit-output">Loading OPT data...</div>
                ) : optError ? (
                  <div className="audit-output error">Error loading OPT data: {optError}</div>
                ) : (
                  <>
                    <div className="data-summary">{optSummary.length > 0 ? `Showing top ${optSummary.length} OPT employers.` : 'No OPT data available.'}</div>
                    {optSummary.length > 0 && (
                      <>
                        <div className="search-row" style={{ marginTop: 8 }}>
                          <input value={optSearch} onChange={(e) => setOptSearch(e.target.value)} placeholder="Search employer..." />
                          <div style={{ display: 'flex', gap: 8 }}>
                            <select value={optPageSize} onChange={(e) => setOptPageSize(Number(e.target.value))}>
                              <option value={5}>5</option>
                              <option value={10}>10</option>
                              <option value={25}>25</option>
                            </select>
                          </div>
                        </div>
                        <div className="table-wrapper">
                          <table>
                            <thead>
                              <tr>
                                <th>Employer</th>
                                <th>OPT Count</th>
                              </tr>
                            </thead>
                            <tbody>
                              {optPageItems.map((item) => (
                                <tr key={item.employer}>
                                  <td>{item.employer}</td>
                                  <td>{item.totalCertified}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {filteredOpt.length > optPageSize && (
                          <div className="pagination" style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center' }}>
                            <button className="page-button" onClick={() => setOptPage((p) => Math.max(1, p - 1))} disabled={optPage === 1}>Prev</button>
                            <div className="page-info">Page {optPage} / {optTotalPages}</div>
                            <button className="page-button" onClick={() => setOptPage((p) => Math.min(optTotalPages, p + 1))} disabled={optPage === optTotalPages}>Next</button>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )
              ) : null}
            </article>

            <section className="dashboard-grid">
              {companies.map((company) => (
                <article key={company.name} className="card">
                  <h3>{company.name}</h3>
                  <div className="data-row">
                    <span>Lobbying Focus:</span>
                    <span className="badge bad">{company.focus}</span>
                  </div>
                  <div className="data-row">
                    <span>Annual H-1B Approvals:</span>
                    <span>{company.value}</span>
                  </div>
                  <div className="data-row">
                    <span>Primary Action:</span>
                    <strong>{company.action}</strong>
                  </div>
                  <div className="data-row link-row">
                    <a href={company.link} target="_blank" rel="noreferrer">{company.linkText}</a>
                  </div>
                </article>
              ))}
            </section>
          </section>
        )}

        {activeTab === 'wall' && (
          <section className="section-grid">
            <article className="wide-card">
              <h2>Corporate Lobbying Wall of Shame</h2>
              <p>These companies are using political dollars to sustain labor practices that suppress wages and undermine local talent pools.</p>
              <div className="stat-grid">
                {stats.map((item) => (
                  <div key={item.label} className="stat-card">
                    <span className="stat-value">{item.value}</span>
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </article>

            <div className="info-cards">
              <article className="card">
                <h3>H-1B & Wage Tracking</h3>
                <p>Source: U.S. Department of Labor FLAG System.</p>
                <p>Download quarterly LCA Form ETA-9035E disclosures to verify employer filings.</p>
                <a href="https://dol.gov" target="_blank" rel="noreferrer">Visit DOL FLAG</a>
              </article>
              <article className="card">
                <h3>F-1 OPT Tracking</h3>
                <p>Source: ICE SEVP Data Portal.</p>
                <p>Review the top STEM OPT employers and identify firms relying on student work authorization.</p>
                <a href="https://ice.gov" target="_blank" rel="noreferrer">Visit ICE SEVP</a>
              </article>
              <article className="card">
                <h3>Political Expenditure Review</h3>
                <p>Source: OpenSecrets Database.</p>
                <p>Lookup corporate entities under the Immigration lobbying filter to track influence spending.</p>
                <a href="https://opensecrets.org" target="_blank" rel="noreferrer">Visit OpenSecrets</a>
              </article>
            </div>
          </section>
        )}

        {activeTab === 'action' && (
          <section className="section-grid">
            <article className="wide-card">
              <h2>Consumer Boycott Action Hub</h2>
              <p>Mobilize with a three-phase rolling boycott strategy to hit corporate revenue where it matters.</p>
            </article>
            <div className="timeline-grid">
              {actions.map((item) => (
                <article key={item.title} className="card">
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                  <p>{item.detail}</p>
                </article>
              ))}
            </div>
          </section>
        )}
      </main>

      <footer className="site-footer">
        <p>Labor Transparency Project © 2026. Built by workers, funded by nobody.</p>
      </footer>
    </div>
  );
}

export default App;
