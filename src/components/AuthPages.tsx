import React, { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { mapAuthError, useAuth } from '../contexts/AuthContext';

export type AuthViewMode = 'signin' | 'signup' | 'forgot';

interface AuthPagesProps {
  mode: AuthViewMode;
  onChangeMode: (mode: AuthViewMode) => void;
  onBackHome: () => void;
}

const HERO_LAB_IMG = '/src/assets/images/hero_research_lab_1797938664726.jpg';

export function AuthPages({ mode, onChangeMode, onBackHome }: AuthPagesProps) {
  const { signInWithEmail, signUpWithEmail, signInWithGoogle, resetPassword } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const validateEmail = (val: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      try {
        await resetPassword(email);
        setSuccessMsg('Password reset link sent to your email address. Check your inbox and spam folder.');
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (mode === 'signup') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        await signUpWithEmail(fullName, email, password);
      } catch (err) {
        setError(mapAuthError(err));
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail(email, password, rememberMe);
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC] dark:bg-[#060911] text-slate-900 dark:text-slate-100">
      {/* Left visual panel */}
      <div className="hidden lg:flex lg:col-span-6 relative flex-col justify-between p-10 overflow-hidden border-r border-[#E2E8F0] dark:border-[#1E293B] bg-[#060911]">
        <img
          src={HERO_LAB_IMG}
          alt="ResearchFlow AI workspace"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#060911]/85 via-[#0F2747]/55 to-[#060911]/95" />
        <div className="relative z-10">
          <button
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to ResearchFlow AI
          </button>
        </div>
        <div className="relative z-10 max-w-md">
          <h2 className="font-display text-3xl font-bold text-white leading-tight [text-wrap:balance]">
            Seven specialized agents working under one reproducible state graph.
          </h2>
          <p className="mt-4 text-sm text-slate-300 leading-relaxed">
            Your projects, literature reviews, uploaded datasets, statistical results, and final manuscripts stay strictly isolated under your authenticated Firebase account.
          </p>
        </div>
      </div>

      {/* Right form panel */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white dark:bg-[#0D131F] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 sm:p-8 shadow-sm">
          <div className="lg:hidden mb-6">
            <button
              onClick={onBackHome}
              className="inline-flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Home
            </button>
          </div>

          <div className="mb-8">
            <div className="flex items-center gap-2.5 mb-4">
              <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#1D4ED8] to-[#0891B2] flex items-center justify-center text-white font-display font-bold text-sm shadow-sm">
                RF
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-[#0F2747] dark:text-white">
                ResearchFlow <span className="text-[#1D4ED8] dark:text-[#38BDF8]">AI</span>
              </span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#0F2747] dark:text-white">
              {mode === 'signin' && 'Sign in to your workspace'}
              {mode === 'signup' && 'Create your research account'}
              {mode === 'forgot' && 'Reset your password'}
            </h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              {mode === 'signin' && 'Access your saved research workflows, datasets, and generated reports.'}
              {mode === 'signup' && 'Start automating literature reviews, statistics, and scientific reporting.'}
              {mode === 'forgot' && 'Enter your email address and Firebase Authentication will send a reset link.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-200 leading-relaxed">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-teal-300 dark:border-teal-500/40 bg-teal-50 dark:bg-teal-950/40 text-xs text-teal-800 dark:text-teal-200 leading-relaxed">
              {successMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Dr. Aarav Sharma"
                  className="w-full px-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="researcher@university.edu"
                className="w-full px-3.5 py-2.5 bg-[#F8FAFC] dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            {mode !== 'forgot' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full px-3.5 py-2.5 pr-10 bg-[#F8FAFC] dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">Confirm Password</label>
                <div className="relative">
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full px-3.5 py-2.5 pr-10 bg-[#F8FAFC] dark:bg-[#060911] border border-[#CBD5E1] dark:border-[#1E293B] rounded-lg text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    aria-label="Toggle confirm password visibility"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode === 'signin' && (
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="rounded border-[#CBD5E1] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#060911] text-[#1D4ED8]"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    onChangeMode('forgot');
                  }}
                  className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline font-medium transition-colors"
                >
                  Forgot Password?
                </button>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'signin' && 'Sign In'}
              {mode === 'signup' && 'Create Account'}
              {mode === 'forgot' && 'Send Reset Link'}
            </button>
          </form>

          {mode !== 'forgot' && (
            <>
              <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
                <div className="flex-1 h-px bg-[#E2E8F0] dark:bg-[#1E293B]" />
                <span>or</span>
                <div className="flex-1 h-px bg-[#E2E8F0] dark:bg-[#1E293B]" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogle}
                className="w-full py-2.5 px-4 border border-[#CBD5E1] dark:border-[#1E293B] hover:border-[#1D4ED8] bg-white dark:bg-[#060911] text-slate-800 dark:text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2.5"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                </svg>
                Continue with Google
              </button>
            </>
          )}

          <div className="mt-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {mode === 'signin' && (
              <>
                New to ResearchFlow AI?{' '}
                <button
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    onChangeMode('signup');
                  }}
                  className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline font-semibold"
                >
                  Create an account
                </button>
              </>
            )}
            {mode === 'signup' && (
              <>
                Already have an account?{' '}
                <button
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    onChangeMode('signin');
                  }}
                  className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline font-semibold"
                >
                  Sign in
                </button>
              </>
            )}
            {mode === 'forgot' && (
              <button
                onClick={() => {
                  setError(null);
                  setSuccessMsg(null);
                  onChangeMode('signin');
                }}
                className="text-[#1D4ED8] dark:text-[#38BDF8] hover:underline font-semibold"
              >
                Back to Sign In
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
