import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Edit3,
  Loader2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type {
  AiActionType,
  AiProposedAction,
  TaskPriority,
  TaskStatus,
} from '../types';

const ACTION_TYPE_LABELS: Record<AiActionType, string> = {
  create_task: 'Create Task',
  update_task: 'Update Task',
  delete_task: 'Delete Task',
  create_project: 'Create Project',
  create_study_topic: 'Add Study Topic',
};

const PRIORITY_COLORS: Record<TaskPriority, string> = {
  urgent: 'text-red-600 dark:text-red-400',
  high: 'text-amber-600 dark:text-amber-400',
  medium: 'text-[#1459F5] dark:text-blue-400',
  low: 'text-slate-500 dark:text-slate-400',
};

interface AiActionConfirmationCardProps {
  conversationId?: number | null;
  messageId?: number | null;
  actions: AiProposedAction[];
  actionStatus?: 'pending' | 'partially_applied' | 'applied' | 'cancelled';
  appliedActionIds?: string[];
  onResolved?: (
    status: 'applied' | 'partially_applied' | 'cancelled',
    appliedIds: string[],
  ) => void;
}

export function AiActionConfirmationCard({
  conversationId,
  messageId,
  actions,
  actionStatus = 'pending',
  appliedActionIds = [],
  onResolved,
}: AiActionConfirmationCardProps) {
  const { categories, refreshWorkspace, pushToast } = useWorkspace();

  const [draftActions, setDraftActions] = useState<AiProposedAction[]>(actions);
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    actions.filter((a) => !appliedActionIds.includes(a.id)).map((a) => a.id),
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [status, setStatus] = useState(actionStatus);
  const [appliedIds, setAppliedIds] = useState<string[]>(appliedActionIds);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setDraftActions(actions);
    setStatus(actionStatus);
    setAppliedIds(appliedActionIds);
    setSelectedIds(actions.filter((a) => !appliedActionIds.includes(a.id)).map((a) => a.id));
  }, [actions, actionStatus, appliedActionIds]);

  const hasDestructive = draftActions.some(
    (a) => (a.type === 'delete_task' || a.isDestructive) && selectedIds.includes(a.id),
  );

  const pendingActions = draftActions.filter((a) => !appliedIds.includes(a.id));
  const isResolved = status === 'applied' || status === 'cancelled' || pendingActions.length === 0;

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const updateDraft = (id: string, patch: Partial<AiProposedAction>) => {
    setDraftActions((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  };

  const executeActions = async (targetActions: AiProposedAction[]) => {
    if (targetActions.length === 0) return;
    setSubmitting(true);
    try {
      const response = await apiRequest<{
        appliedIds: string[];
        results: Array<{ id: string; type: string; ok: boolean; detail: string }>;
      }>('/api/ai/actions/execute', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: conversationId ?? null,
          messageId: messageId ?? null,
          actions: targetActions,
        }),
      });

      const newlyApplied =
        response.appliedIds ?? response.results.filter((r) => r.ok).map((r) => r.id);
      const nextApplied = Array.from(new Set([...appliedIds, ...newlyApplied]));
      const nextStatus: 'applied' | 'partially_applied' =
        nextApplied.length >= draftActions.length ? 'applied' : 'partially_applied';

      setAppliedIds(nextApplied);
      setStatus(nextStatus);
      setEditingId(null);
      setSelectedIds(draftActions.filter((a) => !nextApplied.includes(a.id)).map((a) => a.id));

      await refreshWorkspace();

      const failed = response.results.filter((r) => !r.ok);
      if (failed.length > 0 && newlyApplied.length === 0) {
        pushToast(failed[0].detail || 'Could not apply proposed changes.', 'error');
      } else if (failed.length > 0) {
        pushToast(
          `Applied ${newlyApplied.length} change${newlyApplied.length === 1 ? '' : 's'}; ${failed.length} skipped.`,
          'default',
        );
      } else {
        pushToast(
          `Applied ${newlyApplied.length} approved change${newlyApplied.length === 1 ? '' : 's'} to TaskFlow.`,
          'success',
        );
      }

      onResolved?.(nextStatus, nextApplied);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to execute approved actions.',
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async () => {
    setSubmitting(true);
    try {
      if (messageId) {
        await apiRequest('/api/ai/actions/cancel', {
          method: 'POST',
          body: JSON.stringify({
            conversationId: conversationId ?? null,
            messageId,
          }),
        });
      }
      setStatus('cancelled');
      setEditingId(null);
      pushToast('Proposed changes cancelled. Nothing was modified.', 'default');
      onResolved?.('cancelled', appliedIds);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not cancel proposals.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 overflow-hidden">
      {/* Header */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
          <span>Proposed Workspace Changes</span>
          <span className="font-mono tabular-nums text-slate-400">
            ({draftActions.length})
          </span>
        </div>
        <div className="text-xs font-medium">
          {status === 'applied' && (
            <span className="text-emerald-600 dark:text-emerald-400">All approved & applied</span>
          )}
          {status === 'partially_applied' && (
            <span className="text-[#1459F5] dark:text-blue-400">
              {appliedIds.length}/{draftActions.length} applied
            </span>
          )}
          {status === 'cancelled' && (
            <span className="text-slate-500 dark:text-slate-400">Cancelled</span>
          )}
          {status === 'pending' && (
            <span className="text-amber-600 dark:text-amber-400">Awaiting your confirmation</span>
          )}
        </div>
      </div>

      {/* Destructive warning */}
      {!isResolved && hasDestructive && (
        <div className="px-4 py-2.5 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 flex items-start gap-2 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            This batch includes a permanent deletion. Review carefully before approving.
          </span>
        </div>
      )}

      {/* Action Rows */}
      <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
        {draftActions.map((action) => {
          const isApplied = appliedIds.includes(action.id);
          const isChecked = selectedIds.includes(action.id);
          const isEditing = editingId === action.id;
          const isDelete = action.type === 'delete_task' || action.isDestructive;

          return (
            <div key={action.id} className="px-4 py-3 space-y-2">
              <div className="flex items-start gap-3">
                {!isResolved && !isApplied && (
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSelect(action.id)}
                    aria-label={`Select ${action.title || action.label}`}
                    className="mt-1 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-[#2563EB] focus:ring-[#1459F5]"
                  />
                )}
                {isApplied && (
                  <span className="mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0">
                    <Check className="w-4 h-4" />
                  </span>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span
                      className={`font-semibold ${
                        isDelete
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-[#1459F5] dark:text-blue-400'
                      }`}
                    >
                      {ACTION_TYPE_LABELS[action.type]}
                    </span>
                    {action.priority && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className={`capitalize font-medium ${PRIORITY_COLORS[action.priority]}`}>
                          {action.priority} priority
                        </span>
                      </>
                    )}
                    {action.categoryName && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {action.categoryName}
                        </span>
                      </>
                    )}
                    {action.dueDate && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          Due {action.dueDate}
                        </span>
                      </>
                    )}
                    {action.nextRevisionDate && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          Revise {action.nextRevisionDate}
                        </span>
                      </>
                    )}
                    {action.status && action.type === 'update_task' && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          Status: {action.status.replace('_', ' ')}
                        </span>
                      </>
                    )}
                    {action.projectName && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          Project: {action.projectName}
                        </span>
                      </>
                    )}
                    {action.subjectName && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {action.subjectName}
                          {action.chapter ? ` (${action.chapter})` : ''}
                        </span>
                      </>
                    )}
                    {action.estimatedMinutes && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          ~{action.estimatedMinutes}m
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-0.5 text-sm font-medium text-slate-900 dark:text-white">
                    {action.title || action.label}
                  </div>
                  {action.rationale && (
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {action.rationale}
                    </p>
                  )}
                </div>

                {!isResolved && !isApplied && !isDelete && (
                  <button
                    type="button"
                    onClick={() => setEditingId(isEditing ? null : action.id)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>{isEditing ? 'Done' : 'Edit'}</span>
                  </button>
                )}
              </div>

              {/* Inline Edit Controls */}
              {isEditing && !isResolved && !isApplied && (
                <div className="pl-7 pt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Title
                    </label>
                    <input
                      type="text"
                      value={action.title ?? ''}
                      onChange={(e) => updateDraft(action.id, { title: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {(action.type === 'create_task' || action.type === 'update_task') && (
                    <>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Priority
                        </label>
                        <select
                          value={action.priority ?? 'medium'}
                          onChange={(e) =>
                            updateDraft(action.id, { priority: e.target.value as TaskPriority })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Due Date
                        </label>
                        <input
                          type="date"
                          value={action.dueDate ?? ''}
                          onChange={(e) =>
                            updateDraft(action.id, { dueDate: e.target.value || null })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Category
                        </label>
                        <select
                          value={action.categoryName ?? ''}
                          onChange={(e) =>
                            updateDraft(action.id, { categoryName: e.target.value || null })
                          }
                          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                        >
                          <option value="">Uncategorized</option>
                          {categories.map((cat) => (
                            <option key={cat.id} value={cat.name}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {action.type === 'update_task' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-500 mb-1">
                            Status
                          </label>
                          <select
                            value={action.status ?? 'todo'}
                            onChange={(e) =>
                              updateDraft(action.id, { status: e.target.value as TaskStatus })
                            }
                            className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                          >
                            <option value="todo">To Do</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Action Bar */}
      {!isResolved && (
        <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Nothing changes in your workspace until you approve.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={handleCancel}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>

            {pendingActions.length > 1 && (
              <button
                type="button"
                disabled={submitting || selectedIds.length === 0}
                onClick={() =>
                  executeActions(pendingActions.filter((a) => selectedIds.includes(a.id)))
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[#1459F5]/30 dark:border-blue-600/40 text-xs font-medium text-[#1459F5] dark:text-blue-300 hover:bg-[#EDF3FF] dark:hover:bg-blue-950/50 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Check className="w-3.5 h-3.5" />
                )}
                <span>Approve Selected ({selectedIds.length})</span>
              </button>
            )}

            <button
              type="button"
              disabled={submitting}
              onClick={() => executeActions(pendingActions)}
              className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white disabled:opacity-50 transition-colors ${
                hasDestructive
                  ? 'bg-red-600 hover:bg-red-700'
                  : 'bg-[#1459F5] hover:bg-[#0E4AD8]'
              }`}
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {pendingActions.length === 1
                  ? hasDestructive
                    ? 'Confirm & Delete'
                    : 'Approve & Apply'
                  : 'Approve All'}
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
