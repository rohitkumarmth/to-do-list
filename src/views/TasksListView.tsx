import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { Plus, Search, X } from 'lucide-react';
import { TaskItem } from '../components/TaskItem';
import { useWorkspace } from '../context/WorkspaceContext';
import type { TaskPriority, TaskStatus } from '../types';

type ListMode = 'my-day' | 'upcoming' | 'all-tasks' | 'completed' | 'overdue';

const PRIORITY_RANK: Record<TaskPriority, number> = {
  urgent: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const STATUS_RANK: Record<TaskStatus, number> = {
  in_progress: 3,
  todo: 2,
  completed: 1,
};

export function TasksListView({ mode }: { mode: ListMode }) {
  const {
    tasks,
    categories,
    projects,
    selectedCategoryId,
    setSelectedCategoryId,
    openCreateTask,
  } = useWorkspace();

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [dueDateFilter, setDueDateFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<'dueDate' | 'priority' | 'status' | 'newest'>('dueDate');

  const filteredTasks = useMemo(() => {
    let list = [...tasks];

    if (mode === 'my-day') {
      list = list.filter((t) => t.dueDate === todayStr);
    } else if (mode === 'upcoming') {
      list = list.filter((t) => t.status !== 'completed' && Boolean(t.dueDate && t.dueDate > todayStr));
    } else if (mode === 'completed') {
      list = list.filter((t) => t.status === 'completed');
    } else if (mode === 'overdue') {
      list = list.filter((t) => t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayStr));
    }

    if (selectedCategoryId) {
      list = list.filter((t) => t.categoryId === selectedCategoryId);
    }

    if (priorityFilter !== 'all') {
      list = list.filter((t) => t.priority === priorityFilter);
    }

    if (statusFilter !== 'all' && mode !== 'completed') {
      list = list.filter((t) => t.status === statusFilter);
    }

    if (projectFilter !== 'all') {
      const pid = Number(projectFilter);
      list = list.filter((t) => t.projectId === pid);
    }

    if (dueDateFilter) {
      list = list.filter((t) => t.dueDate === dueDateFilter);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.name.toLowerCase().includes(q)),
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'priority') {
        return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
      }
      if (sortBy === 'status') {
        return STATUS_RANK[b.status] - STATUS_RANK[a.status];
      }
      if (sortBy === 'newest') {
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      }
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    });

    return list;
  }, [
    tasks,
    mode,
    todayStr,
    selectedCategoryId,
    priorityFilter,
    statusFilter,
    projectFilter,
    dueDateFilter,
    search,
    sortBy,
  ]);

  const activeCategory = selectedCategoryId
    ? categories.find((c) => c.id === selectedCategoryId)
    : null;

  const headingMap: Record<ListMode, { title: string; subtitle: string }> = {
    'my-day': {
      title: 'My Day',
      subtitle: `Focused schedule for ${format(new Date(), 'EEEE, MMMM d')}`,
    },
    upcoming: {
      title: 'Upcoming Tasks',
      subtitle: 'Future deliverables ordered by due date',
    },
    'all-tasks': {
      title: activeCategory ? activeCategory.name : 'All Tasks',
      subtitle: 'Complete searchable backlog across every project and category',
    },
    completed: {
      title: 'Completed Tasks',
      subtitle: 'Finished tasks you can review or restore anytime',
    },
    overdue: {
      title: 'Overdue Tasks',
      subtitle: 'Unfinished tasks whose deadlines have passed',
    },
  };

  const hasFilters =
    Boolean(search.trim()) ||
    priorityFilter !== 'all' ||
    statusFilter !== 'all' ||
    projectFilter !== 'all' ||
    Boolean(dueDateFilter) ||
    Boolean(selectedCategoryId);

  const clearFilters = () => {
    setSearch('');
    setPriorityFilter('all');
    setStatusFilter('all');
    setProjectFilter('all');
    setDueDateFilter('');
    setSelectedCategoryId(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white break-words">
            {headingMap[mode].title}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400 dark:text-slate-500">
            {headingMap[mode].subtitle} ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300">
              {filteredTasks.length}
            </span>{' '}
            shown
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            openCreateTask({
              dueDate: mode === 'my-day' ? todayStr : undefined,
              categoryId: selectedCategoryId ?? undefined,
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold shadow-[0_4px_14px_rgba(20,89,245,0.22)] transition-colors whitespace-nowrap self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Task</span>
        </button>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="tf-card p-3 sm:p-3.5 flex flex-wrap items-center gap-2 sm:gap-2.5">
        <div className="relative w-full sm:w-auto sm:flex-1 sm:min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, notes, or #tag..."
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1459F5]/40"
          />
        </div>

        <select
          aria-label="Filter by priority"
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Priorities</option>
          <option value="urgent">Urgent</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>

        {mode !== 'completed' && (
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Statuses</option>
            <option value="todo">To Do</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>
        )}

        <select
          aria-label="Filter by category"
          value={selectedCategoryId ? String(selectedCategoryId) : 'all'}
          onChange={(e) =>
            setSelectedCategoryId(e.target.value === 'all' ? null : Number(e.target.value))
          }
          className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
        >
          <option value="all">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <input
          type="date"
          aria-label="Filter by due date"
          value={dueDateFilter}
          onChange={(e) => setDueDateFilter(e.target.value)}
          className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
        />

        <select
          aria-label="Sort tasks"
          value={sortBy}
          onChange={(e) =>
            setSortBy(e.target.value as 'dueDate' | 'priority' | 'status' | 'newest')
          }
          className="px-3 py-2 text-xs font-medium rounded-xl border border-slate-200/80 dark:border-white/10 bg-[#F7F8FA] dark:bg-white/[0.04] text-slate-700 dark:text-slate-200"
        >
          <option value="dueDate">Sort: Due Date</option>
          <option value="priority">Sort: Priority</option>
          <option value="status">Sort: Status</option>
          <option value="newest">Sort: Newest</option>
        </select>

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="tf-card p-12 text-center">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {hasFilters ? 'No tasks match your active filters' : 'No tasks in this view yet'}
          </p>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {hasFilters
              ? 'Try clearing or adjusting one of the filters above.'
              : 'Create a new task to start organizing your schedule.'}
          </p>
          <div className="mt-5 flex items-center justify-center gap-2">
            {hasFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                openCreateTask({
                  dueDate: mode === 'my-day' ? todayStr : undefined,
                  categoryId: selectedCategoryId ?? undefined,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Task</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredTasks.map((task) => (
            <TaskItem key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
