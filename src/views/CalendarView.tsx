import React, { useMemo, useState } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths,
  subWeeks,
} from 'date-fns';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { TaskItem } from '../components/TaskItem';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Task } from '../types';

type CalendarFilter = 'all' | 'pending' | 'high' | 'completed';

const PASTEL_STYLES = [
  'bg-[#DDE8FF] text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300',
  'bg-[#D1FAE5] text-[#047857] dark:bg-emerald-950/60 dark:text-emerald-300',
  'bg-[#FCE7F3] text-[#BE185D] dark:bg-pink-950/60 dark:text-pink-300',
  'bg-[#FEF3C7] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300',
  'bg-[#EDE9FE] text-[#6D28D9] dark:bg-violet-950/60 dark:text-violet-300',
];

function getCalendarTaskStyle(task: Task): string {
  if (task.status === 'completed') {
    return 'bg-[#E2E8F0] text-[#475569] dark:bg-slate-800 dark:text-slate-400 line-through';
  }
  if (task.priority === 'urgent') {
    return 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-red-950/60 dark:text-red-300 font-medium';
  }
  if (task.priority === 'high') {
    return 'bg-[#FEF3C7] text-[#B45309] dark:bg-amber-950/60 dark:text-amber-300 font-medium';
  }
  const seed = (task.categoryId ?? task.id) % PASTEL_STYLES.length;
  return PASTEL_STYLES[seed];
}

export function CalendarView() {
  const { tasks, settings, openCreateTask, openEditTask } = useWorkspace();
  const weekStartsOn = (settings?.weekStartsOn ?? 1) as 0 | 1;

  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [filterTab, setFilterTab] = useState<CalendarFilter>('all');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() =>
    format(new Date(), 'yyyy-MM-dd'),
  );

  const now = new Date();
  const todayStr = format(now, 'yyyy-MM-dd');

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (!task.dueDate) return false;
      if (filterTab === 'pending') return task.status !== 'completed';
      if (filterTab === 'completed') return task.status === 'completed';
      if (filterTab === 'high') {
        return task.status !== 'completed' && (task.priority === 'high' || task.priority === 'urgent');
      }
      return true;
    });
  }, [tasks, filterTab]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const task of filteredTasks) {
      if (!task.dueDate) continue;
      const list = map.get(task.dueDate) ?? [];
      list.push(task);
      map.set(task.dueDate, list);
    }
    return map;
  }, [filteredTasks]);

  const days = useMemo(() => {
    if (viewMode === 'month') {
      const start = startOfWeek(startOfMonth(anchorDate), { weekStartsOn });
      const end = endOfWeek(endOfMonth(anchorDate), { weekStartsOn });
      return eachDayOfInterval({ start, end });
    }
    const start = startOfWeek(anchorDate, { weekStartsOn });
    const end = endOfWeek(anchorDate, { weekStartsOn });
    return eachDayOfInterval({ start, end });
  }, [anchorDate, viewMode, weekStartsOn]);

  const weekdayHeaders = useMemo(() => {
    const base = startOfWeek(new Date(), { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) => format(addDays(base, i), 'EEE'));
  }, [weekStartsOn]);

  const rangeSubtitle = useMemo(() => {
    if (viewMode === 'month') {
      return `${format(startOfMonth(anchorDate), 'MMM dd, yyyy')} – ${format(
        endOfMonth(anchorDate),
        'MMM dd, yyyy',
      )}`;
    }
    const s = startOfWeek(anchorDate, { weekStartsOn });
    const e = endOfWeek(anchorDate, { weekStartsOn });
    return `${format(s, 'MMM dd, yyyy')} – ${format(e, 'MMM dd, yyyy')}`;
  }, [anchorDate, viewMode, weekStartsOn]);

  const selectedDayTasks = tasksByDate.get(selectedDateStr) ?? [];
  const selectedDateParsed = parseISO(selectedDateStr);

  const handlePrev = () => {
    setAnchorDate((d) => (viewMode === 'month' ? subMonths(d, 1) : subWeeks(d, 1)));
  };

  const handleNext = () => {
    setAnchorDate((d) => (viewMode === 'month' ? addMonths(d, 1) : addWeeks(d, 1)));
  };

  const handleToday = () => {
    const current = new Date();
    setAnchorDate(current);
    setSelectedDateStr(format(current, 'yyyy-MM-dd'));
  };

  return (
    <div className="space-y-6">
      {/* Main Calendar White Studio Surface (Reference Image 2) */}
      <div className="tf-card p-3.5 sm:p-7 space-y-4 sm:space-y-5 overflow-hidden">
        {/* Header Row: Mini Date Tile + Month Title + Royal Blue CTA */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 sm:gap-4">
          <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#EBF1FF] dark:bg-blue-950/60 border border-[#1459F5]/10 flex flex-col items-center justify-center shrink-0">
              <span className="text-[10px] font-semibold uppercase tracking-wide text-[#1459F5] dark:text-blue-400 leading-none">
                {format(now, 'MMM')}
              </span>
              <span className="mt-0.5 text-[17px] sm:text-[18px] font-bold font-mono tabular-nums text-[#1459F5] dark:text-blue-300 leading-none">
                {format(now, 'd')}
              </span>
            </div>

            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white leading-tight truncate">
                {format(anchorDate, 'MMMM yyyy')}
              </h1>
              <p className="mt-0.5 text-[11px] sm:text-xs text-slate-400 dark:text-slate-500 font-mono tabular-nums truncate">
                {rangeSubtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openCreateTask({ dueDate: selectedDateStr })}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold shadow-[0_4px_14px_rgba(20,89,245,0.24)] transition-colors whitespace-nowrap self-start sm:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add task</span>
          </button>
        </div>

        {/* Underline Filter Tabs & Navigation Pill Controls (Reference Image 2) */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 border-b border-slate-100 dark:border-white/[0.06] pb-3">
          <div className="flex items-center gap-4 sm:gap-5 overflow-x-auto pb-1 md:pb-0">
            {(
              [
                { id: 'all', label: 'All tasks' },
                { id: 'pending', label: 'Pending' },
                { id: 'high', label: 'High priority' },
                { id: 'completed', label: 'Completed' },
              ] as const
            ).map((tab) => {
              const active = filterTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`pb-2 text-xs font-semibold transition-colors relative whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#1459F5] dark:text-blue-400'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] rounded-full bg-[#1459F5] dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Soft Pill < Today > Navigator */}
            <div className="inline-flex items-center bg-[#F2F4F7] dark:bg-white/[0.06] rounded-xl p-1">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous period"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#1459F5] dark:hover:text-blue-400 transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next period"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Month / Week View Switcher */}
            <div className="inline-flex items-center bg-[#F2F4F7] dark:bg-white/[0.06] rounded-xl p-1">
              <button
                type="button"
                onClick={() => setViewMode('month')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  viewMode === 'month'
                    ? 'bg-white dark:bg-[#1E2028] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Month view
              </button>
              <button
                type="button"
                onClick={() => setViewMode('week')}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  viewMode === 'week'
                    ? 'bg-white dark:bg-[#1E2028] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Week view
              </button>
            </div>
          </div>
        </div>

        {/* Soft Lavender-Blue Weekday Header Pill Bar (Reference Image 2) */}
        <div className="grid grid-cols-7 rounded-xl bg-[#EDF3FF] dark:bg-blue-950/40 py-2 sm:py-2.5">
          {weekdayHeaders.map((dayName) => (
            <div
              key={dayName}
              className="text-center text-[10px] sm:text-xs font-semibold text-[#1459F5] dark:text-blue-300"
            >
              {dayName}
            </div>
          ))}
        </div>

        {/* Hairline 7-Column Calendar Grid */}
        <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] overflow-hidden">
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200/75 dark:divide-white/[0.07]">
            {days.map((day) => {
              const iso = format(day, 'yyyy-MM-dd');
              const dayTasks = tasksByDate.get(iso) ?? [];
              const isCurrentMonth = viewMode === 'week' || isSameMonth(day, anchorDate);
              const isToday = iso === todayStr;
              const isSelected = iso === selectedDateStr;
              const isWeekend = day.getDay() === 0 || day.getDay() === 6;

              return (
                <div
                  key={iso}
                  onClick={() => setSelectedDateStr(iso)}
                  className={`group min-w-0 ${
                    viewMode === 'week' ? 'min-h-[160px] sm:min-h-[240px]' : 'min-h-[76px] sm:min-h-[118px]'
                  } p-1 sm:p-2.5 flex flex-col cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[#F5F8FF] dark:bg-blue-950/25'
                      : isWeekend && isCurrentMonth
                        ? 'bg-[#FAFBFC] dark:bg-white/[0.015] hover:bg-[#F5F8FF]/60 dark:hover:bg-white/[0.04]'
                        : isCurrentMonth
                          ? 'bg-white dark:bg-[#16181D] hover:bg-slate-50/70 dark:hover:bg-white/[0.03]'
                          : 'bg-[#F8F9FB] dark:bg-[#111318] text-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1 sm:mb-1.5">
                    <span
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full text-[10px] sm:text-[11px] font-mono tabular-nums flex items-center justify-center transition-colors shrink-0 ${
                        isToday
                          ? 'bg-[#1459F5] text-white font-bold shadow-[0_2px_8px_rgba(20,89,245,0.35)]'
                          : isWeekend && isCurrentMonth
                            ? 'text-[#1459F5] dark:text-blue-400 font-semibold'
                            : isCurrentMonth
                              ? 'text-slate-600 dark:text-slate-300 font-medium'
                              : 'text-slate-300 dark:text-slate-600'
                      }`}
                    >
                      {format(day, 'd')}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedDateStr(iso);
                        openCreateTask({ dueDate: iso });
                      }}
                      title={`Add task on ${iso}`}
                      aria-label={`Add task on ${iso}`}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-0.5 rounded-md text-slate-400 hover:text-[#1459F5] hover:bg-[#EDF3FF] dark:hover:bg-blue-950/50 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Soft Pastel Task Pills */}
                  <div className="space-y-1 flex-1 overflow-hidden">
                    {dayTasks.slice(0, viewMode === 'week' ? 8 : 3).map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditTask(task);
                        }}
                        className={`w-full text-left px-2 py-1 rounded-[6px] text-[11px] leading-tight truncate transition-opacity hover:opacity-85 ${getCalendarTaskStyle(
                          task,
                        )}`}
                      >
                        {task.title}
                      </button>
                    ))}
                    {dayTasks.length > (viewMode === 'week' ? 8 : 3) && (
                      <div className="text-[10px] font-mono font-semibold text-slate-400 dark:text-slate-500 px-1.5">
                        +{dayTasks.length - (viewMode === 'week' ? 8 : 3)} more
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Day Agenda Card */}
      <section className="tf-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-bold text-slate-950 dark:text-white">
              Schedule for {format(selectedDateParsed, 'EEEE, MMMM d, yyyy')}
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              {selectedDayTasks.length === 0
                ? 'No deadlines scheduled for this date.'
                : `${selectedDayTasks.length} task${selectedDayTasks.length === 1 ? '' : 's'} due on this date`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openCreateTask({ dueDate: selectedDateStr })}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1459F5] dark:text-blue-400 hover:underline self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add task for {format(selectedDateParsed, 'MMM d')}</span>
          </button>
        </div>

        {selectedDayTasks.length === 0 ? (
          <div className="py-8 rounded-2xl bg-[#F7F8FA] dark:bg-white/[0.03] text-center text-xs text-slate-400 dark:text-slate-500">
            Click &ldquo;Add task&rdquo; above to plan something for {format(selectedDateParsed, 'MMM d')}.
          </div>
        ) : (
          <div className="space-y-2.5">
            {selectedDayTasks.map((task) => (
              <TaskItem key={task.id} task={task} compact />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
