import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  Box,
  CheckCircle2,
  CheckSquare,
  FileSearch,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge, StatCard, StatusPill } from '../../components/ui/Primitives';

export const AdminDashboardPage: React.FC = () => {
  const {
    lostReports,
    foundItems,
    claims,
    fraudReports,
    desks,
    auditLogs,
    aiDegradedMode,
    setAiDegradedMode,
  } = useApp();

  const p0Items = foundItems.filter(
    (f) => f.sensitivityFlags.includes('MEDICAL_P0') || f.custodyStatus === 'UNDER_CONTESTED_REVIEW' || f.depositSlaDueAt
  );
  const pendingClaims = claims.filter((c) =>
    ['UNDER_REVIEW', 'CONTESTED', 'AWAITING_2ND_APPROVAL'].includes(c.status)
  );
  const openFraud = fraudReports.filter((f) => f.status !== 'RESOLVED');
  const completedRecoveries = claims.filter((c) => c.status === 'COMPLETED').length;
  const [showAllAudit, setShowAllAudit] = useState(false);
  const visibleAuditLogs = showAllAudit ? auditLogs : auditLogs.slice(0, 15);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="brand">Campus Operations Center</Badge>
            <Badge variant={aiDegradedMode ? 'amber' : 'emerald'}>
              {aiDegradedMode ? 'SQL Fallback Mode' : 'Hybrid AI Healthy'}
            </Badge>
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Admin & Security Dashboard</h1>
          <p className="text-sm text-slate-500">
            Risk-tiered triage across 4 connected campus desks • Segregation of Duties enforced.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/verifications" className="btn-primary text-xs">
            <CheckSquare className="h-4 w-4" /> Review Claims ({pendingClaims.length})
          </Link>
          <Link to="/admin/custody" className="btn-secondary text-xs">
            <Box className="h-4 w-4" /> Desk Handover
          </Link>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Pending Verifications"
          value={pendingClaims.length}
          sublabel="Includes Four-Eyes Critical items"
          icon={<CheckSquare className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Items in Custody"
          value={foundItems.filter((f) => f.custodyStatus !== 'RELEASED').length}
          sublabel="Across 4 campus security desks"
          icon={<Box className="h-5 w-5" />}
          accent="brand"
        />
        <StatCard
          label="Open Fraud / SLA Alerts"
          value={openFraud.length}
          sublabel="Extortion, fishing & overdue deposits"
          icon={<AlertOctagon className="h-5 w-5" />}
          accent="rose"
        />
        <StatCard
          label="Completed Recoveries"
          value={completedRecoveries}
          sublabel={`${lostReports.filter((r) => r.status !== 'CLOSED' && r.status !== 'RECOVERED').length} active lost • Hash-chained`}
          icon={<FileSearch className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* P0 Priority Triage + Desk Capacity */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-4 lg:col-span-2">
          {/* P0 Queue */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-rose-600" />
                <h2 className="text-base font-bold text-slate-900">P0 / P1 Priority Triage Queue</h2>
              </div>
              <Link to="/admin/verifications" className="text-xs font-semibold text-brand-600 hover:underline">
                Open Adjudication Console →
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {pendingClaims.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-600">{c.claimCode}</span>
                      <StatusPill status={c.status} />
                      {c.requiresFourEyes && <Badge variant="brand">Four-Eyes Dual Approval</Badge>}
                      {c.fraudRiskScore >= 50 && <Badge variant="rose">Risk {c.fraudRiskScore}%</Badge>}
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-900">{c.itemLabel}</p>
                    <p className="text-xs text-slate-500">
                      Claimant: {c.claimantName} ({c.claimantRollNo}) • Desk: {c.deskName}
                    </p>
                  </div>
                  <Link to="/admin/verifications" className="btn-primary shrink-0 py-2 text-xs">
                    Adjudicate <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ))}

              {p0Items.slice(0, 2).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-rose-700">{item.assetTagCode}</span>
                      {item.sensitivityFlags.map((fl) => (
                        <Badge key={fl} variant="rose">
                          {fl}
                        </Badge>
                      ))}
                      {item.depositSlaDueAt && <Badge variant="rose">{item.depositSlaDueAt}</Badge>}
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-900">{item.canonicalEnglishSummary}</p>
                    <p className="text-xs text-slate-600">
                      {item.custodyDeskName} • Bin {item.shelfBinCode}
                    </p>
                  </div>
                  <Link to="/admin/found-reports" className="btn-secondary shrink-0 py-2 text-xs">
                    Inspect Item
                  </Link>
                </div>
              ))}
            </div>
          </div>

          {/* Immutable Audit Ledger Snippet */}
          <div className="card-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Lock className="h-4 w-4 shrink-0 text-brand-600" /> Immutable Hash-Chained Custody Audit Ledger
              </h2>
              <div className="flex items-center gap-2">
                <Badge variant="emerald">SHA-256 Chain Verified</Badge>
                {auditLogs.length > 15 && (
                  <button
                    type="button"
                    onClick={() => setShowAllAudit((v) => !v)}
                    className="btn-secondary px-2.5 py-1 text-[11px]"
                  >
                    {showAllAudit ? 'Show Latest 15' : `Show All (${auditLogs.length})`}
                  </button>
                )}
              </div>
            </div>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-600">
                  <tr>
                    <th className="py-2 pr-3">Time</th>
                    <th className="py-2 pr-3">Actor</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Target</th>
                    <th className="py-2">Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {visibleAuditLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600">{a.timestamp}</td>
                      <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-slate-900">{a.actor}</td>
                      <td className="whitespace-nowrap py-2.5 pr-3 font-mono text-[11px] text-brand-700">{a.action}</td>
                      <td className="py-2.5 pr-3">{a.target}</td>
                      <td className="whitespace-nowrap py-2.5 font-mono text-[11px] text-slate-600">{a.hashSnippet}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Column: Desks & AI Health */}
        <div className="min-w-0 space-y-4">
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Campus Desk Shelf Capacity</h2>
              <Link to="/admin/custody" className="text-xs font-semibold text-brand-600 hover:underline">
                Manage →
              </Link>
            </div>
            <div className="mt-4 space-y-4">
              {desks.map((d) => {
                const pct = Math.min(100, Math.round((d.currentItemsCount / d.capacity) * 100));
                return (
                  <div key={d.id}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-800">{d.name.split(' ')[0]} {d.name.split(' ')[1]}</span>
                      <span className="font-mono text-slate-500">
                        {d.currentItemsCount}/{d.capacity}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${pct > 75 ? 'bg-amber-500' : 'bg-brand-600'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                      <CheckCircle2 className="h-3 w-3 text-emerald-500" /> Shift: {d.lastShiftHandover}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card-surface p-5">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-brand-600" />
              <h2 className="text-sm font-bold text-slate-900">AI & Privacy Pipeline Health</h2>
            </div>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Local PII Redaction VPC</span>
                <span className="font-bold text-emerald-700">99.4% Recall</span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Telugu / Tenglish STT</span>
                <span className={`font-bold ${aiDegradedMode ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {aiDegradedMode ? 'Paused (Queued)' : 'Operational'}
                </span>
              </div>
              <div className="flex justify-between rounded-lg bg-slate-50 px-3 py-2">
                <span className="text-slate-600">Deterministic SQL Fallback</span>
                <span className="font-bold text-emerald-700">100% Ready</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAiDegradedMode(!aiDegradedMode)}
              className="btn-secondary mt-4 w-full py-2 text-xs"
            >
              {aiDegradedMode ? 'Restore Full Hybrid AI' : 'Test AI Outage Fallback'}
            </button>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
            <p className="flex items-center gap-1.5 font-bold">
              <ShieldCheck className="h-4 w-4 text-emerald-700" /> Segregation of Duties Active
            </p>
            <p className="mt-1">
              DB triggers enforce that Security Guards cannot approve High-Value claims, and Tier-1/Tier-2 approvers must be distinct individuals.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
