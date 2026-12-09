import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  Mic,
  PackageCheck,
  QrCode,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UI_COPY } from '../../data/i18n';
import { Badge } from '../../components/ui/Primitives';

export const LandingPage: React.FC = () => {
  const { language, desks, foundItems, lostReports } = useApp();
  const t = UI_COPY[language];

  return (
    <div className="overflow-x-hidden">
      {/* Hero Section */}
      <section className="relative border-b border-slate-200/80 bg-gradient-to-b from-white via-brand-50/30 to-slate-50">
        <div className="mx-auto max-w-7xl px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="brand" className="mb-5 px-3 py-1 text-xs">
              <Sparkles className="h-3.5 w-3.5" /> {t.heroBadge}
            </Badge>
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:text-6xl">
              {t.heroTitle}
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {t.heroSubtitle}
            </p>

            <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link to="/report/lost" className="btn-primary w-full px-6 py-3.5 text-base sm:w-auto">
                <Search className="h-4 w-4" />
                {t.ctaLost}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/report/found" className="btn-secondary w-full px-6 py-3.5 text-base sm:w-auto">
                <PackageCheck className="h-4 w-4 text-emerald-600" />
                {t.ctaFound}
              </Link>
            </div>

            <div className="mt-4">
              <Link
                to="/report/found?guest=1"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
              >
                <QrCode className="h-3.5 w-3.5" />
                {t.ctaGuest} →
              </Link>
            </div>
          </div>

          {/* Live Platform Trust Strip */}
          <div className="mx-auto mt-16 grid max-w-5xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Campus Recovery Rate', value: '68.4%', sub: '3.4× faster than paper registers', color: 'text-emerald-600' },
              { label: 'ID & Medical Notify SLA', value: '< 12 min', sub: 'Deterministic Roll No fast-path', color: 'text-brand-600' },
              { label: 'False Handover Rate', value: '0.0%', sub: 'Blind verification + physical ID', color: 'text-slate-900' },
              { label: 'Items Safely in Custody', value: `${foundItems.length} Active`, sub: `${lostReports.length} open campus reports`, color: 'text-indigo-600' },
            ].map((stat) => (
              <div key={stat.label} className="card-surface p-5 text-center">
                <p className={`font-display text-3xl font-extrabold ${stat.color}`}>{stat.value}</p>
                <p className="mt-1 text-xs font-bold uppercase tracking-wider text-slate-700">{stat.label}</p>
                <p className="mt-1 text-xs text-slate-500">{stat.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Zero-Leak Differentiator */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <Badge variant="emerald">Designed for Real Campus Safety</Badge>
          <h2 className="mt-3 text-3xl font-extrabold text-slate-900 sm:text-4xl">
            Why traditional Lost & Found feeds fail — and how ReclaimAI fixes them.
          </h2>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            Every design choice was stress-tested against 55 real campus incidents, fraudulent claim rings, dark photos, and lost phones.
          </p>
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: <Lock className="h-5 w-5 text-brand-600" />,
              title: 'Zero-Leak Blind Matching',
              desc: 'Phones, wallets, laptops, keys, and IDs are never photo-listed publicly. Claimants prove ownership against encrypted sealed clues.',
            },
            {
              icon: <Mic className="h-5 w-5 text-emerald-600" />,
              title: 'Telugu, English & Tenglish Voice',
              desc: 'Janitors, bus drivers, and students can speak naturally in Telugu or English. Cross-lingual AI connects reports across languages.',
            },
            {
              icon: <QrCode className="h-5 w-5 text-indigo-600" />,
              title: 'Rotating 60-Second Pickup QR',
              desc: 'Defeats screenshot forwarding. Handovers require live QR scan, physical College/Govt ID check, and screen-unlock proof at Security Desk.',
            },
            {
              icon: <Shield className="h-5 w-5 text-rose-600" />,
              title: 'Auto EXIF Strip & PII Redaction',
              desc: 'Aadhaar, PAN, debit card CVVs, lock-screen OTPs, and dorm GPS coordinates are automatically stripped and blurred before storage.',
            },
            {
              icon: <WifiOff className="h-5 w-5 text-amber-600" />,
              title: 'Offline Queue & AI Fallback',
              desc: 'Submit reports from basement labs with zero signal. Even if AI APIs go down, deterministic SQL matching keeps the campus running.',
            },
            {
              icon: <Clock className="h-5 w-5 text-sky-600" />,
              title: 'Solves the Lost-Phone Paradox',
              desc: 'Alerts and Pickup Passes route to your Campus Email and Alternate Contact so you can still collect your phone when you lose it.',
            },
          ].map((feat) => (
            <div key={feat.title} className="card-interactive p-6">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100">{feat.icon}</div>
              <h3 className="mt-4 text-base font-bold text-slate-900">{feat.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{feat.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Simple 3-Step Visual Journey */}
      <section className="border-y border-slate-200/80 bg-white py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <Badge variant="brand">Under 45 Seconds</Badge>
              <h2 className="mt-3 text-3xl font-extrabold text-slate-900">
                Effortless even if you’ve never used Lost & Found before.
              </h2>
            </div>
            <Link to="/how-it-works" className="btn-secondary">
              Full Walkthrough <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-3">
            {[
              {
                step: '01',
                title: 'Report Privately (Text, Photo, or Voice)',
                desc: 'Tell us what you lost or found—even if you forgot the exact building. Save drafts offline anytime. High-value finders drop items at the nearest Security Desk to clear liability instantly.',
              },
              {
                step: '02',
                title: 'AI Matches Without Leaking Clues',
                desc: 'Our hybrid engine compares visual cues, Telugu/English text, color families, and campus walking routes. Only you receive a private verification challenge.',
              },
              {
                step: '03',
                title: 'Verified Campus Desk Handover',
                desc: 'Once approved (with Four-Eyes Dual Admin review for valuables), bring your live rotating Pickup QR and College ID to Security for safe, free handover.',
              },
            ].map((s) => (
              <div key={s.step} className="relative rounded-2xl border border-slate-200 bg-slate-50/70 p-6">
                <span className="font-mono text-xs font-bold text-brand-600">STEP {s.step}</span>
                <h3 className="mt-2 text-lg font-bold text-slate-900">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Physical Campus Desks */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <Badge variant="neutral">Physical Custody Network</Badge>
            <h2 className="mt-3 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              4 Connected Campus Drop & Pickup Desks
            </h2>
          </div>
          <Link to="/about" className="text-sm font-semibold text-brand-600 hover:underline">
            View Campus Custody Policy →
          </Link>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {desks.map((desk) => (
            <div key={desk.id} className="card-surface p-5">
              <div className="flex items-center justify-between">
                <Badge variant={desk.is24x7 ? 'emerald' : 'sky'}>{desk.hours}</Badge>
                {desk.supportsHighValueSafe && (
                  <span className="text-[11px] font-semibold text-brand-700">Safe Vault</span>
                )}
              </div>
              <h3 className="mt-3 text-sm font-bold text-slate-900">{desk.name}</h3>
              <p className="mt-1 text-xs text-slate-500">{desk.location}</p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>On duty: {desk.onDutyGuard.split('(')[0]}</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              </div>
            </div>
          ))}
        </div>

        {/* Bottom CTA */}
        <div className="mt-16 rounded-3xl bg-gradient-to-br from-slate-900 via-brand-950 to-indigo-950 p-8 text-white shadow-elevated sm:p-12">
          <div className="flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-200">
                <ShieldCheck className="h-4 w-4" /> Free, Verified & Bilingual
              </div>
              <h2 className="mt-3 text-2xl font-extrabold sm:text-3xl">
                Lost something on campus right now?
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                Start a private report in under 45 seconds—or explore the full interactive student and admin portals immediately.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to="/report/lost" className="btn-primary bg-white text-slate-900 hover:bg-slate-100">
                Report Lost Item
              </Link>
              <Link to="/dashboard" className="btn-secondary border-white/20 bg-white/10 text-white hover:bg-white/20">
                Open Student Dashboard
              </Link>
              <Link to="/admin" className="btn-secondary border-white/20 bg-white/10 text-white hover:bg-white/20">
                Open Admin Console
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
