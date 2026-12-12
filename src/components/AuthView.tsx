import React, { useState } from 'react';
import { api } from '../utils/api';

interface AuthViewProps {
  onLogin: (email: string, password: string) => Promise<void>;
  onRegisterVerify: (email: string, password: string, code: string, name?: string) => Promise<void>;
}

type AuthMode = 'login' | 'register' | 'forgot';

export function AuthView({ onLogin, onRegisterVerify }: AuthViewProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [step, setStep] = useState<'form' | 'verify'>('form');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep('form');
    setPassword('');
    setConfirmPassword('');
    setCode('');
    setError('');
    setInfo('');
    setDevCode(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail || password.length < 8) {
      setError('Enter a valid email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await onLogin(trimmedEmail, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setDevCode(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.requestRegisterCode(trimmedEmail, password);
      setStep('verify');
      setCode('');
      setDevCode(res.devCode ?? null);
      setInfo(`Verification code sent to ${trimmedEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit verification code.');
      return;
    }

    setSubmitting(true);
    try {
      await onRegisterVerify(email.trim(), password, code.trim(), name.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setDevCode(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Enter your email address.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.requestForgotPasswordCode(trimmedEmail);
      setStep('verify');
      setCode('');
      setPassword('');
      setConfirmPassword('');
      setDevCode(res.devCode ?? null);
      setInfo(`If an account exists for ${trimmedEmail}, a 6-digit code has been sent.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send reset code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!/^\d{6}$/.test(code.trim())) {
      setError('Enter the 6-digit verification code.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await api.verifyForgotPassword(email.trim(), code.trim(), password);
      switchMode('login');
      setInfo('Password updated. Sign in with your new password.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password reset failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#09090b] text-zinc-100">
      <header className="flex h-14 items-center px-6">
        <div className="flex items-center gap-2 text-sm font-semibold tracking-tight text-zinc-100">
          <span className="h-2 w-2 rounded-full bg-zinc-100" />
          Ledger
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-sm rounded-lg border border-zinc-800 bg-[#111113] p-6">
          <h1 className="mb-5 text-base font-semibold tracking-tight text-zinc-100">
            {mode === 'login'
              ? 'Sign in'
              : mode === 'register'
                ? step === 'verify'
                  ? 'Verify email'
                  : 'Create account'
                : step === 'verify'
                  ? 'Reset password'
                  : 'Forgot password'}
          </h1>

          {/* Mode Toggle for Login / Register */}
          {mode !== 'forgot' && step === 'form' && (
            <div className="mb-5 grid grid-cols-2 gap-1 rounded-md border border-zinc-800 p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded py-1.5 text-xs font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-zinc-100 text-zinc-900'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded py-1.5 text-xs font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-zinc-100 text-zinc-900'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Sign In Form */}
          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label htmlFor="auth-email" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-xs font-medium text-zinc-400">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  id="auth-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="••••••••"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {info && (
                <p className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-400">
                  {info}
                </p>
              )}
              {error && (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-zinc-100 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {submitting ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {/* Register Step 1: Name, Email & Password */}
          {mode === 'register' && step === 'form' && (
            <form onSubmit={handleRegisterRequestCode} className="space-y-4">
              <div>
                <label htmlFor="reg-name" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Name <span className="font-normal text-zinc-500">(optional)</span>
                </label>
                <input
                  id="reg-name"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Password
                </label>
                <input
                  id="reg-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reg-confirm" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Confirm Password
                </label>
                <input
                  id="reg-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Re-enter password"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-zinc-100 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {submitting ? 'Sending code...' : 'Send Verification Code'}
              </button>
            </form>
          )}

          {/* Register Step 2: Enter 6-digit Code */}
          {mode === 'register' && step === 'verify' && (
            <form onSubmit={handleRegisterVerify} className="space-y-4">
              {info && <p className="text-xs text-zinc-400">{info}</p>}

              {devCode && (
                <div className="rounded-md border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs text-zinc-300 tabular-nums">
                  Local dev code: <span className="font-mono font-semibold text-zinc-100">{devCode}</span>
                </div>
              )}

              <div>
                <label htmlFor="reg-code" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  6-Digit Code
                </label>
                <input
                  id="reg-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  required
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError('');
                  }}
                  placeholder="000000"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-center font-mono text-base tracking-[0.35em] text-zinc-100 tabular-nums placeholder:text-zinc-700 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-zinc-100 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {submitting ? 'Verifying...' : 'Verify & Create Account'}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setError('');
                    setDevCode(null);
                  }}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleRegisterRequestCode}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  Resend code
                </button>
              </div>
            </form>
          )}

          {/* Forgot Password Step 1: Enter Email */}
          {mode === 'forgot' && step === 'form' && (
            <form onSubmit={handleForgotRequestCode} className="space-y-4">
              <div>
                <label htmlFor="forgot-email" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Email
                </label>
                <input
                  id="forgot-email"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                  }}
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-zinc-100 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {submitting ? 'Sending code...' : 'Send Reset Code'}
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200"
              >
                Back to Sign In
              </button>
            </form>
          )}

          {/* Forgot Password Step 2: Code + New Password */}
          {mode === 'forgot' && step === 'verify' && (
            <form onSubmit={handleForgotVerify} className="space-y-4">
              {info && <p className="text-xs text-zinc-400">{info}</p>}

              {devCode && (
                <div className="rounded-md border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs text-zinc-300 tabular-nums">
                  Local dev code: <span className="font-mono font-semibold text-zinc-100">{devCode}</span>
                </div>
              )}

              <div>
                <label htmlFor="reset-code" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  6-Digit Code
                </label>
                <input
                  id="reset-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  required
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    setError('');
                  }}
                  placeholder="000000"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-center font-mono text-base tracking-[0.35em] text-zinc-100 tabular-nums placeholder:text-zinc-700 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reset-password" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  New Password
                </label>
                <input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="reset-confirm" className="mb-1.5 block text-xs font-medium text-zinc-400">
                  Confirm New Password
                </label>
                <input
                  id="reset-confirm"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setError('');
                  }}
                  placeholder="Re-enter new password"
                  className="w-full rounded-md border border-zinc-800 bg-transparent px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-zinc-100 py-2 text-xs font-medium text-zinc-900 transition-colors hover:bg-zinc-200 disabled:opacity-50"
              >
                {submitting ? 'Updating...' : 'Reset Password'}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  Back to Sign In
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleForgotRequestCode}
                  className="text-zinc-400 hover:text-zinc-200"
                >
                  Resend code
                </button>
              </div>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
