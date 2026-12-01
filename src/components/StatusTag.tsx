import { AlertTriangle, CheckCircle2, Clock, Info, ShieldAlert, XCircle } from 'lucide-react';

interface StatusTagProps {
  label: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
}

export function StatusTag({ label, tone }: StatusTagProps) {
  const resolvedTone = tone || inferTone(label);

  const styles: Record<string, string> = {
    success: 'bg-[#EEF7F2] text-[#185D43] border-[#C5E3D3]',
    warning: 'bg-[#FDF5EA] text-[#8F5212] border-[#F2D9B3]',
    danger: 'bg-[#FDF0F1] text-[#A8272E] border-[#F4C4C7]',
    info: 'bg-[#F3E5E7] text-[#542B3A] border-[#DEC4CB]',
    neutral: 'bg-[#FAF6F2] text-[#5E4B52] border-[#E5D8DC]',
  };

  const Icon =
    resolvedTone === 'success'
      ? CheckCircle2
      : resolvedTone === 'danger'
        ? label === 'Critical' || label === 'Expired' || label === 'Revoked'
          ? ShieldAlert
          : XCircle
        : resolvedTone === 'warning'
          ? label === 'High'
            ? AlertTriangle
            : Clock
          : Info;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${styles[resolvedTone]}`}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

function inferTone(label: string): 'neutral' | 'success' | 'warning' | 'danger' | 'info' {
  const lower = label.toLowerCase();
  if (
    ['available', 'eligible', 'fulfilled', 'verified', 'passed', 'transfused', 'completed', 'active', 'allocated'].includes(lower)
  ) {
    return 'success';
  }
  if (['critical', 'expired', 'revoked', 'failed', 'cancelled', 'permanently deferred', 'withdrawn', 'declined'].includes(lower)) {
    return 'danger';
  }
  if (['high', 'cooldown', 'reserved', 'pending', 'partially fulfilled', 'temporarily deferred', 'in transit'].includes(lower)) {
    return 'warning';
  }
  if (['dispatched', 'matched', 'proposed', 'medium'].includes(lower)) {
    return 'info';
  }
  return 'neutral';
}
