import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Flame,
  Layers,
  Loader2,
  Timer,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export function AuthView() {
  const { loginWithEmail, registerWithEmail, loginWithGooglePopup } = useWorkspace();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (mode === 'register') {
        await registerWithEmail(name, email, password);
      } else {
        await loginWithEmail(email, password);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setErrorMsg(null);
    setGoogleLoading(true);
    try {
      await loginWithGooglePopup();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.';
      setErrorMsg(msg);
    } finally {
      setGoogleLoading(false);
    }
  };

  const capabilities = [
    {
      icon: CheckCircle2,
      title: 'Structured Task Views',
      desc: 'My Day, Upcoming, Overdue, Monthly & Weekly Calendar, and Drag-and-Drop Kanban.',
    },
    {
      icon: Layers,
      title: 'Project Milestones',
      desc: 'Group deliverables by project with live completion progress and deadline tracking.',
    },
    {
      icon: BookOpen,
      title: 'Study Planner',
      desc: 'Organize subjects, chapters, exam dates, daily study hours, and revision schedules.',
    },
    {
      icon: Timer,
      title: 'Pomodoro Focus Timer',
      desc: 'Link timed focus blocks directly to tasks and log deep work hours automatically.',
    },
    {
      icon: Flame,
      title: 'Habit Streaks',
      desc: 'Track daily and weekly consistency with current streaks, longest streaks, and monthly grids.',
    },
    {
      icon: Calendar,
      title: 'Analytics & Smart Quick Add',
      desc: 'Natural-language task capture and real-time productivity charts backed by PostgreSQL.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0D0F12] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Left editorial overview */}
      <div className="lg:w-7/12 xl:w-3/5 px-6 py-10 sm:px-12 lg:px-16 lg:py-16 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#16181D]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="grid grid-cols-2 gap-[3px] p-1" aria-hidden="true">
              <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-white" />
              <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-white" />
              <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-white" />
              <span className="w-2 h-2 rounded-full bg-[#2563EB]" />
            </div>
            <span className="text-xl font-bold tracking-tight font-display">TaskFlow</span>
          </div>

          <div className="mt-12 max-w-xl">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight">
              Clarity for daily work, projects, study plans, and habits.
            </h1>
            <p className="mt-4 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              One focused workspace to capture tasks in natural language, schedule deadlines on your
              calendar, run Pomodoro sessions, and measure real progress over time.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-6 max-w-2xl">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <div key={cap.title} className="flex items-start gap-3">
                  <div className="mt-0.5 text-[#1459F5] dark:text-blue-400 shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {cap.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {cap.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
          Private per-user workspace · Persistent PostgreSQL storage · Keyboard-first navigation
        </div>
      </div>

      {/* Right authentication panel */}
      <div className="lg:w-5/12 xl:w-2/5 px-6 py-12 sm:px-12 flex items-center justify-center">
        <div className="w-full max-w-md tf-card p-8">
          <div className="flex items-center gap-1 p-1 bg-[#ECEEF2] dark:bg-white/[0.06] rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-white dark:bg-[#1E222A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-white dark:bg-[#1E222A] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="text-xl font-semibold text-slate-900 dark:text-white">
            {mode === 'login' ? 'Welcome back' : 'Create your TaskFlow account'}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {mode === 'login'
              ? 'Sign in to access your tasks, projects, and analytics.'
              : 'Your data stays private and synced across every session.'}
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mt-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            onClick={handleGoogle}
            disabled={googleLoading || submitting}
            className="mt-6 w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 transition-colors disabled:opacity-60"
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>Continue with Google</span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
            <span className="text-xs text-slate-400">or continue with email</span>
            <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                minLength={mode === 'register' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-sm font-semibold transition-colors disabled:opacity-60 shadow-xs"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <>
                  <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
