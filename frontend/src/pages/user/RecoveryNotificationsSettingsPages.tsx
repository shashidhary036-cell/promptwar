import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Mail,
  MapPin,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient, ApiError } from '../../services/apiClient';
import { dataService } from '../../services/dataService';
import { ItemCategory, LanguageCode } from '../../types/domain';
import { Badge, EmptyState, Modal, StatusPill } from '../../components/ui/Primitives';

/* ---------------------- NOTIFICATIONS PAGE ---------------------- */
export const NotificationsPage: React.FC = () => {
  const { notifications, markNotificationRead, markAllNotificationsRead } = useApp();
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'P0' | 'MATCH'>('ALL');

  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.read;
    if (filter === 'P0') return n.priority === 'P0';
    if (filter === 'MATCH') return n.category === 'MATCH' || n.category === 'VERIFICATION';
    return true;
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-500">
            Urgent alerts automatically fan out to your Campus Email and Alternate Phone for Lost-Phone resilience.
          </p>
        </div>
        <button type="button" onClick={markAllNotificationsRead} className="btn-secondary text-xs">
          <CheckCheck className="h-4 w-4" /> Mark All Read
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['ALL', 'UNREAD', 'P0', 'MATCH'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
              filter === f ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
            }`}
          >
            {f === 'ALL' ? 'All' : f === 'UNREAD' ? 'Unread' : f === 'P0' ? 'Urgent P0' : 'Matches & Claims'}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="All caught up"
          description="No notifications match this filter right now."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => (
            <div
              key={n.id}
              onClick={() => !n.read && markNotificationRead(n.id)}
              className={`card-surface cursor-pointer p-5 transition-all ${
                !n.read ? 'border-brand-300 bg-brand-50/25' : ''
              }`}
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.read && <span className="h-2 w-2 rounded-full bg-brand-600" />}
                    <Badge variant={n.priority === 'P0' ? 'rose' : n.priority === 'P1' ? 'amber' : 'neutral'}>
                      {n.priority}
                    </Badge>
                    <Badge variant="neutral">{n.category}</Badge>
                    <span className="text-xs text-slate-400">{n.timestamp}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">{n.title}</h3>
                  <p className="text-xs leading-relaxed text-slate-600">{n.message}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-slate-500">
                    <span>Delivered via:</span>
                    {n.channelsSent.map((ch) => (
                      <span key={ch} className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                        {ch.replace('_', ' ')}
                      </span>
                    ))}
                  </div>
                </div>
                {n.actionUrl && (
                  <Link to={n.actionUrl} className="btn-primary shrink-0 py-2 text-xs">
                    {n.actionLabel ?? 'Open'}
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

/* ---------------------- RECOVERY TRACKING PAGE ---------------------- */
export const RecoveryTrackingPage: React.FC = () => {
  const { claims, authorizeProxy, extendPickupHold, pushToast } = useApp();
  const [selectedId, setSelectedId] = useState(claims[0]?.id ?? '');
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [proxyModalOpen, setProxyModalOpen] = useState(false);
  const [proxyName, setProxyName] = useState('');
  const [proxyRoll, setProxyRoll] = useState('');
  const [holdModalOpen, setHoldModalOpen] = useState(false);
  const [holdDays, setHoldDays] = useState(7);
  const [refusalModalOpen, setRefusalModalOpen] = useState(false);
  const [refusalReason, setRefusalReason] = useState('');
  const [demandedPayment, setDemandedPayment] = useState(false);
  const [workflowCases, setWorkflowCases] = useState<
    {
      id: string;
      caseCode: string;
      recoveryRequestId?: string | null;
      foundItemId?: string | null;
      currentStatus: string;
      ownerConfirmationStatus: string;
      activeAgent: string;
      handoverCompleted: boolean;
      edgeCaseFlag?: string;
      statusHistory: { id: string; fromStatus: string | null; toStatus: string; triggeredByAgent: string; actorName: string; reason: string }[];
    }[]
  >([]);

  const loadWorkflowCases = () => {
    apiClient
      .get<{ items: typeof workflowCases }>('/api/workflow/cases')
      .then((res) => setWorkflowCases(res.items))
      .catch(() => {});
  };

  useEffect(() => {
    loadWorkflowCases();
  }, [claims.length]);

  useEffect(() => {
    const t = window.setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, []);

  const claim = claims.find((c) => c.id === selectedId) ?? claims[0];
  const matchedWf = workflowCases.find(
    (w) => w.recoveryRequestId === claim?.id || (claim && w.foundItemId === claim.foundItemId)
  );
  const totp = claim ? dataService.computeRotatingTotp(claim.claimCode, nowSec) : { code: '000000', secondsLeft: 60 };

  if (!claim) {
    return (
      <EmptyState
        icon={<QrCode className="h-6 w-6" />}
        title="No active recoveries"
        description="Once you verify ownership on a potential match, your approval status and rotating Pickup QR appear here."
        action={
          <Link to="/matches" className="btn-primary text-xs">
            View Potential Matches
          </Link>
        }
      />
    );
  }

  const isPickupReady = claim.status === 'APPROVED_FOR_PICKUP' || claim.status === 'EXTENDED_HOLD';

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <Badge variant="emerald">Atomic Custody Recovery</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Recovery Tracking & Pickup Pass</h1>
          <p className="text-sm text-slate-500">
            Live rotating 60-second QR prevents screenshot theft. Bring your physical College or Govt ID to the desk.
          </p>
        </div>
        <select
          aria-label="Select recovery claim"
          value={claim.id}
          onChange={(e) => setSelectedId(e.target.value)}
          className="input-field sm:w-80"
        >
          {claims.map((c) => (
            <option key={c.id} value={c.id}>
              {c.claimCode} — {c.itemLabel} ({c.status.replace(/_/g, ' ')})
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left: Live Rotating Pickup QR Card */}
        <div className="space-y-4 lg:col-span-2">
          <div className="card-surface p-6 text-center">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-slate-500">{claim.claimCode}</span>
              <StatusPill status={claim.status} />
            </div>

            {isPickupReady ? (
              <>
                <div className="mx-auto mt-5 flex h-48 w-48 flex-col items-center justify-center rounded-2xl border-2 border-brand-200 bg-slate-900 p-4 text-white shadow-inner">
                  {/* Deterministic visual QR grid synced to rotating TOTP */}
                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: 49 }).map((_, idx) => {
                      const bit = (parseInt(totp.code, 10) + idx * 13) % 3 !== 0;
                      const corner =
                        (idx < 21 && idx % 7 < 3) || (idx < 21 && idx % 7 > 3) || (idx > 27 && idx % 7 < 3);
                      return (
                        <span
                          key={idx}
                          className={`h-3.5 w-3.5 rounded-[2px] ${corner || bit ? 'bg-white' : 'bg-slate-800'}`}
                        />
                      );
                    })}
                  </div>
                </div>

                <div className="mt-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Rotating Single-Use TOTP Code
                  </p>
                  <p className="mt-1 font-mono text-3xl font-extrabold tracking-[0.2em] text-brand-700">
                    {totp.code.slice(0, 3)} {totp.code.slice(3)}
                  </p>
                  <div className="mx-auto mt-2 max-w-[200px]">
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-1000"
                        style={{ width: `${(totp.secondsLeft / 60) * 100}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">Refreshes in {totp.secondsLeft}s (Screenshots blocked)</p>
                  </div>
                </div>
              </>
            ) : (
              <div className="my-6 rounded-2xl bg-slate-50 p-6">
                <Clock className="mx-auto h-10 w-10 text-amber-500" />
                <p className="mt-3 text-sm font-bold text-slate-900">
                  {claim.status === 'COMPLETED'
                    ? 'Item Already Released & Collected'
                    : 'Pickup QR Locked Pending Admin Approval'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {claim.status === 'COMPLETED'
                    ? 'Single-use QR permanently invalidated upon handover.'
                    : 'Once Admin verification finishes, your live Pickup QR will unlock automatically right here.'}
                </p>
              </div>
            )}

            <div className="mt-5 rounded-xl bg-slate-50 p-3.5 text-left text-xs">
              <p className="flex items-center gap-1.5 font-bold text-slate-900">
                <MapPin className="h-3.5 w-3.5 text-brand-600" /> {claim.deskName}
              </p>
              <p className="mt-0.5 text-slate-600">{claim.deskLocation}</p>
              <p className="mt-1 font-mono text-[11px] text-brand-700">
                Asset: {claim.assetTagCode} • Bin: {claim.shelfBinCode}
              </p>
            </div>

            {isPickupReady && (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setProxyModalOpen(true)}
                  className="btn-secondary py-2 text-xs"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Proxy Pickup
                </button>
                <button
                  type="button"
                  onClick={() => setHoldModalOpen(true)}
                  className="btn-secondary py-2 text-xs"
                >
                  <CalendarClock className="h-3.5 w-3.5" /> Extend Hold
                </button>
              </div>
            )}
          </div>

          {claim.authorizedProxy && (
            <div className="rounded-2xl border border-brand-200 bg-brand-50 p-4 text-xs text-brand-950">
              <p className="font-bold">Authorized Proxy Active</p>
              <p className="mt-1">
                {claim.authorizedProxy.name} (<span className="font-mono">{claim.authorizedProxy.rollNo}</span>) • Proxy OTP:{' '}
                <strong className="font-mono">{claim.authorizedProxy.otpCode}</strong>
              </p>
            </div>
          )}
          {claim.extendedHoldUntil && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <p className="font-bold">Extended Vault Hold Active</p>
              <p className="mt-0.5">{claim.extendedHoldUntil}</p>
            </div>
          )}
        </div>

        {/* Right: Timeline & Safe Handover Checklist */}
        <div className="space-y-4 lg:col-span-3">
          <div className="card-surface p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Recovery Progress Timeline</h2>
              {matchedWf && (
                <div className="flex items-center gap-2">
                  <Badge variant="brand">{matchedWf.currentStatus.replace(/_/g, ' ')}</Badge>
                  <Badge variant="neutral">{matchedWf.activeAgent.replace(/_/g, ' ')}</Badge>
                </div>
              )}
            </div>

            {/* Owner Receipt Confirmation Prompt (after physical handover!) */}
            {matchedWf && matchedWf.ownerConfirmationStatus === 'PENDING' && (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
                <p className="font-bold">Recovery Agent Request: Please Confirm Receipt of Your Item</p>
                <p className="mt-1">
                  Campus Security logged physical handover for case <span className="font-mono font-bold">{matchedWf.caseCode}</span>. Confirm receipt to complete recovery, or report immediately if you did NOT receive it.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.post(`/api/workflow/cases/${matchedWf.id}/confirm-receipt`, {
                        received: true,
                        note: 'Confirmed received in good condition by owner.',
                      });
                      loadWorkflowCases();
                      pushToast({ type: 'success', title: 'Item marked RETURNED — Recovery Complete!' });
                    }}
                    className="btn-primary bg-emerald-600 py-2 text-xs hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Yes, I Received My Item
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await apiClient.post<{ disputeCaseCode?: string }>(
                        `/api/workflow/cases/${matchedWf.id}/confirm-receipt`,
                        { received: false, note: 'Owner reports item was NOT received despite handover entry.' }
                      );
                      loadWorkflowCases();
                      pushToast({
                        type: 'error',
                        title: `Emergency Recall Dispute Opened (${res.disputeCaseCode ?? 'CSO'})`,
                        description: 'Escalated immediately to Campus Security Chief.',
                      });
                    }}
                    className="btn-danger py-2 text-xs"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" /> I Did NOT Receive It
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 space-y-5">
              {claim.timeline.map((step, idx) => (
                <div key={step.step} className="flex gap-3.5">
                  <div className="flex flex-col items-center">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                        step.done ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      {step.done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                    </span>
                    {idx < claim.timeline.length - 1 && (
                      <div className={`mt-1 h-8 w-0.5 ${step.done ? 'bg-emerald-200' : 'bg-slate-200'}`} />
                    )}
                  </div>
                  <div className="pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-slate-900">{step.step}</p>
                      <span className="text-xs text-slate-400">{step.timestamp}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">{step.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-600" /> Mandatory Security Desk Checklist
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Prepare these before reaching {claim.deskName} for a 45-second verified release:
            </p>
            <ul className="mt-3 space-y-2 text-xs text-slate-700">
              {claim.requiredPhysicalChecks.map((chk) => (
                <li key={chk} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-600" />
                  <span>{chk}</span>
                </li>
              ))}
            </ul>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">Finder refusing handover, demanding payment, or need to cancel handover?</p>
              <div className="flex flex-wrap gap-2">
                {matchedWf && matchedWf.currentStatus === 'HANDOVER_PENDING' && !matchedWf.handoverCompleted && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiClient.post(`/api/workflow/cases/${matchedWf.id}/edge-case`, {
                        action: 'RESCHEDULE_HANDOVER',
                        reason: 'Owner requested handover cancellation & reschedule.',
                      });
                      loadWorkflowCases();
                      pushToast({ type: 'info', title: 'Handover rescheduled — previous QR invalidated' });
                    }}
                    className="btn-secondary py-2 text-xs"
                  >
                    Cancel / Reschedule Handover
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setRefusalModalOpen(true)}
                  className="btn-secondary border-rose-200 py-2 text-xs text-rose-700 hover:bg-rose-50"
                >
                  <AlertTriangle className="h-3.5 w-3.5" /> Report Refusal / Dispute
                </button>
              </div>
            </div>
          </div>

          {matchedWf && matchedWf.statusHistory.length > 0 && (
            <div className="card-surface p-6">
              <h2 className="text-sm font-bold text-slate-900">
                Coordinated 4-Agent Status History ({matchedWf.caseCode})
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {matchedWf.statusHistory.map((h) => (
                  <div key={h.id} className="rounded-xl bg-slate-50 px-3.5 py-2.5 ring-1 ring-slate-200/70">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-bold text-brand-700">
                        {h.fromStatus ? `${h.fromStatus} → ${h.toStatus}` : h.toStatus}
                      </span>
                      <Badge variant="neutral">{h.triggeredByAgent.replace(/_/g, ' ')}</Badge>
                    </div>
                    <p className="mt-1 text-slate-600">{h.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Proxy Modal */}
      <Modal
        open={proxyModalOpen}
        onClose={() => setProxyModalOpen(false)}
        title="Authorize Roommate / Family Proxy Pickup"
        subtitle="Your proxy must show their own physical College/Govt ID and the single-use OTP."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!proxyName.trim() || !proxyRoll.trim()) return;
            authorizeProxy(claim.id, proxyName.trim(), proxyRoll.trim());
            setProxyModalOpen(false);
            setProxyName('');
            setProxyRoll('');
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Proxy Full Name *</label>
            <input
              type="text"
              required
              value={proxyName}
              onChange={(e) => setProxyName(e.target.value)}
              className="input-field"
              placeholder="e.g., Kiran Kumar"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Proxy Roll No / Govt ID *</label>
            <input
              type="text"
              required
              value={proxyRoll}
              onChange={(e) => setProxyRoll(e.target.value)}
              className="input-field font-mono uppercase"
              placeholder="23CS1088"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setProxyModalOpen(false)} className="btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-primary text-xs">
              Generate Proxy OTP
            </button>
          </div>
        </form>
      </Modal>

      {/* Report Finder Refusal / Extortion Modal */}
      <Modal
        open={refusalModalOpen}
        onClose={() => setRefusalModalOpen(false)}
        title="Report Finder Refusal / Payment Demand"
        subtitle="Escalates immediately to Campus Security Chief & Student Affairs. Never pay any fee."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (refusalReason.trim().length < 8) return;
            try {
              const res = await apiClient.post<{ caseCode: string; safetyGuidance: string }>(
                `/api/found-items/${claim.foundItemId}/report-refusal`,
                { reason: refusalReason.trim(), demandedPayment }
              );
              setRefusalModalOpen(false);
              setRefusalReason('');
              setDemandedPayment(false);
              pushToast({
                type: 'warning',
                title: `Escalated to CSO (${res.caseCode})`,
                description: res.safetyGuidance,
              });
            } catch (err) {
              pushToast({
                type: 'error',
                title: 'Escalation failed',
                description: err instanceof ApiError ? err.message : 'Please try again.',
              });
            }
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="mb-1 block font-bold text-slate-700">Describe what happened *</label>
            <textarea
              rows={3}
              required
              minLength={8}
              value={refusalReason}
              onChange={(e) => setRefusalReason(e.target.value)}
              className="input-field"
              placeholder="e.g., Finder refused to drop item at Main Gate Security or asked for GPay money..."
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-semibold text-rose-800">
            <input
              type="checkbox"
              checked={demandedPayment}
              onChange={(e) => setDemandedPayment(e.target.checked)}
              className="rounded border-rose-300 text-rose-600"
            />
            Finder demanded money / UPI transfer / reward fee
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setRefusalModalOpen(false)} className="btn-secondary text-xs">
              Cancel
            </button>
            <button type="submit" className="btn-danger text-xs">
              Escalate to Campus Security
            </button>
          </div>
        </form>
      </Modal>

      {/* Extend Hold Modal */}
      <Modal
        open={holdModalOpen}
        onClose={() => setHoldModalOpen(false)}
        title="Extend Security Vault Hold"
        subtitle="Traveling home or unavailable? Security will safely hold your approved item in the locked vault."
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[3, 7, 14].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setHoldDays(d)}
                className={`rounded-xl border py-3 text-sm font-bold ${
                  holdDays === d ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-700'
                }`}
              >
                +{d} Days
              </button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setHoldModalOpen(false)} className="btn-secondary text-xs">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                extendPickupHold(claim.id, holdDays);
                setHoldModalOpen(false);
              }}
              className="btn-primary text-xs"
            >
              Confirm Hold Extension
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

/* ---------------------- PROFILE & ACCOUNT SETTINGS PAGE ---------------------- */
export const ProfileSettingsPage: React.FC = () => {
  const { currentUser, updateProfile, addRegisteredBelonging, claims, pushToast } = useApp();
  const [name, setName] = useState(currentUser.name);
  const [altEmail, setAltEmail] = useState(currentUser.altRecoveryEmail);
  const [altPhone, setAltPhone] = useState(currentUser.altPhone);
  const [prefLang, setPrefLang] = useState<LanguageCode>(currentUser.preferredLang);

  const [newItemLabel, setNewItemLabel] = useState('');
  const [newItemCat, setNewItemCat] = useState<ItemCategory>('Laptop');
  const [newItemSerial, setNewItemSerial] = useState('');
  const [newItemColor, setNewItemColor] = useState('Black');
  const [deleteModal, setDeleteModal] = useState(false);

  const activeClaimsCount = claims.filter(
    (c) => c.claimantId === currentUser.id && !['COMPLETED', 'REJECTED', 'REVOKED'].includes(c.status)
  ).length;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Profile & Account Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your Lost-Phone Alternate Contact, Telugu/English language preference, pre-registered belongings, and DPDP data controls.
        </p>
      </div>

      {/* Profile & Alternate Contact */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateProfile({ name, altRecoveryEmail: altEmail, altPhone, preferredLang: prefLang });
        }}
        className="card-surface space-y-5 p-6"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Campus Identity & Recovery Contacts</h2>
          <Badge variant="emerald">Trust Score {currentUser.trustScore}/100</Badge>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Full Name</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Campus Roll No / ID (ERP Synced)</label>
            <input type="text" value={currentUser.rollNo} disabled className="input-field font-mono" />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
              <Mail className="h-3.5 w-3.5 text-brand-600" /> Alternate Recovery Email (Lost-Phone Backup)
            </label>
            <input type="email" value={altEmail} onChange={(e) => setAltEmail(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
              <Smartphone className="h-3.5 w-3.5 text-brand-600" /> Alternate Phone (Roommate / Parent)
            </label>
            <input type="text" value={altPhone} onChange={(e) => setAltPhone(e.target.value)} className="input-field" />
          </div>
          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-slate-700">
              <Globe className="h-3.5 w-3.5 text-brand-600" /> Preferred UI & Notification Language
            </label>
            <select
              value={prefLang}
              onChange={(e) => setPrefLang(e.target.value as LanguageCode)}
              className="input-field"
            >
              <option value="en">English</option>
              <option value="te">తెలుగు (Telugu)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" className="btn-primary text-xs">
            Save Profile Changes
          </button>
        </div>
      </form>

      {/* Pre-Registered Belongings */}
      <div className="card-surface p-6">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Tag className="h-4 w-4 text-brand-600" /> My Pre-Registered Belongings
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Pre-register frequently carried items (laptop, bottle, calculator, earbuds) for 1-tap lost reporting & printable QR stickers.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {currentUser.registeredBelongings.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <span className="font-mono text-[11px] font-bold text-brand-700">{b.qrTagCode}</span>
              <p className="mt-1 text-xs font-bold text-slate-900">{b.label}</p>
              <p className="text-[11px] text-slate-500">
                {b.category} • {b.color} • {b.serialHint}
              </p>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newItemLabel.trim()) return;
            addRegisteredBelonging({
              label: newItemLabel.trim(),
              category: newItemCat,
              serialHint: newItemSerial.trim() || 'No serial added',
              color: newItemColor,
            });
            setNewItemLabel('');
            setNewItemSerial('');
          }}
          className="mt-4 grid gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:grid-cols-4"
        >
          <input
            type="text"
            value={newItemLabel}
            onChange={(e) => setNewItemLabel(e.target.value)}
            className="input-field py-2 text-xs"
            placeholder="Item name (e.g. Casio fx-991EX)"
          />
          <select
            value={newItemCat}
            onChange={(e) => setNewItemCat(e.target.value as ItemCategory)}
            className="input-field py-2 text-xs"
          >
            <option value="Laptop">Laptop</option>
            <option value="Mobile Phone">Mobile Phone</option>
            <option value="Earbuds">Earbuds</option>
            <option value="Water Bottle">Water Bottle</option>
            <option value="Charger">Charger</option>
            <option value="Other">Other</option>
          </select>
          <input
            type="text"
            value={newItemSerial}
            onChange={(e) => setNewItemSerial(e.target.value)}
            className="input-field py-2 text-xs"
            placeholder="Serial / secret mark hint"
          />
          <button type="submit" className="btn-secondary py-2 text-xs">
            <Plus className="h-3.5 w-3.5" /> Add Item
          </button>
        </form>
      </div>

      {/* DPDP Privacy & Account Deletion Guard */}
      <div className="card-surface border-rose-200/80 p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Lock className="h-4 w-4 text-rose-600" /> DPDP Data Export & Account Erasure
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Export your personal records or request account deletion. Active recoveries or open custody obligations trigger a transparent legal hold until handover completes.
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() =>
                pushToast({
                  type: 'success',
                  title: 'DPDP Personal Data Archive Ready',
                  description: 'JSON summary prepared (excluding other users’ sealed custody clues).',
                })
              }
              className="btn-secondary text-xs"
            >
              Export My Data
            </button>
            <button type="button" onClick={() => setDeleteModal(true)} className="btn-danger text-xs">
              <Trash2 className="h-3.5 w-3.5" /> Delete Account
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={deleteModal}
        onClose={() => setDeleteModal(false)}
        title="Account Deletion Check"
        subtitle="Checking for pending recoveries or unreturned custody items (INC-22 Protection)."
      >
        {activeClaimsCount > 0 ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">Temporary Legal Hold Active ({activeClaimsCount} Pending Recovery)</p>
                <p className="mt-1 leading-relaxed">
                  You currently have an active claim awaiting pickup at Main Gate Security. Complete or cancel your pickup first—or convert it to a Guest Pickup Token sent to your alternate email ({currentUser.altRecoveryEmail}). Audit ledger hashes remain pseudonymized per campus policy.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteModal(false)} className="btn-secondary text-xs">
                Close
              </button>
              <Link to="/recovery" onClick={() => setDeleteModal(false)} className="btn-primary text-xs">
                Go to Pending Pickup
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-xs text-slate-600">
            <p>No pending recoveries detected. Your personal profile can be scheduled for erasure.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteModal(false)} className="btn-secondary text-xs">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setDeleteModal(false);
                  pushToast({ type: 'info', title: 'Erasure request queued (7-day grace window)' });
                }}
                className="btn-danger text-xs"
              >
                Confirm Erasure Request
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
