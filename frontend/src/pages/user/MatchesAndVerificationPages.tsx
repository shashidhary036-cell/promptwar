import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient, ApiError } from '../../services/apiClient';
import {
  Badge,
  EmptyState,
  ErrorBanner,
  PrivacyShieldCallout,
  StatusPill,
} from '../../components/ui/Primitives';

export const PotentialMatchesPage: React.FC = () => {
  const { matches, dismissMatch } = useApp();
  const [filter, setFilter] = useState<'ALL' | 'NEW' | 'CONVERTED'>('ALL');

  const visible = matches.filter((m) => {
    if (m.status === 'DISMISSED') return false;
    if (filter === 'NEW') return m.status === 'NEW';
    if (filter === 'CONVERTED') return m.status === 'CONVERTED_TO_CLAIM';
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Badge variant="brand">Hybrid Blind Matching</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Potential Matches</h1>
          <p className="mt-1 text-sm text-slate-500">
            Ranked privately across all Campus Security Desks. No photos or identifying secrets are exposed before verification.
          </p>
        </div>
        <div className="flex gap-2">
          {(['ALL', 'NEW', 'CONVERTED'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold ${
                filter === f ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'
              }`}
            >
              {f === 'ALL' ? 'All Matches' : f === 'NEW' ? 'Needs Verification' : 'Claim Submitted'}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No pending matches right now"
          description="We continuously compare your active lost reports against every item deposited at campus security desks—including delayed reports up to 90 days."
          action={
            <Link to="/report/lost" className="btn-primary text-xs">
              Report Another Lost Item
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {visible.map((m) => {
            const tier =
              m.priorityTier ??
              (m.compositeScore >= 80 ? 'HIGH_PRIORITY' : m.compositeScore >= 60 ? 'POSSIBLE_MATCH' : 'LOW_PRIORITY');
            const isFallback = m.isFallback || m.matchEngine === 'SQL_FALLBACK';
            const canClaim = m.canClaimDirectly !== undefined ? m.canClaimDirectly : tier !== 'LOW_PRIORITY';

            return (
            <div key={m.id} className="card-interactive p-6">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={tier === 'HIGH_PRIORITY' ? 'emerald' : tier === 'POSSIBLE_MATCH' ? 'brand' : 'neutral'}>
                      {m.compositeScore}% • {tier === 'HIGH_PRIORITY' ? 'High-Priority Match' : tier === 'POSSIBLE_MATCH' ? 'Possible Match' : 'Low-Priority Candidate'}
                    </Badge>
                    <Badge variant={isFallback ? 'amber' : 'sky'}>
                      {isFallback ? 'Fallback Logic (AI Unavailable)' : 'Gemini AI Recommendation'}
                    </Badge>
                    <StatusPill status={m.status} />
                    {m.crossLingualMatched && <Badge variant="sky">Telugu ↔ English Match</Badge>}
                    {m.ambiguityWarning && <Badge variant="amber">Lookalike Alert</Badge>}
                  </div>
                  <h2 className="text-lg font-bold text-slate-900">{m.lostTitle}</h2>
                  <p className="text-xs text-slate-600">
                    Candidate: <strong>{m.foundCoarseLabel}</strong> • Detected {m.createdAt}
                  </p>
                  {m.safeMatchReasons.length > 0 && (
                    <ul className="space-y-0.5 text-xs text-slate-600">
                      {m.safeMatchReasons.slice(0, 3).map((r) => (
                        <li key={r} className="flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className="text-[11px] font-medium text-slate-500">
                    Recommendation only — human verification and physical ID check are required before ownership is confirmed.
                  </p>
                  {m.ambiguityWarning && (
                    <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <span>{m.ambiguityNote}</span>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link to={`/matches/${m.id}`} className="btn-secondary text-xs">
                    Match Breakdown
                  </Link>
                  {m.status === 'NEW' ? (
                    <>
                      {canClaim ? (
                        <Link to={`/verification/${m.id}`} className="btn-primary text-xs">
                          Verify Ownership <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      ) : (
                        <span
                          className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-500"
                          title="Low-confidence candidates (<60%) cannot trigger direct claims"
                        >
                          Low Confidence (&lt;60%) — Refine Report
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => dismissMatch(m.id)}
                        className="btn-ghost text-xs text-slate-500"
                      >
                        Not Mine
                      </button>
                    </>
                  ) : (
                    <Link to="/recovery" className="btn-primary bg-emerald-600 text-xs hover:bg-emerald-700">
                      Track Claim & QR
                    </Link>
                  )}
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const MatchDetailsPage: React.FC = () => {
  const { id } = useParams();
  const { matches, dismissMatch, refreshAll, pushToast } = useApp();
  const navigate = useNavigate();
  const [confirming, setConfirming] = useState(false);
  const match = matches.find((m) => m.id === id) ?? matches[0];

  const handleConfirmInterest = async () => {
    if (!match) return;
    setConfirming(true);
    try {
      await apiClient.post(`/api/matches/${match.id}/confirm-interest`);
      await refreshAll();
      pushToast({
        type: 'info',
        title: 'Interest confirmed — Lost report locked',
        description: 'Zero-leak verification questions generated from sealed attributes.',
      });
      navigate(`/verification/${match.id}`);
    } catch (err) {
      pushToast({
        type: 'error',
        title: 'Cannot start verification',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setConfirming(false);
    }
  };

  if (!match) {
    return (
      <EmptyState
        icon={<XCircle className="h-6 w-6" />}
        title="Match not found"
        description="This match candidate may have been dismissed or closed."
        action={
          <Link to="/matches" className="btn-primary text-xs">
            Back to Matches
          </Link>
        }
      />
    );
  }

  const hasPhotoScore = match.scoreBreakdown.imageSimilarity !== null && match.scoreBreakdown.imageSimilarity !== undefined;
  const isFallback = match.isFallback || match.matchEngine === 'SQL_FALLBACK';
  const tier =
    match.priorityTier ??
    (match.compositeScore >= 80 ? 'HIGH_PRIORITY' : match.compositeScore >= 60 ? 'POSSIBLE_MATCH' : 'LOW_PRIORITY');

  const metrics = [
    {
      label: 'Image Similarity (30% weight)',
      val: hasPhotoScore ? Number(match.scoreBreakdown.imageSimilarity) : null,
    },
    {
      label: 'Description & Multilingual Semantics (25% weight)',
      val: match.scoreBreakdown.descriptionSimilarity ?? match.scoreBreakdown.crossLingualText,
    },
    {
      label: 'Category, Colour & Material Attributes (20% weight)',
      val: match.scoreBreakdown.categoryAndAttributes ?? match.scoreBreakdown.categoryColor,
    },
    {
      label: 'Campus Location Proximity (15% weight)',
      val: match.scoreBreakdown.locationProximity ?? match.scoreBreakdown.campusProximity,
    },
    {
      label: 'Time Proximity (10% weight)',
      val: match.scoreBreakdown.timeProximity ?? match.scoreBreakdown.timePlausibility,
    },
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link to="/matches" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-brand-600">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Potential Matches
      </Link>

      <div className="card-surface p-6 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="brand">{match.compositeScore}% Composite Score</Badge>
              <Badge variant="neutral">{match.matchEngine.replace(/_/g, ' ')}</Badge>
              <StatusPill status={match.status} />
            </div>
            <h1 className="mt-2.5 text-2xl font-extrabold text-slate-900">{match.lostTitle}</h1>
            <p className="mt-1 text-sm text-slate-600">
              Matched securely against: <strong>{match.foundCoarseLabel}</strong>
            </p>
          </div>
          {match.status === 'NEW' || match.status === 'VERIFICATION_STARTED' ? (
            <button
              type="button"
              disabled={confirming || tier === 'LOW_PRIORITY'}
              onClick={handleConfirmInterest}
              className="btn-primary"
            >
              {confirming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {match.interestConfirmed ? 'Continue Blind Verification' : 'Confirm Interest & Start Verification'}{' '}
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <Link to="/recovery" className="btn-primary bg-emerald-600 hover:bg-emerald-700">
              Open Recovery Tracker
            </Link>
          )}
        </div>

        {match.ambiguityWarning && (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">High Visual Ambiguity Detected</p>
              <p className="mt-0.5 leading-relaxed">{match.ambiguityNote}</p>
            </div>
          </div>
        )}

        {isFallback && (
          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-bold">Controlled Fallback Matching Active</p>
              <p className="mt-0.5">
                {match.fallbackNotice ||
                  'Gemini AI API is unavailable; this score was transparently computed using deterministic bilingual synonym, attribute, location, and time rules.'}
              </p>
            </div>
          </div>
        )}

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">5-Signal Match Breakdown</h2>
              <Badge variant={tier === 'HIGH_PRIORITY' ? 'emerald' : tier === 'POSSIBLE_MATCH' ? 'brand' : 'neutral'}>
                {tier.replace(/_/g, ' ')}
              </Badge>
            </div>
            <div className="mt-3 space-y-3">
              {metrics.map((m) => (
                <div key={m.label}>
                  <div className="flex justify-between text-xs font-semibold text-slate-700">
                    <span>{m.label}</span>
                    <span className="font-mono text-brand-700">
                      {m.val === null ? 'No photo (weight redistributed)' : `${m.val}%`}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${m.val === null ? 'bg-slate-300' : 'bg-brand-600'}`}
                      style={{ width: `${m.val ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Why We Matched This (Safe Summary)</h2>
              <ul className="mt-3 space-y-2 text-xs text-slate-700">
                {match.safeMatchReasons.map((reason) => (
                  <li key={reason} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs">
              <p className="flex items-center gap-1.5 font-bold text-slate-900">
                <Lock className="h-4 w-4 text-brand-600" /> Sealed Attributes Withheld
              </p>
              <p className="mt-1 text-slate-600">
                Photos, exact marks, serial digits, and inner contents are locked inside the verification vault. You will prove ownership independently in the next step.
              </p>
            </div>
          </div>
        </div>

        {/* Safe Handover Instructions */}
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs text-emerald-950">
          <p className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-700" /> Safe Handover Protocol
          </p>
          <p className="mt-1">
            All recoveries occur free of charge at <strong>{match.custodyDeskName}</strong>. Never pay anyone a reward or meet privately off-campus.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
          <button
            type="button"
            onClick={() => {
              dismissMatch(match.id);
              navigate('/matches');
            }}
            className="btn-ghost text-xs text-rose-600"
          >
            Not My Item — Dismiss Match
          </button>
          {match.status === 'NEW' && (
            <Link to={`/verification/${match.id}`} className="btn-primary">
              Proceed to Blind Verification <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </div>
  );
};

export const OwnershipVerificationPage: React.FC = () => {
  const { matchId } = useParams();
  const { matches, submitBlindVerification } = useApp();
  const match = matches.find((m) => m.id === matchId) ?? matches[0];

  const [questions, setQuestions] = useState<{ id?: string; questionText: string }[]>([]);
  const [loadingQs, setLoadingQs] = useState(true);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [submittedCode, setSubmittedCode] = useState('');
  const [neutralMsg, setNeutralMsg] = useState('');

  useEffect(() => {
    if (!match) {
      setLoadingQs(false);
      return;
    }
    let mounted = true;
    (async () => {
      try {
        // Confirm interest & load server-generated zero-leak questions (never exposes expected answers!)
        const res = await apiClient.post<{
          verificationQuestions: { id: string; questionText: string }[];
        }>(`/api/matches/${match.id}/confirm-interest`);
        if (!mounted) return;
        const qs =
          res.verificationQuestions.length > 0
            ? res.verificationQuestions
            : [
                { questionText: 'Describe any unique scratches, stickers, engravings, or markings on your item.' },
                { questionText: 'Describe any inside contents, accessories, or hardware identifier (IMEI/serial last-4).' },
              ];
        setQuestions(qs);
        setAnswers(qs.map(() => ''));
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof ApiError ? err.message : 'Unable to load verification questions.');
      } finally {
        if (mounted) setLoadingQs(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [match?.id]);

  if (!match) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6" />}
        title="Verification challenge unavailable"
        description="Select an active match from Potential Matches to begin ownership verification."
        action={
          <Link to="/matches" className="btn-primary text-xs">
            Go to Potential Matches
          </Link>
        }
      />
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (answers.some((a) => a.trim().length < 5)) {
      setError('Please answer every verification prompt with specific, genuine details (at least 5 characters each).');
      return;
    }
    const res = await submitBlindVerification(
      match.id,
      questions.map((q, idx) => ({ question: q.questionText, answer: answers[idx].trim() }))
    );
    if (!res.ok) {
      setError(res.error ?? 'Verification failed.');
      return;
    }
    setSubmittedCode(res.claim?.claimCode ?? 'CLM-2026');
    setNeutralMsg(
      (res.claim as unknown as { neutralMessage?: string })?.neutralMessage ||
        'Your verification answers have been securely validated and queued for human Admin review. Expected clues are never revealed.'
    );
  };

  if (submittedCode) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-700">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <Badge variant="brand" className="mt-4">
            Verification Recorded • {submittedCode}
          </Badge>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">Verification Submitted Securely</h1>
          <p className="mt-2 text-sm text-slate-600">{neutralMsg}</p>

          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-700">
            <p className="font-bold text-slate-900">What Happens Next:</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-4">
              <li>Your original lost report is permanently locked against post-verification editing.</li>
              <li>AI never auto-approves ownership — human Admin adjudication (and Four-Eyes approval for valuables) is mandatory.</li>
              <li>Once approved, your live 60-second rotating Pickup QR unlocks on Recovery Tracking.</li>
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/recovery" className="btn-primary">
              Track Verification Status
            </Link>
            <Link to="/admin/verifications" className="btn-secondary">
              Open Admin Review Queue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to={`/matches/${match.id}`} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-brand-600">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Match Details
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="brand">Zero-Leak Blind Challenge</Badge>
          <Badge variant="amber">Max 2 Attempts + Cooldown</Badge>
          <Badge variant="emerald">
            <Lock className="h-3 w-3" /> Lost Report Snapshot Locked
          </Badge>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Verify Ownership: {match.lostTitle}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Questions were dynamically generated from encrypted private custody details without revealing expected answers.
        </p>
      </div>

      <PrivacyShieldCallout
        title="Anti-Fraud & Cooldown Protection"
        message="Repeated guessing triggers an automatic cooldown and Admin escalation. Attempting to edit your lost report after verification begins or injecting manipulation text is blocked and logged."
      />

      {error && <ErrorBanner title="Verification Notice" message={error} />}

      {loadingQs ? (
        <div className="card-surface flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Loading zero-leak verification questions...
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="card-surface space-y-5 p-6 sm:p-7">
          {questions.map((q, idx) => (
            <div key={q.id ?? idx}>
              <label className="mb-1.5 block text-xs font-bold text-slate-800">
                Challenge {idx + 1}: {q.questionText} *
              </label>
              <textarea
                rows={3}
                value={answers[idx] ?? ''}
                onChange={(e) => {
                  const next = [...answers];
                  next[idx] = e.target.value;
                  setAnswers(next);
                }}
                className="input-field"
                placeholder="Write specific, honest proof details from your memory or purchase record..."
              />
            </div>
          ))}

          <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center">
            <p className="text-xs text-slate-500">
              Custody Desk: <strong>{match.custodyDeskName}</strong>
            </p>
            <button type="submit" disabled={questions.length === 0} className="btn-primary">
              <Lock className="h-4 w-4" /> Submit Encrypted Proof
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
