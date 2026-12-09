import React, { useState } from 'react';
import {
  AlertOctagon,
  BarChart3,
  CheckCircle2,
  Download,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge, StatCard, StatusPill } from '../../components/ui/Primitives';

/* ---------------------- ADMIN USER MANAGEMENT ---------------------- */
export const AdminUsersPage: React.FC = () => {
  const { users, updateUserStatus } = useApp();
  const [query, setQuery] = useState('');

  const filtered = users.filter((u) => {
    const q = query.toLowerCase();
    return (
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.rollNo.toLowerCase().includes(q) ||
      u.department.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="brand">10,500+ Directory & RBAC</Badge>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">User Management & Trust Scores</h1>
        <p className="text-sm text-slate-500">
          Synced nightly with Campus ERP/LDAP. Manage fraud strikes, trust restrictions, and alumni grace access.
        </p>
      </div>

      <div className="card-surface p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-10"
            placeholder="Search users by name, Roll No, department, or role..."
          />
        </div>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">User & Roll No</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Trust / Strikes</th>
              <th className="px-4 py-3">Language</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Governance Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3.5">
                  <p className="font-bold text-slate-900">{u.name}</p>
                  <p className="font-mono text-[11px] text-slate-500">
                    {u.rollNo} • {u.department}
                  </p>
                </td>
                <td className="px-4 py-3.5">
                  <Badge variant={u.role === 'admin' ? 'brand' : u.role === 'security' ? 'emerald' : 'neutral'}>
                    {u.role.toUpperCase()}
                  </Badge>
                </td>
                <td className="px-4 py-3.5">
                  <div className="flex items-center gap-2">
                    <span className={`font-bold ${u.trustScore < 50 ? 'text-rose-600' : 'text-emerald-700'}`}>
                      {u.trustScore}/100
                    </span>
                    {u.fraudStrikes > 0 && <Badge variant="rose">{u.fraudStrikes} Strike(s)</Badge>}
                  </div>
                </td>
                <td className="px-4 py-3.5">{u.preferredLang === 'te' ? 'తెలుగు' : 'English'}</td>
                <td className="px-4 py-3.5">
                  <StatusPill status={u.status} />
                </td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right">
                  {u.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      onClick={() => updateUserStatus(u.id, 'TRUST_RESTRICTED')}
                      className="btn-secondary py-1.5 text-xs text-rose-700 hover:bg-rose-50"
                    >
                      Restrict
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateUserStatus(u.id, 'ACTIVE')}
                      className="btn-secondary py-1.5 text-xs text-emerald-700 hover:bg-emerald-50"
                    >
                      Restore Active
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ---------------------- ADMIN FRAUD & ABUSE REPORTS ---------------------- */
export const AdminFraudPage: React.FC = () => {
  const { fraudReports, updateFraudStatus } = useApp();

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="rose">Anti-Fraud & Campus Safety</Badge>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Fraud, Extortion & SLA Breach Reports</h1>
        <p className="text-sm text-slate-500">
          Automated detection from AI Chat Guard, Velocity Fishing Rules, and 12-hour High-Value Deposit SLA monitors.
        </p>
      </div>

      <div className="space-y-4">
        {fraudReports.map((fr) => (
          <div key={fr.id} className="card-surface p-5">
            <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-slate-600">{fr.caseCode}</span>
                  <Badge variant={fr.severity === 'CRITICAL' ? 'rose' : fr.severity === 'HIGH' ? 'amber' : 'neutral'}>
                    {fr.severity}
                  </Badge>
                  <Badge variant="neutral">{fr.type.replace(/_/g, ' ')}</Badge>
                  <StatusPill status={fr.status} />
                  <span className="text-xs text-slate-400">Detected by {fr.detectedBy} • {fr.createdAt}</span>
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  Subject: {fr.reportedUser} (<span className="font-mono">{fr.reportedRollNo}</span>) — Item {fr.relatedItemCode}
                </h3>
                <p className="text-xs leading-relaxed text-slate-700">{fr.summary}</p>
                <div className="rounded-xl bg-rose-50/70 px-3.5 py-2.5 font-mono text-[11px] text-rose-900 ring-1 ring-rose-200/70">
                  Evidence: {fr.evidenceSnippet}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                {fr.status !== 'ESCALATED_CSO' && fr.status !== 'RESOLVED' && (
                  <button
                    type="button"
                    onClick={() => updateFraudStatus(fr.id, 'ESCALATED_CSO')}
                    className="btn-danger py-2 text-xs"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" /> Escalate to CSO / Dean
                  </button>
                )}
                {fr.status !== 'RESOLVED' && (
                  <button
                    type="button"
                    onClick={() => updateFraudStatus(fr.id, 'RESOLVED')}
                    className="btn-secondary py-2 text-xs text-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------------- ADMIN ANALYTICS & REPORTS ---------------------- */
export const AdminAnalyticsPage: React.FC = () => {
  const { pushToast } = useApp();

  const monthlyRecovery = [
    { month: 'Jul', rate: 54 },
    { month: 'Aug', rate: 61 },
    { month: 'Sep', rate: 64 },
    { month: 'Oct', rate: 66 },
    { month: 'Nov', rate: 69 },
    { month: 'Dec', rate: 72 },
  ];

  const zoneHotspots = [
    { zone: 'Central Library & Reading Room', incidents: 142, pct: 88, tip: 'Add 2nd floor drop chute' },
    { zone: 'Academic Block C (CSE & Labs)', incidents: 118, pct: 74, tip: 'High charger & earbuds drop-off' },
    { zone: 'Central Canteen & Food Court', incidents: 96, pct: 60, tip: 'Install QR posters on every table' },
    { zone: 'Main Gate & Campus Bus Bay', incidents: 84, pct: 52, tip: 'Improved lighting recommended' },
    { zone: 'Sports Complex & Courts', incidents: 61, pct: 38, tip: 'Locker latch maintenance needed' },
  ];

  const categoryBreakdown = [
    { label: 'Water Bottles & Umbrellas (Low)', count: 210, pct: 36, color: 'bg-sky-500' },
    { label: 'ID Cards & Documents (P0/Fast-Path)', count: 148, pct: 25, color: 'bg-brand-600' },
    { label: 'Earbuds, Chargers & Electronics', count: 132, pct: 23, color: 'bg-indigo-500' },
    { label: 'Wallets, Keys & Jewellery (Safe)', count: 94, pct: 16, color: 'bg-emerald-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Badge variant="brand">Campus Intelligence & KPIs</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Analytics & Operational Reports</h1>
          <p className="text-sm text-slate-500">
            Track true recovery rate, P0 notification SLAs, campus loss hotspots, and fraud prevention impact.
          </p>
        </div>
        <button
          type="button"
          onClick={() =>
            pushToast({
              type: 'success',
              title: 'Executive Semester Report Generated',
              description: 'Watermarked PDF/CSV summary prepared for Dean & Chief Security Officer.',
            })
          }
          className="btn-primary text-xs"
        >
          <Download className="h-4 w-4" /> Export Dean’s Report
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="7-Day Recovery Rate" value="72.1%" sublabel="+4.2% vs last month" icon={<BarChart3 className="h-5 w-5" />} accent="emerald" />
        <StatCard label="Avg ID/Medical Notify" value="11 min" sublabel="SLA Target < 15 mins" icon={<ShieldCheck className="h-5 w-5" />} accent="brand" />
        <StatCard label="Fraud Attempts Blocked" value="39" sublabel="0 false high-value handovers" icon={<AlertOctagon className="h-5 w-5" />} accent="rose" />
        <StatCard label="Telugu / Voice Share" value="31%" sublabel="Staff & regional adoption" icon={<Users className="h-5 w-5" />} accent="amber" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recovery Rate Trend Bar Chart */}
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-slate-900">Campus Recovery Rate Trend (%)</h2>
          <p className="text-xs text-slate-500">Steady climb from 18% paper-register baseline after ReclaimAI launch.</p>
          <div className="mt-6 flex h-52 items-end justify-between gap-3 px-2">
            {monthlyRecovery.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-2">
                <span className="font-mono text-xs font-bold text-brand-700">{m.rate}%</span>
                <div className="flex w-full items-end justify-center rounded-t-xl bg-slate-100 h-36">
                  <div
                    className="w-full rounded-t-xl bg-gradient-to-t from-brand-600 to-indigo-500 transition-all duration-500"
                    style={{ height: `${m.rate}%` }}
                  />
                </div>
                <span className="text-xs font-semibold text-slate-500">{m.month}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Category Distribution */}
        <div className="card-surface p-6">
          <h2 className="text-base font-bold text-slate-900">Semester Intake by Category Tier</h2>
          <p className="text-xs text-slate-500">584 physical items logged across 4 desks this semester.</p>
          <div className="mt-5 space-y-4">
            {categoryBreakdown.map((c) => (
              <div key={c.label}>
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-800">{c.label}</span>
                  <span className="font-mono text-slate-500">
                    {c.count} ({c.pct}%)
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full rounded-full ${c.color}`} style={{ width: `${c.pct}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Campus Loss Hotspot Map */}
      <div className="card-surface p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <MapPin className="h-5 w-5 text-rose-600" /> Campus Loss Hotspots & Physical Action Insights
        </h2>
        <div className="mt-4 space-y-3">
          {zoneHotspots.map((z) => (
            <div key={z.zone} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-900">{z.zone}</span>
                <span className="font-mono font-bold text-brand-700">{z.incidents} incidents</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                <div className="h-full rounded-full bg-rose-500" style={{ width: `${z.pct}%` }} />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">Ops Recommendation: {z.tip}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
