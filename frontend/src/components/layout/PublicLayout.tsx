import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Globe, Menu, ShieldAlert, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { UI_COPY } from '../../data/i18n';
import { BrandLogo } from '../ui/Primitives';

export const PublicLayout: React.FC = () => {
  const { language, setLanguage, isAuthenticated, currentUser, loginAsRole, backendConnected, backendMode } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const t = UI_COPY[language];

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <div className="border-b border-brand-800 bg-slate-900 px-4 py-2 text-center text-xs text-slate-200">
        <span className="font-semibold text-white">
          {backendConnected ? `Live Backend Connected (${backendMode}):` : 'Campus Portal:'}
        </span>{' '}
        Quick-sign into seeded accounts:
        <span className="ml-2 inline-flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={async () => {
              await loginAsRole('student');
              navigate('/dashboard');
            }}
            className="rounded-md bg-white/15 px-2.5 py-0.5 font-semibold text-white transition-colors hover:bg-white/25"
          >
            Student
          </button>
          <button
            type="button"
            onClick={async () => {
              await loginAsRole('staff');
              navigate('/admin/custody');
            }}
            className="rounded-md bg-white/15 px-2.5 py-0.5 font-semibold text-white transition-colors hover:bg-white/25"
          >
            Staff / Security
          </button>
          <button
            type="button"
            onClick={async () => {
              await loginAsRole('admin');
              navigate('/admin');
            }}
            className="rounded-md bg-white/15 px-2.5 py-0.5 font-semibold text-white transition-colors hover:bg-white/25"
          >
            Admin
          </button>
        </span>
      </div>

      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link to="/" aria-label="ReclaimAI Home" className="shrink-0">
            <BrandLogo />
          </Link>

          <nav className="hidden items-center gap-1 lg:flex">
            {[
              { to: '/how-it-works', label: t.navHowItWorks },
              { to: '/about', label: t.navAbout },
              { to: '/browse/found', label: 'Redacted Board' },
              { to: '/dashboard', label: 'Student Portal' },
              { to: '/admin', label: 'Admin Console' },
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                    isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden shrink-0 items-center gap-2 lg:flex">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'te' : 'en')}
              className="btn-ghost border border-slate-200 text-xs font-semibold"
              title="Switch English / Telugu"
            >
              <Globe className="h-3.5 w-3.5 text-brand-600" />
              {t.teluguLabel}
            </button>
            {isAuthenticated ? (
              <Link
                to={currentUser.role === 'admin' || currentUser.role === 'security' ? '/admin' : '/dashboard'}
                className="btn-primary"
              >
                Open {currentUser.role === 'admin' ? 'Admin' : currentUser.role === 'security' ? 'Security' : 'Dashboard'}
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  {t.navLogin}
                </Link>
                <Link to="/register" className="btn-primary">
                  {t.navRegister}
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden animate-fade-in">
            <div className="flex flex-col gap-1.5">
              <Link to="/how-it-works" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                {t.navHowItWorks}
              </Link>
              <Link to="/about" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                {t.navAbout}
              </Link>
              <Link to="/dashboard" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Student Portal
              </Link>
              <Link to="/admin" onClick={() => setMobileOpen(false)} className="rounded-xl px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
                Admin & Security Console
              </Link>
              <div className="mt-2 flex items-center gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'en' ? 'te' : 'en')}
                  className="btn-secondary flex-1 text-xs"
                >
                  <Globe className="h-3.5 w-3.5" /> {t.teluguLabel}
                </button>
                <Link to="/login" onClick={() => setMobileOpen(false)} className="btn-primary flex-1 text-xs">
                  {t.navLogin}
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <BrandLogo />
              <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-500">
                Privacy-first campus Lost & Found & physical chain-of-custody platform built for 10,000+ students, staff, visitors, and 24×7 security desks.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 ring-1 ring-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" />
                100% Free Service — Never pay UPI fees or meet strangers off-campus.
              </div>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">Quick Actions</h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><Link to="/report/lost" className="hover:text-brand-600">Report Lost Item</Link></li>
                <li><Link to="/report/found" className="hover:text-brand-600">Report Found Item</Link></li>
                <li><Link to="/browse/found" className="hover:text-brand-600">Browse Low-Value Board</Link></li>
                <li><Link to="/recovery" className="hover:text-brand-600">Track Pickup QR</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900">Campus Trust</h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li><Link to="/how-it-works" className="hover:text-brand-600">How Blind Matching Works</Link></li>
                <li><Link to="/about" className="hover:text-brand-600">Security Desk Hours</Link></li>
                <li><Link to="/login" className="hover:text-brand-600">Campus SSO Login</Link></li>
                <li><Link to="/admin" className="hover:text-brand-600">Security & Admin Portal</Link></li>
              </ul>
            </div>
          </div>
          <div className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-6 text-xs text-slate-600 sm:flex-row">
            <p>© 2026 ReclaimAI Campus Systems. DPDP Act 2023 Compliant Prototype.</p>
            <p>Emergency Security Helpline: Ext. 100 / Main Gate 24×7</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
