import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, ChevronDown, Lock, Scale, ShieldCheck, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge } from '../../components/ui/Primitives';

const FAQS = [
  {
    q: 'Why can’t I browse photos of found phones, laptops, or wallets?',
    a: 'Publicly listing photos or descriptions of valuable items allows dishonest people to copy visible marks and steal them. ReclaimAI uses Zero-Leak Blind Matching: submit a private lost report and our engine matches it securely against encrypted sealed custody records.',
  },
  {
    q: 'What if I lost my mobile phone and can’t receive SMS OTPs?',
    a: 'During registration and lost-phone reporting, ReclaimAI routes all match alerts and pickup passes to your Campus Email and an Alternate Contact (roommate/parent). You can also walk into Main Gate Security with your physical College ID and unlock the phone in person.',
  },
  {
    q: 'Can I report in Telugu or without installing any app?',
    a: 'Yes! Switch the top-bar toggle to తెలుగు anytime, speak using Telugu/English/Tenglish voice intake, or scan a corridor QR code to submit a 15-second Guest report in your mobile browser with zero signup.',
  },
  {
    q: 'How long does Campus Security keep unclaimed items?',
    a: 'Low-value items (bottles, umbrellas) are held 30 days; Medium-value items 60 days; High-value electronics 90 days; and Government IDs, Passports, or Original Certificates at least 180 days before formal Committee-signed transfer to issuing authorities.',
  },
  {
    q: 'Can my roommate pick up my approved item if I am sick or out of station?',
    a: 'Yes! From your Recovery Tracking page, tap "Authorize Proxy Pickup", enter your roommate’s Roll Number, and share the single-use OTP. They must present their own physical College ID at the Security Desk.',
  },
];

export const AboutPage: React.FC = () => {
  const { desks } = useApp();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <Badge variant="brand">About ReclaimAI</Badge>
        <h1 className="mt-3 text-3xl font-extrabold text-slate-900 sm:text-4xl">
          Built for real campus scale, physical chain of custody, and zero privacy compromise.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-600">
          On a campus of 10,000+ students, 500 staff, and daily visitors, belongings are lost every hour across lecture halls, buses, labs, canteens, and hostels. Paper registers fail because desks are siloed; WhatsApp groups fail because scammers and spam take over. ReclaimAI bridges human campus security with privacy-first AI.
        </p>
      </div>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {[
          {
            icon: <Lock className="h-5 w-5 text-brand-600" />,
            title: 'DPDP Act 2023 Ready',
            desc: 'Mandatory EXIF GPS removal, local VPC PII card redaction, minimal data collection, and automated 7-day sensitive vault media purge after recovery.',
          },
          {
            icon: <Scale className="h-5 w-5 text-emerald-600" />,
            title: 'Segregation of Duties',
            desc: 'Security guards log & release physical custody; Student Affairs Admins verify blind proofs; Dual-Admin Four-Eyes approval protects critical valuables.',
          },
          {
            icon: <Users className="h-5 w-5 text-indigo-600" />,
            title: 'Inclusive by Design',
            desc: 'Engineered for budget Android phones, weak basement Wi-Fi, Telugu-speaking campus staff, visiting parents, and first-time users.',
          },
        ].map((card) => (
          <div key={card.title} className="card-surface p-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100">{card.icon}</div>
            <h3 className="mt-4 text-base font-bold text-slate-900">{card.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.desc}</p>
          </div>
        ))}
      </div>

      {/* Desk Directory */}
      <div className="mt-14">
        <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <Building2 className="h-5 w-5 text-brand-600" /> Official Campus Custody Desks
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {desks.map((d) => (
            <div key={d.id} className="card-surface p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{d.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">{d.location}</p>
                </div>
                <Badge variant={d.is24x7 ? 'emerald' : 'sky'}>{d.hours}</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
                <span className="rounded-lg bg-slate-100 px-2.5 py-1">On Duty: {d.onDutyGuard}</span>
                {d.supportsHighValueSafe && (
                  <span className="rounded-lg bg-brand-50 px-2.5 py-1 font-medium text-brand-700">
                    High-Value Safe Vault
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* FAQ */}
      <div className="mt-14">
        <h2 className="text-xl font-bold text-slate-900">Frequently Asked Questions</h2>
        <div className="mt-4 space-y-3">
          {FAQS.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={faq.q} className="card-surface overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                >
                  <span className="text-sm font-bold text-slate-900">{faq.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-4 text-sm leading-relaxed text-slate-600">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-12 flex items-center justify-between rounded-2xl border border-brand-200 bg-brand-50/60 p-6">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-brand-600" />
          <div>
            <p className="text-sm font-bold text-slate-900">Ready to try ReclaimAI?</p>
            <p className="text-xs text-slate-600">Sign in with Campus SSO or report a found item as a guest.</p>
          </div>
        </div>
        <Link to="/login" className="btn-primary">
          Sign In
        </Link>
      </div>
    </div>
  );
};
