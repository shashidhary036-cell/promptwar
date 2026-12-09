import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider, useApp } from './context/AppContext';
import { PublicLayout } from './components/layout/PublicLayout';
import { AppShell } from './components/layout/AppShell';
import { LoadingSkeleton, ToastContainer } from './components/ui/Primitives';

// Public & Auth Pages (6)
import { LandingPage } from './pages/public/LandingPage';
import { HowItWorksPage } from './pages/public/HowItWorksPage';
import { AboutPage } from './pages/public/AboutPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/auth/AuthPages';

// User Portal Pages (12)
import { UserDashboardPage } from './pages/user/UserDashboardPage';
import { ReportLostPage } from './pages/user/ReportLostPage';
import { ReportFoundPage } from './pages/user/ReportFoundPage';
import { BrowseFoundPage, BrowseLostPage } from './pages/user/BrowsePages';
import { MyReportsPage } from './pages/user/MyReportsPage';
import {
  MatchDetailsPage,
  OwnershipVerificationPage,
  PotentialMatchesPage,
} from './pages/user/MatchesAndVerificationPages';
import {
  NotificationsPage,
  ProfileSettingsPage,
  RecoveryTrackingPage,
} from './pages/user/RecoveryNotificationsSettingsPages';

// Admin & Security Operations Pages (9 — code-split for lean student bundle)
const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const AdminLostReportsPage = lazy(() =>
  import('./pages/admin/AdminReportsPages').then((m) => ({ default: m.AdminLostReportsPage }))
);
const AdminFoundReportsPage = lazy(() =>
  import('./pages/admin/AdminReportsPages').then((m) => ({ default: m.AdminFoundReportsPage }))
);
const AdminMatchReviewPage = lazy(() =>
  import('./pages/admin/AdminReviewAndCustodyPages').then((m) => ({ default: m.AdminMatchReviewPage }))
);
const AdminVerificationReviewPage = lazy(() =>
  import('./pages/admin/AdminReviewAndCustodyPages').then((m) => ({ default: m.AdminVerificationReviewPage }))
);
const AdminCustodyManagementPage = lazy(() =>
  import('./pages/admin/AdminReviewAndCustodyPages').then((m) => ({ default: m.AdminCustodyManagementPage }))
);
const AdminUsersPage = lazy(() =>
  import('./pages/admin/AdminUsersFraudAnalyticsPages').then((m) => ({ default: m.AdminUsersPage }))
);
const AdminFraudPage = lazy(() =>
  import('./pages/admin/AdminUsersFraudAnalyticsPages').then((m) => ({ default: m.AdminFraudPage }))
);
const AdminAnalyticsPage = lazy(() =>
  import('./pages/admin/AdminUsersFraudAnalyticsPages').then((m) => ({ default: m.AdminAnalyticsPage }))
);

const RouteFallback: React.FC = () => (
  <div className="mx-auto max-w-5xl py-6">
    <LoadingSkeleton rows={3} />
  </div>
);

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const NotFoundPage: React.FC = () => (
  <div className="mx-auto flex min-h-[70vh] max-w-lg flex-col items-center justify-center px-4 text-center">
    <span className="font-mono text-sm font-bold text-brand-600">404</span>
    <h1 className="mt-2 text-2xl font-extrabold text-slate-900">Page not found</h1>
    <p className="mt-2 text-sm text-slate-500">
      The page you tried to open doesn’t exist. Head back to the home page or open your dashboard.
    </p>
    <div className="mt-6 flex gap-3">
      <Link to="/" className="btn-primary text-xs">
        Go Home
      </Link>
      <Link to="/dashboard" className="btn-secondary text-xs">
        Student Dashboard
      </Link>
    </div>
  </div>
);

const AppRoutes: React.FC = () => {
  const { toasts, dismissToast } = useApp();

  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          {/* Public Pages (6) */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<LandingPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          </Route>

          {/* User Portal Pages (12) */}
          <Route element={<AppShell variant="user" />}>
            <Route path="/dashboard" element={<UserDashboardPage />} />
            <Route path="/report/lost" element={<ReportLostPage />} />
            <Route path="/report/found" element={<ReportFoundPage />} />
            <Route path="/browse/found" element={<BrowseFoundPage />} />
            <Route path="/browse/lost" element={<BrowseLostPage />} />
            <Route path="/my-reports" element={<MyReportsPage />} />
            <Route path="/matches" element={<PotentialMatchesPage />} />
            <Route path="/matches/:id" element={<MatchDetailsPage />} />
            <Route path="/verification" element={<OwnershipVerificationPage />} />
            <Route path="/verification/:matchId" element={<OwnershipVerificationPage />} />
            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/recovery" element={<RecoveryTrackingPage />} />
            <Route path="/settings" element={<ProfileSettingsPage />} />
          </Route>

          {/* Admin & Security Operations Pages (9) */}
          <Route element={<AppShell variant="admin" />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/lost-reports" element={<AdminLostReportsPage />} />
            <Route path="/admin/found-reports" element={<AdminFoundReportsPage />} />
            <Route path="/admin/matches" element={<AdminMatchReviewPage />} />
            <Route path="/admin/verifications" element={<AdminVerificationReviewPage />} />
            <Route path="/admin/custody" element={<AdminCustodyManagementPage />} />
            <Route path="/admin/users" element={<AdminUsersPage />} />
            <Route path="/admin/fraud" element={<AdminFraudPage />} />
            <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export const App: React.FC = () => (
  <AppProvider>
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  </AppProvider>
);

export default App;
