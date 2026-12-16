import React, { useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { ArrowLeft, Edit2, FolderKanban, Loader2, Plus, Trash2, X } from 'lucide-react';
import { TaskItem } from '../components/TaskItem';
import { useWorkspace } from '../context/WorkspaceContext';
import type { Project, ProjectStatus } from '../types';

const COLOR_PRESETS = [
  '#4F46E5',
  '#7C3AED',
  '#0284C7',
  '#0D9488',
  '#16A34A',
  '#D97706',
  '#EA580C',
  '#DC2626',
];

const STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'Active',
  on_hold: 'On Hold',
  completed: 'Completed',
  archived: 'Archived',
};

export function ProjectsView() {
  const {
    projects,
    tasks,
    selectedProjectId,
    setSelectedProjectId,
    createProject,
    updateProject,
    deleteProject,
    openCreateTask,
  } = useWorkspace();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [color, setColor] = useState('#4F46E5');
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null),
    [projects, selectedProjectId],
  );

  const openNewModal = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setStartDate(format(new Date(), 'yyyy-MM-dd'));
    setDeadline('');
    setColor('#4F46E5');
    setStatus('active');
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (project: Project) => {
    setEditing(project);
    setName(project.name);
    setDescription(project.description);
    setStartDate(project.startDate ?? '');
    setDeadline(project.deadline ?? '');
    setColor(project.color);
    setStatus(project.status);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Project name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        startDate: startDate || null,
        deadline: deadline || null,
        color,
        status,
      };
      if (editing) {
        await updateProject(editing.id, payload);
      } else {
        await createProject(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save project.');
    } finally {
      setSaving(false);
    }
  };

  const getProjectStats = (projectId: number) => {
    const associated = tasks.filter((t) => t.projectId === projectId);
    const completed = associated.filter((t) => t.status === 'completed').length;
    const pct = associated.length > 0 ? Math.round((completed / associated.length) * 100) : 0;
    return { associated, completed, total: associated.length, pct };
  };

  // Dedicated Project Detail View
  if (selectedProject) {
    const stats = getProjectStats(selectedProject.id);
    return (
      <div className="space-y-6">
        <div className="pb-5 border-b border-slate-200 dark:border-slate-800 space-y-4">
          <button
            type="button"
            onClick={() => setSelectedProjectId(null)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Projects</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-3 h-3 rounded-xs shrink-0"
                  style={{ backgroundColor: selectedProject.color }}
                  aria-hidden="true"
                />
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white break-words min-w-0">
                  {selectedProject.name}
                </h1>
              </div>
              {selectedProject.description && (
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl break-words">
                  {selectedProject.description}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>{STATUS_LABELS[selectedProject.status]}</span>
                {selectedProject.startDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Start {format(parseISO(selectedProject.startDate), 'MMM d, yyyy')}
                    </span>
                  </>
                )}
                {selectedProject.deadline && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Deadline {format(parseISO(selectedProject.deadline), 'MMM d, yyyy')}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
              <button
                type="button"
                onClick={() => openEditModal(selectedProject)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  await deleteProject(selectedProject.id);
                  setSelectedProjectId(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => openCreateTask({ projectId: selectedProject.id })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Task</span>
              </button>
            </div>
          </div>

          <div className="p-4 tf-card">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-600 dark:text-slate-400">
                Project Progress ({stats.completed} of {stats.total} tasks completed)
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {stats.pct}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${stats.pct}%`, backgroundColor: selectedProject.color }}
              />
            </div>
          </div>
        </div>

        {stats.associated.length === 0 ? (
          <div className="p-10 tf-card text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No tasks linked to this project yet
            </p>
            <button
              type="button"
              onClick={() => openCreateTask({ projectId: selectedProject.id })}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Project Task</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {stats.associated.map((task) => (
              <TaskItem key={task.id} task={task} />
            ))}
          </div>
        )}

        {modalOpen && renderProjectModal()}
      </div>
    );
  }

  function renderProjectModal() {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
        <div
          className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
          aria-hidden="true"
        />
        <div className="relative z-10 w-full max-w-md tf-card shadow-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {editing ? 'Edit Project' : 'New Project'}
            </h2>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Final Year Capstone"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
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
                placeholder="Scope, goals, and key deliverables"
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 resize-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Start Date
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deadline
                </label>
                <input
                  type="date"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="active">Active</option>
                <option value="on_hold">On Hold</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Project Color
              </label>
              <div className="flex items-center gap-2">
                {COLOR_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setColor(preset)}
                    aria-label={`Select color ${preset}`}
                    className={`w-6 h-6 rounded-md transition-transform ${
                      color === preset ? 'ring-2 ring-offset-2 ring-[#1459F5] scale-110' : ''
                    }`}
                    style={{ backgroundColor: preset }}
                  />
                ))}
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{editing ? 'Save Changes' : 'Create Project'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Projects
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Organize multi-step initiatives and track milestone completion across tasks.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-sm font-medium whitespace-nowrap self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="p-12 tf-card text-center">
          <FolderKanban className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No projects created yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Group related tasks under a project to track deadlines and completion rates.
          </p>
          <button
            type="button"
            onClick={openNewModal}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create First Project</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {projects.map((project) => {
            const stats = getProjectStats(project.id);
            return (
              <div
                key={project.id}
                onClick={() => setSelectedProjectId(project.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedProjectId(project.id);
                  }
                }}
                className="p-5 tf-card hover:border-slate-300 dark:hover:border-slate-700 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: project.color }}
                        aria-hidden="true"
                      />
                      <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {project.name}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(project);
                      }}
                      aria-label={`Edit ${project.name}`}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {project.description && (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                      {project.description}
                    </p>
                  )}

                  <div className="mt-3 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{STATUS_LABELS[project.status]}</span>
                    {project.deadline && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Due {format(parseISO(project.deadline), 'MMM d, yyyy')}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {stats.completed}/{stats.total} tasks
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {stats.pct}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${stats.pct}%`, backgroundColor: project.color }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && renderProjectModal()}
    </div>
  );
}
