import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Loader2,
  Lock,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ToastMessage } from '../../context/AppContext';

export const BrandLogo: React.FC<{ compact?: boolean }> = ({ compact }) => (
  <div className="flex items-center gap-2.5 select-none">
    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-600 to-indigo-700 text-white shadow-sm ring-1 ring-brand-500/20">
      <ShieldCheck className="h-5 w-5" />
    </div>
    {!compact && (
      <div className="leading-tight">
        <div className="font-display text-base font-extrabold tracking-tight text-slate-900">
          Reclaim<span className="text-brand-600">AI</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
          Campus Custody
        </div>
      </div>
    )}
  </div>
);

type BadgeVariant = 'neutral' | 'brand' | 'emerald' | 'amber' | 'rose' | 'sky';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  brand: 'bg-brand-50 text-brand-700 ring-brand-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
};

export const Badge: React.FC<{
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}> = ({ children, variant = 'neutral', className = '' }) => (
  <span
    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${BADGE_CLASSES[variant]} ${className}`}
  >
    {children}
  </span>
);

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const norm = status.toUpperCase();
  let variant: BadgeVariant = 'neutral';
  if (
    ['RECOVERED', 'RELEASED', 'COMPLETED', 'APPROVED_FOR_PICKUP', 'ACTIVE', 'ENRICHED', 'RESOLVED'].includes(norm)
  ) {
    variant = norm === 'ACTIVE' ? 'sky' : 'emerald';
  } else if (
    ['MATCH_FOUND', 'NEW', 'UNDER_REVIEW', 'CLAIM_UNDER_REVIEW', 'AWAITING_2ND_APPROVAL', 'PARTIALLY_RECOVERED', 'EXTENDED_HOLD', 'IN_SECURITY_CUSTODY'].includes(norm)
  ) {
    variant = norm === 'IN_SECURITY_CUSTODY' ? 'brand' : 'amber';
  } else if (
    ['CONTESTED', 'UNDER_CONTESTED_REVIEW', 'REJECTED', 'REVOKED', 'CRITICAL', 'P0_URGENT', 'SUSPENDED', 'TRUST_RESTRICTED', 'ESCALATED_CSO', 'OPEN', 'WITH_FINDER'].includes(norm)
  ) {
    variant = 'rose';
  }

  return <Badge variant={variant}>{status.replace(/_/g, ' ')}</Badge>;
};

export const StatCard: React.FC<{
  label: string;
  value: string | number;
  sublabel?: string;
  icon: React.ReactNode;
  accent?: 'brand' | 'emerald' | 'amber' | 'rose';
}> = ({ label, value, sublabel, icon, accent = 'brand' }) => {
  const iconBg = {
    brand: 'bg-brand-50 text-brand-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    rose: 'bg-rose-50 text-rose-600',
  }[accent];

  return (
    <div className="card-surface p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 font-display text-2xl font-bold text-slate-900">{value}</p>
          {sublabel && <p className="mt-1 text-xs text-slate-500">{sublabel}</p>}
        </div>
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconBg}`}>
          {icon}
        </div>
      </div>
    </div>
  );
};

export const StepProgress: React.FC<{
  steps: string[];
  currentStep: number;
  onStepClick?: (idx: number) => void;
}> = ({ steps, currentStep, onStepClick }) => (
  <div className="w-full">
    <div className="flex items-center justify-between gap-2">
      {steps.map((label, idx) => {
        const done = idx < currentStep;
        const active = idx === currentStep;
        return (
          <React.Fragment key={label}>
            <button
              type="button"
              disabled={!onStepClick || idx > currentStep}
              onClick={() => onStepClick && idx <= currentStep && onStepClick(idx)}
              aria-label={`Step ${idx + 1}: ${label}`}
              aria-current={active ? 'step' : undefined}
              className="flex items-center gap-2 text-left disabled:cursor-default"
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-all ${
                  done
                    ? 'bg-emerald-600 text-white'
                    : active
                    ? 'bg-brand-600 text-white ring-4 ring-brand-100'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
              </span>
              <span
                className={`hidden text-xs font-semibold sm:inline ${
                  active ? 'text-slate-900' : done ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                {label}
              </span>
            </button>
            {idx < steps.length - 1 && (
              <div className="h-0.5 flex-1 rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all duration-300"
                  style={{ width: done ? '100%' : active ? '40%' : '0%' }}
                />
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
    <p className="mt-2 text-xs font-medium text-slate-500 sm:hidden">
      Step {currentStep + 1} of {steps.length}: <span className="text-slate-900">{steps[currentStep]}</span>
    </p>
  </div>
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="card-surface flex flex-col items-center justify-center px-6 py-14 text-center">
    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
      {icon}
    </div>
    <h3 className="mt-4 text-base font-bold text-slate-900">{title}</h3>
    <p className="mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);

export const LoadingSkeleton: React.FC<{ rows?: number }> = ({ rows = 3 }) => (
  <div className="space-y-3 animate-pulse">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="card-surface p-5">
        <div className="flex items-center gap-4">
          <div className="h-10 w-10 rounded-xl bg-slate-200" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/3 rounded bg-slate-200" />
            <div className="h-3 w-2/3 rounded bg-slate-100" />
          </div>
          <div className="h-7 w-20 rounded-full bg-slate-100" />
        </div>
      </div>
    ))}
  </div>
);

export const InlineSpinner: React.FC<{ label?: string }> = ({ label }) => (
  <span className="inline-flex items-center gap-2 text-sm font-medium text-brand-700">
    <Loader2 className="h-4 w-4 animate-spin" />
    {label}
  </span>
);

export const ErrorBanner: React.FC<{ title: string; message: string; onRetry?: () => void }> = ({
  title,
  message,
  onRetry,
}) => (
  <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-4 text-rose-900 sm:flex-row sm:items-center sm:justify-between">
    <div className="flex items-start gap-3">
      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
      <div>
        <p className="text-sm font-bold">{title}</p>
        <p className="mt-0.5 text-xs text-rose-800">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button type="button" onClick={onRetry} className="btn-secondary shrink-0 border-rose-200 text-rose-700">
        Try Again
      </button>
    )}
  </div>
);

export const PrivacyShieldCallout: React.FC<{ title?: string; message: string }> = ({
  title = 'Zero-Leak Privacy Protection',
  message,
}) => (
  <div className="flex items-start gap-3 rounded-2xl border border-brand-200/80 bg-brand-50/60 p-4 text-brand-950">
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
      <Lock className="h-4 w-4" />
    </div>
    <div>
      <p className="text-sm font-bold text-brand-950">{title}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-brand-900/80">{message}</p>
    </div>
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, subtitle, children }) => {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="relative z-10 max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((t) => {
        const icon =
          t.type === 'success' ? (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          ) : t.type === 'error' ? (
            <XCircle className="h-5 w-5 text-rose-600" />
          ) : t.type === 'warning' ? (
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          ) : (
            <Info className="h-5 w-5 text-brand-600" />
          );
        return (
          <div
            key={t.id}
            className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-elevated animate-slide-up"
          >
            <div className="mt-0.5 shrink-0">{icon}</div>
            <div className="flex-1 text-left">
              <p className="text-sm font-semibold text-slate-900">{t.title}</p>
              {t.description && <p className="mt-0.5 text-xs text-slate-500">{t.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              className="text-slate-400 hover:text-slate-700"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
