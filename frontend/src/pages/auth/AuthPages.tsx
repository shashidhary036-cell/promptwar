import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiClient, ApiError } from '../../services/apiClient';
import { LanguageCode } from '../../types/domain';
import { Badge, BrandLogo } from '../../components/ui/Primitives';

export const LoginPage: React.FC = () => {
  const { loginWithCredentials, loginAsRole } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'sso' | 'guest'>('sso');
  const [email, setEmail] = useState('arjun.reddy@campus.edu.in');
  const [password, setPassword] = useState('Reclaim@123');
  const [sharedDevice, setSharedDevice] = useState(false);
  const [guestPhone, setGuestPhone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSsoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) {
      setError('Please enter a valid campus email address.');
      return;
    }
    if (password.length < 4) {
      setError('Please enter your password.');
      return;
    }
    setLoading(true);
    const res = await loginWithCredentials(email.trim(), password);
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Invalid email or password.');
      return;
    }
    const isPriv = res.role === 'admin' || res.role === 'staff' || res.role === 'security';
    navigate(isPriv ? '/admin' : '/dashboard');
  };

  const handleGuestSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!otpSent) {
      if (guestPhone.replace(/\D/g, '').length < 10) {
        setError('Enter a valid 10-digit mobile number.');
        return;
      }
      setOtpSent(true);
      return;
    }
    if (otpCode.trim().length < 4) {
      setError('Enter the 6-digit SMS code.');
      return;
    }
    navigate('/report/found?guest=1');
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-10rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="card-surface p-7 sm:p-8">
        <div className="flex justify-center">
          <BrandLogo />
        </div>
        <h1 className="mt-5 text-center text-2xl font-extrabold text-slate-900">Sign in to ReclaimAI</h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          Real JWT + bcrypt authentication backed by PostgreSQL.
        </p>

        <div className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab('sso');
              setError('');
            }}
            className={`rounded-lg py-2 transition-all ${
              tab === 'sso' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Campus Account
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('guest');
              setError('');
            }}
            className={`rounded-lg py-2 transition-all ${
              tab === 'guest' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
            }`}
          >
            Visitor Drop
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {tab === 'sso' ? (
          <form onSubmit={handleSsoSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                Campus Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="input-field pl-10"
                  placeholder="arjun.reddy@campus.edu.in"
                  required
                />
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-password" className="text-xs font-semibold text-slate-700">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs font-semibold text-brand-600 hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field pl-10"
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200/80">
              <input
                type="checkbox"
                checked={sharedDevice}
                onChange={(e) => setSharedDevice(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              <span>
                <strong className="text-slate-800">Shared / Library PC mode</strong> — disables local draft caching.
              </span>
            </label>

            <button type="submit" disabled={loading} className="btn-primary w-full py-3">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleGuestSubmit} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Mobile Number (Visitor Drop)</label>
              <div className="relative">
                <Phone className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="tel"
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  className="input-field pl-10"
                  placeholder="+91 98480 00000"
                />
              </div>
            </div>
            {otpSent && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Enter 6-Digit SMS Code <span className="font-normal text-emerald-700">(Demo: 482910)</span>
                </label>
                <input
                  type="text"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="input-field font-mono tracking-widest"
                  placeholder="482910"
                />
              </div>
            )}
            <button type="submit" className="btn-primary w-full py-3">
              {otpSent ? 'Continue to 15-Sec Found Drop' : 'Send Visitor Code'}
            </button>
          </form>
        )}

        <div className="mt-6 border-t border-slate-100 pt-5">
          <p className="text-center text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Seeded Campus Accounts (Password: Reclaim@123)
          </p>
          <div className="mt-2.5 grid grid-cols-3 gap-2">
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

        <p className="mt-6 text-center text-xs text-slate-500">
          New to ReclaimAI?{' '}
          <Link to="/register" className="font-semibold text-brand-600 hover:underline">
            Create Campus Account
          </Link>
        </p>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { registerUser } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    rollNo: '',
    department: 'B.Tech CSE — 2nd Year',
    role: 'student' as 'student' | 'staff',
    campusEmail: '',
    password: '',
    altRecoveryEmail: '',
    altPhone: '',
    preferredLang: 'en' as LanguageCode,
    consent: true,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (form.name.trim().length < 2) return setError('Please enter your full name.');
    if (form.rollNo.trim().length < 3) return setError('Please enter your official Campus Roll Number or Staff ID.');
    if (!form.campusEmail.includes('@')) return setError('Please enter a valid campus email.');
    if (form.password.length < 8) return setError('Password must be at least 8 characters long.');
    if (!form.altRecoveryEmail.includes('@') || form.altPhone.trim().length < 8) {
      return setError('Alternate email and backup phone are required so we can reach you if you lose your phone.');
    }
    if (!form.consent) return setError('Please acknowledge the campus privacy & retention notice.');

    setLoading(true);
    const res = await registerUser({
      name: form.name.trim(),
      rollNo: form.rollNo.trim(),
      department: form.department,
      role: form.role,
      campusEmail: form.campusEmail.trim(),
      password: form.password,
      altRecoveryEmail: form.altRecoveryEmail.trim(),
      altPhone: form.altPhone.trim(),
      preferredLang: form.preferredLang,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Registration failed.');
      return;
    }
    navigate(form.role === 'staff' ? '/admin/custody' : '/dashboard');
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div className="card-surface p-7 sm:p-8">
        <Badge variant="brand">Campus Verification</Badge>
        <h1 className="mt-3 text-2xl font-extrabold text-slate-900">Create your ReclaimAI Account</h1>
        <p className="mt-1 text-sm text-slate-500">
          Stored securely in PostgreSQL with bcrypt password hashing and Lost-Phone Alternate Contact protection.
        </p>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Full Name *</label>
              <input
                type="text"
                className="input-field"
                placeholder="e.g. Sneha Kulkarni"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Roll No / Staff ID *</label>
              <input
                type="text"
                className="input-field font-mono uppercase"
                placeholder="23CS1042"
                value={form.rollNo}
                onChange={(e) => setForm({ ...form, rollNo: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Role</label>
              <select
                className="input-field"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as 'student' | 'staff' })}
              >
                <option value="student">Student</option>
                <option value="staff">Campus Staff</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Department</label>
              <input
                type="text"
                className="input-field"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Language</label>
              <select
                className="input-field"
                value={form.preferredLang}
                onChange={(e) => setForm({ ...form, preferredLang: e.target.value as LanguageCode })}
              >
                <option value="en">English</option>
                <option value="te">తెలుగు (Telugu)</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Campus Email *</label>
              <input
                type="email"
                className="input-field"
                placeholder="sneha@campus.edu.in"
                value={form.campusEmail}
                onChange={(e) => setForm({ ...form, campusEmail: e.target.value })}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Password (min 8 chars) *</label>
              <input
                type="password"
                className="input-field"
                placeholder="••••••••"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
              <ShieldCheck className="h-4 w-4 text-amber-600" /> Lost-Phone Protection (Mandatory Backup Contact)
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Personal / Recovery Email *</label>
                <input
                  type="email"
                  className="input-field"
                  placeholder="personal@gmail.com"
                  value={form.altRecoveryEmail}
                  onChange={(e) => setForm({ ...form, altRecoveryEmail: e.target.value })}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Friend / Parent Phone *</label>
                <input
                  type="tel"
                  className="input-field"
                  placeholder="+91 98480 12345"
                  value={form.altPhone}
                  onChange={(e) => setForm({ ...form, altPhone: e.target.value })}
                />
              </div>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={form.consent}
              onChange={(e) => setForm({ ...form, consent: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-brand-600"
            />
            <span>
              I agree to the Campus Custody & DPDP Act 2023 Privacy Policy (zero-cash reward policy, EXIF/PII redaction, and retention rules).
            </span>
          </label>

          <button type="submit" disabled={loading} className="btn-primary w-full py-3">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {loading ? 'Creating Account...' : 'Create Verified Account'} <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-brand-600 hover:underline">
            Sign in instead
          </Link>
        </p>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const [email, setEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.includes('@')) {
      setError('Enter your registered Campus Email or Personal Recovery Email.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.post<{ message: string; devResetToken?: string }>('/api/auth/forgot-password', {
        email: email.trim(),
      });
      if (res.devResetToken) setResetToken(res.devResetToken);
      setStep('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      await apiClient.post('/api/auth/reset-password', {
        email: email.trim(),
        token: resetToken.trim(),
        newPassword,
      });
      setStep('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Reset failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="card-surface p-7 sm:p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-slate-900">Reset your password</h1>
        <p className="mt-1 text-sm text-slate-500">
          Supports both Campus Email and Alternate Recovery Email (Lost-Phone Mode).
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">{error}</div>
        )}

        {step === 'request' && (
          <form onSubmit={handleRequest} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Campus or Alternate Recovery Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="arjun.reddy@campus.edu.in"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-3">
              {loading ? 'Dispatching...' : 'Send Reset Token'}
            </button>
            <div className="text-center">
              <Link to="/login" className="text-xs font-semibold text-slate-500 hover:text-brand-600">
                ← Back to Sign In
              </Link>
            </div>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleReset} className="mt-6 space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              Reset token generated (valid 15 mins). Enter the token and choose a new password.
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Reset Token</label>
              <input
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="input-field font-mono text-xs"
                placeholder="Paste reset token"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">New Password (min 8 chars)</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
              />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full py-3">
              {loading ? 'Updating Password...' : 'Set New Password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center">
            <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600" />
            <h3 className="mt-3 text-base font-bold text-emerald-950">Password Updated</h3>
            <p className="mt-1 text-xs text-emerald-800">
              Your new bcrypt password hash is saved in PostgreSQL.
            </p>
            <Link to="/login" className="btn-primary mt-5 text-xs">
              Return to Sign In
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
