import React, { useState } from 'react';
import {
  Download,
  Eye,
  Lock,
  Plus,
  QrCode,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FoundItem, ItemCategory, LostReport } from '../../types/domain';
import { Badge, EmptyState, Modal, StatusPill } from '../../components/ui/Primitives';

/* ---------------------- ALL LOST REPORTS (ADMIN) ---------------------- */
export const AdminLostReportsPage: React.FC = () => {
  const { lostReports, flagReportAsResolved, pushToast } = useApp();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [selected, setSelected] = useState<LostReport | null>(null);

  const filtered = lostReports.filter((r) => {
    const q = query.toLowerCase();
    const matchQ =
      !q ||
      r.trackingCode.toLowerCase().includes(q) ||
      r.title.toLowerCase().includes(q) ||
      r.ownerName.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q);
    const matchS = statusFilter === 'ALL' || r.status === statusFilter;
    return matchQ && matchS;
  });

  const exportCsv = () => {
    const rows = [
      ['TrackingCode', 'Owner', 'Category', 'Title', 'Zones', 'Status', 'CreatedAt'],
      ...filtered.map((r) => [r.trackingCode, r.ownerName, r.category, r.title, r.zones.join('; '), r.status, r.createdAt]),
    ];
    const csv = rows.map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'reclaimai-lost-reports.csv';
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ type: 'success', title: 'Lost reports exported to CSV' });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">All Lost Reports</h1>
          <p className="text-sm text-slate-500">Campus-wide lost submissions across English & Telugu channels.</p>
        </div>
        <button type="button" onClick={exportCsv} className="btn-secondary text-xs">
          <Download className="h-4 w-4" /> Export CSV
        </button>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-10"
            placeholder="Search by tracking code, student name, item, or category..."
          />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field sm:w-52">
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active</option>
          <option value="MATCH_FOUND">Match Found</option>
          <option value="PARTIALLY_RECOVERED">Partially Recovered</option>
          <option value="RECOVERED">Recovered</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title="No lost reports match this filter"
          description="Try resetting your search query or status filter."
        />
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Code</th>
                <th className="px-4 py-3">Item & Owner</th>
                <th className="px-4 py-3">Zones</th>
                <th className="px-4 py-3">Urgency</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="whitespace-nowrap px-4 py-3.5 font-mono font-bold text-slate-700">{r.trackingCode}</td>
                  <td className="px-4 py-3.5">
                    <p className="font-bold text-slate-900">{r.title}</p>
                    <p className="text-slate-500">
                      {r.ownerName} • {r.category} {r.originalLanguage === 'te' ? '• తెలుగు' : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-slate-600">{r.locationUnknown ? 'Unknown (Campus-wide)' : r.zones.join(', ')}</td>
                  <td className="px-4 py-3.5">
                    <Badge variant={r.urgency === 'P0_URGENT' ? 'rose' : r.urgency === 'HIGH' ? 'amber' : 'neutral'}>
                      {r.urgency}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusPill status={r.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-right">
                    <button type="button" onClick={() => setSelected(r)} className="btn-secondary py-1.5 text-xs">
                      <Eye className="h-3.5 w-3.5" /> Inspect
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title ?? ''}
        subtitle={`${selected?.trackingCode} • Submitted by ${selected?.ownerName}`}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5">
              <div>
                <p className="text-slate-500">Category & Brand</p>
                <p className="font-bold text-slate-900">{selected.category} ({selected.brand})</p>
              </div>
              <div>
                <p className="text-slate-500">Time Window</p>
                <p className="font-bold text-slate-900">{selected.lostDateWindow}</p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-500">Description</p>
                <p className="mt-0.5 text-slate-800">{selected.description}</p>
              </div>
              {selected.originalTranscript && (
                <div className="col-span-2 rounded-lg bg-sky-50 p-2.5 text-sky-900">
                  <p className="font-bold">Original Telugu Voice Transcript:</p>
                  <p className="mt-0.5">{selected.originalTranscript}</p>
                </div>
              )}
              <div className="col-span-2 rounded-lg bg-brand-50 p-2.5 text-brand-950">
                <p className="flex items-center gap-1 font-bold">
                  <Lock className="h-3.5 w-3.5" /> Private Proof Hints (Admin Audited View)
                </p>
                <p className="mt-0.5">{selected.sealedProofHints}</p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  flagReportAsResolved(selected.id, 'RECOVERED');
                  setSelected(null);
                }}
                className="btn-primary bg-emerald-600 text-xs hover:bg-emerald-700"
              >
                Mark Recovered
              </button>
              <button
                type="button"
                onClick={() => {
                  flagReportAsResolved(selected.id, 'CLOSED');
                  setSelected(null);
                }}
                className="btn-secondary text-xs"
              >
                Close Ticket
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

/* ---------------------- ALL FOUND REPORTS + SECURITY BULK INTAKE ---------------------- */
export const AdminFoundReportsPage: React.FC = () => {
  const { foundItems, desks, zones, submitFoundItem, pushToast } = useApp();
  const [query, setQuery] = useState('');
  const [deskFilter, setDeskFilter] = useState('ALL');
  const [selected, setSelected] = useState<FoundItem | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);

  // Rapid Bulk Intake State (8-second Security Desk flow!)
  const [bulkCat, setBulkCat] = useState<ItemCategory>('Water Bottle');
  const [bulkColor, setBulkColor] = useState('Black');
  const [bulkDeskId, setBulkDeskId] = useState(desks[0].id);
  const [bulkZone, setBulkZone] = useState(zones[4].officialName);
  const [bulkBin, setBulkBin] = useState('FEST-BIN-01');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkCount, setBulkCount] = useState(0);

  const filtered = foundItems.filter((f) => {
    const q = query.toLowerCase();
    const matchQ =
      !q ||
      f.assetTagCode.toLowerCase().includes(q) ||
      f.canonicalEnglishSummary.toLowerCase().includes(q) ||
      f.category.toLowerCase().includes(q) ||
      f.shelfBinCode.toLowerCase().includes(q);
    const matchD = deskFilter === 'ALL' || f.custodyDeskId === deskFilter;
    return matchQ && matchD;
  });

  const handleBulkLog = (e: React.FormEvent) => {
    e.preventDefault();
    const desk = desks.find((d) => d.id === bulkDeskId) ?? desks[0];
    const isVal = ['Mobile Phone', 'Laptop', 'Wallet', 'Jewellery', 'Documents'].includes(bulkCat);
    submitFoundItem({
      finderId: 'usr-security-1',
      finderLabel: 'Security Rapid Bulk Intake',
      finderTrustTier: 'SECURITY_DESK',
      category: bulkCat,
      colorFamily: bulkColor,
      valueTier: isVal ? 'CRITICAL' : bulkCat === 'Water Bottle' || bulkCat === 'Books' ? 'LOW' : 'MEDIUM',
      custodyStatus: 'IN_SECURITY_CUSTODY',
      custodyDeskId: desk.id,
      custodyDeskName: desk.name,
      shelfBinCode: bulkBin || 'BULK-01',
      foundZone: bulkZone,
      conditionPill: 'Intact',
      sensitivityFlags: isVal ? ['PII_REDACTED'] : [],
      publicCoarseSummary:
        bulkCat === 'Water Bottle' || bulkCat === 'Books'
          ? `${bulkCat} — Found near ${bulkZone} (Bulk sweep)`
          : 'Hidden — Blind Match Only',
      publicBrowsable: bulkCat === 'Water Bottle' || bulkCat === 'Books',
      sealedAttributes: {
        exactDistinguishingMarks: bulkNote.trim() || `Tagged in rapid sweep (${bulkColor} ${bulkCat}).`,
        innerContentsOrLockScreen: 'Pending detailed AI batch pass',
        verificationPrompts: ['Describe unique markings or stickers on your item.'],
      },
      originalLanguage: 'en',
      canonicalEnglishSummary: `${bulkColor} ${bulkCat} logged in Security Rapid Bulk Mode from ${bulkZone}.`,
      imageQualityScore: 0.88,
      retentionExpiresAt: isVal ? '90 days' : '30 days',
    });
    setBulkCount((c) => c + 1);
    setBulkNote('');
    pushToast({ type: 'success', title: `Rapid Asset Tagged (#${bulkCount + 1} in session)` });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">All Found Reports & Inventory</h1>
          <p className="text-sm text-slate-500">
            Physical Asset Tags, PII Redaction verification, shelf bins, and Post-Fest Rapid Bulk Intake.
          </p>
        </div>
        <button type="button" onClick={() => setBulkOpen(true)} className="btn-primary text-xs">
          <Zap className="h-4 w-4" /> Security Rapid Bulk Intake (8s)
        </button>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-10"
            placeholder="Search by Asset Tag (REC-...), Shelf Bin, category, or summary..."
          />
        </div>
        <select value={deskFilter} onChange={(e) => setDeskFilter(e.target.value)} className="input-field sm:w-64">
          <option value="ALL">All 4 Campus Desks</option>
          {desks.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="card-surface overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Asset Tag</th>
              <th className="px-4 py-3">Item & Privacy</th>
              <th className="px-4 py-3">Desk & Shelf Bin</th>
              <th className="px-4 py-3">Value Tier</th>
              <th className="px-4 py-3">Custody Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.map((f) => (
              <tr key={f.id} className="hover:bg-slate-50/70">
                <td className="whitespace-nowrap px-4 py-3.5 font-mono font-bold text-brand-700">{f.assetTagCode}</td>
                <td className="px-4 py-3.5">
                  <p className="font-bold text-slate-900">{f.canonicalEnglishSummary}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {f.exifStripped && <Badge variant="emerald">EXIF Clean</Badge>}
                    {f.piiRedacted && <Badge variant="brand">PII Safe</Badge>}
                    {f.sensitivityFlags.map((fl) => (
                      <Badge key={fl} variant="rose">
                        {fl}
                      </Badge>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3.5 text-slate-600">
                  <p className="font-semibold text-slate-800">{f.custodyDeskName}</p>
                  <p className="font-mono text-[11px] text-slate-500">Bin: {f.shelfBinCode}</p>
                </td>
                <td className="px-4 py-3.5">
                  <Badge variant={f.valueTier === 'CRITICAL' ? 'rose' : f.valueTier === 'HIGH' ? 'amber' : 'neutral'}>
                    {f.valueTier}
                  </Badge>
                </td>
                <td className="px-4 py-3.5">
                  <StatusPill status={f.custodyStatus} />
                </td>
                <td className="whitespace-nowrap px-4 py-3.5 text-right">
                  <button type="button" onClick={() => setSelected(f)} className="btn-secondary py-1.5 text-xs">
                    <Eye className="h-3.5 w-3.5" /> Vault View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Inspect Found Item Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Asset ${selected?.assetTagCode ?? ''}`}
        subtitle={`Audited Sealed Vault View • ${selected?.custodyDeskName}`}
      >
        {selected && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl bg-slate-50 p-3.5">
              <p className="font-bold text-slate-900">{selected.canonicalEnglishSummary}</p>
              <p className="mt-1 text-slate-500">
                Found at {selected.foundZone} • Condition: {selected.conditionPill} • Retention: {selected.retentionExpiresAt}
              </p>
            </div>
            <div className="rounded-xl border border-brand-200 bg-brand-50/70 p-3.5">
              <p className="flex items-center gap-1.5 font-bold text-brand-950">
                <Lock className="h-3.5 w-3.5" /> Encrypted Sealed Attributes (Never Shown Publicly)
              </p>
              <p className="mt-1.5 text-slate-800">
                <strong>Marks:</strong> {selected.sealedAttributes.exactDistinguishingMarks}
              </p>
              <p className="mt-1 text-slate-800">
                <strong>Inner / Lock Screen:</strong> {selected.sealedAttributes.innerContentsOrLockScreen}
              </p>
              {selected.sealedAttributes.cashAmountRecorded && (
                <p className="mt-1 font-semibold text-emerald-800">
                  Cash Count: {selected.sealedAttributes.cashAmountRecorded}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between pt-2 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Access recorded in SHA-256 Audit Log
              </span>
              <button type="button" onClick={() => setSelected(null)} className="btn-primary py-1.5 text-xs">
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Bulk Rapid Intake Modal */}
      <Modal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Security Desk Bulk Rapid-Intake Mode"
        subtitle="Designed for post-fest & exam sweeps — tag & bin an item in under 10 seconds."
      >
        <form onSubmit={handleBulkLog} className="space-y-3.5 text-xs">
          <div className="flex items-center justify-between rounded-xl bg-brand-50 px-3.5 py-2.5 text-brand-900">
            <span className="flex items-center gap-1.5 font-bold">
              <QrCode className="h-4 w-4" /> Continuous QR Roll Session Active
            </span>
            <Badge variant="brand">{bulkCount} logged this sweep</Badge>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-bold text-slate-700">Category</label>
              <select
                value={bulkCat}
                onChange={(e) => setBulkCat(e.target.value as ItemCategory)}
                className="input-field py-2 text-xs"
              >
                {['Water Bottle', 'Mobile Phone', 'Earbuds', 'Wallet', 'Bag', 'Books', 'Charger', 'Keys', 'Other'].map(
                  (c) => (
                    <option key={c}>{c}</option>
                  )
                )}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">Color</label>
              <input value={bulkColor} onChange={(e) => setBulkColor(e.target.value)} className="input-field py-2 text-xs" />
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">Desk</label>
              <select value={bulkDeskId} onChange={(e) => setBulkDeskId(e.target.value)} className="input-field py-2 text-xs">
                {desks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-bold text-slate-700">Shelf Bin</label>
              <input value={bulkBin} onChange={(e) => setBulkBin(e.target.value)} className="input-field py-2 font-mono text-xs" />
            </div>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">Sweep Zone</label>
            <select value={bulkZone} onChange={(e) => setBulkZone(e.target.value)} className="input-field py-2 text-xs">
              {zones.map((z) => (
                <option key={z.id} value={z.officialName}>
                  {z.officialName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-bold text-slate-700">Quick Sealed Note (Optional)</label>
            <input
              value={bulkNote}
              onChange={(e) => setBulkNote(e.target.value)}
              className="input-field py-2 text-xs"
              placeholder="e.g., Blue sticker on bottom, cracked screen..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBulkOpen(false)} className="btn-secondary text-xs">
              Done Sweeping
            </button>
            <button type="submit" className="btn-primary text-xs">
              <Plus className="h-3.5 w-3.5" /> Tag & Log Next Item
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
