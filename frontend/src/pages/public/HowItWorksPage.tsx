import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  EyeOff,
  FileCheck,
  Mic,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Badge, PrivacyShieldCallout } from '../../components/ui/Primitives';

export const HowItWorksPage: React.FC = () => {
  const [roleView, setRoleView] = useState<'owner' | 'finder'>('owner');

  const ownerSteps = [
    {
      num: '1',
      title: 'Submit a Private Lost Report (Text, Photo, or Telugu/English Voice)',
      desc: 'Describe what you lost in plain language. Don’t know the exact building? Select "Multiple Zones" or "I’m Not Sure." Add an Alternate Recovery Contact if you lost your phone.',
      icon: <Mic className="h-5 w-5 text-brand-600" />,
    },
    {
      num: '2',
      title: 'Hybrid Blind Matching Runs Automatically',
      desc: 'ReclaimAI compares your report against every campus desk’s inventory—across English & Telugu—without publishing your personal details or showing secret item clues.',
      icon: <EyeOff className="h-5 w-5 text-indigo-600" />,
    },
    {
      num: '3',
      title: 'Prove Ownership via Private Challenge',
      desc: 'When a strong match appears, answer 2 neutral questions based on sealed features only the true owner knows (e.g., wallpaper, USB scratch, serial last-4, inner pocket item).',
      icon: <FileCheck className="h-5 w-5 text-amber-600" />,
    },
    {
      num: '4',
      title: 'Human Review + Live Rotating Pickup QR',
      desc: 'Campus Admins verify your proof (Dual-Admin Four-Eyes review for valuables). You receive a 60-second rotating Pickup QR and desk bin location.',
      icon: <QrCode className="h-5 w-5 text-emerald-600" />,
    },
    {
      num: '5',
      title: 'Safe Handover at Campus Security Desk',
      desc: 'Show your live QR and physical College/Govt ID (or unlock your phone in front of Security). You sign digitally and walk away with your item—100% free.',
      icon: <ShieldCheck className="h-5 w-5 text-brand-600" />,
    },
  ];

  const finderSteps = [
    {
      num: '1',
      title: 'Snap a 15-Second Report (No App or Signup Needed)',
      desc: 'Scan any corridor poster QR or open ReclaimAI. Take a quick photo of the closed item (our AI automatically strips EXIF GPS and blurs any visible ID cards or lock screens).',
      icon: <Mic className="h-5 w-5 text-emerald-600" />,
    },
    {
      num: '2',
      title: 'Never Take Valuables to Your Hostel Room',
      desc: 'For phones, wallets, laptops, keys, or AirTag items, drop them at the nearest 24×7 Security Desk or Drop Box immediately—avoiding midnight confrontations or false accusations.',
      icon: <AlertTriangle className="h-5 w-5 text-amber-600" />,
    },
    {
      num: '3',
      title: 'Receive an Instant Digital Custody Clearance Receipt',
      desc: 'When the Guard scans your item into a tamper-evident shelf bag, your app immediately records CUSTODY_CLEARED—protecting you from any liability.',
      icon: <CheckCircle2 className="h-5 w-5 text-brand-600" />,
    },
    {
      num: '4',
      title: 'Stay 100% Anonymous & Earn Campus Karma',
      desc: 'Your phone number and dorm are never shared with claimants. When the item is safely returned, you receive an anonymous thank-you and Good Samaritan Merit Points.',
      icon: <UserCheck className="h-5 w-5 text-indigo-600" />,
    },
  ];

  const steps = roleView === 'owner' ? ownerSteps : finderSteps;

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="text-center">
        <Badge variant="brand">Beginner-Friendly Guide</Badge>
        <h1 className="mt-3 text-3xl font-extrabold text-slate-900 sm:text-4xl">
          How ReclaimAI Works
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-600 sm:text-base">
          Choose your situation below to see the exact step-by-step journey—from reporting to verified safe handover.
        </p>

        <div className="mt-7 inline-flex rounded-2xl border border-slate-200 bg-white p-1.5 shadow-soft">
          <button
            type="button"
            onClick={() => setRoleView('owner')}
            className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition-all ${
              roleView === 'owner' ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            I Lost an Item
          </button>
          <button
            type="button"
            onClick={() => setRoleView('finder')}
            className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition-all ${
              roleView === 'finder' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            I Found an Item
          </button>
        </div>
      </div>

      <div className="mt-10 space-y-4">
        {steps.map((s) => (
          <div key={s.num} className="card-surface flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-100">
              {s.icon}
            </div>
            <div className="flex-1">
              <span className="font-mono text-xs font-bold uppercase text-brand-600">Step {s.num}</span>
              <h3 className="mt-1 text-lg font-bold text-slate-900">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.desc}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-10">
        <PrivacyShieldCallout
          title="Golden Rules for Safe Campus Handover"
          message="1) Never pay UPI/cash rewards—report extortion instantly. 2) Never meet strangers off-campus or inside hostels late at night; use 24×7 Security Desks. 3) Never plug found USB drives into any laptop (malware risk). 4) Always carry physical College or Govt ID at pickup."
        />
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
        <Link to="/report/lost" className="btn-primary px-6 py-3">
          Report a Lost Item <ArrowRight className="h-4 w-4" />
        </Link>
        <Link to="/report/found" className="btn-secondary px-6 py-3">
          Report a Found Item
        </Link>
      </div>
    </div>
  );
};
