import React from 'react';
import { format, parseISO } from 'date-fns';
import {
  Check,
  CheckSquare,
  Paperclip,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Task, TaskPriority } from '../types';

const PRIORITY_META: Record<TaskPriority, { label: string; className: string; dot: string }> = {
  urgent: { label: 'Urgent', className: 'text-[#EF4444] font-semibold', dot: 'bg-[#EF4444]' },
  high: { label: 'High', className: 'text-[#F59E0B] font-semibold', dot: 'bg-[#F59E0B]' },
  medium: { label: 'Medium', className: 'text-[#1459F5] dark:text-blue-400 font-medium', dot: 'bg-[#1459F5]' },
  low: { label: 'Low', className: 'text-slate-500 dark:text-slate-400', dot: 'bg-slate-400' },
};

const STATUS_LABELS: Record<Task['status'], string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  completed: 'Completed',
};

interface TaskItemProps {
  task: Task;
  compact?: boolean;
}

export function TaskItem({ task, compact = false }: TaskItemProps) {
  const { categories, projects, updateTask, deleteTask, openEditTask } = useWorkspace();

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const isCompleted = task.status === 'completed';
  const isOverdue = !isCompleted && Boolean(task.dueDate && task.dueDate < todayStr);

  const category = task.categoryId ? categories.find((c) => c.id === task.categoryId) : null;
  const project = task.projectId ? projects.find((p) => p.id === task.projectId) : null;
  const completedSubtasks = task.subtasks.filter((s) => s.isCompleted).length;

  const handleToggleComplete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await updateTask(task.id, { status: isCompleted ? 'todo' : 'completed' });
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteTask(task.id);
  };

  return (
    <div
      onClick={() => openEditTask(task)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEditTask(task);
        }
      }}
      className={`group flex items-start gap-3.5 ${
        compact ? 'px-4 py-3' : 'px-5 py-4'
      } bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.07] rounded-[18px] shadow-[0_1px_6px_rgba(15,23,42,0.03)] hover:border-[#1459F5]/30 dark:hover:border-blue-500/40 transition-all cursor-pointer`}
    >
      {/* Signature ChronoTask Royal Blue Checkbox */}
      <button
        type="button"
        onClick={handleToggleComplete}
        aria-label={isCompleted ? 'Mark task incomplete' : 'Mark task complete'}
        className={`mt-0.5 w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center transition-colors shrink-0 ${
          isCompleted
            ? 'bg-[#2563EB] border-[#2563EB] text-white'
            : 'border-slate-300 dark:border-slate-600 hover:border-[#2563EB]'
        }`}
      >
        {isCompleted && <Check className="w-3 h-3 stroke-[3]" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <h3
            className={`text-[14px] font-semibold leading-snug truncate ${
              isCompleted
                ? 'line-through text-slate-400 dark:text-slate-500'
                : 'text-slate-900 dark:text-slate-100 group-hover:text-[#1459F5] dark:group-hover:text-blue-400 transition-colors'
            }`}
          >
            {task.title}
          </h3>
          {task.dueDate && (
            <span
              className={`text-xs font-mono tabular-nums whitespace-nowrap shrink-0 px-2 py-0.5 rounded-lg ${
                isOverdue
                  ? 'bg-red-50 dark:bg-red-950/50 text-[#EF4444] font-semibold'
                  : task.dueDate === todayStr && !isCompleted
                    ? 'bg-[#EDF3FF] dark:bg-blue-950/50 text-[#1459F5] dark:text-blue-300 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {isOverdue ? 'Overdue · ' : ''}
              {format(parseISO(task.dueDate), 'MMM d')}
            </span>
          )}
        </div>

        {!compact && task.description && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
            {task.description}
          </p>
        )}

        {/* Clean unboxed metadata row */}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span className={`inline-flex items-center gap-1.5 ${PRIORITY_META[task.priority].className}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_META[task.priority].dot}`} />
            {PRIORITY_META[task.priority].label}
          </span>
          <span aria-hidden="true">·</span>
          <span>{STATUS_LABELS[task.status]}</span>

          {category && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: category.color }}
                  aria-hidden="true"
                />
                <span>{category.name}</span>
              </span>
            </>
          )}

          {project && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-slate-700 dark:text-slate-300 font-medium">{project.name}</span>
            </>
          )}

          {task.subtasks.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <CheckSquare className="w-3 h-3" />
                {completedSubtasks}/{task.subtasks.length}
              </span>
            </>
          )}

          {task.recurrence !== 'none' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 capitalize">
                <Repeat className="w-3 h-3" />
                {task.recurrence}
              </span>
            </>
          )}

          {task.attachments.length > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                <Paperclip className="w-3 h-3" />
                {task.attachments.length}
              </span>
            </>
          )}

          {!compact &&
            task.tags.map((tag) => (
              <React.Fragment key={tag.id}>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400 dark:text-slate-500">#{tag.name}</span>
              </React.Fragment>
            ))}
        </div>
      </div>

      {/* Hover quick actions */}
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
        {isCompleted && (
          <button
            type="button"
            onClick={handleToggleComplete}
            title="Restore task"
            aria-label="Restore task"
            className="p-1.5 rounded-lg text-slate-400 hover:text-[#1459F5] dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={handleDelete}
          title="Delete task"
          aria-label="Delete task"
          className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
