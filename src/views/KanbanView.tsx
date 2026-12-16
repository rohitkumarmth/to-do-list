import React, { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, ArrowRight, CheckSquare, Plus } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Task, TaskStatus } from '../types';

const COLUMNS: Array<{
  id: TaskStatus;
  title: string;
  subtitle: string;
  dot: string;
}> = [
  { id: 'todo', title: 'To Do', subtitle: 'Planned and ready', dot: 'bg-slate-400' },
  { id: 'in_progress', title: 'In Progress', subtitle: 'Actively moving', dot: 'bg-[#1459F5]' },
  { id: 'completed', title: 'Completed', subtitle: 'Done and verified', dot: 'bg-emerald-500' },
];

export function KanbanView() {
  const { tasks, projects, categories, updateTask, openCreateTask, openEditTask } = useWorkspace();
  const [draggedTaskId, setDraggedTaskId] = useState<number | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<TaskStatus | null>(null);
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (projectFilter !== 'all' && t.projectId !== Number(projectFilter)) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      return true;
    });
  }, [tasks, projectFilter, priorityFilter]);

  const handleDrop = async (targetStatus: TaskStatus) => {
    setDragOverColumn(null);
    if (draggedTaskId === null) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    if (!task || task.status === targetStatus) return;
    await updateTask(task.id, { status: targetStatus });
  };

  const moveStep = async (task: Task, direction: -1 | 1) => {
    const order: TaskStatus[] = ['todo', 'in_progress', 'completed'];
    const idx = order.indexOf(task.status);
    const nextIdx = idx + direction;
    if (nextIdx < 0 || nextIdx >= order.length) return;
    await updateTask(task.id, { status: order[nextIdx] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Kanban Board
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400 dark:text-slate-500">
            Drag and drop tasks across workflow stages or use card arrows on mobile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <select
            aria-label="Filter board by project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className="max-w-full px-3 py-2 text-xs font-medium rounded-xl border border-black/[0.07] dark:border-white/10 bg-white dark:bg-[#16181D] text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Projects</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter board by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="max-w-full px-3 py-2 text-xs font-medium rounded-xl border border-black/[0.07] dark:border-white/10 bg-white dark:bg-[#16181D] text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Priorities</option>
            <option value="urgent">Urgent</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          <button
            type="button"
            onClick={() => openCreateTask({ status: 'todo' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold shadow-[0_4px_12px_rgba(20,89,245,0.22)] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {COLUMNS.map((col) => {
          const colTasks = filteredTasks.filter((t) => t.status === col.id);
          const isOver = dragOverColumn === col.id;

          return (
            <div
              key={col.id}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverColumn(col.id);
              }}
              onDragLeave={() => {
                if (dragOverColumn === col.id) setDragOverColumn(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDrop(col.id);
              }}
              className={`rounded-[24px] border p-4 min-h-[460px] flex flex-col transition-all ${
                isOver
                  ? 'border-[#1459F5] bg-[#EDF3FF]/70 dark:bg-blue-950/30'
                  : 'border-black/[0.05] dark:border-white/[0.06] bg-[#ECEEF2]/70 dark:bg-[#13151A]'
              }`}
            >
              <div className="flex items-center justify-between px-1 mb-3.5">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2.5 h-2.5 rounded-full ${col.dot}`} />
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>{col.title}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {colTasks.length}
                      </span>
                    </h2>
                    <p className="text-[11px] text-slate-400 dark:text-slate-500">{col.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openCreateTask({ status: col.id })}
                  aria-label={`Add task to ${col.title}`}
                  className="w-7 h-7 rounded-full bg-white dark:bg-[#1E2028] border border-black/[0.06] dark:border-white/10 text-slate-500 hover:text-[#1459F5] dark:hover:text-blue-400 flex items-center justify-center shadow-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="space-y-3 flex-1">
                {colTasks.length === 0 ? (
                  <div className="py-12 px-4 text-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-300 dark:border-white/10 rounded-2xl">
                    Drop a task here or click + to add one.
                  </div>
                ) : (
                  colTasks.map((task) => {
                    const cat = task.categoryId
                      ? categories.find((c) => c.id === task.categoryId)
                      : null;
                    const doneSubs = task.subtasks.filter((s) => s.isCompleted).length;

                    return (
                      <div
                        key={task.id}
                        draggable
                        onDragStart={() => setDraggedTaskId(task.id)}
                        onDragEnd={() => {
                          setDraggedTaskId(null);
                          setDragOverColumn(null);
                        }}
                        onClick={() => openEditTask(task)}
                        className={`p-4 bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.07] rounded-[18px] shadow-[0_2px_8px_rgba(15,23,42,0.03)] cursor-grab active:cursor-grabbing hover:border-[#1459F5]/35 transition-all ${
                          draggedTaskId === task.id ? 'opacity-50 scale-[0.98]' : ''
                        }`}
                      >
                        <h3
                          className={`text-[13.5px] font-semibold leading-snug ${
                            task.status === 'completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </h3>

                        {task.description && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {task.description}
                          </p>
                        )}

                        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <span
                            className={`capitalize font-semibold ${
                              task.priority === 'urgent'
                                ? 'text-[#EF4444]'
                                : task.priority === 'high'
                                  ? 'text-[#F59E0B]'
                                  : task.priority === 'medium'
                                    ? 'text-[#1459F5] dark:text-blue-400'
                                    : ''
                            }`}
                          >
                            {task.priority}
                          </span>
                          {task.dueDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {format(parseISO(task.dueDate), 'MMM d')}
                              </span>
                            </>
                          )}
                          {cat && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[120px]">{cat.name}</span>
                            </>
                          )}
                          {task.subtasks.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                <CheckSquare className="w-3 h-3" />
                                {doneSubs}/{task.subtasks.length}
                              </span>
                            </>
                          )}
                        </div>

                        {/* Quick keyboard/mobile move controls */}
                        <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-white/[0.06] flex items-center justify-between">
                          <button
                            type="button"
                            disabled={col.id === 'todo'}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveStep(task, -1);
                            }}
                            aria-label="Move left"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 disabled:opacity-25 transition-colors"
                          >
                            <ArrowLeft className="w-3 h-3" />
                            <span>Prev</span>
                          </button>
                          <button
                            type="button"
                            disabled={col.id === 'completed'}
                            onClick={(e) => {
                              e.stopPropagation();
                              moveStep(task, 1);
                            }}
                            aria-label="Move right"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-[#1459F5] dark:hover:text-blue-400 disabled:opacity-25 transition-colors"
                          >
                            <span>Next</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
