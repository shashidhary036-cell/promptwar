import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  Box,
  CheckSquare,
  Compass,
  FileSearch,
  FileText,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageCheck,
  PlusCircle,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BrandLogo } from '../ui/Primitives';

interface NavItem {
  to: string;
  label: string;
  icon: React.ReactNode;
  badge?: number;
  end?: boolean;
}

export const AppShell: React.FC<{ variant: 'user' | 'admin' }> = ({ variant }) => {
  const {
    isAuthenticated,
    currentUser,
    backendConnected,
    backendMode,
    language,
    setLanguage,
    isOfflineSimulated,
    setIsOfflineSimulated,
    aiDegradedMode,
    setAiDegradedMode,
    notifications,
    matches,
    claims,
    fraudReports,
    drafts,
    loginAsRole,
    logout,
  } = useApp();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const navigate = useNavigate();

  const isPrivileged = currentUser.role === 'admin' || currentUser.role === 'staff' || currentUser.role === 'security';

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="card-surface w-full max-w-md p-8 text-center">
          <div className="mx-auto flex justify-center">
            <BrandLogo />
          </div>
          <h1 className="mt-5 text-xl font-extrabold text-slate-900">Sign in required</h1>
          <p className="mt-2 text-sm text-slate-500">
            This portal is protected by JWT authentication & RBAC. Sign in with your Campus account or try a seeded account below.
          </p>
          <div className="mt-6 space-y-2.5">
            <Link to="/login" className="btn-primary w-full">
              Go to Sign In
            </Link>
            <div className="grid grid-cols-3 gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await loginAsRole('student');
                  navigate('/dashboard');
                }}
                className="btn-secondary px-2 py-2 text-xs"
              >
                Student
              </button>
              <button
                type="button"
                onClick={async () => {
                  await loginAsRole('staff');
                  navigate('/admin/custody');
                }}
                className="btn-secondary px-2 py-2 text-xs"
              >
                Staff
              </button>
              <button
                type="button"
                onClick={async () => {
                  await loginAsRole('admin');
                  navigate('/admin');
                }}
                className="btn-secondary px-2 py-2 text-xs"
              >
                Admin
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'admin' && !isPrivileged) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="card-surface w-full max-w-md p-8 text-center">
          <Shield className="mx-auto h-10 w-10 text-rose-600" />
          <h1 className="mt-4 text-xl font-extrabold text-slate-900">403 — Staff or Admin Role Required</h1>
          <p className="mt-2 text-sm text-slate-600">
            You are signed in as <strong>{currentUser.name}</strong> ({currentUser.role.toUpperCase()}). Student accounts cannot access Admin & Security Operations.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link to="/dashboard" className="btn-primary text-xs">
              Return to Student Dashboard
            </Link>
            <button
              type="button"
              onClick={async () => {
                await loginAsRole('admin');
                navigate('/admin');
              }}
              className="btn-secondary text-xs"
            >
              Sign in as Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const activeMatches = matches.filter((m) => m.status === 'NEW').length;
  const pendingVerifications = claims.filter((c) =>
    ['UNDER_REVIEW', 'CONTESTED', 'AWAITING_2ND_APPROVAL'].includes(c.status)
  ).length;
  const openFraud = fraudReports.filter((f) => f.status !== 'RESOLVED').length;

  const userNav: NavItem[] = [
    { to: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: '/report/lost', label: 'Report Lost Item', icon: <PlusCircle className="h-4 w-4 text-rose-500" /> },
    { to: '/report/found', label: 'Report Found Item', icon: <PackageCheck className="h-4 w-4 text-emerald-600" /> },
    { to: '/matches', label: 'Potential Matches', icon: <Sparkles className="h-4 w-4" />, badge: activeMatches || undefined },
    { to: '/recovery', label: 'Recovery & Pickup QR', icon: <ShieldCheck className="h-4 w-4" /> },
    { to: '/my-reports', label: 'My Reports & Drafts', icon: <FileText className="h-4 w-4" />, badge: drafts.length || undefined },
    { to: '/browse/found', label: 'Browse Found (Redacted)', icon: <Search className="h-4 w-4" /> },
    { to: '/browse/lost', label: 'Browse Missing Alerts', icon: <Compass className="h-4 w-4" /> },
    { to: '/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" />, badge: unreadNotifs || undefined },
    { to: '/settings', label: 'Profile & Settings', icon: <Settings className="h-4 w-4" /> },
  ];

  const adminNav: NavItem[] = [
    { to: '/admin', label: 'Ops Dashboard', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
    { to: '/admin/verifications', label: 'Verification Review', icon: <CheckSquare className="h-4 w-4" />, badge: pendingVerifications || undefined },
    { to: '/admin/custody', label: 'Item Custody & Handover', icon: <Box className="h-4 w-4" /> },
    { to: '/admin/matches', label: 'Match Review', icon: <Sparkles className="h-4 w-4" /> },
    { to: '/admin/found-reports', label: 'All Found Reports', icon: <PackageCheck className="h-4 w-4" /> },
    { to: '/admin/lost-reports', label: 'All Lost Reports', icon: <FileSearch className="h-4 w-4" /> },
    { to: '/admin/fraud', label: 'Fraud & Abuse', icon: <AlertOctagon className="h-4 w-4 text-rose-500" />, badge: openFraud || undefined },
    { to: '/admin/users', label: 'User Management', icon: <Users className="h-4 w-4" /> },
    { to: '/admin/analytics', label: 'Analytics & Reports', icon: <BarChart3 className="h-4 w-4" /> },
  ];

  const navItems = variant === 'admin' ? adminNav : userNav;

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
        <Link to="/" onClick={() => setSidebarOpen(false)}>
          <BrandLogo />
        </Link>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Portal Switcher */}
      <div className="px-4 pt-4">
        <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              if (variant !== 'user') {
                loginAsRole('student');
                navigate('/dashboard');
              }
              setSidebarOpen(false);
            }}
            className={`rounded-lg py-1.5 transition-all ${
              variant === 'user' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            User Portal
          </button>
          <button
            type="button"
            onClick={() => {
              if (variant !== 'admin') {
                loginAsRole('admin');
                navigate('/admin');
              }
              setSidebarOpen(false);
            }}
            className={`rounded-lg py-1.5 transition-all ${
              variant === 'admin' ? 'bg-white text-brand-700 shadow-sm' : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            Admin / Sec
          </button>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={() => setSidebarOpen(false)}
            className={({ isActive }) =>
              `flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                isActive
                  ? 'bg-brand-50 text-brand-700 shadow-xs ring-1 ring-brand-200/70'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`
            }
          >
            <span className="flex items-center gap-2.5">
              {item.icon}
              <span>{item.label}</span>
            </span>
            {item.badge !== undefined && (
              <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white">
                {item.badge}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      {/* Resilience Simulator Controls */}
      <div className="border-t border-slate-200 p-3">
        <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Resilience & Demo Controls
          </p>
          <div className="mt-2 space-y-1.5">
            <button
              type="button"
              onClick={() => setIsOfflineSimulated(!isOfflineSimulated)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                isOfflineSimulated
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-1.5">
                {isOfflineSimulated ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5 text-emerald-600" />}
                Network Mode
              </span>
              <span className="font-bold">{isOfflineSimulated ? 'OFFLINE' : 'ONLINE'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAiDegradedMode(!aiDegradedMode)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                aiDegradedMode
                  ? 'bg-rose-100 text-rose-900'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Activity className="h-3.5 w-3.5 text-brand-600" />
                AI Engine
              </span>
              <span className="font-bold">{aiDegradedMode ? 'SQL FALLBACK' : 'HYBRID AI'}</span>
            </button>
          </div>
        </div>

        {/* User Footer */}
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl px-2 py-1.5">
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-slate-900">{currentUser.name}</p>
            <p className="truncate font-mono text-[11px] text-slate-500">{currentUser.rollNo}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              logout();
              navigate('/login');
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <div className="relative z-10 w-72 max-w-[85vw] bg-white shadow-2xl">{renderSidebarContent()}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Global resilience status banners */}
        {isOfflineSimulated && (
          <div className="flex items-center justify-between gap-2 bg-amber-500 px-4 py-2 text-xs font-semibold text-white">
            <span className="flex items-center gap-2">
              <WifiOff className="h-4 w-4" />
              Offline Mode Active — Reports auto-save to local IndexedDB draft queue and sync upon reconnect.
            </span>
            <button
              type="button"
              onClick={() => setIsOfflineSimulated(false)}
              className="rounded-lg bg-white/20 px-2.5 py-1 hover:bg-white/30"
            >
              Reconnect
            </button>
          </div>
        )}
        {aiDegradedMode && (
          <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-2 text-xs font-medium text-amber-300">
            <span className="flex items-center gap-2">
              <Shield className="h-4 w-4" />
              AI Services Temporarily Degraded — Running Deterministic SQL/Trigram Fallback. Unredacted photos stay fail-closed in quarantine.
            </span>
            <button
              type="button"
              onClick={() => setAiDegradedMode(false)}
              className="rounded-lg bg-white/15 px-2.5 py-1 text-white hover:bg-white/25"
            >
              Restore AI
            </button>
          </div>
        )}

        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="whitespace-nowrap rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
                {variant === 'admin' ? 'Campus Operations & Security Console' : 'Student & Staff Portal'}
              </span>
              <span className="hidden text-xs text-slate-400 xl:inline">•</span>
              <span className="hidden whitespace-nowrap text-xs text-slate-500 xl:inline">
                {backendConnected ? `Live DB (${backendMode})` : 'Connecting to Backend...'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLanguage(language === 'en' ? 'te' : 'en')}
              className="btn-ghost border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
              title="Toggle English / Telugu"
            >
              <Globe className="h-3.5 w-3.5 text-brand-600" />
              {language === 'en' ? 'తెలుగు' : 'English'}
            </button>
            <Link
              to="/notifications"
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadNotifs > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[10px] font-bold text-white">
                  {unreadNotifs}
                </span>
              )}
            </Link>
            {variant === 'user' ? (
              <Link to="/report/lost" className="btn-primary hidden py-2 text-xs sm:inline-flex">
                <PlusCircle className="h-3.5 w-3.5" /> Report Lost
              </Link>
            ) : (
              <Link to="/admin/custody" className="btn-primary hidden py-2 text-xs sm:inline-flex">
                <Box className="h-3.5 w-3.5" /> Desk Handover
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 animate-fade-in">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
