import React, { useEffect, useMemo, useState } from 'react';
import { addDays, format, isSameDay, parseISO, subDays } from 'date-fns';
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AiDashboardWidget } from '../components/AiDashboardWidget';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Task } from '../types';

type OverviewTab = 'upcoming' | 'overdue' | 'completed';
type ActivityPeriod = 'weekly' | 'daily';

const PRIORITY_BADGE_MAP: Record<Task['priority'], { bg: string; label: string }> = {
  urgent: { bg: 'bg-[#EF4444] text-white', label: 'U' },
  high: { bg: 'bg-[#F59E0B] text-white', label: 'H' },
  medium: { bg: 'bg-[#22C55E] text-white', label: 'M' },
  low: { bg: 'bg-[#38BDF8] text-white', label: 'L' },
};

function computeTaskProgress(task: Task): number {
  if (task.status === 'completed') return 100;
  if (task.subtasks.length > 0) {
    const done = task.subtasks.filter((s) => s.isCompleted).length;
    return Math.round((done / task.subtasks.length) * 100);
  }
  return task.status === 'in_progress' ? 58 : 18;
}

function formatTimerHMS(totalSeconds: number): string {
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export function DashboardView() {
  const {
    user,
    tasks,
    projects,
    categories,
    habits,
    focusSessions,
    studyLogs,
    settings,
    createTask,
    updateTask,
    saveFocusSession,
    openCreateTask,
    openEditTask,
    setActiveView,
  } = useWorkspace();

  const [quickTodoTitle, setQuickTodoTitle] = useState('');
  const [addingQuickTodo, setAddingQuickTodo] = useState(false);
  const [overviewTab, setOverviewTab] = useState<OverviewTab>('upcoming');
  const [activityPeriod, setActivityPeriod] = useState<ActivityPeriod>('weekly');
  const [reminderIndex, setReminderIndex] = useState(0);

  // Interactive Time Tracker widget state
  const [trackerSeconds, setTrackerSeconds] = useState(0);
  const [trackerRunning, setTrackerRunning] = useState(false);

  useEffect(() => {
    if (!trackerRunning) return;
    const interval = window.setInterval(() => {
      setTrackerSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [trackerRunning]);

  const handleStopAndSaveTimer = async () => {
    setTrackerRunning(false);
    const elapsedMinutes = Math.max(1, Math.round(trackerSeconds / 60));
    if (trackerSeconds >= 30) {
      try {
        await saveFocusSession({ mode: 'focus', durationMinutes: elapsedMinutes });
      } catch {
        // Error toast handled in workspace context
      }
    }
    setTrackerSeconds(0);
  };

  const now = new Date();
  const todayStr = format(now, 'yyyy-MM-dd');
  const nextWeekStr = format(addDays(now, 7), 'yyyy-MM-dd');
  const weekAgoDate = subDays(now, 6);
  const hour = now.getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const firstName = user?.name?.split(' ')[0] || 'there';

  // Core workspace metrics
  const stats = useMemo(() => {
    const total = tasks.length;
    const completed = tasks.filter((t) => t.status === 'completed').length;
    const pending = total - completed;
    const overdueList = tasks
      .filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate < todayStr)
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    const upcomingList = tasks
      .filter((t) => t.status !== 'completed' && (!t.dueDate || t.dueDate >= todayStr))
      .sort((a, b) => {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      });
    const completedList = tasks
      .filter((t) => t.status === 'completed')
      .sort((a, b) => {
        const aTime = a.completedAt ? new Date(a.completedAt).getTime() : 0;
        const bTime = b.completedAt ? new Date(b.completedAt).getTime() : 0;
        return bTime - aTime;
      });

    const todaysAll = tasks.filter((t) => t.dueDate === todayStr);
    const todaysCompleted = todaysAll.filter((t) => t.status === 'completed').length;
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;

    return {
      total,
      completed,
      pending,
      overdue: overdueList.length,
      overdueList,
      upcomingList,
      completedList,
      todaysAll,
      todaysCompleted,
      completionPct,
    };
  }, [tasks, todayStr]);

  // Checklist tasks for "To do list" card (today's tasks prioritized, topped up with pending tasks)
  const checklistTasks = useMemo(() => {
    const todayItems = [...stats.todaysAll].sort((a, b) => {
      if (a.status === 'completed' && b.status !== 'completed') return 1;
      if (a.status !== 'completed' && b.status === 'completed') return -1;
      return 0;
    });
    if (todayItems.length >= 5) return todayItems.slice(0, 6);
    const usedIds = new Set(todayItems.map((t) => t.id));
    const extras = tasks
      .filter((t) => !usedIds.has(t.id) && t.status !== 'completed')
      .slice(0, 6 - todayItems.length);
    return [...todayItems, ...extras];
  }, [stats.todaysAll, tasks]);

  // Reminder carousel items (upcoming 7 days or next pending tasks with dates)
  const reminderItems = useMemo(() => {
    const soon = tasks
      .filter(
        (t) =>
          t.status !== 'completed' &&
          t.dueDate &&
          t.dueDate >= todayStr &&
          t.dueDate <= nextWeekStr,
      )
      .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
    if (soon.length > 0) return soon;
    return stats.overdueList.slice(0, 5);
  }, [tasks, todayStr, nextWeekStr, stats.overdueList]);

  const activeReminder =
    reminderItems.length > 0 ? reminderItems[reminderIndex % reminderItems.length] : null;

  // Activity Ring Metrics (weekly vs daily toggle, real PostgreSQL data)
  const activityData = useMemo(() => {
    const weekAgoStr = format(weekAgoDate, 'yyyy-MM-dd');

    const focusMinutes = focusSessions
      .filter((s) => {
        if (s.mode !== 'focus') return false;
        const d = new Date(s.completedAt);
        return activityPeriod === 'daily' ? isSameDay(d, now) : d >= weekAgoDate;
      })
      .reduce((sum, s) => sum + s.durationMinutes, 0);

    const studyHrs = studyLogs
      .filter((l) => (activityPeriod === 'daily' ? l.logDate === todayStr : l.logDate >= weekAgoStr))
      .reduce((sum, l) => sum + Number(l.hours || 0), 0);

    const totalLoggedHours = Number((focusMinutes / 60 + studyHrs).toFixed(1));
    const targetHours = activityPeriod === 'daily' ? 4 : 20;

    const tasksCompletedCount =
      activityPeriod === 'daily'
        ? tasks.filter(
            (t) => t.completedAt && format(new Date(t.completedAt), 'yyyy-MM-dd') === todayStr,
          ).length
        : tasks.filter((t) => t.completedAt && new Date(t.completedAt) >= weekAgoDate).length;

    const tasksTarget =
      activityPeriod === 'daily'
        ? Math.max(stats.todaysAll.length, tasksCompletedCount, 4)
        : Math.max(Math.min(stats.total, 15), tasksCompletedCount, 8);

    const completedProjectsOrHabits =
      activityPeriod === 'daily'
        ? habits.filter((h) => h.logs.some((l) => l.logDate === todayStr && l.completed)).length
        : projects.filter((p) => p.status === 'completed').length +
          habits.filter((h) => h.logs.some((l) => l.logDate >= weekAgoStr && l.completed)).length;

    const targetProjectsOrHabits =
      activityPeriod === 'daily'
        ? Math.max(habits.length, 3)
        : Math.max(projects.length + habits.length, 4);

    return {
      hours: {
        current: totalLoggedHours,
        target: targetHours,
        pct: Math.min(100, Math.round((totalLoggedHours / Math.max(targetHours, 1)) * 100)),
        label: activityPeriod === 'daily' ? 'Focus hours today' : 'Focus & study hrs',
      },
      tasks: {
        current: tasksCompletedCount,
        target: tasksTarget,
        pct: Math.min(100, Math.round((tasksCompletedCount / Math.max(tasksTarget, 1)) * 100)),
        label: 'Tasks completed',
      },
      goals: {
        current: completedProjectsOrHabits,
        target: targetProjectsOrHabits,
        pct: Math.min(
          100,
          Math.round((completedProjectsOrHabits / Math.max(targetProjectsOrHabits, 1)) * 100),
        ),
        label: activityPeriod === 'daily' ? 'Habits checked' : 'Projects & habits',
      },
    };
  }, [activityPeriod, focusSessions, studyLogs, tasks, habits, projects, stats.todaysAll.length, stats.total, todayStr, now, weekAgoDate]);

  // Overview table rows based on selected tab
  const overviewRows = useMemo(() => {
    if (overviewTab === 'overdue') return stats.overdueList.slice(0, 6);
    if (overviewTab === 'completed') return stats.completedList.slice(0, 6);
    return stats.upcomingList.slice(0, 6);
  }, [overviewTab, stats.overdueList, stats.completedList, stats.upcomingList]);

  // Weekly Productivity Bar Chart data
  const weeklyChartData = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => subDays(now, 6 - i));
    return days.map((day) => {
      const iso = format(day, 'yyyy-MM-dd');
      const completedCount = tasks.filter(
        (t) => t.completedAt && format(new Date(t.completedAt), 'yyyy-MM-dd') === iso,
      ).length;
      const createdCount = tasks.filter(
        (t) => format(new Date(t.createdAt), 'yyyy-MM-dd') === iso,
      ).length;
      return {
        day: format(day, 'EEE'),
        Completed: completedCount,
        Created: createdCount,
      };
    });
  }, [tasks, now]);

  // Priority Distribution data
  const priorityData = useMemo(() => {
    return [
      { name: 'Urgent', count: tasks.filter((t) => t.priority === 'urgent').length, color: '#EF4444' },
      { name: 'High', count: tasks.filter((t) => t.priority === 'high').length, color: '#FF9500' },
      { name: 'Medium', count: tasks.filter((t) => t.priority === 'medium').length, color: '#1459F5' },
      { name: 'Low', count: tasks.filter((t) => t.priority === 'low').length, color: '#38BDF8' },
    ];
  }, [tasks]);

  const handleQuickAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTodoTitle.trim();
    if (!trimmed || addingQuickTodo) return;
    setAddingQuickTodo(true);
    try {
      await createTask({
        title: trimmed,
        dueDate: todayStr,
        priority: settings?.defaultPriority ?? 'medium',
      });
      setQuickTodoTitle('');
    } finally {
      setAddingQuickTodo(false);
    }
  };

  const handleToggleChecklistTask = async (task: Task) => {
    const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
    await updateTask(task.id, { status: nextStatus });
  };

  // Concentric SVG Ring helper
  const renderRing = (radius: number, pct: number, stroke: string) => {
    const circumference = 2 * Math.PI * radius;
    const safePct = Math.max(pct, 6); // small visible arc when zero
    const dashOffset = circumference - (safePct / 100) * circumference;
    return (
      <g>
        <circle
          cx="68"
          cy="68"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="9"
        />
        <circle
          cx="68"
          cy="68"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 68 68)"
          className="transition-all duration-500"
        />
      </g>
    );
  };

  return (
    <div className="space-y-6">
      {/* Hero Greeting Row — Signature ChronoTask Two-Tone Display Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <h1 className="text-[24px] sm:text-[34px] leading-tight tracking-tight font-display min-w-0 break-words">
          <span className="text-slate-400 dark:text-slate-500 font-normal">{greeting}, </span>
          <span className="text-slate-950 dark:text-white font-semibold">{firstName}</span>
        </h1>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveView('ai-assistant')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#16181D] border border-black/[0.07] dark:border-white/[0.09] hover:border-slate-300 dark:hover:border-white/20 text-slate-700 dark:text-slate-200 text-xs font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1459F5] dark:text-blue-400" />
            <span>AI Plan</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateTask({ dueDate: todayStr })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold shadow-[0_4px_12px_rgba(20,89,245,0.22)] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Task</span>
          </button>
        </div>
      </section>

      {/* Primary Asymmetric Bento Grid (Reference Image 1) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN (5 cols): To-Do List + Reminder Card */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Card 1: To do list */}
          <div className="tf-card p-4 sm:p-6 flex flex-col flex-1">
            <div className="flex items-center justify-between gap-2 pb-3.5 border-b-2 border-slate-900 dark:border-slate-100">
              <h2 className="text-[18px] sm:text-[20px] font-bold tracking-tight text-slate-950 dark:text-white truncate">
                To do list
              </h2>
              <button
                type="button"
                onClick={() => setActiveView('my-day')}
                className="text-xs font-semibold text-[#1459F5] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
              >
                <span>My Day</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {/* Inline Quick Add Input */}
            <form
              onSubmit={handleQuickAddTodo}
              className="flex items-center gap-2.5 py-3 border-b border-slate-100 dark:border-white/[0.06]"
            >
              <Plus className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={quickTodoTitle}
                onChange={(e) => setQuickTodoTitle(e.target.value)}
                disabled={addingQuickTodo}
                placeholder="Add a quick task for today and press Enter..."
                className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
              />
              {quickTodoTitle.trim() && (
                <button
                  type="submit"
                  disabled={addingQuickTodo}
                  className="px-2.5 py-1 rounded-lg bg-[#1459F5] text-white text-[11px] font-semibold shrink-0"
                >
                  Add
                </button>
              )}
            </form>

            {/* Checklist Items */}
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06] flex-1">
              {checklistTasks.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Your list is clear
                  </p>
                  <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    Type a task above or click New Task to schedule your day.
                  </p>
                </div>
              ) : (
                checklistTasks.map((task) => {
                  const isDone = task.status === 'completed';
                  const category = categories.find((c) => c.id === task.categoryId);
                  return (
                    <div
                      key={task.id}
                      className="py-3 flex items-start gap-3 group"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleChecklistTask(task)}
                        aria-label={isDone ? 'Mark as incomplete' : 'Mark as completed'}
                        className={`mt-0.5 w-[18px] h-[18px] rounded-[5px] flex items-center justify-center border transition-colors shrink-0 ${
                          isDone
                            ? 'bg-[#2563EB] border-[#2563EB] text-white'
                            : 'border-slate-300 dark:border-slate-600 hover:border-[#2563EB]'
                        }`}
                      >
                        {isDone && <Check className="w-3 h-3 stroke-[3]" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => openEditTask(task)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <div
                          className={`text-[13.5px] leading-snug transition-colors ${
                            isDone
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-800 dark:text-slate-100 group-hover:text-[#1459F5] dark:group-hover:text-blue-400'
                          }`}
                        >
                          {task.title}
                        </div>
                        {(task.dueDate || category) && (
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400 dark:text-slate-500">
                            {task.dueDate && (
                              <span className="font-mono tabular-nums">
                                {task.dueDate === todayStr
                                  ? 'Today'
                                  : format(parseISO(task.dueDate), 'MMM d')}
                              </span>
                            )}
                            {category && <span>· {category.name}</span>}
                          </div>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Card 2: Reminder / Upcoming Deadlines Carousel */}
          <div className="tf-card p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[16px] font-bold tracking-tight text-slate-950 dark:text-white">
                Reminder
              </h2>
              <div className="flex items-center gap-1.5">
                {reminderItems.length > 1 && (
                  <span className="text-[11px] font-mono tabular-nums text-slate-400 mr-1">
                    {(reminderIndex % reminderItems.length) + 1}/{reminderItems.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setReminderIndex((prev) =>
                      reminderItems.length > 0
                        ? (prev - 1 + reminderItems.length) % reminderItems.length
                        : 0,
                    )
                  }
                  disabled={reminderItems.length <= 1}
                  aria-label="Previous reminder"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-35 transition-colors"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setReminderIndex((prev) =>
                      reminderItems.length > 0 ? (prev + 1) % reminderItems.length : 0,
                    )
                  }
                  disabled={reminderItems.length <= 1}
                  aria-label="Next reminder"
                  className="w-7 h-7 rounded-full border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-35 transition-colors"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {activeReminder ? (
              <div
                onClick={() => openEditTask(activeReminder)}
                className="p-4 rounded-2xl bg-[#F7F8FA] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.06] cursor-pointer hover:border-[#1459F5]/30 transition-colors"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-slate-900 dark:text-white truncate">
                      {activeReminder.title}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activeReminder.description ||
                        `${activeReminder.priority.charAt(0).toUpperCase() + activeReminder.priority.slice(1)} priority deliverable`}
                    </p>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#1E2028] border border-black/[0.05] dark:border-white/10 flex items-center justify-center text-[#1459F5] shrink-0">
                    <CalendarClock className="w-4 h-4" />
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center justify-between gap-3">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                      {activeReminder.priority}
                    </span>{' '}
                    priority
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E4F2FE] dark:bg-sky-950/60 text-[#0284C7] dark:text-sky-300 text-[11px] font-mono font-medium tabular-nums">
                    <Clock className="w-3 h-3" />
                    {activeReminder.dueDate
                      ? activeReminder.dueDate === todayStr
                        ? 'Due Today'
                        : format(parseISO(activeReminder.dueDate), 'EEE, MMM d')
                      : 'Scheduled'}
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-5 rounded-2xl bg-[#F7F8FA] dark:bg-white/[0.04] text-center">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No upcoming deadlines in the next 7 days.
                </p>
                <button
                  type="button"
                  onClick={() => openCreateTask({ dueDate: todayStr })}
                  className="mt-2 text-xs font-semibold text-[#1459F5] hover:underline"
                >
                  Schedule a deadline
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Time Tracker + Obsidian Activity Rings + Tasks Overview */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Top Split Row */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-5">
            {/* Vibrant Amber-Orange Time Tracker Card (Reference Image 1) */}
            <div className="sm:col-span-5 rounded-[24px] p-6 text-white relative overflow-hidden flex flex-col justify-between min-h-[246px] bg-gradient-to-b from-[#FF9500] via-[#FFA726] to-[#FFCA28] shadow-[0_10px_28px_rgba(255,149,0,0.22)]">
              {/* Decorative layered curved waves matching Reference Image 1 */}
              <div
                className="pointer-events-none absolute -bottom-16 -left-10 w-72 h-52 rounded-full bg-white/15"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-24 left-8 w-64 h-44 rounded-full bg-white/15"
                aria-hidden="true"
              />

              <div className="relative z-10 flex items-center justify-between">
                <span className="text-[15px] font-semibold tracking-tight">Time tracker</span>
                <button
                  type="button"
                  onClick={() => setActiveView('pomodoro')}
                  title="Open full Focus Timer studio"
                  aria-label="Open Focus Timer"
                  className="w-8 h-8 rounded-full border border-white/30 bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              </div>

              <div className="relative z-10 my-4 text-center">
                <div className="text-[36px] xl:text-[40px] font-medium font-mono tabular-nums tracking-tight leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.08)]">
                  {formatTimerHMS(trackerSeconds)}
                </div>
                <p className="mt-1.5 text-[11px] font-medium text-white/85">
                  {trackerRunning
                    ? 'Focus session running...'
                    : trackerSeconds > 0
                      ? 'Paused · Stop to log session'
                      : 'Press play to track focus time'}
                </p>
              </div>

              <div className="relative z-10 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setTrackerRunning((prev) => !prev)}
                  aria-label={trackerRunning ? 'Pause timer' : 'Start timer'}
                  className="w-11 h-11 rounded-full bg-white text-slate-900 hover:scale-105 active:scale-95 shadow-md flex items-center justify-center transition-transform"
                >
                  {trackerRunning ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStopAndSaveTimer}
                  disabled={trackerSeconds === 0}
                  aria-label="Stop and save focus session"
                  title="Stop & save session"
                  className="w-11 h-11 rounded-full bg-[#FF4D4F] text-white hover:bg-[#F43F5E] hover:scale-105 active:scale-95 disabled:opacity-50 disabled:hover:scale-100 shadow-md flex items-center justify-center transition-all"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              </div>
            </div>

            {/* Obsidian Dark Activity Concentric Ring Card (Reference Image 1) */}
            <div className="sm:col-span-7 rounded-[24px] p-4 sm:p-6 bg-[#0B0C0E] text-white border border-white/[0.07] shadow-[0_10px_28px_rgba(15,23,42,0.16)] flex flex-col justify-between min-h-[246px]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[15px] font-semibold tracking-tight">Activity</span>
                <div className="flex items-center gap-3 text-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setActivityPeriod('weekly')}
                    className={`pb-0.5 transition-colors ${
                      activityPeriod === 'weekly'
                        ? 'text-white font-semibold border-b-2 border-white'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    weekly
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivityPeriod('daily')}
                    className={`pb-0.5 transition-colors ${
                      activityPeriod === 'daily'
                        ? 'text-white font-semibold border-b-2 border-white'
                        : 'text-slate-500 hover:text-slate-300'
                    }`}
                  >
                    daily
                  </button>
                </div>
              </div>

              <div className="flex-1 rounded-2xl bg-[#141518] border border-white/[0.05] px-3.5 sm:px-4 py-3.5 flex items-center justify-between gap-2 sm:gap-3 overflow-hidden">
                <div className="space-y-2.5 min-w-0 flex-1">
                  <div className="flex items-start gap-2.5">
                    <span className="w-[3px] h-8 rounded-full bg-[#F59E0B] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">
                        {activityData.hours.label}
                      </div>
                      <div className="text-base font-semibold font-mono tabular-nums leading-tight">
                        {activityData.hours.current}
                        <span className="text-slate-500 font-normal">
                          /{activityData.hours.target}h
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-[3px] h-8 rounded-full bg-[#38BDF8] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">
                        {activityData.tasks.label}
                      </div>
                      <div className="text-base font-semibold font-mono tabular-nums leading-tight">
                        {activityData.tasks.current}
                        <span className="text-slate-500 font-normal">
                          /{activityData.tasks.target}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-[3px] h-8 rounded-full bg-[#60A5FA] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] text-slate-400 truncate">
                        {activityData.goals.label}
                      </div>
                      <div className="text-base font-semibold font-mono tabular-nums leading-tight">
                        {activityData.goals.current}
                        <span className="text-slate-500 font-normal">
                          /{activityData.goals.target}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3 Concentric Progress Rings */}
                <svg
                  viewBox="0 0 136 136"
                  className="w-[104px] h-[104px] min-[375px]:w-[120px] min-[375px]:h-[120px] sm:w-[136px] sm:h-[136px] shrink-0"
                  aria-label="Activity progress rings"
                >
                  {renderRing(56, activityData.hours.pct, '#F59E0B')}
                  {renderRing(41, activityData.tasks.pct, '#38BDF8')}
                  {renderRing(26, activityData.goals.pct, '#60A5FA')}
                </svg>
              </div>
            </div>
          </div>

          {/* Bottom Wide Card: Tabbed Task Progress Overview (Reference Image 1) */}
          <div className="tf-card p-4 sm:p-6 flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-[16px] font-bold tracking-tight text-slate-950 dark:text-white truncate">
                Tasks overview
              </h2>
              <button
                type="button"
                onClick={() => openCreateTask({ dueDate: todayStr })}
                aria-label="Add task"
                title="Add new task"
                className="w-7 h-7 rounded-full border border-slate-200 dark:border-white/10 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-white/5 transition-colors shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Underline Filter Tabs */}
            <div className="flex items-center gap-4 sm:gap-5 border-b border-slate-100 dark:border-white/[0.06] mb-3 overflow-x-auto">
              {(
                [
                  { id: 'upcoming', label: 'Upcoming', count: stats.upcomingList.length },
                  { id: 'overdue', label: 'Overdue', count: stats.overdueList.length },
                  { id: 'completed', label: 'Completed', count: stats.completedList.length },
                ] as const
              ).map((tab) => {
                const active = overviewTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOverviewTab(tab.id)}
                    className={`pb-2.5 text-xs font-semibold transition-colors relative whitespace-nowrap ${
                      active
                        ? 'text-[#1459F5] dark:text-blue-400'
                        : 'text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="ml-1.5 font-mono tabular-nums text-[11px] opacity-80">
                      {tab.count}
                    </span>
                    {active && (
                      <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#1459F5] dark:bg-blue-400" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Task Progress Rows */}
            <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
              {overviewRows.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                  {overviewTab === 'overdue'
                    ? 'Great job — zero overdue tasks right now.'
                    : overviewTab === 'completed'
                      ? 'Completed tasks will appear here as you check them off.'
                      : 'No upcoming tasks yet. Create a task to see progress here.'}
                </div>
              ) : (
                overviewRows.map((task) => {
                  const pct = computeTaskProgress(task);
                  const badge = PRIORITY_BADGE_MAP[task.priority];
                  const isOverdue =
                    task.status !== 'completed' && task.dueDate && task.dueDate < todayStr;
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openEditTask(task)}
                      className="w-full py-3 flex items-center justify-between gap-4 hover:bg-slate-50/80 dark:hover:bg-white/[0.03] -mx-2 px-2 rounded-xl transition-colors text-left"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span
                          className={`w-6 h-6 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 ${badge.bg}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[13px] font-medium text-slate-800 dark:text-slate-100 truncate">
                          {task.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="hidden sm:block w-24 md:w-32 h-[6px] rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isOverdue
                                ? 'bg-gradient-to-r from-[#0EA5E9] via-[#0EA5E9] to-[#EF4444]'
                                : 'bg-[#0EA5E9]'
                            }`}
                            style={{ width: `${Math.max(pct, 10)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-xs font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400">
                          {pct}%
                        </span>
                        <span className="hidden md:inline-block w-16 text-right text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                          {task.dueDate ? format(parseISO(task.dueDate), 'MMM d') : '—'}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Compact 4-Metric Summary Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total Tasks',
            value: stats.total,
            sub: `${stats.completionPct}% completed`,
            accent: 'text-slate-950 dark:text-white',
            view: 'all-tasks' as const,
          },
          {
            label: 'Completed',
            value: stats.completed,
            sub: 'Finished deliverables',
            accent: 'text-emerald-600 dark:text-emerald-400',
            view: 'completed' as const,
          },
          {
            label: 'Pending',
            value: stats.pending,
            sub: `${stats.todaysAll.length - stats.todaysCompleted} due today`,
            accent: 'text-[#1459F5] dark:text-blue-400',
            view: 'my-day' as const,
          },
          {
            label: 'Overdue',
            value: stats.overdue,
            sub: stats.overdue > 0 ? 'Needs attention' : 'All on schedule',
            accent: stats.overdue > 0 ? 'text-[#EF4444]' : 'text-slate-900 dark:text-white',
            view: 'overdue' as const,
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={() => setActiveView(kpi.view)}
            className="tf-card p-5 text-left hover:border-[#1459F5]/30 transition-colors"
          >
            <div className="text-xs font-medium text-slate-400 dark:text-slate-500">{kpi.label}</div>
            <div className={`mt-1.5 text-2xl font-bold font-mono tabular-nums ${kpi.accent}`}>
              {kpi.value}
            </div>
            <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">{kpi.sub}</div>
          </button>
        ))}
      </section>

      {/* AI Productivity Briefing Card */}
      <AiDashboardWidget />

      {/* Weekly Productivity & Priority Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 tf-card p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
                Weekly Productivity
              </h2>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Tasks created vs. completed over the last 7 days
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('analytics')}
              className="text-xs font-semibold text-[#1459F5] dark:text-blue-400 hover:underline inline-flex items-center gap-1"
            >
              <span>Full Analytics</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyChartData} barGap={6}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.16)"
                  vertical={false}
                />
                <XAxis
                  dataKey="day"
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  width={26}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(148,163,184,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Created" fill="#CBD5E1" radius={[6, 6, 0, 0]} maxBarSize={22} />
                <Bar dataKey="Completed" fill="#1459F5" radius={[6, 6, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 tf-card p-6">
          <div className="mb-4">
            <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
              Priority Distribution
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Workload breakdown by urgency level
            </p>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData} layout="vertical" margin={{ left: 6, right: 14 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="rgba(148, 163, 184, 0.16)"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  tick={{ fontSize: 12, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  width={60}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(148,163,184,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Tasks" radius={[0, 8, 8, 0]} maxBarSize={22}>
                  {priorityData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
