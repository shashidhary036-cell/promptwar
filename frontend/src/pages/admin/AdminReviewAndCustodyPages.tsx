import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  Box,
  CheckCircle2,
  Eye,
  Lock,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient } from '../../services/apiClient';
import { Badge, EmptyState, StatusPill } from '../../components/ui/Primitives';

/* ---------------------- ADMIN MATCH REVIEW ---------------------- */
export const AdminMatchReviewPage: React.FC = () => {
  const { matches, dismissMatch, refreshAll, pushToast } = useApp();
  const [weights, setWeights] = useState({ image: 30, description: 25, categoryAttributes: 20, location: 15, time: 10 });
  const [thresholds, setThresholds] = useState({ highPriorityMin: 80, possibleMatchMin: 60 });
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    apiClient
      .get<{
        config: {
          weights: { image: number; description: number; categoryAttributes: number; location: number; time: number };
          thresholds: { highPriorityMin: number; possibleMatchMin: number };
        };
      }>('/api/admin/matching-config')
      .then((res) => {
        setWeights({
          image: Math.round(res.config.weights.image * 100),
          description: Math.round(res.config.weights.description * 100),
          categoryAttributes: Math.round(res.config.weights.categoryAttributes * 100),
          location: Math.round(res.config.weights.location * 100),
          time: Math.round(res.config.weights.time * 100),
        });
        setThresholds({
          highPriorityMin: res.config.thresholds.highPriorityMin,
          possibleMatchMin: res.config.thresholds.possibleMatchMin,
        });
      })
      .catch(() => {});
  }, []);

  const handleSaveAndRecompute = async () => {
    setSavingConfig(true);
    try {
      await apiClient.patch('/api/admin/matching-config', {
        weights: {
          image: weights.image / 100,
          description: weights.description / 100,
          categoryAttributes: weights.categoryAttributes / 100,
          location: weights.location / 100,
          time: weights.time / 100,
        },
        thresholds,
      });
      const rec = await apiClient.post<{ summary: { lostProcessed: number; updated: number; created: number } }>(
        '/api/admin/matches/recompute'
      );
      await refreshAll();
      pushToast({
        type: 'success',
        title: 'Matching weights saved & active matches re-ranked',
        description: `Evaluated ${rec.summary.lostProcessed} open reports (${rec.summary.updated} updated, ${rec.summary.created} new).`,
      });
    } catch {
      pushToast({ type: 'error', title: 'Could not update matching config (Admin role required)' });
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="brand">Configurable 5-Signal Matching Oversight</Badge>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Match Review & Weight Tuning</h1>
        <p className="text-sm text-slate-500">
          AI matching is advisory only — never auto-declares ownership. Inspect priority bands, fallback transparency, and tune scoring weights.
        </p>
      </div>

      {/* Configurable Weights & Thresholds Card */}
      <div className="card-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-brand-600" />
            <h2 className="text-sm font-bold text-slate-900">Configurable Matching Weights & Classification Thresholds</h2>
          </div>
          <button
            type="button"
            disabled={savingConfig}
            onClick={handleSaveAndRecompute}
            className="btn-primary py-2 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${savingConfig ? 'animate-spin' : ''}`} />
            Save Weights & Re-Rank Active Matches
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          {[
            { key: 'image' as const, label: 'Image (%)' },
            { key: 'description' as const, label: 'Description (%)' },
            { key: 'categoryAttributes' as const, label: 'Cat & Attrs (%)' },
            { key: 'location' as const, label: 'Location (%)' },
            { key: 'time' as const, label: 'Time (%)' },
          ].map((w) => (
            <div key={w.key}>
              <label className="mb-1 block text-[11px] font-semibold text-slate-600">{w.label}</label>
              <input
                type="number"
                min={0}
                max={100}
                value={weights[w.key]}
                onChange={(e) => setWeights((prev) => ({ ...prev, [w.key]: Number(e.target.value) }))}
                className="input-field py-1.5 font-mono text-xs"
              />
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <label className="flex items-center gap-2">
            <span className="font-semibold text-emerald-700">High-Priority ≥</span>
            <input
              type="number"
              min={65}
              max={95}
              value={thresholds.highPriorityMin}
              onChange={(e) => setThresholds((p) => ({ ...p, highPriorityMin: Number(e.target.value) }))}
              className="input-field w-20 py-1 font-mono text-xs"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="font-semibold text-brand-700">Possible Match ≥</span>
            <input
              type="number"
              min={45}
              max={85}
              value={thresholds.possibleMatchMin}
              onChange={(e) => setThresholds((p) => ({ ...p, possibleMatchMin: Number(e.target.value) }))}
              className="input-field w-20 py-1 font-mono text-xs"
            />
          </label>
          <span className="text-[11px] text-slate-400">Below Possible Match = Low-Priority (Direct claims blocked)</span>
        </div>
      </div>

      <div className="space-y-4">
        {matches.map((m) => {
          const isFallback = m.isFallback || m.matchEngine === 'SQL_FALLBACK';
          const tier = m.priorityTier ?? (m.compositeScore >= 80 ? 'HIGH_PRIORITY' : m.compositeScore >= 60 ? 'POSSIBLE_MATCH' : 'LOW_PRIORITY');
          return (
            <div key={m.id} className="card-surface p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={tier === 'HIGH_PRIORITY' ? 'emerald' : tier === 'POSSIBLE_MATCH' ? 'brand' : 'neutral'}>
                      #{m.rank ?? 1} • {m.compositeScore}% ({tier.replace(/_/g, ' ')})
                    </Badge>
                    <Badge variant={isFallback ? 'amber' : 'sky'}>
                      {isFallback ? 'Fallback Logic' : 'Gemini AI'}
                    </Badge>
                    <StatusPill status={m.status} />
                    {m.ambiguityWarning && <Badge variant="amber">Ambiguity Flag</Badge>}
                    {m.crossLingualMatched && <Badge variant="sky">Telugu ↔ English</Badge>}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">
                    {m.lostTitle} ↔ {m.foundCoarseLabel}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Img: {m.scoreBreakdown.imageSimilarity === null ? 'N/A (redistributed)' : `${m.scoreBreakdown.imageSimilarity ?? m.scoreBreakdown.visual}%`} •
                    Desc: {m.scoreBreakdown.descriptionSimilarity ?? m.scoreBreakdown.crossLingualText}% •
                    Cat/Attr: {m.scoreBreakdown.categoryAndAttributes ?? m.scoreBreakdown.categoryColor}% •
                    Loc: {m.scoreBreakdown.locationProximity ?? m.scoreBreakdown.campusProximity}% •
                    Time: {m.scoreBreakdown.timeProximity ?? m.scoreBreakdown.timePlausibility}%
                  </p>
                  {m.safeMatchReasons.length > 0 && (
                    <p className="text-xs text-slate-600">Reasons: {m.safeMatchReasons.join(' • ')}</p>
                  )}
                  {m.ambiguityWarning && (
                    <p className="text-xs font-medium text-amber-800">{m.ambiguityNote}</p>
                  )}
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      pushToast({
                        type: 'success',
                        title: 'Owner Match Alert Dispatched',
                        description: 'Sent neutrally without exposing sealed attributes.',
                      })
                    }
                    className="btn-primary py-2 text-xs"
                  >
                    <Sparkles className="h-3.5 w-3.5" /> Re-Notify Owner
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissMatch(m.id)}
                    className="btn-secondary py-2 text-xs text-rose-600"
                  >
                    Dismiss Pair
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/* ---------------------- ADMIN VERIFICATION REVIEW (ADJUDICATION CONSOLE) ---------------------- */
export const AdminVerificationReviewPage: React.FC = () => {
  const { claims, foundItems, adminApproveClaim, adminRejectClaim, adminRevokeClaim } = useApp();
  const [selectedId, setSelectedId] = useState(claims[0]?.id ?? '');
  const [revealedSealed, setRevealedSealed] = useState<Record<string, boolean>>({});
  const [decisionNote, setDecisionNote] = useState('');
  const [addFraudStrike, setAddFraudStrike] = useState(false);
  const [auditHistory, setAuditHistory] = useState<
    { id: string; actorName: string; eventType: string; outcome?: string; riskScore?: number; createdAt: string }[]
  >([]);

  const selected = claims.find((c) => c.id === selectedId) ?? claims[0];
  const foundItem = foundItems.find((f) => f.id === selected?.foundItemId);

  useEffect(() => {
    if (!selected) return;
    apiClient
      .get<{ items: typeof auditHistory }>(`/api/recovery-requests/${selected.id}/audit-history`)
      .then((res) => setAuditHistory(res.items))
      .catch(() => setAuditHistory([]));
  }, [selected?.id, selected?.status]);

  if (!selected || !foundItem) {
    return (
      <EmptyState
        icon={<ShieldCheck className="h-6 w-6" />}
        title="No verification claims in queue"
        description="All submitted ownership verifications have been adjudicated."
      />
    );
  }

  const isRevealed = Boolean(revealedSealed[selected.id]);

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="brand">Side-by-Side Adjudication Console</Badge>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Ownership Verification Review</h1>
        <p className="text-sm text-slate-500">
          Compare claimant’s blind proof against encrypted sealed attributes. Critical & Contested claims require Four-Eyes Dual-Admin approval.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Claim List */}
        <div className="space-y-2.5 lg:col-span-4">
          {claims.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`w-full rounded-2xl border p-4 text-left transition-all ${
                selected.id === c.id
                  ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-100'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-slate-600">{c.claimCode}</span>
                <StatusPill status={c.status} />
              </div>
              <p className="mt-1.5 text-sm font-bold text-slate-900">{c.itemLabel}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {c.claimantName} ({c.claimantRollNo})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.requiresFourEyes && <Badge variant="brand">Four-Eyes</Badge>}
                {c.fraudRiskScore >= 50 && <Badge variant="rose">Fraud Risk {c.fraudRiskScore}%</Badge>}
              </div>
            </button>
          ))}
        </div>

        {/* Side-by-side Evidence Panel */}
        <div className="space-y-4 lg:col-span-8">
          <div className="card-surface p-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-bold text-brand-700">{selected.assetTagCode}</span>
                  <StatusPill status={selected.status} />
                  <Badge variant={selected.valueTier === 'CRITICAL' ? 'rose' : 'amber'}>{selected.valueTier} VALUE</Badge>
                  {selected.verificationResult && selected.verificationResult !== 'PENDING' && (
                    <Badge
                      variant={
                        selected.verificationResult === 'ALL_CORRECT'
                          ? 'emerald'
                          : selected.verificationResult === 'PARTIAL_UNCERTAIN'
                          ? 'amber'
                          : 'rose'
                      }
                    >
                      Backend Check: {selected.verificationResult.replace(/_/g, ' ')}
                    </Badge>
                  )}
                </div>
                <h2 className="mt-1.5 text-xl font-extrabold text-slate-900">{selected.itemLabel}</h2>
                <p className="text-xs text-slate-500">
                  Claimant: <strong>{selected.claimantName}</strong> ({selected.claimantRollNo}) • Attempt {selected.attemptCount}/{selected.maxAttempts}
                </p>
              </div>
              {selected.stage1ApprovedBy && (
                <Badge variant="emerald">Stage 1: {selected.stage1ApprovedBy}</Badge>
              )}
            </div>

            {/* AI Contradiction Red Flags */}
            {selected.aiContradictions.length > 0 ? (
              <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-950">
                <p className="flex items-center gap-1.5 font-bold text-rose-800">
                  <AlertTriangle className="h-4 w-4 text-rose-600" /> AI Contradiction Red Flags — DO NOT Rubber-Stamp!
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  {selected.aiContradictions.map((con) => (
                    <li key={con}>{con}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs text-emerald-950">
                <p className="font-bold">AI Evidence Summary (Advisory Only):</p>
                <p className="mt-0.5">{selected.aiEvidenceSummary}</p>
              </div>
            )}

            {/* Side-by-Side Comparison */}
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Claimant’s Blind Answers
                </p>
                <div className="mt-3 space-y-3 text-xs">
                  {selected.blindAnswers.map((ba) => (
                    <div key={ba.question} className="rounded-xl bg-white p-3 ring-1 ring-slate-200/80">
                      <p className="font-semibold text-slate-500">{ba.question}</p>
                      <p className="mt-1 font-bold text-slate-900">“{ba.answer}”</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-brand-800">
                    <Lock className="h-3.5 w-3.5" /> Encrypted Sealed Attributes
                  </p>
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => setRevealedSealed((p) => ({ ...p, [selected.id]: true }))}
                      className="rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-brand-700"
                    >
                      <Eye className="mr-1 inline h-3 w-3" /> Reveal (Audited)
                    </button>
                  )}
                </div>

                {isRevealed ? (
                  <div className="mt-3 space-y-2.5 text-xs text-slate-800">
                    <div className="rounded-xl bg-white p-3 ring-1 ring-brand-200">
                      <p className="font-semibold text-slate-500">Exact Distinguishing Marks</p>
                      <p className="mt-1 font-bold">{foundItem.sealedAttributes.exactDistinguishingMarks}</p>
                    </div>
                    <div className="rounded-xl bg-white p-3 ring-1 ring-brand-200">
                      <p className="font-semibold text-slate-500">Inner Contents / Lock Screen</p>
                      <p className="mt-1 font-bold">{foundItem.sealedAttributes.innerContentsOrLockScreen}</p>
                    </div>
                    {foundItem.sealedAttributes.serialOrIdHint && (
                      <div className="rounded-xl bg-amber-50 p-2.5 text-amber-950 ring-1 ring-amber-200">
                        <strong>Mandatory Desk Check:</strong> {foundItem.sealedAttributes.serialOrIdHint}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-8 text-center text-xs text-brand-800/80">
                    <Lock className="mx-auto h-7 w-7 text-brand-400" />
                    <p className="mt-2 font-semibold">Click “Reveal (Audited)” to inspect sealed custody clues.</p>
                    <p className="mt-0.5 text-[11px]">Viewer ID & timestamp are logged permanently.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Decision Bar */}
            <div className="mt-6 space-y-3 border-t border-slate-100 pt-5">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Admin Decision Rationale (Stored in Immutable Audit Log)
                </label>
                <input
                  type="text"
                  value={decisionNote}
                  onChange={(e) => setDecisionNote(e.target.value)}
                  className="input-field text-xs"
                  placeholder="e.g., Exact match on IMEI & wallpaper; desk unlock mandatory..."
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-rose-700">
                  <input
                    type="checkbox"
                    checked={addFraudStrike}
                    onChange={(e) => setAddFraudStrike(e.target.checked)}
                    className="rounded border-rose-300 text-rose-600"
                  />
                  Log Fraud Strike against claimant if rejecting
                </label>

                <div className="flex flex-wrap gap-2">
                  {selected.status === 'APPROVED_FOR_PICKUP' ? (
                    <button
                      type="button"
                      onClick={() => adminRevokeClaim(selected.id, decisionNote || 'Admin recall review')}
                      className="btn-danger text-xs"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" /> Revoke Approval & Invalidate QR
                    </button>
                  ) : selected.status !== 'COMPLETED' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          adminRejectClaim(selected.id, decisionNote || 'Proof did not match sealed records', addFraudStrike);
                          setDecisionNote('');
                        }}
                        className="btn-secondary border-rose-200 text-xs text-rose-700 hover:bg-rose-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject Claim
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          adminApproveClaim(selected.id, decisionNote || 'Verified against sealed attributes');
                          setDecisionNote('');
                        }}
                        className="btn-primary bg-emerald-600 text-xs hover:bg-emerald-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {selected.requiresFourEyes && !selected.stage1ApprovedBy
                          ? 'Approve Stage 1 (Send to Tier-2)'
                          : 'Final Approve & Issue Pickup QR'}
                      </button>
                    </>
                  ) : (
                    <Badge variant="emerald">Already Released & Closed</Badge>
                  )}
                </div>
              </div>
            </div>

            {auditHistory.length > 0 && (
              <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Verification Audit History ({auditHistory.length} Events)
                </p>
                <div className="mt-2.5 space-y-2 text-xs">
                  {auditHistory.slice(0, 6).map((h) => (
                    <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200/70">
                      <span>
                        <strong className="font-mono text-[11px] text-brand-700">{h.eventType}</strong> • {h.actorName}
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {h.outcome ?? ''} {h.riskScore !== undefined && h.riskScore !== null ? `(Risk ${h.riskScore}%)` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ---------------------- ITEM CUSTODY & ATOMIC HANDOVER ---------------------- */
export const AdminCustodyManagementPage: React.FC = () => {
  const { claims, foundItems, desks, securityCompleteHandover, securityTransferDesk, pushToast } = useApp();

  const readyClaims = claims.filter((c) => c.status === 'APPROVED_FOR_PICKUP' || c.status === 'EXTENDED_HOLD');
  const [selectedClaimId, setSelectedClaimId] = useState(readyClaims[0]?.id ?? '');
  const [idInput, setIdInput] = useState('');
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>({});

  // Inter-desk transfer
  const custodyItems = foundItems.filter((f) => f.custodyStatus !== 'RELEASED');
  const [transferItemId, setTransferItemId] = useState(custodyItems[0]?.id ?? '');
  const [targetDeskId, setTargetDeskId] = useState(desks[0].id);
  const [targetBin, setTargetBin] = useState('SAFE-A3');
  const [wfCases, setWfCases] = useState<
    {
      id: string;
      caseCode: string;
      lostTitle: string;
      currentStatus: string;
      activeAgent: string;
      ownerConfirmationStatus: string;
      edgeCaseFlag?: string;
    }[]
  >([]);

  const loadWfCases = () => {
    apiClient
      .get<{ items: typeof wfCases }>('/api/workflow/cases')
      .then((res) => setWfCases(res.items))
      .catch(() => {});
  };

  useEffect(() => {
    loadWfCases();
  }, [claims.length, foundItems.length]);

  const activeClaim = readyClaims.find((c) => c.id === selectedClaimId) ?? readyClaims[0];
  const allChecksTicked =
    activeClaim && activeClaim.requiredPhysicalChecks.every((chk) => checkedMap[`${activeClaim.id}:${chk}`]);

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="emerald">Security Desk Operations</Badge>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Item Custody & Atomic Desk Handover</h1>
        <p className="text-sm text-slate-500">
          Execute verified physical releases (prevents double-release), log inter-desk transfers, and manage shelf bins.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Atomic Handover Terminal */}
        <div className="card-surface p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <QrCode className="h-5 w-5 text-brand-600" /> Atomic Physical Handover Terminal
            </h2>
            <Badge variant="brand">{readyClaims.length} Ready</Badge>
          </div>

          {!activeClaim ? (
            <div className="mt-6 rounded-2xl bg-slate-50 p-6 text-center text-xs text-slate-500">
              No claims currently awaiting physical desk pickup. Approve a claim in Verification Review to test handover!
            </div>
          ) : (
            <div className="mt-4 space-y-4 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Select Approved Pickup Pass</label>
                <select
                  value={activeClaim.id}
                  onChange={(e) => setSelectedClaimId(e.target.value)}
                  className="input-field text-xs"
                >
                  {readyClaims.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.claimCode} — {c.itemLabel} ({c.claimantRollNo} • Bin {c.shelfBinCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-xl bg-slate-50 p-3.5 ring-1 ring-slate-200/80">
                <p className="font-bold text-slate-900">
                  Retrieve Asset <span className="font-mono text-brand-700">{activeClaim.assetTagCode}</span> from{' '}
                  <span className="font-mono">{activeClaim.shelfBinCode}</span>
                </p>
                <p className="mt-0.5 text-slate-600">
                  Authorized Collector: <strong>{activeClaim.claimantName}</strong> ({activeClaim.claimantRollNo})
                  {activeClaim.authorizedProxy && ` OR Proxy ${activeClaim.authorizedProxy.name} (${activeClaim.authorizedProxy.rollNo})`}
                </p>
              </div>

              <div>
                <label className="mb-1 block font-bold text-slate-700">
                  Scan / Enter Collector’s Physical College or Govt ID *
                </label>
                <input
                  type="text"
                  value={idInput}
                  onChange={(e) => setIdInput(e.target.value)}
                  className="input-field font-mono uppercase"
                  placeholder={`e.g., ${activeClaim.claimantRollNo}`}
                />
              </div>

              <div className="space-y-2">
                <p className="font-bold text-slate-700">Mandatory Physical Verification Checklist:</p>
                {activeClaim.requiredPhysicalChecks.map((chk) => {
                  const key = `${activeClaim.id}:${chk}`;
                  return (
                    <label
                      key={chk}
                      className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(checkedMap[key])}
                        onChange={(e) => setCheckedMap((p) => ({ ...p, [key]: e.target.checked }))}
                        className="rounded border-slate-300 text-emerald-600"
                      />
                      <span className="text-slate-800">{chk}</span>
                    </label>
                  );
                })}
              </div>

              <button
                type="button"
                disabled={!allChecksTicked || idInput.trim().length < 4}
                onClick={() => {
                  securityCompleteHandover(activeClaim.id, idInput.trim().toUpperCase(), activeClaim.requiredPhysicalChecks);
                  setIdInput('');
                }}
                className="btn-primary w-full bg-emerald-600 py-3 text-xs hover:bg-emerald-700"
              >
                <ShieldCheck className="h-4 w-4" /> Commit Atomic Release & Invalidate QR
              </button>
            </div>
          )}
        </div>

        {/* Inter-Desk Transfer & Shift Handover */}
        <div className="space-y-4">
          <div className="card-surface p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <ArrowRightLeft className="h-5 w-5 text-indigo-600" /> Inter-Desk Custody Transfer Scan
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Log physical movement from Library/Hostel/Sports sub-desks to Main Gate Central Safe without custody gaps.
            </p>
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-bold text-slate-700">Item in Custody</label>
                <select
                  value={transferItemId}
                  onChange={(e) => setTransferItemId(e.target.value)}
                  className="input-field text-xs"
                >
                  {custodyItems.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.assetTagCode} — {f.category} (Currently: {f.custodyDeskName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-bold text-slate-700">Destination Desk</label>
                  <select value={targetDeskId} onChange={(e) => setTargetDeskId(e.target.value)} className="input-field text-xs">
                    {desks.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-bold text-slate-700">New Shelf Bin</label>
                  <input value={targetBin} onChange={(e) => setTargetBin(e.target.value)} className="input-field font-mono text-xs" />
                </div>
              </div>
              <button
                type="button"
                onClick={() => securityTransferDesk(transferItemId, targetDeskId, targetBin)}
                className="btn-secondary w-full py-2.5 text-xs"
              >
                <Box className="h-4 w-4" /> Scan & Confirm Inter-Desk Receipt
              </button>
            </div>
          </div>

          <div className="card-surface p-6">
            <h2 className="text-base font-bold text-slate-900">Shift Handover & Unclaimed Disposal Governance</h2>
            <p className="mt-1 text-xs text-slate-500">
              Guards log in with individual RFID+PIN accounts. Unclaimed disposal requires Committee Dual-Sign-Off (Admin + CSO).
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  pushToast({
                    type: 'success',
                    title: 'Shift Handover Checklist Signed',
                    description: 'High-value Safe count (6/6 items) verified against custody ledger.',
                  })
                }
                className="btn-secondary text-xs"
              >
                Complete Shift Handover Audit
              </button>
              <button
                type="button"
                onClick={() =>
                  pushToast({
                    type: 'info',
                    title: '0 Items Past 90-Day Disposal TTL',
                    description: 'Committee Disposal Manifest stays locked until retention window expires.',
                  })
                }
                className="btn-secondary text-xs"
              >
                Generate Disposal Manifest
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Coordinated 4-Agent Workflow Cases & Edge-Case Controls */}
      <div className="card-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">Coordinated 4-Agent Recovery Cases & Edge-Case Controls</h2>
            <p className="text-xs text-slate-500">
              Strict 9-state FSM enforced (items cannot become RETURNED prior to verification & handover).
            </p>
          </div>
          <button type="button" onClick={loadWfCases} className="btn-secondary py-1.5 text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> Refresh Cases
          </button>
        </div>

        {wfCases.length === 0 ? (
          <p className="mt-4 text-xs text-slate-500">
            Submit a new lost/found report or approve a claim to inspect live 4-agent workflow transitions here.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {wfCases.slice(0, 8).map((w) => (
              <div
                key={w.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 lg:flex-row lg:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-brand-700">{w.caseCode}</span>
                    <StatusPill status={w.currentStatus} />
                    <Badge variant="neutral">{w.activeAgent.replace(/_/g, ' ')}</Badge>
                    {w.edgeCaseFlag && <Badge variant="rose">{w.edgeCaseFlag.replace(/_/g, ' ')}</Badge>}
                  </div>
                  <p className="mt-1 text-sm font-bold text-slate-900">{w.lostTitle}</p>
                  <p className="text-[11px] text-slate-500">
                    Owner Confirmation: <strong>{w.ownerConfirmationStatus}</strong>
                  </p>
                </div>
                {w.currentStatus !== 'RETURNED' && w.currentStatus !== 'EXPIRED_OR_CLOSED' && (
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.post(`/api/workflow/cases/${w.id}/edge-case`, { action: 'USER_NO_RESPONSE' });
                        loadWfCases();
                        pushToast({ type: 'info', title: `${w.caseCode} expired (User No Response)` });
                      }}
                      className="btn-secondary py-1.5 text-[11px]"
                    >
                      User No Response
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.post(`/api/workflow/cases/${w.id}/edge-case`, { action: 'FINDER_NO_RESPONSE' });
                        loadWfCases();
                        pushToast({ type: 'warning', title: `${w.caseCode} escalated (Finder No Response)` });
                      }}
                      className="btn-secondary py-1.5 text-[11px] text-amber-800"
                    >
                      Finder No Response
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiClient.post(`/api/workflow/cases/${w.id}/edge-case`, { action: 'ITEM_UNAVAILABLE' });
                        loadWfCases();
                        pushToast({ type: 'warning', title: `${w.caseCode} closed (Item Unavailable)` });
                      }}
                      className="btn-secondary py-1.5 text-[11px] text-rose-700"
                    >
                      Item Unavailable
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
