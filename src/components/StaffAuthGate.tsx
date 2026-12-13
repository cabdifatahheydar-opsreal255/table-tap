// src/components/StaffAuthGate.tsx
import { useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import type { StaffAuthStatus, StaffSessionInfo } from '../shared/types';

interface StaffAuthGateProps {
  portalName: 'Staff Dashboard' | 'Kitchen Display';
  onAuthenticated: (token: string, session: StaffSessionInfo) => void;
  onBackToHub: () => void;
}

export function StaffAuthGate({
  portalName,
  onAuthenticated,
  onBackToHub,
}: StaffAuthGateProps) {
  const [authStatus, setAuthStatus] = useState<StaffAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [staffName, setStaffName] = useState('');
  const [role, setRole] = useState<'Waiter' | 'Manager'>('Manager');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/staff/auth-status')
      .then((res) => res.json())
      .then((data: StaffAuthStatus) => {
        if (active) {
          setAuthStatus(data);
          setLoadingStatus(false);
        }
      })
      .catch(() => {
        if (active) {
          setError('Unable to reach authentication service.');
          setLoadingStatus(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!authStatus || submitting) return;
    setError(null);

    if (passcode.trim().length < 4) {
      setError('Passcode must be at least 4 characters.');
      return;
    }

    if (authStatus.mode === 'claim_required' && passcode !== confirmPasscode) {
      setError('Passcodes do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        authStatus.mode === 'claim_required' ? '/api/staff/claim' : '/api/staff/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passcode,
          staffName: staffName.trim() || (role === 'Manager' ? 'Floor Manager' : 'Floor Waiter'),
          role,
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        session?: StaffSessionInfo;
        error?: string;
      };
      if (!res.ok || !data.token || !data.session) {
        setError(data.error ?? 'Authentication failed.');
        return;
      }
      onAuthenticated(data.token, data.session);
    } catch {
      setError('Network error during sign-in. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B1120] text-[#F8FAFC] flex flex-col">
      <header className="h-16 border-b border-white/[0.08] px-6 flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToHub}
          className="inline-flex items-center gap-2 text-sm text-[#94A3B8] hover:text-[#F8FAFC] transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to TableTap Hub</span>
        </button>
        <span className="font-display text-2xl font-semibold text-[#F8FAFC]">TableTap</span>
        <div className="w-24" />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-[#131C31] border border-white/10 p-7 space-y-6">
          <div className="space-y-2">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#D4AF37]">
              {authStatus?.mode === 'claim_required' ? (
                <ShieldCheck className="h-5 w-5" />
              ) : (
                <KeyRound className="h-5 w-5" />
              )}
            </div>
            <h1 className="font-display text-3xl font-semibold text-[#F8FAFC]">
              {authStatus?.mode === 'claim_required'
                ? 'Set Staff Passcode'
                : `${portalName} Sign-In`}
            </h1>
            <p className="text-sm text-[#94A3B8] leading-relaxed">
              {authStatus?.mode === 'claim_required'
                ? 'First-run setup: choose a passcode for waiters, managers, and kitchen staff to access live floor controls.'
                : `Enter your restaurant staff passcode to open the ${portalName}.`}
            </p>
          </div>

          {loadingStatus ? (
            <div className="flex items-center justify-center py-8 text-sm text-[#94A3B8] gap-2">
              <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
              <span>Checking portal security...</span>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="staff-name" className="block text-xs font-medium text-[#CBD5E1]">
                  Your Name
                </label>
                <input
                  id="staff-name"
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  maxLength={48}
                  placeholder={authStatus?.mode === 'claim_required' ? 'e.g. Marco (Manager)' : 'e.g. Elena'}
                  className="h-11 w-full rounded-xl bg-[#0B1120] border border-white/10 px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {authStatus?.mode === 'login_required' && (
                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-[#CBD5E1]">Role</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(['Waiter', 'Manager'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRole(r)}
                        className={`h-10 rounded-xl text-xs font-semibold transition-colors ${
                          role === r
                            ? 'bg-[#D4AF37] text-[#0B1120]'
                            : 'bg-[#0B1120] text-[#94A3B8] border border-white/10 hover:text-[#F8FAFC]'
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="staff-passcode"
                  className="block text-xs font-medium text-[#CBD5E1]"
                >
                  {authStatus?.mode === 'claim_required' ? 'Create Passcode' : 'Staff Passcode'}
                </label>
                <input
                  id="staff-passcode"
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  required
                  minLength={4}
                  maxLength={64}
                  autoComplete={
                    authStatus?.mode === 'claim_required' ? 'new-password' : 'current-password'
                  }
                  placeholder="Minimum 4 characters"
                  className="h-11 w-full rounded-xl bg-[#0B1120] border border-white/10 px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>

              {authStatus?.mode === 'claim_required' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="staff-passcode-confirm"
                    className="block text-xs font-medium text-[#CBD5E1]"
                  >
                    Confirm Passcode
                  </label>
                  <input
                    id="staff-passcode-confirm"
                    type="password"
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    required
                    minLength={4}
                    maxLength={64}
                    autoComplete="new-password"
                    placeholder="Re-enter passcode"
                    className="h-11 w-full rounded-xl bg-[#0B1120] border border-white/10 px-3.5 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#D4AF37] focus:outline-none"
                  />
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-red-950/60 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 text-sm font-semibold text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>
                    {authStatus?.mode === 'claim_required'
                      ? 'Save Passcode & Enter Portal'
                      : `Enter ${portalName}`}
                  </span>
                )}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
