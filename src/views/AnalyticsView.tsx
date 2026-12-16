import React, { useMemo } from 'react';
import {
  format,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWorkspace } from '../context/WorkspaceContext';

export function AnalyticsView() {
  const { tasks, categories, studyLogs, focusSessions, habits, settings } = useWorkspace();
  const weekStartsOn = (settings?.weekStartsOn ?? 1) as 0 | 1;

  const summary = useMemo(() => {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter((t) => t.status === 'completed').length;
    const pendingTasks = totalTasks - completedTasks;
    const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

    const totalStudyHours = studyLogs.reduce((acc, l) => acc + l.hours, 0);
    const focusBlocks = focusSessions.filter((s) => s.mode === 'focus');
    const totalFocusMinutes = focusBlocks.reduce((acc, s) => acc + s.durationMinutes, 0);

    const last30 = Array.from({ length: 30 }, (_, i) =>
      format(subDays(new Date(), i), 'yyyy-MM-dd'),
    );
    const possibleHabitChecks = habits.length * 30;
    const actualHabitChecks = habits.reduce((sum, h) => {
      const set = new Set(h.logs.filter((l) => l.completed).map((l) => l.logDate));
      return sum + last30.filter((d) => set.has(d)).length;
    }, 0);
    const habitRate =
      possibleHabitChecks > 0 ? Math.round((actualHabitChecks / possibleHabitChecks) * 100) : 0;

    return {
      totalTasks,
      completedTasks,
      pendingTasks,
      completionRate,
      totalStudyHours: Number(totalStudyHours.toFixed(1)),
      focusSessionsCount: focusBlocks.length,
      totalFocusHours: Number((totalFocusMinutes / 60).toFixed(1)),
      habitRate,
    };
  }, [tasks, studyLogs, focusSessions, habits]);

  // 28-day combined activity heatmap (tasks completed + focus sessions + habits)
  const activityHeatmap = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 28 }, (_, i) => {
      const day = subDays(now, 27 - i);
      const iso = format(day, 'yyyy-MM-dd');
      const doneTasks = tasks.filter(
        (t) => t.completedAt && format(new Date(t.completedAt), 'yyyy-MM-dd') === iso,
      ).length;
      const doneFocus = focusSessions.filter(
        (s) => s.mode === 'focus' && format(new Date(s.completedAt), 'yyyy-MM-dd') === iso,
      ).length;
      const doneHabits = habits.filter((h) =>
        h.logs.some((l) => l.logDate === iso && l.completed),
      ).length;
      const score = doneTasks * 2 + doneFocus * 2 + doneHabits;

      let shade = 'bg-white/[0.08]';
      if (score >= 8) shade = 'bg-[#8F272B]';
      else if (score >= 5) shade = 'bg-[#E55B5B]';
      else if (score >= 3) shade = 'bg-[#EE9090]';
      else if (score > 0) shade = 'bg-[#F4C7C7]';

      return { iso, label: format(day, 'MMM d'), score, doneTasks, doneFocus, doneHabits, shade };
    });
  }, [tasks, focusSessions, habits]);

  // 14-day daily task completions & study hours
  const dailyData = useMemo(() => {
    return Array.from({ length: 14 }, (_, i) => {
      const d = subDays(new Date(), 13 - i);
      const iso = format(d, 'yyyy-MM-dd');
      const completed = tasks.filter(
        (t) => t.completedAt && format(new Date(t.completedAt), 'yyyy-MM-dd') === iso,
      ).length;
      const studyHours = studyLogs
        .filter((l) => l.logDate === iso)
        .reduce((sum, l) => sum + l.hours, 0);
      return {
        label: format(d, 'MMM d'),
        Completed: completed,
        StudyHours: Number(studyHours.toFixed(2)),
      };
    });
  }, [tasks, studyLogs]);

  // Weekly productivity (last 8 weeks)
  const weeklyData = useMemo(() => {
    return Array.from({ length: 8 }, (_, i) => {
      const weekStart = startOfWeek(subWeeks(new Date(), 7 - i), { weekStartsOn });
      const weekEndMs = weekStart.getTime() + 7 * 24 * 60 * 60 * 1000;
      const completed = tasks.filter((t) => {
        if (!t.completedAt) return false;
        const ms = new Date(t.completedAt).getTime();
        return ms >= weekStart.getTime() && ms < weekEndMs;
      }).length;
      const focusMins = focusSessions
        .filter((s) => {
          if (s.mode !== 'focus') return false;
          const ms = new Date(s.completedAt).getTime();
          return ms >= weekStart.getTime() && ms < weekEndMs;
        })
        .reduce((acc, s) => acc + s.durationMinutes, 0);
      return {
        week: format(weekStart, 'MMM d'),
        Tasks: completed,
        FocusHours: Number((focusMins / 60).toFixed(1)),
      };
    });
  }, [tasks, focusSessions, weekStartsOn]);

  // Monthly productivity (last 6 months)
  const monthlyData = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => {
      const monthDate = startOfMonth(subMonths(new Date(), 5 - i));
      const key = format(monthDate, 'yyyy-MM');
      const completed = tasks.filter(
        (t) => t.completedAt && format(new Date(t.completedAt), 'yyyy-MM') === key,
      ).length;
      const created = tasks.filter(
        (t) => format(new Date(t.createdAt), 'yyyy-MM') === key,
      ).length;
      return {
        month: format(monthDate, 'MMM yyyy'),
        Created: created,
        Completed: completed,
      };
    });
  }, [tasks]);

  const statusPieData = useMemo(
    () => [
      { name: 'Completed', value: summary.completedTasks, color: '#22C55E' },
      { name: 'Pending', value: summary.pendingTasks, color: '#1459F5' },
    ],
    [summary],
  );

  const priorityData = useMemo(
    () => [
      { name: 'Urgent', count: tasks.filter((t) => t.priority === 'urgent').length, color: '#EF4444' },
      { name: 'High', count: tasks.filter((t) => t.priority === 'high').length, color: '#FF9500' },
      { name: 'Medium', count: tasks.filter((t) => t.priority === 'medium').length, color: '#1459F5' },
      { name: 'Low', count: tasks.filter((t) => t.priority === 'low').length, color: '#38BDF8' },
    ],
    [tasks],
  );

  const categoryData = useMemo(() => {
    const counts = categories.map((cat) => ({
      name: cat.name,
      count: tasks.filter((t) => t.categoryId === cat.id).length,
      color: cat.color,
    }));
    const uncategorized = tasks.filter((t) => !t.categoryId).length;
    if (uncategorized > 0) {
      counts.push({ name: 'Uncategorized', count: uncategorized, color: '#94A3B8' });
    }
    return counts.filter((c) => c.count > 0).sort((a, b) => b.count - a.count);
  }, [tasks, categories]);

  const renderRing = (radius: number, pct: number, stroke: string) => {
    const circ = 2 * Math.PI * radius;
    const offset = circ - (Math.max(pct, 6) / 100) * circ;
    return (
      <g>
        <circle cx="72" cy="72" r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="9" />
        <circle
          cx="72"
          cy="72"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform="rotate(-90 72 72)"
        />
      </g>
    );
  };

  return (
    <div className="space-y-6">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
          Productivity Analytics
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-400 dark:text-slate-500">
          Real-time performance metrics computed from your tasks, study logs, focus sessions, and habits.
        </p>
      </div>

      {/* Signature Dark Studio Hero Row: Activity Rings + 4-Week Coral Consistency Heatmap */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-7 rounded-[24px] bg-[#0B0C0E] text-white border border-white/[0.08] p-4 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-5 sm:gap-6 overflow-hidden">
          <div className="space-y-4 w-full sm:w-auto min-w-0">
            <div>
              <h2 className="text-base font-bold">Workspace Performance Rings</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Live completion, focus hours, and 30-day habit adherence
              </p>
            </div>

            <div className="grid grid-cols-1 min-[400px]:grid-cols-3 sm:grid-cols-1 gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-[3px] h-9 rounded-full bg-[#F59E0B] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Task Completion</div>
                  <div className="text-lg font-bold font-mono tabular-nums">
                    {summary.completionRate}%
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-[3px] h-9 rounded-full bg-[#38BDF8] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Focus &amp; Study Time</div>
                  <div className="text-lg font-bold font-mono tabular-nums">
                    {(summary.totalFocusHours + summary.totalStudyHours).toFixed(1)}h
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-[3px] h-9 rounded-full bg-[#60A5FA] mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">Habit Consistency</div>
                  <div className="text-lg font-bold font-mono tabular-nums">{summary.habitRate}%</div>
                </div>
              </div>
            </div>
          </div>

          <svg viewBox="0 0 144 144" className="w-32 h-32 sm:w-40 sm:h-40 shrink-0" aria-label="Analytics rings">
            {renderRing(60, summary.completionRate, '#F59E0B')}
            {renderRing(44, Math.min(100, Math.round(((summary.totalFocusHours + summary.totalStudyHours) / 20) * 100)), '#38BDF8')}
            {renderRing(28, summary.habitRate, '#60A5FA')}
          </svg>
        </div>

        <div className="lg:col-span-5 rounded-[24px] bg-[#151517] text-white border border-white/[0.08] p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-bold">Activity Heatmap</h2>
              <p className="text-[11px] text-slate-400">Last 28 days of tasks, focus &amp; habits</p>
            </div>
            <span className="px-2.5 py-1 rounded-full border border-[#E55B5B]/40 text-[10px] font-semibold text-[#F29B9B] shrink-0 whitespace-nowrap">
              4 Weeks
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {activityHeatmap.map((cell) => (
              <div
                key={cell.iso}
                title={`${cell.label}: ${cell.doneTasks} tasks, ${cell.doneFocus} focus, ${cell.doneHabits} habits`}
                className={`aspect-square rounded-[6px] ${cell.shade}`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Top KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="tf-card p-5">
          <div className="text-xs font-medium text-slate-400 dark:text-slate-500">Task Completion Rate</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#1459F5] dark:text-blue-400">
            {summary.completionRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {summary.completedTasks} done / {summary.pendingTasks} pending
          </div>
        </div>

        <div className="tf-card p-5">
          <div className="text-xs font-medium text-slate-400 dark:text-slate-500">Total Study Hours</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
            {summary.totalStudyHours}h
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {studyLogs.length} study sessions logged
          </div>
        </div>

        <div className="tf-card p-5">
          <div className="text-xs font-medium text-slate-400 dark:text-slate-500">Focus Sessions</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {summary.focusSessionsCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {summary.totalFocusHours}h total Pomodoro time
          </div>
        </div>

        <div className="tf-card p-5">
          <div className="text-xs font-medium text-slate-400 dark:text-slate-500">Habit Completion (30d)</div>
          <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-[#FF9500]">
            {summary.habitRate}%
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            Across {habits.length} active habit{habits.length === 1 ? '' : 's'}
          </div>
        </div>
      </section>

      {/* Row 1: Daily Task Completion + Completed vs Pending */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
            Daily Task Completion (14 Days)
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
            Tasks marked completed each day
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(148,163,184,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="Completed"
                  stroke="#1459F5"
                  fill="#1459F5"
                  fillOpacity={0.14}
                  strokeWidth={2.5}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 tf-card p-6 flex flex-col">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
            Completed vs Pending
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-2">
            Current task backlog split
          </p>
          {summary.totalTasks === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
              No tasks recorded yet.
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={48}
                      outerRadius={72}
                      paddingAngle={4}
                    >
                      {statusPieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex items-center gap-6 text-xs mt-2">
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                  Completed ({summary.completedTasks})
                </span>
                <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1459F5]" />
                  Pending ({summary.pendingTasks})
                </span>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Weekly Productivity + Monthly Productivity */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
            Weekly Productivity (8 Weeks)
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
            Completed tasks and Pomodoro focus hours per week
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeklyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={28} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '14px',
                    border: '1px solid rgba(148,163,184,0.2)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="Tasks" name="Tasks Completed" fill="#1459F5" radius={[6, 6, 0, 0]} maxBarSize={20} />
                <Bar dataKey="FocusHours" name="Focus Hours" fill="#FF9500" radius={[6, 6, 0, 0]} maxBarSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
            Monthly Productivity (6 Months)
          </h2>
          <p className="text-xs text-slate-400 dark:text-slate-500 mb-4">
            Tasks created versus completed each month
          </p>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={28} />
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
      </section>

      {/* Row 3: Priority Distribution + Category Distribution + Daily Study Hours */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white mb-4">
            Priority Breakdown
          </h2>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priorityData} layout="vertical" margin={{ left: 6, right: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip />
                <Bar dataKey="count" name="Tasks" radius={[0, 8, 8, 0]} maxBarSize={20}>
                  {priorityData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white mb-4">
            Category Distribution
          </h2>
          {categoryData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs text-slate-400">
              Assign categories to tasks to see distribution.
            </div>
          ) : (
            <div className="space-y-3">
              {categoryData.slice(0, 7).map((item) => {
                const pct =
                  summary.totalTasks > 0 ? Math.round((item.count / summary.totalTasks) * 100) : 0;
                return (
                  <div key={item.name}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-slate-700 dark:text-slate-300 font-medium truncate pr-2">
                        {item.name}
                      </span>
                      <span className="font-mono tabular-nums text-slate-400">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: item.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 tf-card p-6">
          <h2 className="text-[15px] font-bold text-slate-950 dark:text-white mb-4">
            Study Hours (14 Days)
          </h2>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#94A3B8' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#94A3B8' }} axisLine={false} tickLine={false} width={24} />
                <Tooltip />
                <Bar dataKey="StudyHours" name="Hours" fill="#38BDF8" radius={[5, 5, 0, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
}
