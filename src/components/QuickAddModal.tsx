import React, { useState } from 'react';
import { format } from 'date-fns';
import { Loader2, Sparkles, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { TaskPriority, TaskRecurrence } from '../types';

interface ParsedResponse {
  parsed: {
    title: string;
    description: string;
    dueDate: string | null;
    priority: TaskPriority;
    categoryName: string | null;
    recurrence: TaskRecurrence;
    tags: string[];
  };
}

export function QuickAddModal() {
  const {
    isQuickAddOpen,
    setQuickAddOpen,
    categories,
    projects,
    settings,
    createTask,
    pushToast,
  } = useWorkspace();

  const [naturalInput, setNaturalInput] = useState('');
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [priority, setPriority] = useState<TaskPriority>(settings?.defaultPriority ?? 'medium');
  const [categoryId, setCategoryId] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [tagsText, setTagsText] = useState('');

  if (!isQuickAddOpen) return null;

  const resetForm = () => {
    setNaturalInput('');
    setTitle('');
    setDescription('');
    setDueDate(format(new Date(), 'yyyy-MM-dd'));
    setPriority(settings?.defaultPriority ?? 'medium');
    setCategoryId('');
    setProjectId('');
    setRecurrence('none');
    setTagsText('');
    setParseError(null);
  };

  const handleClose = () => {
    resetForm();
    setQuickAddOpen(false);
  };

  const handleSmartParse = async () => {
    const text = naturalInput.trim();
    if (text.length < 2) return;
    setParsing(true);
    setParseError(null);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const res = await apiRequest<ParsedResponse>('/api/ai/parse-task', {
        method: 'POST',
        body: JSON.stringify({ text, today }),
      });

      setTitle(res.parsed.title);
      setDescription(res.parsed.description);
      if (res.parsed.dueDate) setDueDate(res.parsed.dueDate);
      setPriority(res.parsed.priority);
      setRecurrence(res.parsed.recurrence);
      setTagsText(res.parsed.tags.join(', '));

      if (res.parsed.categoryName) {
        const matchedCat = categories.find(
          (c) => c.name.toLowerCase() === res.parsed.categoryName!.toLowerCase(),
        );
        if (matchedCat) setCategoryId(String(matchedCat.id));
      }
      pushToast('Task fields extracted. Review and save.', 'success');
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Smart parsing failed.');
      if (!title.trim()) {
        setTitle(text);
      }
    } finally {
      setParsing(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = (title || naturalInput).trim();
    if (!finalTitle) return;

    setSaving(true);
    try {
      await createTask({
        title: finalTitle,
        description: description.trim(),
        dueDate: dueDate || null,
        priority,
        recurrence,
        categoryId: categoryId ? Number(categoryId) : null,
        projectId: projectId ? Number(projectId) : null,
        tags: tagsText
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      handleClose();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={handleClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.08] rounded-[24px] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">Quick Add Task</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Describe a task naturally or fill in details directly.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close Quick Add"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Natural Language Smart Entry */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Smart Natural Input
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={naturalInput}
                onChange={(e) => setNaturalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    handleSmartParse();
                  }
                }}
                placeholder='e.g. "Complete DBMS assignment tomorrow, high priority"'
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
              <button
                type="button"
                onClick={handleSmartParse}
                disabled={parsing || naturalInput.trim().length < 2}
                className="px-3.5 py-2 rounded-xl border border-[#1459F5]/20 dark:border-blue-500/30 bg-[#EDF3FF] dark:bg-blue-950/50 text-[#1459F5] dark:text-blue-300 text-xs font-semibold hover:bg-[#E1ECFF] dark:hover:bg-blue-900/50 transition-colors flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
              >
                {parsing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>Extract</span>
              </button>
            </div>
          </div>

          {parseError && (
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {parseError}
            </div>
          )}

          <div className="h-px bg-slate-100 dark:bg-slate-800" />

          {/* Structured Fields */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Task Title
            </label>
            <input
              type="text"
              required
              value={title || naturalInput}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What needs to be done?"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional details..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5] resize-none"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Recurrence
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="none">None</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="">No Project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="dbms, exam, assignment"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !(title || naturalInput).trim()}
              className="px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold transition-colors flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Add Task</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
