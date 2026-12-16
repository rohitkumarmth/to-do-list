import React, { useEffect, useState } from 'react';
import {
  Check,
  ExternalLink,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { TaskAttachment, TaskPriority, TaskRecurrence, TaskStatus } from '../types';

export function TaskDrawer() {
  const {
    isTaskDrawerOpen,
    editingTask,
    taskDraftDefaults,
    closeTaskDrawer,
    categories,
    projects,
    settings,
    createTask,
    updateTask,
    deleteTask,
    addSubtask,
    toggleSubtask,
    deleteSubtask,
  } = useWorkspace();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [reminderAt, setReminderAt] = useState('');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('none');
  const [categoryId, setCategoryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [draftSubtasks, setDraftSubtasks] = useState<string[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newAttachmentName, setNewAttachmentName] = useState('');
  const [newAttachmentUrl, setNewAttachmentUrl] = useState('');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isTaskDrawerOpen) return;
    setErrorMsg(null);
    setNewSubtaskTitle('');
    setNewAttachmentName('');
    setNewAttachmentUrl('');

    if (editingTask) {
      setTitle(editingTask.title);
      setDescription(editingTask.description);
      setNotes(editingTask.notes);
      setStatus(editingTask.status);
      setPriority(editingTask.priority);
      setStartDate(editingTask.startDate ?? '');
      setDueDate(editingTask.dueDate ?? '');
      setReminderAt(editingTask.reminderAt ?? '');
      setRecurrence(editingTask.recurrence);
      setCategoryId(editingTask.categoryId ? String(editingTask.categoryId) : '');
      setProjectId(editingTask.projectId ? String(editingTask.projectId) : '');
      setTagsText(editingTask.tags.map((t) => t.name).join(', '));
      setAttachments(editingTask.attachments ?? []);
      setDraftSubtasks([]);
    } else {
      setTitle(taskDraftDefaults?.title ?? '');
      setDescription(taskDraftDefaults?.description ?? '');
      setNotes(taskDraftDefaults?.notes ?? '');
      setStatus(taskDraftDefaults?.status ?? 'todo');
      setPriority(taskDraftDefaults?.priority ?? settings?.defaultPriority ?? 'medium');
      setStartDate(taskDraftDefaults?.startDate ?? '');
      setDueDate(taskDraftDefaults?.dueDate ?? '');
      setReminderAt(taskDraftDefaults?.reminderAt ?? '');
      setRecurrence(taskDraftDefaults?.recurrence ?? 'none');
      setCategoryId(taskDraftDefaults?.categoryId ? String(taskDraftDefaults.categoryId) : '');
      setProjectId(taskDraftDefaults?.projectId ? String(taskDraftDefaults.projectId) : '');
      setTagsText(taskDraftDefaults?.tags?.join(', ') ?? '');
      setAttachments([]);
      setDraftSubtasks([]);
    }
  }, [isTaskDrawerOpen, editingTask, taskDraftDefaults, settings]);

  if (!isTaskDrawerOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Task title is required.');
      return;
    }

    setSaving(true);
    setErrorMsg(null);

    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      if (editingTask) {
        await updateTask(editingTask.id, {
          title: title.trim(),
          description: description.trim(),
          notes,
          attachments,
          status,
          priority,
          startDate: startDate || null,
          dueDate: dueDate || null,
          reminderAt: reminderAt || null,
          recurrence,
          categoryId: categoryId ? Number(categoryId) : null,
          projectId: projectId ? Number(projectId) : null,
          tags: parsedTags,
        });
      } else {
        await createTask({
          title: title.trim(),
          description: description.trim(),
          notes,
          attachments,
          status,
          priority,
          startDate: startDate || null,
          dueDate: dueDate || null,
          reminderAt: reminderAt || null,
          recurrence,
          categoryId: categoryId ? Number(categoryId) : null,
          projectId: projectId ? Number(projectId) : null,
          subtasks: draftSubtasks,
          tags: parsedTags,
        });
      }
      closeTaskDrawer();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save task.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddSubtask = async () => {
    const text = newSubtaskTitle.trim();
    if (!text) return;
    if (editingTask) {
      try {
        await addSubtask(editingTask.id, text);
        setNewSubtaskTitle('');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not add subtask.');
      }
    } else {
      setDraftSubtasks((prev) => [...prev, text]);
      setNewSubtaskTitle('');
    }
  };

  const handleAddAttachment = () => {
    const name = newAttachmentName.trim();
    const url = newAttachmentUrl.trim();
    if (!name || !url) return;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setErrorMsg('Attachment URL must start with http:// or https://');
        return;
      }
    } catch {
      setErrorMsg('Please enter a valid URL starting with https://');
      return;
    }
    setErrorMsg(null);
    setAttachments((prev) => [
      ...prev,
      { id: `${Date.now()}`, name, url, type: 'link' },
    ]);
    setNewAttachmentName('');
    setNewAttachmentUrl('');
  };

  const handleDeleteTask = async () => {
    if (!editingTask) return;
    setSaving(true);
    try {
      await deleteTask(editingTask.id);
      closeTaskDrawer();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not delete task.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/40 backdrop-blur-[1px]"
        onClick={closeTaskDrawer}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-xl h-full bg-white dark:bg-[#16181D] border-l border-black/[0.06] dark:border-white/[0.08] flex flex-col shadow-2xl">
        <div className="h-16 px-6 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between shrink-0">
          <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
            {editingTask ? 'Edit Task' : 'New Task'}
          </h2>
          <div className="flex items-center gap-2">
            {editingTask && editingTask.status === 'completed' && (
              <button
                type="button"
                onClick={async () => {
                  await updateTask(editingTask.id, { status: 'todo' });
                  setStatus('todo');
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#1459F5] dark:text-blue-400 hover:bg-[#EDF3FF] dark:hover:bg-blue-950/50 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore</span>
              </button>
            )}
            {editingTask && (
              <button
                type="button"
                onClick={handleDeleteTask}
                disabled={saving}
                aria-label="Delete task"
                className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={closeTaskDrawer}
              aria-label="Close panel"
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Review Operating Systems Scheduling Notes"
              className="w-full px-3.5 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of deliverables or context"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5] resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Due Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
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
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Project
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="">No Project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Recurrence
              </label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              >
                <option value="none">Does not repeat</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Reminder
              </label>
              <input
                type="datetime-local"
                value={reminderAt}
                onChange={(e) => setReminderAt(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Tags (comma separated)
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="algorithms, sprint-1, review"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
            />
          </div>

          {/* Subtasks / Checklist */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Subtasks & Checklist
            </label>
            <div className="space-y-2 mb-2.5">
              {editingTask
                ? editingTask.subtasks.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSubtask(editingTask.id, st.id, !st.isCompleted)}
                        className="flex items-center gap-2.5 flex-1 text-left min-w-0"
                      >
                        <span
                          className={`w-4 h-4 rounded-[5px] border flex items-center justify-center shrink-0 transition-colors ${
                            st.isCompleted
                              ? 'bg-[#2563EB] border-[#2563EB] text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {st.isCompleted && <Check className="w-3 h-3" />}
                        </span>
                        <span
                          className={`text-sm truncate ${
                            st.isCompleted
                              ? 'line-through text-slate-400'
                              : 'text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {st.title}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSubtask(editingTask.id, st.id)}
                        aria-label="Remove subtask"
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                : draftSubtasks.map((st, idx) => (
                    <div
                      key={`${st}-${idx}`}
                      className="flex items-center justify-between gap-2 py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60"
                    >
                      <span className="text-sm text-slate-800 dark:text-slate-200 truncate">
                        {st}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSubtasks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Remove subtask"
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                placeholder="Add a checklist item..."
                className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
              />
              <button
                type="button"
                onClick={handleAddSubtask}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {/* Notes */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Meeting notes, study formulas, or reference details..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]"
            />
          </div>

          {/* Reference Links / Attachments */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Attachments & Resource Links
            </label>
            {attachments.length > 0 && (
              <div className="space-y-1.5 mb-2.5">
                {attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 text-xs"
                  >
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-[#1459F5] dark:text-blue-400 hover:underline min-w-0 truncate"
                    >
                      <Link2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{att.name}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                      }
                      aria-label="Remove attachment"
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
              <input
                type="text"
                value={newAttachmentName}
                onChange={(e) => setNewAttachmentName(e.target.value)}
                placeholder="Label (e.g. PDF Slides)"
                className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <input
                type="url"
                value={newAttachmentUrl}
                onChange={(e) => setNewAttachmentUrl(e.target.value)}
                placeholder="https://..."
                className="sm:col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddAttachment}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Attach
              </button>
            </div>
          </div>

          <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeTaskDrawer}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-sm font-medium flex items-center gap-2 disabled:opacity-60 transition-colors shadow-xs"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{editingTask ? 'Save Changes' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      </aside>
    </div>
  );
}
