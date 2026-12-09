import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  EyeOff,
  Loader2,
  Lock,
  Mic,
  Save,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { FoundItem, ItemCategory, ValueTier } from '../../types/domain';
import { Badge, ErrorBanner, PrivacyShieldCallout, StepProgress } from '../../components/ui/Primitives';

const CATEGORIES: ItemCategory[] = [
  'Mobile Phone',
  'Laptop',
  'Earbuds',
  'Wallet',
  'College ID Card',
  'Watch',
  'Bag',
  'Books',
  'Keys',
  'Documents',
  'Jewellery',
  'Water Bottle',
  'Charger',
  'Sports Equipment',
  'Other',
];

const STEPS = ['Quick Capture & Privacy', 'Sealed Verification Clues', 'Custody & Safe Drop'];

export const ReportFoundPage: React.FC = () => {
  const {
    currentUser,
    zones,
    desks,
    drafts,
    saveDraft,
    deleteDraft,
    submitFoundItem,
    isOfflineSimulated,
    aiDegradedMode,
    language,
  } = useApp();
  const [searchParams] = useSearchParams();
  const isGuestMode = searchParams.get('guest') === '1';

  const [step, setStep] = useState(0);
  const [draftId, setDraftId] = useState(`draft-found-${Date.now()}`);
  const [category, setCategory] = useState<ItemCategory>(
    (searchParams.get('category') as ItemCategory) || 'Mobile Phone'
  );
  const [colorFamily, setColorFamily] = useState('Black');
  const [foundZone, setFoundZone] = useState(zones[0].officialName);
  const [conditionPill, setConditionPill] = useState<FoundItem['conditionPill']>('Intact');
  const [photoName, setPhotoName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoQualityWarning, setPhotoQualityWarning] = useState(false);
  const [piiDetectedSim, setPiiDetectedSim] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [sealedMarks, setSealedMarks] = useState('');
  const [sealedContents, setSealedContents] = useState('');
  const [containsSensitiveDoc, setContainsSensitiveDoc] = useState(false);
  const [containsHazardOrMed, setContainsHazardOrMed] = useState(false);

  const [custodyChoice, setCustodyChoice] = useState<'DESK' | 'DROP_BOX' | 'WITH_FINDER'>('DESK');
  const [deskId, setDeskId] = useState(desks[0].id);
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [createdItem, setCreatedItem] = useState<FoundItem | null>(null);
  const [savedOfflineNotice, setSavedOfflineNotice] = useState(false);

  useEffect(() => {
    const resumeId = searchParams.get('draft');
    if (resumeId) {
      const found = drafts.find((d) => d.id === resumeId && d.type === 'FOUND');
      if (found) {
        setDraftId(found.id);
        setStep(found.step);
        const fd = found.formData;
        if (typeof fd.category === 'string') setCategory(fd.category as ItemCategory);
        if (typeof fd.colorFamily === 'string') setColorFamily(fd.colorFamily);
        if (typeof fd.foundZone === 'string') setFoundZone(fd.foundZone);
        if (typeof fd.sealedMarks === 'string') setSealedMarks(fd.sealedMarks);
        if (typeof fd.sealedContents === 'string') setSealedContents(fd.sealedContents);
      }
    }
  }, [searchParams, drafts]);

  const inferValueTier = (cat: ItemCategory): ValueTier => {
    if (['Mobile Phone', 'Laptop', 'Wallet', 'Jewellery', 'Documents'].includes(cat)) return 'CRITICAL';
    if (['Earbuds', 'Watch', 'Bag', 'Keys', 'College ID Card'].includes(cat)) return 'HIGH';
    if (['Charger', 'Sports Equipment'].includes(cat)) return 'MEDIUM';
    return 'LOW';
  };

  const valueTier = inferValueTier(category);
  const isHighValue = valueTier === 'HIGH' || valueTier === 'CRITICAL';

  const simulateTeluguVoice = () => {
    setVoiceActive(true);
    window.setTimeout(() => {
      setVoiceActive(false);
      setVoiceTranscript('లైబ్రరీ రెండవ అంతస్తులో ఒక సిల్వర్ మిల్టన్ బాటిల్ దొరికింది. డెస్క్ వద్ద ఇచ్చాను.');
      setCategory('Water Bottle');
      setColorFamily('Silver');
      setFoundZone('Central Library');
      setSealedMarks('Silver 1L Milton bottle with blue sticker on the bottom base.');
      setCustodyChoice('DESK');
      setDeskId('desk-lib');
    }, 800);
  };

  const handleSaveDraft = () => {
    saveDraft({
      id: draftId,
      type: 'FOUND',
      title: `Found ${colorFamily} ${category}`,
      category,
      updatedAt: 'Just now',
      step,
      formData: { category, colorFamily, foundZone, sealedMarks, sealedContents },
    });
  };

  const validateStep = (s: number) => {
    const nextErr: Record<string, string> = {};
    if (s === 1 && sealedMarks.trim().length < 6) {
      nextErr.sealedMarks =
        'Add at least one private detail (scratch, case, sticker, card bank, or unique mark) so only the true owner can claim it.';
    }
    setErrors(nextErr);
    return Object.keys(nextErr).length === 0;
  };

  const handleSubmit = async () => {
    setSubmitError('');
    if (!validateStep(1)) return;
    if (isOfflineSimulated) {
      handleSaveDraft();
      setSavedOfflineNotice(true);
      return;
    }
    setSubmitting(true);
    try {
      const chosenDesk = desks.find((d) => d.id === deskId) ?? desks[0];
      const created = await submitFoundItem({
        idempotencyKey: draftId,
        finderId: isGuestMode ? null : currentUser.id,
        finderLabel: isGuestMode ? 'Anonymous Guest Drop' : `${currentUser.name} (Verified Finder)`,
        finderTrustTier: isGuestMode ? 'ANONYMOUS_GUEST' : 'VERIFIED_STUDENT',
        category,
        colorFamily,
        valueTier,
        keepingOrDeposited:
          custodyChoice === 'DESK'
            ? 'DEPOSITED_SECURITY'
            : custodyChoice === 'DROP_BOX'
            ? 'DROP_BOX'
            : 'KEPT_BY_FINDER',
        custodyStatus:
          custodyChoice === 'DESK'
            ? 'IN_SECURITY_CUSTODY'
            : custodyChoice === 'DROP_BOX'
            ? 'UNCONFIRMED_DROP'
            : 'WITH_FINDER',
        custodyDeskId: chosenDesk.id,
        custodyDeskName: chosenDesk.name,
        shelfBinCode: custodyChoice === 'DESK' ? (isHighValue ? 'SAFE-A2' : 'SHELF-C1') : 'PENDING_SWEEP',
        foundZone,
        conditionPill,
        sensitivityFlags: [
          ...(containsSensitiveDoc || piiDetectedSim ? (['PII_REDACTED'] as const) : []),
          ...(containsHazardOrMed ? (['MEDICAL_P0'] as const) : []),
        ],
        publicCoarseSummary:
          valueTier === 'LOW'
            ? `${category} — Found near ${foundZone} (Coarse listing — no photo shown)`
            : `Hidden — ${valueTier} value item (Zero-Leak Blind Match Only)`,
        publicBrowsable: valueTier === 'LOW' && !containsSensitiveDoc,
        sealedAttributes: {
          exactDistinguishingMarks: sealedMarks.trim(),
          innerContentsOrLockScreen: sealedContents.trim() || 'Recorded at desk intake',
          verificationPrompts: [
            `Describe any distinguishing marks, case, or unique details on your ${category.toLowerCase()}.`,
            'Mention approximate time and location where you last had it.',
          ],
        },
        originalLanguage: voiceTranscript ? 'te' : language,
        originalTranscript: voiceTranscript || undefined,
        canonicalEnglishSummary: `${colorFamily} ${category} found near ${foundZone} (${conditionPill}).`,
        imageQualityScore: photoQualityWarning ? 0.45 : photoName ? 0.91 : 0.0,
        depositSlaDueAt: custodyChoice === 'WITH_FINDER' ? 'Due within 12 hours' : undefined,
        retentionExpiresAt: isHighValue ? '90 days (Campus Vault Policy)' : '30 days (Campus Shelf Policy)',
        imageFile: photoFile,
      });
      deleteDraft(draftId);
      setCreatedItem(created);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit found item.');
    } finally {
      setSubmitting(false);
    }
  };

  if (savedOfflineNotice) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="card-surface border-amber-200 p-8 text-center">
          <WifiOff className="mx-auto h-10 w-10 text-amber-600" />
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Found Report Queued Offline</h1>
          <p className="mt-2 text-sm text-slate-600">
            Stored safely on your device and will auto-upload with EXIF stripping as soon as signal returns.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/my-reports?tab=drafts" className="btn-primary">
              View Offline Drafts
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (createdItem) {
    return (
      <div className="mx-auto max-w-2xl py-4">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <ShieldCheck className="h-8 w-8" />
          </div>
          <Badge variant="emerald" className="mt-4">
            Digital Custody Receipt • {createdItem.assetTagCode}
          </Badge>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Thank you for keeping our campus trustworthy!
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {createdItem.custodyStatus === 'IN_SECURITY_CUSTODY'
              ? `Logged directly with ${createdItem.custodyDeskName} (${createdItem.shelfBinCode}). Your custody responsibility is cleared.`
              : createdItem.custodyStatus === 'UNCONFIRMED_DROP'
              ? `Drop-Box intake timestamped. Security will scan ${createdItem.assetTagCode} on the next 2-hour sweep.`
              : `Timestamped Good-Faith Custody Receipt created. Please deposit at ${createdItem.custodyDeskName} within 12 hours to clear liability.`}
          </p>

          <div className="mt-6 grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-left text-xs sm:grid-cols-2">
            <div>
              <p className="text-slate-500">Privacy Protection</p>
              <p className="font-bold text-emerald-700">EXIF Stripped • {createdItem.publicBrowsable ? 'Coarse Low-Value Listing' : 'Zero-Leak Blind Match Only'}</p>
            </div>
            <div>
              <p className="text-slate-500">Your Identity</p>
              <p className="font-bold text-slate-900">100% Hidden from Claimants</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-slate-500">What Happens Next</p>
              <p className="mt-0.5 text-slate-700">
                ReclaimAI silently compares this item against open lost reports ({aiDegradedMode ? 'SQL fallback active' : 'AI active'}). When the true owner verifies sealed proof and collects it at Security, you’ll receive an anonymous thank-you + Good Samaritan Karma!
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/report/found" onClick={() => setCreatedItem(null)} className="btn-secondary">
              Log Another Item
            </Link>
            <Link to="/dashboard" className="btn-primary">
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Badge variant="emerald">{isGuestMode ? '15-Second Guest Drop (No Signup)' : 'Found Item Intake'}</Badge>
            {isHighValue && <Badge variant="brand">Zero-Leak Blind Match</Badge>}
          </div>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Report a Found Item</h1>
          <p className="text-sm text-slate-500">
            Your name, dorm, and phone number are never shown to claimants.
          </p>
        </div>
        <button type="button" onClick={handleSaveDraft} className="btn-secondary shrink-0 text-xs">
          <Save className="h-3.5 w-3.5" /> Save Draft
        </button>
      </div>

      <div className="card-surface p-5">
        <StepProgress steps={STEPS} currentStep={step} onStepClick={setStep} />
      </div>

      {submitError && <ErrorBanner title="Submission Error" message={submitError} />}

      {step === 0 && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-600 text-white">
              {voiceActive ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" />}
            </div>
            <div>
              <p className="text-xs font-bold text-emerald-950">Housekeeping / Bus Staff / Quick Voice Intake</p>
              <p className="text-[11px] text-emerald-800">Speak in Telugu or English — no photo required if camera is broken.</p>
            </div>
          </div>
          <button type="button" onClick={simulateTeluguVoice} disabled={voiceActive} className="btn-secondary py-2 text-xs">
            తెలుగు Voice Sample
          </button>
        </div>
      )}

      <div className="card-surface p-6 sm:p-7">
        {step === 0 && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Item Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="input-field"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Primary Color</label>
                <select value={colorFamily} onChange={(e) => setColorFamily(e.target.value)} className="input-field">
                  {['Black', 'Dark Blue', 'Silver', 'White', 'Brown', 'Red', 'Green', 'Yellow', 'Gold', 'Multicolor'].map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Where did you find it? *</label>
                <select value={foundZone} onChange={(e) => setFoundZone(e.target.value)} className="input-field">
                  {zones.map((z) => (
                    <option key={z.id} value={z.officialName}>
                      {z.officialName} ({z.aliases[0]})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">Physical Condition (Protects Finder)</label>
                <select
                  value={conditionPill}
                  onChange={(e) => setConditionPill(e.target.value as FoundItem['conditionPill'])}
                  className="input-field"
                >
                  <option value="Intact">Intact / Good Condition</option>
                  <option value="Minor Scratches">Minor Scratches / Wear</option>
                  <option value="Cracked / Damaged">Cracked Screen / Damaged</option>
                  <option value="Wet / Perishable">Wet / Contains Food / Perishable</option>
                </select>
              </div>
            </div>

            {/* Smart Privacy Photo Upload */}
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <Camera className="mt-0.5 h-5 w-5 text-brand-600" />
                  <div className="text-xs">
                    <p className="font-bold text-slate-900">
                      {photoName || 'Upload Photo (Optional — Close wallets & turn off phone screens first)'}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      EXIF GPS coordinates are stripped automatically. Sensitive ID/Card details are blurred fail-closed.
                    </p>
                  </div>
                </div>
                <label className="btn-secondary shrink-0 cursor-pointer py-2 text-xs">
                  Add Photo
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPhotoName(f.name);
                        setPhotoFile(f);
                        setPiiDetectedSim(category === 'Wallet' || category === 'Documents' || category === 'Mobile Phone');
                      }
                    }}
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPhotoName('found_item_night_capture.jpg');
                    setPhotoQualityWarning(!photoQualityWarning);
                  }}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                >
                  Simulate Blurry Night Photo Nudge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhotoName('wallet_cards_preview.jpg');
                    setPiiDetectedSim(true);
                  }}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-brand-700 ring-1 ring-brand-200 hover:bg-brand-50"
                >
                  Simulate Auto-PII Blur Gate
                </button>
              </div>

              {photoQualityWarning && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900 ring-1 ring-amber-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                  Photo appears dark/blurry — turn on flash or retake if convenient (you can still submit without retaking).
                </div>
              )}
              {piiDetectedSim && (
                <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 p-2.5 text-xs text-emerald-900 ring-1 ring-emerald-200">
                  <EyeOff className="h-4 w-4 shrink-0 text-emerald-600" />
                  Privacy Gate Active: Detected card/screen region blurred automatically & EXIF GPS stripped before storage.
                </div>
              )}
            </div>

            {category === 'Other' && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900">
                <strong>USB / Storage Media Warning:</strong> Never plug a found pen drive or SD card into any personal or campus PC (BadUSB malware risk).
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <PrivacyShieldCallout
              title="Sealed Attributes Vault (Hidden from Public & Claimants)"
              message="Record details ONLY the real owner would know. ReclaimAI uses these secretly to verify ownership and block fraudulent claimants."
            />

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Distinguishing Marks, Brand, Stickers, or Unique Traits *
              </label>
              <textarea
                rows={3}
                value={sealedMarks}
                onChange={(e) => setSealedMarks(e.target.value)}
                className={`input-field ${errors.sealedMarks ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
                placeholder="e.g., Clear case with tiny crack on bottom-right, wallpaper shows golden retriever, or 'K.L.' engraved on lid..."
              />
              {errors.sealedMarks && <p className="mt-1 text-xs text-rose-600">{errors.sealedMarks}</p>}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Visible Inside Contents / Card Bank / Room Key Stamp <span className="font-normal text-slate-400">(Strictly encrypted)</span>
              </label>
              <input
                type="text"
                value={sealedContents}
                onChange={(e) => setSealedContents(e.target.value)}
                className="input-field"
                placeholder="e.g., SBI debit card, Hostel key stamp (never published!), or red stapler inside bag"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={containsSensitiveDoc}
                  onChange={(e) => setContainsSensitiveDoc(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-brand-600"
                />
                <span>
                  <strong className="text-slate-900">Contains ID / Cards / Exam Paper</strong>
                  <span className="block text-slate-500">Routes immediately to Restricted Vault & P0 Admin.</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={containsHazardOrMed}
                  onChange={(e) => setContainsHazardOrMed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-rose-600"
                />
                <span>
                  <strong className="text-slate-900">Medical Item / Perishable / Swollen Battery</strong>
                  <span className="block text-slate-500">Flags urgent P0 Medical or EHS Safety SOP.</span>
                </span>
              </label>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="text-base font-bold text-slate-900">Where is the item right now?</h2>
            <div className="grid gap-3">
              {[
                {
                  id: 'DESK' as const,
                  title: 'Handing Over at a Campus Security / Library Desk (Recommended)',
                  desc: 'Clears your liability immediately with a Digital Custody Receipt.',
                  badge: 'Safest',
                },
                {
                  id: 'DROP_BOX' as const,
                  title: 'Dropped in a Campus One-Way Drop Box',
                  desc: 'Security sweeps Drop Boxes every 2 hours and tags physical items.',
                  badge: 'Fastest',
                },
                {
                  id: 'WITH_FINDER' as const,
                  title: 'Temporarily With Me (Must deposit at Desk within 12h)',
                  desc: 'Never take phones, keys, or AirTags to hostel rooms overnight to avoid confrontations.',
                  badge: isHighValue ? '12h SLA Strictly Enforced' : '48h SLA',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCustodyChoice(opt.id)}
                  className={`flex items-start justify-between gap-3 rounded-2xl border p-4 text-left transition-all ${
                    custodyChoice === opt.id
                      ? 'border-brand-600 bg-brand-50/70 ring-2 ring-brand-100'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div>
                    <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{opt.desc}</p>
                  </div>
                  <Badge variant={opt.id === 'WITH_FINDER' && isHighValue ? 'rose' : 'emerald'}>{opt.badge}</Badge>
                </button>
              ))}
            </div>

            {custodyChoice === 'WITH_FINDER' && isHighValue && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>
                  <strong>Safety & Policy Notice:</strong> High-value items ({category}) cannot be handed over peer-to-peer. Please deposit at the selected 24×7 desk within <strong>12 hours</strong>.
                </span>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                {custodyChoice === 'WITH_FINDER' ? 'Target Security Desk for Deposit' : 'Campus Desk / Drop Point'}
              </label>
              <select value={deskId} onChange={(e) => setDeskId(e.target.value)} className="input-field">
                {desks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} — {d.hours}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div className="mt-7 flex items-center justify-between border-t border-slate-100 pt-5">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="btn-secondary"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => {
                if (validateStep(step)) setStep((s) => s + 1);
              }}
              className="btn-primary"
            >
              Continue <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button type="button" disabled={submitting} onClick={handleSubmit} className="btn-primary bg-emerald-600 hover:bg-emerald-700">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              {submitting ? 'Encrypting & Logging...' : 'Submit Found Report'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
