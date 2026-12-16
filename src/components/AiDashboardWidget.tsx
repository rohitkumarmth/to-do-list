import React, { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  ArrowRight,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { AiDashboardBriefing } from '../types';

export function AiDashboardWidget() {
  const { tasks, setActiveView, openEditTask } = useWorkspace();
  const [briefing, setBriefing] = useState<AiDashboardBriefing | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBriefing = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const refreshQuery = forceRefresh ? '&refresh=1' : '';
      const data = await apiRequest<{ briefing: AiDashboardBriefing }>(
        `/api/ai/dashboard-briefing?today=${encodeURIComponent(today)}${refreshQuery}`,
      );
      setBriefing(data.briefing);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load AI daily briefing right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBriefing(false);
  }, [loadBriefing]);

  const handleOpenTopTask = () => {
    if (!briefing?.topTask) return;
    const match = tasks.find((t) => t.id === briefing.topTask!.id);
    if (match) {
      openEditTask(match);
    } else {
      setActiveView('all-tasks');
    }
  };

  return (
    <section className="tf-card p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#EDF3FF] dark:bg-blue-950/60 text-[#1459F5] dark:text-blue-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
              AI Productivity Briefing
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Grounded in your live tasks, deadlines, and recent completions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => loadBriefing(true)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('ai-assistant')}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold whitespace-nowrap transition-colors"
          >
            <span>Open AI Assistant</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 animate-pulse">
          <div className="lg:col-span-5 h-24 rounded-2xl bg-slate-100 dark:bg-white/[0.05]" />
          <div className="lg:col-span-7 h-24 rounded-2xl bg-slate-100 dark:bg-white/[0.05]" />
        </div>
      ) : error ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 text-xs text-slate-500 dark:text-slate-400">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadBriefing()}
            className="text-[#1459F5] dark:text-blue-400 font-semibold hover:underline self-start sm:self-auto"
          >
            Try again
          </button>
        </div>
      ) : briefing ? (
        <div className="space-y-4">
          {briefing.workloadWarning && (
            <div className="px-4 py-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{briefing.workloadWarning}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Top Pending Task */}
            <div className="lg:col-span-5 p-4 rounded-2xl bg-[#F7F8FA] dark:bg-white/[0.04] border border-black/[0.04] dark:border-white/[0.06] flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Recommended Next Focus
                </div>
                {briefing.topTask ? (
                  <>
                    <button
                      type="button"
                      onClick={handleOpenTopTask}
                      className="mt-1 text-left text-sm font-semibold text-slate-900 dark:text-white hover:text-[#1459F5] dark:hover:text-blue-400 transition-colors"
                    >
                      {briefing.topTask.title}
                    </button>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="capitalize font-semibold text-[#1459F5] dark:text-blue-400">
                        {briefing.topTask.priority} priority
                      </span>
                      {briefing.topTask.dueDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            Due {briefing.topTask.dueDate}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {briefing.topTask.reason}
                    </p>
                  </>
                ) : (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    All pending tasks are cleared. Use the AI Assistant to plan upcoming work or
                    break down a new project.
                  </p>
                )}
              </div>

              <div className="pt-2.5 border-t border-black/[0.05] dark:border-white/[0.06] flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                <span>{briefing.statsSnapshot.dueTodayCount} due today</span>
                <span>·</span>
                <span>{briefing.statsSnapshot.overdueCount} overdue</span>
                <span>·</span>
                <span>{briefing.statsSnapshot.completedThisWeek} done this week</span>
              </div>
            </div>

            {/* Daily Insight + Recommendations */}
            <div className="lg:col-span-7 flex flex-col justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                  Daily Insight
                </div>
                <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {briefing.dailyInsight}
                </p>
              </div>

              {briefing.recommendations.length > 0 && (
                <div>
                  <div className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 mb-1.5">
                    Actionable Suggestions
                  </div>
                  <ul className="space-y-1.5">
                    {briefing.recommendations.slice(0, 3).map((rec, idx) => (
                      <li
                        key={idx}
                        className="text-xs text-slate-600 dark:text-slate-300 flex items-start gap-2"
                      >
                        <span className="font-mono font-semibold text-[#1459F5] dark:text-blue-400 shrink-0">
                          {idx + 1}.
                        </span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
