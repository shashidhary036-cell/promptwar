import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  Plus,
  Save,
  Sparkles,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ItemCategory, LostReport } from '../../types/domain';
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

const COLOR_SWATCHES = [
  { name: 'Black', hex: '#0F172A' },
  { name: 'Dark Blue', hex: '#1E3A8A' },
  { name: 'Silver', hex: '#CBD5E1' },
  { name: 'White', hex: '#F8FAFC' },
  { name: 'Brown', hex: '#78350F' },
  { name: 'Red', hex: '#DC2626' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Yellow', hex: '#EAB308' },
  { name: 'Gold', hex: '#CA8A04' },
  { name: 'Purple', hex: '#7E22CE' },
];

const STEPS = ['Item & Voice', 'Where & When', 'Private Proof Clues', 'Review & Submit'];

export const ReportLostPage: React.FC = () => {
  const {
    currentUser,
    zones,
    drafts,
    saveDraft,
    deleteDraft,
    submitLostReport,
    isOfflineSimulated,
    aiDegradedMode,
    language,
  } = useApp();
  const [searchParams] = useSearchParams();

  const [step, setStep] = useState(0);
  const [draftId, setDraftId] = useState<string>(`draft-lost-${Date.now()}`);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Earbuds');
  const [brand, setBrand] = useState('');
  const [colorFamilies, setColorFamilies] = useState<string[]>(['Black']);
  const [selectedZones, setSelectedZones] = useState<string[]>(['Central Library']);
  const [locationUnknown, setLocationUnknown] = useState(false);
  const [timeWindow, setTimeWindow] = useState('Earlier today (Last 3 hours)');
  const [description, setDescription] = useState('');
  const [sealedProofHints, setSealedProofHints] = useState('');
  const [containedDraft, setContainedDraft] = useState('');
  const [containedItems, setContainedItems] = useState<{ id: string; name: string; category: ItemCategory; status: 'MISSING' }[]>([]);
  const [photoName, setPhotoName] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [isStockRef, setIsStockRef] = useState(false);
  const [altContact, setAltContact] = useState(currentUser.altPhone);
  const [contactPreference, setContactPreference] = useState<'CAMPUS_EMAIL' | 'CAMPUS_EMAIL_AND_ALT' | 'SECURITY_DESK_ONLY'>('CAMPUS_EMAIL_AND_ALT');
  const [urgency, setUrgency] = useState<'NORMAL' | 'HIGH' | 'P0_URGENT'>('NORMAL');

  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdReport, setCreatedReport] = useState<LostReport | null>(null);
  const [savedOfflineNotice, setSavedOfflineNotice] = useState(false);

  // Resume saved draft or preset registered belonging
  useEffect(() => {
    const presetId = searchParams.get('preset');
    const resumeDraftId = searchParams.get('draft');
    if (presetId) {
      const b = currentUser.registeredBelongings.find((x) => x.id === presetId);
      if (b) {
        setTitle(b.label);
        setCategory(b.category);
        setColorFamilies([b.color]);
        setSealedProofHints(`Pre-registered QR tag ${b.qrTagCode}; serial/mark: ${b.serialHint}`);
      }
    }
    if (resumeDraftId) {
      const found = drafts.find((d) => d.id === resumeDraftId && d.type === 'LOST');
      if (found) {
        setDraftId(found.id);
        setStep(found.step);
        const fd = found.formData;
        if (typeof fd.title === 'string') setTitle(fd.title);
        if (typeof fd.category === 'string') setCategory(fd.category as ItemCategory);
        if (typeof fd.brand === 'string') setBrand(fd.brand);
        if (Array.isArray(fd.colorFamilies)) setColorFamilies(fd.colorFamilies as string[]);
        if (Array.isArray(fd.selectedZones)) setSelectedZones(fd.selectedZones as string[]);
        if (typeof fd.locationUnknown === 'boolean') setLocationUnknown(fd.locationUnknown);
        if (typeof fd.description === 'string') setDescription(fd.description);
        if (typeof fd.sealedProofHints === 'string') setSealedProofHints(fd.sealedProofHints);
      }
    }
  }, [searchParams, currentUser.registeredBelongings, drafts]);

  const simulateVoiceFill = (sampleLang: 'te' | 'en') => {
    setVoiceActive(true);
    window.setTimeout(() => {
      setVoiceActive(false);
      if (sampleLang === 'te') {
        setVoiceTranscript('నా నల్లటి లెదర్ పర్సు లైబ్రరీ దగ్గర పోయింది. లోపల ఎస్‌బీఐ కార్డు ఇంకా నా ఐడీ కార్డు ఉన్నాయి.');
        setTitle('Black Leather Wallet (Lost near Central Library)');
        setCategory('Wallet');
        setBrand('Wildcraft');
        setColorFamilies(['Black', 'Brown']);
        setSelectedZones(['Central Library']);
        setDescription('Lost black leather wallet near Central Library reading room. (Transcribed from Telugu voice input)');
        setSealedProofHints('Contains SBI Debit Card and College ID card inside inner flap.');
        setUrgency('P0_URGENT');
      } else {
        setVoiceTranscript('I lost my matte black Dell 65W Type-C charger somewhere between Block C Lab 3 and the Canteen around 4 PM.');
        setTitle('Black Dell 65W USB-C Laptop Charger');
        setCategory('Charger');
        setBrand('Dell');
        setColorFamilies(['Black']);
        setSelectedZones(['Academic Block C (CSE)', 'Central Canteen & Food Court']);
        setDescription('Black 65W Type-C charger left behind between Block C Lab 3 and Central Canteen.');
        setSealedProofHints('White insulation tape wrapped right next to the USB-C plug.');
      }
    }, 850);
  };

  const toggleColor = (name: string) => {
    setColorFamilies((prev) =>
      prev.includes(name) ? (prev.length > 1 ? prev.filter((c) => c !== name) : prev) : [...prev.slice(0, 1), name]
    );
  };

  const toggleZone = (name: string) => {
    setLocationUnknown(false);
    setSelectedZones((prev) => (prev.includes(name) ? prev.filter((z) => z !== name) : [...prev, name]));
  };

  const validateStep = (s: number): boolean => {
    const nextErr: Record<string, string> = {};
    if (s === 0) {
      if (title.trim().length < 4) nextErr.title = 'Enter a short, clear item name (at least 4 characters).';
      if (description.trim().length < 10)
        nextErr.description = 'Add 1–2 sentences describing the item so matching stays accurate.';
    }
    if (s === 1) {
      if (!locationUnknown && selectedZones.length === 0) {
        nextErr.zones = 'Pick at least one campus zone, or turn on "I’m not sure of the exact location".';
      }
    }
    if (s === 2) {
      if (sealedProofHints.trim().length < 8) {
        nextErr.sealedProofHints =
          'Provide at least one private ownership clue (e.g., scratch, engraving, wallpaper, inner card, or serial last-4).';
      }
      if (category === 'Mobile Phone' && altContact.trim().length < 8) {
        nextErr.altContact = 'Because you lost a phone, an alternate phone or roommate number is required.';
      }
    }
    setErrors(nextErr);
    return Object.keys(nextErr).length === 0;
  };

  const handleSaveDraft = () => {
    saveDraft({
      id: draftId,
      type: 'LOST',
      title: title.trim() || `Untitled ${category} Draft`,
      category,
      updatedAt: 'Just now',
      step,
      formData: {
        title,
        category,
        brand,
        colorFamilies,
        selectedZones,
        locationUnknown,
        timeWindow,
        description,
        sealedProofHints,
      },
    });
  };

  const handleSubmit = async () => {
    setSubmitError('');
    if (!validateStep(0) || !validateStep(1) || !validateStep(2)) {
      setSubmitError('Please review highlighted fields before submitting.');
      return;
    }
    if (isOfflineSimulated) {
      handleSaveDraft();
      setSavedOfflineNotice(true);
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitLostReport({
        idempotencyKey: draftId,
        ownerId: currentUser.id,
        ownerName: currentUser.name,
        title: title.trim(),
        category,
        colorFamilies,
        brand: brand.trim() || 'Unspecified',
        zones: locationUnknown ? ['Campus-Wide (Unknown Location)'] : selectedZones,
        locationUnknown,
        lostDateWindow: timeWindow,
        description: description.trim(),
        originalLanguage: voiceTranscript ? 'te' : language,
        originalTranscript: voiceTranscript || undefined,
        sealedProofHints: sealedProofHints.trim(),
        containedItems: containedItems.length > 0 ? containedItems : undefined,
        hasReferencePhoto: Boolean(photoName),
        photoLabel: photoName ? `${photoName}${isStockRef ? ' (Stock reference)' : ''}` : undefined,
        altContactProvided: Boolean(altContact.trim()),
        altContact: altContact.trim(),
        contactPreference,
        imageFile: photoFile,
        isReferenceStock: isStockRef,
        urgency: category === 'Mobile Phone' || category === 'Documents' || category === 'Wallet' ? 'P0_URGENT' : urgency,
      });
      deleteDraft(draftId);
      setCreatedReport(created);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit lost report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (savedOfflineNotice) {
    return (
      <div className="mx-auto max-w-2xl py-6">
        <div className="card-surface border-amber-200 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
            <WifiOff className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Saved Safely to Offline Queue</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your internet connection is offline right now, so your report & compressed attachments were stored locally with a unique idempotency key—no duplicate uploads will happen when signal returns.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/my-reports?tab=drafts" className="btn-primary">
              View Queued Drafts
            </Link>
            <button type="button" onClick={() => setSavedOfflineNotice(false)} className="btn-secondary">
              Continue Editing
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (createdReport) {
    return (
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <div className="card-surface p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <Badge variant="emerald" className="mt-4">
            Report Active • {createdReport.trackingCode}
          </Badge>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">Your private lost report is live!</h1>
          <p className="mt-2 text-sm text-slate-600">
            We are scanning all 4 Campus Security Desks using{' '}
            <strong>{aiDegradedMode ? 'Deterministic SQL Fallback' : 'Hybrid Cross-Lingual AI'}</strong> without exposing your private proof clues.
          </p>

          {/* What happens next */}
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-left">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">What Happens Next</h2>
            <ol className="mt-3 space-y-3 text-xs text-slate-700">
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white">1</span>
                <span><strong>Continuous Back-Matching:</strong> Checked against existing security shelf stock AND every new found item dropped off over the next 90 days.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white">2</span>
                <span><strong>Multi-Channel Alert:</strong> If a candidate matches, we alert your Campus Email & Backup Contact ({altContact || currentUser.altPhone}).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white">3</span>
                <span><strong>Blind Verification & Pickup QR:</strong> You answer 2 private questions, Admin verifies, and you collect safely at the Campus Security Desk.</span>
              </li>
            </ol>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/matches" className="btn-primary">
              <Sparkles className="h-4 w-4" /> Check Instant Matches
            </Link>
            <Link to="/my-reports" className="btn-secondary">
              View My Reports
            </Link>
            <Link to="/dashboard" className="btn-ghost">
              Back to Dashboard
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
          <Badge variant="rose">Private Lost Report</Badge>
          <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Report a Lost Item</h1>
          <p className="text-sm text-slate-500">
            Takes under 45 seconds. Your ownership clues stay strictly encrypted and invisible to other users.
          </p>
        </div>
        <button type="button" onClick={handleSaveDraft} className="btn-secondary shrink-0 text-xs">
          <Save className="h-3.5 w-3.5" /> Save Draft
        </button>
      </div>

      <div className="card-surface p-5">
        <StepProgress steps={STEPS} currentStep={step} onStepClick={setStep} />
      </div>

      {submitError && <ErrorBanner title="Check Required Fields" message={submitError} />}

      {/* Voice Quick-Fill Helper on Step 0 */}
      {step === 0 && (
        <div className="rounded-2xl border border-brand-200 bg-gradient-to-r from-brand-50 via-white to-indigo-50/50 p-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
                {voiceActive ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">Prefer speaking? Use Telugu / English Voice Intake</p>
                <p className="text-xs text-slate-600">
                  {voiceActive
                    ? 'Listening & normalizing into canonical bilingual attributes...'
                    : 'Try one-tap demo voice transcription in Telugu or English.'}
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={voiceActive}
                onClick={() => simulateVoiceFill('te')}
                className="btn-secondary py-2 text-xs"
              >
                తెలుగు Voice Demo
              </button>
              <button
                type="button"
                disabled={voiceActive}
                onClick={() => simulateVoiceFill('en')}
                className="btn-secondary py-2 text-xs"
              >
                English Voice Demo
              </button>
            </div>
          </div>
          {voiceTranscript && (
            <div className="mt-3 rounded-xl bg-white p-3 text-xs text-slate-700 ring-1 ring-brand-200/70">
              <span className="font-bold text-brand-700">Transcript captured:</span> “{voiceTranscript}”
            </div>
          )}
        </div>
      )}

      {/* Main Wizard Card */}
      <div className="card-surface p-6 sm:p-7">
        {step === 0 && (
          <div className="space-y-5">
            <div>
              <label htmlFor="lost-title" className="mb-1.5 block text-xs font-bold text-slate-700">
                What did you lose? *
              </label>
              <input
                id="lost-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={`input-field ${errors.title ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
                placeholder="e.g., Matte Black boAt Airdopes 141 Case or Silver Casio Watch"
              />
              {errors.title && (
                <p className="mt-1 flex items-center gap-1 text-xs text-rose-600">
                  <AlertCircle className="h-3.5 w-3.5" /> {errors.title}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="lost-category" className="mb-1.5 block text-xs font-bold text-slate-700">
                  Category *
                </label>
                <select
                  id="lost-category"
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
                <label htmlFor="lost-brand" className="mb-1.5 block text-xs font-bold text-slate-700">
                  Brand / Model <span className="font-normal text-slate-500">(Optional — don’t guess if unsure)</span>
                </label>
                <input
                  id="lost-brand"
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="input-field"
                  placeholder="e.g., Samsung, Dell, Milton, Unbranded"
                />
              </div>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold text-slate-700">
                Color Family <span className="font-normal text-slate-400">(Pick up to 2 close colors to handle lighting drift)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {COLOR_SWATCHES.map((sw) => {
                  const active = colorFamilies.includes(sw.name);
                  return (
                    <button
                      key={sw.name}
                      type="button"
                      onClick={() => toggleColor(sw.name)}
                      className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? 'border-brand-600 bg-brand-50 text-brand-800 ring-2 ring-brand-100'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300"
                        style={{ backgroundColor: sw.hex }}
                      />
                      {sw.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor="lost-description" className="mb-1.5 block text-xs font-bold text-slate-700">
                General Description *
              </label>
              <textarea
                id="lost-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`input-field ${errors.description ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
                placeholder="Describe size, material, or condition in plain English or Telugu/Tenglish..."
              />
              {errors.description && (
                <p className="mt-1 flex items-center gap-1 text-xs text-rose-600">
                  <AlertCircle className="h-3.5 w-3.5" /> {errors.description}
                </p>
              )}
            </div>

            {/* Split-item recovery for Bags */}
            {category === 'Bag' && (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-xs font-bold text-slate-800">
                  Items Inside Bag (Enables Partial Recovery if items get separated)
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    type="text"
                    value={containedDraft}
                    onChange={(e) => setContainedDraft(e.target.value)}
                    className="input-field py-2 text-xs"
                    placeholder="e.g., Dell Charger, Chemistry Lab Manual, ID Card"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!containedDraft.trim()) return;
                      setContainedItems((prev) => [
                        ...prev,
                        { id: `sub-${Date.now()}`, name: containedDraft.trim(), category: 'Other', status: 'MISSING' },
                      ]);
                      setContainedDraft('');
                    }}
                    className="btn-secondary shrink-0 py-2 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add
                  </button>
                </div>
                {containedItems.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {containedItems.map((ci) => (
                      <span
                        key={ci.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200"
                      >
                        {ci.name}
                        <button
                          type="button"
                          onClick={() => setContainedItems((prev) => prev.filter((x) => x.id !== ci.id))}
                          className="text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <label className="text-xs font-bold text-slate-700">
                Where did you visit? <span className="font-normal text-slate-500">(Select multiple campus zones if unsure)</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200">
                <input
                  type="checkbox"
                  checked={locationUnknown}
                  onChange={(e) => setLocationUnknown(e.target.checked)}
                  className="rounded border-amber-400 text-amber-600"
                />
                I don’t know the exact location
              </label>
            </div>

            {errors.zones && (
              <p className="flex items-center gap-1 text-xs text-rose-600">
                <AlertCircle className="h-3.5 w-3.5" /> {errors.zones}
              </p>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2">
              {zones.map((z) => {
                const selected = !locationUnknown && selectedZones.includes(z.officialName);
                return (
                  <button
                    key={z.id}
                    type="button"
                    disabled={locationUnknown}
                    onClick={() => toggleZone(z.officialName)}
                    className={`rounded-xl border p-3 text-left transition-all disabled:opacity-45 ${
                      selected
                        ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">{z.officialName}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">Also known as: {z.aliases.join(', ')}</p>
                  </button>
                );
              })}
            </div>

            <div>
              <label htmlFor="lost-time-window" className="mb-1.5 block text-xs font-bold text-slate-700">
                Approximate Time Lost <span className="font-normal text-slate-500">(System automatically buffers ±36h for memory drift)</span>
              </label>
              <select id="lost-time-window" value={timeWindow} onChange={(e) => setTimeWindow(e.target.value)} className="input-field">
                <option>Just now (Within 1 hour)</option>
                <option>Earlier today (Last 3 hours)</option>
                <option>Yesterday</option>
                <option>2–3 days ago</option>
                <option>4–14 days ago (Delayed report — back-matching enabled)</option>
              </select>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <PrivacyShieldCallout
              title="Encrypted Private Ownership Proof (Never Shown Publicly)"
              message="Only verified Admins and the blind matching engine compare these clues against found items. Mention a scratch, sticker, engraving, wallpaper, inside-pocket item, or serial/IMEI last 4 digits."
            />

            <div>
              <label htmlFor="lost-sealed-clues" className="mb-1.5 block text-xs font-bold text-slate-700">
                Secret Distinguishing Marks / Proof of Ownership *
              </label>
              <textarea
                id="lost-sealed-clues"
                rows={3}
                value={sealedProofHints}
                onChange={(e) => setSealedProofHints(e.target.value)}
                className={`input-field ${errors.sealedProofHints ? 'border-rose-400 ring-2 ring-rose-100' : ''}`}
                placeholder="e.g., Small scratch next to USB-C port, IMEI ends in 4829, golden retriever wallpaper, or initials 'AR' inside cover..."
              />
              {errors.sealedProofHints && (
                <p className="mt-1 flex items-center gap-1 text-xs text-rose-600">
                  <AlertCircle className="h-3.5 w-3.5" /> {errors.sealedProofHints}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-700">
                Optional Reference Photo <span className="font-normal text-slate-400">(Optional — EXIF GPS auto-stripped)</span>
              </label>
              <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <ImagePlus className="h-5 w-5 text-slate-400" />
                  <div className="text-xs">
                    <p className="font-semibold text-slate-800">{photoName || 'No photo attached yet'}</p>
                    <p className="text-slate-500">Attach an old photo or product screenshot for visual cues.</p>
                  </div>
                </div>
                <label className="btn-secondary cursor-pointer py-2 text-xs">
                  Choose Image
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setPhotoName(f.name);
                        setPhotoFile(f);
                      }
                    }}
                  />
                </label>
              </div>
              {photoName && (
                <label className="mt-2 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={isStockRef}
                    onChange={(e) => setIsStockRef(e.target.checked)}
                    className="rounded border-slate-300 text-brand-600"
                  />
                  This is a stock/internet reference photo (not a live photo of my exact item)
                </label>
              )}
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
              <label htmlFor="lost-alt-contact" className="mb-1 block text-xs font-bold text-amber-950">
                Alternate Recovery Contact {category === 'Mobile Phone' ? '*' : '(Recommended)'}
              </label>
              <p className="mb-2 text-[11px] text-amber-900/80">
                Used to send Pickup QRs if your primary phone is lost, dead, or out of network.
              </p>
              <input
                id="lost-alt-contact"
                type="text"
                value={altContact}
                onChange={(e) => setAltContact(e.target.value)}
                className={`input-field ${errors.altContact ? 'border-rose-400' : ''}`}
                placeholder="+91 98480 11223 (Roommate / Parent)"
              />
              {errors.altContact && <p className="mt-1 text-xs text-rose-600">{errors.altContact}</p>}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">Review Your Private Lost Report</h2>
            <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-slate-500">Item & Category</p>
                <p className="mt-0.5 font-bold text-slate-900">{title} ({category})</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Colors & Brand</p>
                <p className="mt-0.5 font-bold text-slate-900">{colorFamilies.join(', ')} • {brand || 'Unspecified'}</p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Campus Zones</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {locationUnknown ? 'Campus-Wide (Exact Location Unknown)' : selectedZones.join(', ')}
                </p>
              </div>
              <div>
                <p className="font-semibold text-slate-500">Time Window</p>
                <p className="mt-0.5 font-bold text-slate-900">{timeWindow}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="flex items-center gap-1 font-semibold text-brand-700">
                  <Lock className="h-3.5 w-3.5" /> Encrypted Proof Clues (Hidden from public)
                </p>
                <p className="mt-0.5 rounded-lg bg-white p-2.5 text-slate-700 ring-1 ring-slate-200">
                  {sealedProofHints}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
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
            <button type="button" disabled={submitting} onClick={handleSubmit} className="btn-primary">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              {submitting ? 'Submitting Securely...' : isOfflineSimulated ? 'Queue Offline Report' : 'Submit Lost Report'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
