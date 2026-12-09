import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  EyeOff,
  Lock,
  MapPin,
  PackageCheck,
  PlusCircle,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  Badge,
  EmptyState,
  LoadingSkeleton,
  PrivacyShieldCallout,
  StatusPill,
} from '../../components/ui/Primitives';

export const BrowseFoundPage: React.FC = () => {
  const { publicFoundItems, hiddenValuablesCount, zones, refreshAll } = useApp();
  const [query, setQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const [loadingSim, setLoadingSim] = useState(false);

  // STRICT PRIVACY RULE: Populated from GET /api/found-items/public (only low-value coarse items!)
  const browsable = publicFoundItems;

  const filtered = browsable.filter((f) => {
    const q = query.toLowerCase();
    const matchesQ =
      !q ||
      f.category.toLowerCase().includes(q) ||
      f.publicCoarseSummary.toLowerCase().includes(q) ||
      f.foundZone.toLowerCase().includes(q);
    const matchesZone = zoneFilter === 'ALL' || f.foundZone === zoneFilter;
    return matchesQ && matchesZone;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Badge variant="brand">Zero-Leak Redacted Board</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Browse Found Items (Low-Value Only)</h1>
          <p className="mt-1 text-sm text-slate-500">
            Showing coarse, photo-free summaries for unmarked everyday items like water bottles, umbrellas, and textbooks.
          </p>
        </div>
        <Link to="/report/lost" className="btn-primary shrink-0">
          <PlusCircle className="h-4 w-4" /> Search Valuables via Private Report
        </Link>
      </div>

      <PrivacyShieldCallout
        title={`${hiddenValuablesCount} Valuable Item(s) Protected Behind Blind Matching`}
        message="Phones, laptops, wallets, ID cards, earbuds, watches, keys, and jewellery are NEVER displayed publicly here so opportunists cannot copy clues. Submit a private Lost Report and ReclaimAI matches you securely in seconds."
      />

      {/* Filters */}
      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            aria-label="Search low-value found items"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-10"
            placeholder="Filter low-value items (e.g., water bottle, umbrella, textbook, library)..."
          />
        </div>
        <select
          aria-label="Filter by campus zone"
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value)}
          className="input-field sm:w-60"
        >
          <option value="ALL">All Campus Zones</option>
          {zones.map((z) => (
            <option key={z.id} value={z.officialName}>
              {z.officialName}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={async () => {
            setLoadingSim(true);
            try {
              await refreshAll();
            } finally {
              setLoadingSim(false);
            }
          }}
          className="btn-secondary shrink-0 text-xs"
        >
          Refresh
        </button>
      </div>

      {loadingSim ? (
        <LoadingSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<EyeOff className="h-6 w-6" />}
          title="No matching low-value public listings"
          description="Remember: high- and medium-value items are hidden from public browsing to stop fraudulent claims. Submit a private lost report to search the full encrypted security inventory."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setZoneFilter('ALL');
                }}
                className="btn-secondary text-xs"
              >
                Clear Filters
              </button>
              <Link to="/report/lost" className="btn-primary text-xs">
                Submit Private Lost Report
              </Link>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((item) => (
            <div key={item.id} className="card-interactive flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="neutral">{item.category}</Badge>
                  <span className="font-mono text-[11px] font-semibold text-slate-400">{item.assetTagCode}</span>
                </div>

                <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-100/90 px-3 py-3 text-xs text-slate-600">
                  <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>Photo & distinguishing marks withheld until desk verification</span>
                </div>

                <h3 className="mt-3 text-sm font-bold text-slate-900">{item.publicCoarseSummary}</h3>

                <div className="mt-3 space-y-1 text-xs text-slate-500">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-brand-500" /> Found near: {item.foundZone}
                  </p>
                  <p className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Held at: {item.custodyDeskName}
                  </p>
                  <p>Logged: {item.foundAt}</p>
                </div>
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3">
                <Link to={`/report/lost`} className="btn-secondary w-full py-2 text-xs">
                  Match & Claim Privately
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export const BrowseLostPage: React.FC = () => {
  const { publicLostReports, zones } = useApp();
  const [query, setQuery] = useState('');
  const [zoneFilter, setZoneFilter] = useState('ALL');

  const activeLost = publicLostReports;
  const filtered = activeLost.filter((r) => {
    const q = query.toLowerCase();
    const matchesQ =
      !q ||
      r.title.toLowerCase().includes(q) ||
      r.category.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q);
    const matchesZone = zoneFilter === 'ALL' || r.zones.includes(zoneFilter);
    return matchesQ && matchesZone;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Badge variant="sky">Community Help Board</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Browse Missing Campus Alerts</h1>
          <p className="mt-1 text-sm text-slate-500">
            Spotted something matching a fellow student’s missing alert? Report it cleanly and drop it at Security—owner identities and private proof hints stay hidden.
          </p>
        </div>
        <Link to="/report/found" className="btn-primary shrink-0 bg-emerald-600 hover:bg-emerald-700">
          <PackageCheck className="h-4 w-4" /> Report a Found Item
        </Link>
      </div>

      <div className="card-surface flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="input-field pl-10"
            placeholder="Search missing items by keyword, category, or brand..."
          />
        </div>
        <select value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} className="input-field sm:w-60">
          <option value="ALL">All Campus Zones</option>
          {zones.map((z) => (
            <option key={z.id} value={z.officialName}>
              {z.officialName}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title="No missing alerts match your filter"
          description="Try clearing the search query or switch to All Campus Zones."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setZoneFilter('ALL');
              }}
              className="btn-secondary text-xs"
            >
              Reset Filters
            </button>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((r) => (
            <div key={r.id} className="card-interactive flex flex-col justify-between p-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="neutral">{r.category}</Badge>
                    {r.urgency === 'P0_URGENT' && <Badge variant="rose">Urgent</Badge>}
                    {r.originalLanguage === 'te' && <Badge variant="sky">Telugu Voice</Badge>}
                  </div>
                  <StatusPill status={r.status} />
                </div>

                <h3 className="mt-3 text-base font-bold text-slate-900">{r.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{r.description}</p>

                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-500">
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                    Zone: {r.locationUnknown ? 'Campus-Wide' : r.zones.join(' / ')}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1">Time: {r.lostDateWindow}</span>
                </div>

                <p className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-brand-700">
                  <Lock className="h-3 w-3" /> Owner contact & private ownership proofs hidden for safety
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="font-mono text-[11px] text-slate-400">{r.trackingCode}</span>
                <Link
                  to={`/report/found?category=${encodeURIComponent(r.category)}`}
                  className="btn-primary py-2 text-xs bg-emerald-600 hover:bg-emerald-700"
                >
                  I Found This Item
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
