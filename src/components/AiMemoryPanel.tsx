import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, RotateCcw, Save } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { AiUserPreferences } from '../types';

interface UsageLogItem {
  id: number;
  feature: string;
  actionType: string;
  status: string;
  itemCount: number;
  latencyMs: number | null;
  createdAt: string;
}

interface AiMemoryPanelProps {
  onPreferencesChange?: (prefs: AiUserPreferences) => void;
}

export function AiMemoryPanel({ onPreferencesChange }: AiMemoryPanelProps) {
  const { categories, pushToast } = useWorkspace();
  const [prefs, setPrefs] = useState<AiUserPreferences | null>(null);
  const [logs, setLogs] = useState<UsageLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [prefRes, logsRes] = await Promise.all([
        apiRequest<{ preferences: AiUserPreferences }>('/api/ai/preferences'),
        apiRequest<{ logs: UsageLogItem[] }>('/api/ai/usage-logs'),
      ]);
      setPrefs(prefRes.preferences);
      setLogs(logsRes.logs ?? []);
      onPreferencesChange?.(prefRes.preferences);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to load AI memory preferences.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [onPreferencesChange, pushToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prefs) return;
    setSaving(true);
    try {
      const res = await apiRequest<{ preferences: AiUserPreferences }>('/api/ai/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          preferredWorkingHours: prefs.preferredWorkingHours,
          preferredStudyDurationMinutes: Number(prefs.preferredStudyDurationMinutes) || 50,
          dailyProductivityGoal: prefs.dailyProductivityGoal,
          taskOrganizationStyle: prefs.taskOrganizationStyle,
          favoriteCategories: prefs.favoriteCategories,
          customInstructions: prefs.customInstructions,
        }),
      });
      setPrefs(res.preferences);
      onPreferencesChange?.(res.preferences);
      pushToast('AI memory preferences saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setResetting(true);
    try {
      const res = await apiRequest<{ preferences: AiUserPreferences }>('/api/ai/preferences', {
        method: 'DELETE',
      });
      setPrefs(res.preferences);
      onPreferencesChange?.(res.preferences);
      pushToast('AI memory reset to defaults.', 'default');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to reset preferences.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const toggleCategory = (catName: string) => {
    if (!prefs) return;
    const exists = prefs.favoriteCategories.includes(catName);
    const next = exists
      ? prefs.favoriteCategories.filter((c) => c !== catName)
      : [...prefs.favoriteCategories, catName];
    setPrefs({ ...prefs, favoriteCategories: next });
  };

  if (loading || !prefs) {
    return (
      <div className="p-8 tf-card flex items-center justify-center gap-2 text-xs text-slate-500">
        <Loader2 className="w-4 h-4 animate-spin text-[#1459F5]" />
        <span>Loading AI memory preferences...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSave}
        className="p-6 tf-card space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              AI Memory & Personalization
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Control what the assistant remembers about your working rhythm, goals, and study
              preferences.
            </p>
          </div>
          <button
            type="button"
            disabled={resetting}
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400 self-start sm:self-auto"
          >
            {resetting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            <span>Reset Memory</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Preferred Working Hours
            </label>
            <input
              type="text"
              required
              value={prefs.preferredWorkingHours}
              onChange={(e) => setPrefs({ ...prefs, preferredWorkingHours: e.target.value })}
              placeholder="09:00 AM - 06:00 PM"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Preferred Study Block Duration (minutes)
            </label>
            <input
              type="number"
              min={15}
              max={240}
              step={5}
              required
              value={prefs.preferredStudyDurationMinutes}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  preferredStudyDurationMinutes: Number(e.target.value) || 50,
                })
              }
              className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Daily Productivity Goal
            </label>
            <input
              type="text"
              required
              value={prefs.dailyProductivityGoal}
              onChange={(e) => setPrefs({ ...prefs, dailyProductivityGoal: e.target.value })}
              placeholder="Complete top 3 high-priority tasks and 2h deep study"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Task Organization Style
            </label>
            <select
              value={prefs.taskOrganizationStyle}
              onChange={(e) =>
                setPrefs({
                  ...prefs,
                  taskOrganizationStyle: e.target.value as AiUserPreferences['taskOrganizationStyle'],
                })
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="priority_first">Priority First (Urgent & High first)</option>
              <option value="deadline_first">Deadline First (Nearest due dates first)</option>
              <option value="time_blocking">Time Blocking (Fixed deep-work blocks)</option>
              <option value="project_grouped">Project Grouped (Batch by project)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
            Favorite Focus Categories
          </label>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => {
              const active = prefs.favoriteCategories.includes(cat.name);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategory(cat.name)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    active
                      ? 'bg-[#EDF3FF] dark:bg-blue-950/60 border-[#1459F5]/40 dark:border-blue-600/50 text-[#1459F5] dark:text-blue-300'
                      : 'bg-white dark:bg-[#0D0F12] border-black/[0.08] dark:border-white/[0.08] text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  {cat.name}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Custom Assistant Instructions
          </label>
          <textarea
            rows={3}
            value={prefs.customInstructions}
            onChange={(e) => setPrefs({ ...prefs, customInstructions: e.target.value })}
            placeholder="e.g. Keep study sessions under 60 minutes, reserve mornings for GATE CS theory, and remind me to take short breaks."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold disabled:opacity-50 transition-colors shadow-xs"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Save Memory Preferences</span>
          </button>
        </div>
      </form>

      {/* Privacy-Safe Usage Activity */}
      <div className="p-6 tf-card space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
            Recent AI Activity
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Metadata-only audit trail of assistant runs and confirmed actions.
          </p>
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            No AI interactions logged yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {logs.slice(0, 10).map((log) => (
              <div key={log.id} className="py-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="font-medium text-slate-800 dark:text-slate-200 capitalize">
                    {log.feature.replace('_', ' ')}
                  </span>
                  <span className="text-slate-400 mx-1.5">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {log.actionType.replace(/_/g, ' ')}
                  </span>
                  {log.itemCount > 0 && (
                    <>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {log.itemCount} item{log.itemCount === 1 ? '' : 's'}
                      </span>
                    </>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums text-[11px] text-slate-500">
                  <span
                    className={
                      log.status === 'error'
                        ? 'text-red-600 dark:text-red-400'
                        : log.status === 'rejected'
                          ? 'text-slate-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                    }
                  >
                    {log.status}
                  </span>
                  {log.latencyMs !== null && <span>{log.latencyMs}ms</span>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
