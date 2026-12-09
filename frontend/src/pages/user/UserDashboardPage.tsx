import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  FileText,
  PackageCheck,
  PlusCircle,
  QrCode,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge, PrivacyShieldCallout, StatCard, StatusPill } from '../../components/ui/Primitives';

export const UserDashboardPage: React.FC = () => {
  const { currentUser, lostReports, matches, claims, drafts, notifications } = useApp();

  const myLost = lostReports.filter((r) => r.ownerId === currentUser.id || currentUser.role === 'student');
  const openMatches = matches.filter((m) => m.status === 'NEW');
  const activePickup = claims.find(
    (c) => (c.claimantId === currentUser.id || currentUser.role === 'student') && c.status === 'APPROVED_FOR_PICKUP'
  );
  const unreadNotifs = notifications.filter((n) => !n.read);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Welcome back, {currentUser.name.split(' ')[0]}
            </h1>
            <Badge variant="emerald">Trust {currentUser.trustScore}/100</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {currentUser.department} • Roll No <span className="font-mono font-semibold text-slate-700">{currentUser.rollNo}</span> • {currentUser.karmaPoints} Good Samaritan Karma
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link to="/report/lost" className="btn-primary">
            <PlusCircle className="h-4 w-4" /> Report Lost Item
          </Link>
          <Link to="/report/found" className="btn-secondary">
            <PackageCheck className="h-4 w-4 text-emerald-600" /> Report Found Item
          </Link>
        </div>
      </div>

      {/* Urgent Pickup Banner */}
      {activePickup && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-white to-brand-50/40 p-5 shadow-soft">
          <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm">
                <QrCode className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="emerald">Approved — Ready for Pickup</Badge>
                  <span className="font-mono text-xs font-semibold text-slate-500">{activePickup.assetTagCode}</span>
                </div>
                <h2 className="mt-1 text-base font-bold text-slate-900">{activePickup.itemLabel}</h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Held at <strong>{activePickup.deskName}</strong> ({activePickup.shelfBinCode}). Bring physical College ID & open your rotating Pickup QR.
                </p>
              </div>
            </div>
            <Link to="/recovery" className="btn-primary shrink-0 bg-emerald-600 hover:bg-emerald-700">
              Open Live Pickup QR <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active Lost Reports"
          value={myLost.filter((r) => r.status !== 'CLOSED' && r.status !== 'RECOVERED').length}
          sublabel={`${drafts.length} saved draft(s) ready to resume`}
          icon={<FileText className="h-5 w-5" />}
          accent="brand"
        />
        <StatCard
          label="Potential Matches"
          value={openMatches.length}
          sublabel="Private blind verification ready"
          icon={<Sparkles className="h-5 w-5" />}
          accent="amber"
        />
        <StatCard
          label="Approved Pickups"
          value={claims.filter((c) => c.status === 'APPROVED_FOR_PICKUP').length}
          sublabel="Live rotating QR available"
          icon={<ShieldCheck className="h-5 w-5" />}
          accent="emerald"
        />
        <StatCard
          label="Unread Alerts"
          value={unreadNotifs.length}
          sublabel="Synced to email & backup contact"
          icon={<Bell className="h-5 w-5" />}
          accent="rose"
        />
      </div>

      {/* Main Split Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Potential Matches Preview */}
        <div className="space-y-4 lg:col-span-2">
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900">Action Required: Potential Blind Matches</h2>
                <p className="text-xs text-slate-500">
                  Clues stay sealed until you answer private verification prompts.
                </p>
              </div>
              <Link to="/matches" className="text-xs font-semibold text-brand-600 hover:underline">
                View all →
              </Link>
            </div>

            <div className="mt-4 space-y-3">
              {matches.slice(0, 3).map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="brand">{m.compositeScore}% Match</Badge>
                      <StatusPill status={m.status} />
                      {m.crossLingualMatched && <Badge variant="sky">Telugu ↔ English</Badge>}
                    </div>
                    <p className="mt-1.5 text-sm font-bold text-slate-900">{m.lostTitle}</p>
                    <p className="text-xs text-slate-500">
                      Matched with: {m.foundCoarseLabel} • {m.createdAt}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Link to={`/matches/${m.id}`} className="btn-secondary py-2 text-xs">
                      Details
                    </Link>
                    {m.status === 'NEW' && (
                      <Link to={`/verification/${m.id}`} className="btn-primary py-2 text-xs">
                        Verify Ownership
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent My Reports */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Your Recent Reports</h2>
              <Link to="/my-reports" className="text-xs font-semibold text-brand-600 hover:underline">
                Manage reports & drafts →
              </Link>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {myLost.slice(0, 4).map((r) => (
                <div key={r.id} className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-500">{r.trackingCode}</span>
                      <StatusPill status={r.status} />
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{r.title}</p>
                    <p className="text-xs text-slate-500">
                      {r.locationUnknown ? 'Location unsure (Campus-wide search)' : r.zones.join(', ')} • {r.createdAt}
                    </p>
                  </div>
                  <Link to="/my-reports" className="text-xs font-semibold text-brand-600 hover:underline">
                    Open →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Sidebar Cards */}
        <div className="space-y-4">
          {/* Lost-Phone Paradox Status */}
          <div className="card-surface p-5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900">Lost-Phone Safety Active</h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
              If your phone goes missing, urgent alerts & Pickup QRs route automatically to:
            </p>
            <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 p-3 text-xs">
              <p className="truncate font-medium text-slate-800">{currentUser.altRecoveryEmail}</p>
              <p className="truncate font-mono text-slate-600">{currentUser.altPhone}</p>
            </div>
            <Link to="/settings" className="mt-3 inline-block text-xs font-semibold text-brand-600 hover:underline">
              Update backup contacts →
            </Link>
          </div>

          {/* Pre-Registered Belongings */}
          <div className="card-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                <Tag className="h-4 w-4 text-brand-600" /> Pre-Registered Items
              </h3>
              <Link to="/settings" className="text-xs font-semibold text-brand-600 hover:underline">
                + Add
              </Link>
            </div>
            <p className="mt-1 text-xs text-slate-500">One-tap reporting if any of these go missing.</p>
            <div className="mt-3 space-y-2">
              {currentUser.registeredBelongings.slice(0, 3).map((b) => (
                <div key={b.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-800">{b.label}</p>
                    <p className="font-mono text-[11px] text-slate-500">{b.qrTagCode}</p>
                  </div>
                  <Link
                    to={`/report/lost?preset=${encodeURIComponent(b.id)}`}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-600 ring-1 ring-slate-200 hover:bg-rose-50"
                  >
                    Mark Lost
                  </Link>
                </div>
              ))}
            </div>
          </div>

          {/* Drafts Quick Card */}
          {drafts.length > 0 && (
            <div className="card-surface border-amber-200 bg-amber-50/40 p-5">
              <div className="flex items-center gap-2 text-amber-900">
                <Clock className="h-4 w-4 text-amber-600" />
                <h3 className="text-sm font-bold">{drafts.length} Unfinished Draft(s)</h3>
              </div>
              <p className="mt-1 text-xs text-amber-800">
                Saved safely on this device. Resume anytime without re-typing.
              </p>
              <Link to="/my-reports?tab=drafts" className="btn-secondary mt-3 w-full py-2 text-xs">
                Resume Saved Drafts
              </Link>
            </div>
          )}

          <PrivacyShieldCallout message="Never pay money to anyone claiming to hold your item. All verified handovers happen free at 24×7 Campus Security Desks." />
        </div>
      </div>
    </div>
  );
};
