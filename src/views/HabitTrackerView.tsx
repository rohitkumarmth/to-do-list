import React, { useMemo, useState } from 'react';
import { format, parseISO, subDays } from 'date-fns';
import { Check, Flame, Loader2, Plus, Trash2, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Habit } from '../types';

const HABIT_COLORS = ['#16A34A', '#4F46E5', '#0284C7', '#D97706', '#EA580C', '#7C3AED', '#DC2626'];

function calculateStreaks(habit: Habit) {
  const dateSet = new Set(habit.logs.filter((l) => l.completed).map((l) => l.logDate));
  if (dateSet.size === 0) return { current: 0, longest: 0 };

  // Current streak: count backwards from today (or yesterday if not yet done today)
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const yesterdayStr = format(subDays(new Date(), 1), 'yyyy-MM-dd');
  let cursor = dateSet.has(todayStr) ? new Date() : dateSet.has(yesterdayStr) ? subDays(new Date(), 1) : null;
  let current = 0;
  while (cursor && dateSet.has(format(cursor, 'yyyy-MM-dd'))) {
    current += 1;
    cursor = subDays(cursor, 1);
  }

  // Longest streak across all logged dates
  const sortedDates = Array.from(dateSet).sort();
  let longest = 0;
  let run = 0;
  let prevDate: Date | null = null;

  for (const iso of sortedDates) {
    const dt = parseISO(iso);
    if (prevDate && Math.round((dt.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24)) === 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prevDate = dt;
  }

  return { current, longest };
}

export function HabitTrackerView() {
  const { habits, createHabit, deleteHabit, toggleHabitLog } = useWorkspace();

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [frequency, setFrequency] = useState<'daily' | 'weekly'>('daily');
  const [targetPerWeek, setTargetPerWeek] = useState(7);
  const [color, setColor] = useState('#16A34A');
  const [saving, setSaving] = useState(false);

  const last7Days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => subDays(new Date(), 6 - i)),
    [],
  );

  const last30Days = useMemo(
    () => Array.from({ length: 30 }, (_, i) => format(subDays(new Date(), 29 - i), 'yyyy-MM-dd')),
    [],
  );

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const summary = useMemo(() => {
    const completedToday = habits.filter((h) =>
      h.logs.some((l) => l.logDate === todayStr && l.completed),
    ).length;

    const totalPossible30 = habits.length * 30;
    const totalDone30 = habits.reduce((sum, h) => {
      const set = new Set(h.logs.map((l) => l.logDate));
      return sum + last30Days.filter((d) => set.has(d)).length;
    }, 0);
    const monthlyRate = totalPossible30 > 0 ? Math.round((totalDone30 / totalPossible30) * 100) : 0;

    const bestStreak = habits.reduce((max, h) => Math.max(max, calculateStreaks(h).longest), 0);

    return { completedToday, monthlyRate, bestStreak };
  }, [habits, todayStr, last30Days]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await createHabit({
        name: name.trim(),
        description: description.trim(),
        frequency,
        targetPerWeek: frequency === 'daily' ? 7 : targetPerWeek,
        color,
      });
      setName('');
      setDescription('');
      setFrequency('daily');
      setTargetPerWeek(7);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Habit Tracker
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Build daily and weekly routines, monitor streaks, and visualize 30-day consistency.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Habit</span>
        </button>
      </div>

      {/* Overview KPIs */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 tf-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">Completed Today</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.completedToday}/{habits.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active daily & weekly habits</div>
        </div>

        <div className="p-5 tf-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">30-Day Consistency</div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#1459F5] dark:text-blue-400">
            {summary.monthlyRate}%
          </div>
          <div className="mt-1 text-xs text-slate-500">Average across all habits</div>
        </div>

        <div className="p-5 tf-card">
          <div className="text-xs text-slate-500 dark:text-slate-400">Longest Streak</div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {summary.bestStreak}d
          </div>
          <div className="mt-1 text-xs text-slate-500">Personal record</div>
        </div>
      </section>

      {habits.length === 0 ? (
        <div className="p-12 tf-card text-center">
          <Flame className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No habits tracked yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create habits like &ldquo;Solve 2 DSA Problems&rdquo;, &ldquo;Read 20 pages&rdquo;, or
            &ldquo;30-min Workout&rdquo; to track streaks.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Habit</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {habits.map((habit) => {
            const logSet = new Set(habit.logs.filter((l) => l.completed).map((l) => l.logDate));
            const streaks = calculateStreaks(habit);
            const weekDone = last7Days.filter((d) => logSet.has(format(d, 'yyyy-MM-dd'))).length;
            const monthDone = last30Days.filter((iso) => logSet.has(iso)).length;
            const monthPct = Math.round((monthDone / 30) * 100);

            return (
              <div
                key={habit.id}
                className="p-4 sm:p-5 tf-card space-y-4 overflow-hidden"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: habit.color }}
                      />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {habit.name}
                      </h2>
                    </div>
                    {habit.description && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {habit.description}
                      </p>
                    )}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize">
                        {habit.frequency === 'daily'
                          ? 'Daily'
                          : `Weekly (${habit.targetPerWeek}x/wk)`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        Current streak: {streaks.current}d
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Longest: {streaks.longest}d
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Week: {weekDone}/7 · 30d: {monthPct}%
                      </span>
                    </div>
                  </div>

                  {/* Interactive 7-day check buttons */}
                  <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto max-w-full pb-0.5 md:shrink-0">
                    {last7Days.map((day) => {
                      const iso = format(day, 'yyyy-MM-dd');
                      const done = logSet.has(iso);
                      const isCurrentDay = iso === todayStr;
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => toggleHabitLog(habit.id, iso)}
                          title={`${habit.name} — ${format(day, 'EEE, MMM d')}`}
                          className={`flex flex-col items-center justify-center w-9 sm:w-10 h-11 sm:h-12 shrink-0 rounded-lg border text-[10px] transition-colors ${
                            done
                              ? 'border-transparent text-white font-semibold'
                              : isCurrentDay
                                ? 'border-[#1459F5] dark:border-blue-500 bg-[#EDF3FF] dark:bg-blue-950/40 text-slate-900 dark:text-white'
                                : 'border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-500 hover:border-slate-300'
                          }`}
                          style={done ? { backgroundColor: habit.color } : undefined}
                        >
                          <span>{format(day, 'EEE').slice(0, 2)}</span>
                          <span className="mt-1">
                            {done ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <span className="font-mono tabular-nums">{format(day, 'd')}</span>
                            )}
                          </span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => deleteHabit(habit.id)}
                      aria-label={`Delete ${habit.name}`}
                      className="ml-1 sm:ml-2 p-2 shrink-0 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* 30-Day Consistency Bar */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                    <span>Last 30 days</span>
                    <span className="font-mono tabular-nums">{monthDone}/30 days</span>
                  </div>
                  <div className="grid grid-cols-30 gap-1">
                    {last30Days.map((iso) => {
                      const done = logSet.has(iso);
                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => toggleHabitLog(habit.id, iso)}
                          title={`${iso}: ${done ? 'Completed' : 'Not logged'}`}
                          className="h-3 rounded-[2px] transition-opacity hover:opacity-80"
                          style={{
                            backgroundColor: done ? habit.color : 'rgba(148, 163, 184, 0.22)',
                          }}
                        />
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Habit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md tf-card shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">New Habit</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreate} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Habit Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Practice 2 Coding Problems"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Medium/Hard LeetCode or GATE mock set"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Frequency
                  </label>
                  <select
                    value={frequency}
                    onChange={(e) => {
                      const val = e.target.value as 'daily' | 'weekly';
                      setFrequency(val);
                      if (val === 'daily') setTargetPerWeek(7);
                      else if (targetPerWeek === 7) setTargetPerWeek(4);
                    }}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="daily">Daily</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Target Days / Week
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    disabled={frequency === 'daily'}
                    value={frequency === 'daily' ? 7 : targetPerWeek}
                    onChange={(e) => setTargetPerWeek(Number(e.target.value) || 3)}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Color
                </label>
                <div className="flex gap-2">
                  {HABIT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColor(c)}
                      className={`w-6 h-6 rounded-md ${
                        color === c ? 'ring-2 ring-offset-2 ring-indigo-600' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Create Habit</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
