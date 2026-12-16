import React, { useMemo, useState } from 'react';
import { BookOpen, CheckSquare, FolderKanban, Search, Tag as TagIcon, X } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';

export function GlobalSearchModal() {
  const {
    isSearchOpen,
    setSearchOpen,
    tasks,
    projects,
    categories,
    studySubjects,
    setActiveView,
    setSelectedProjectId,
    setSelectedCategoryId,
    openEditTask,
  } = useWorkspace();

  const [query, setQuery] = useState('');

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return {
        tasks: tasks.slice(0, 6),
        projects: projects.slice(0, 3),
        categories: categories.slice(0, 4),
        topics: [] as Array<{ subjectName: string; chapter: string; title: string; id: number }>,
      };
    }

    const matchedTasks = tasks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.notes.toLowerCase().includes(q) ||
          t.tags.some((tag) => tag.name.toLowerCase().includes(q)),
      )
      .slice(0, 8);

    const matchedProjects = projects
      .filter(
        (p) => p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q),
      )
      .slice(0, 5);

    const matchedCategories = categories
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 5);

    const matchedTopics = studySubjects
      .flatMap((s) =>
        s.topics.map((t) => ({
          id: t.id,
          subjectName: s.name,
          chapter: t.chapter,
          title: t.title,
        })),
      )
      .filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.chapter.toLowerCase().includes(q) ||
          item.subjectName.toLowerCase().includes(q),
      )
      .slice(0, 5);

    return {
      tasks: matchedTasks,
      projects: matchedProjects,
      categories: matchedCategories,
      topics: matchedTopics,
    };
  }, [query, tasks, projects, categories, studySubjects]);

  if (!isSearchOpen) return null;

  const close = () => {
    setSearchOpen(false);
    setQuery('');
  };

  const totalMatches =
    results.tasks.length +
    results.projects.length +
    results.categories.length +
    results.topics.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 px-4">
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
        onClick={close}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.08] rounded-[24px] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-black/[0.06] dark:border-white/[0.07]">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, descriptions, projects, categories, tags, or study topics..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={close}
            aria-label="Close search"
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-3 space-y-4">
          {totalMatches === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No matches found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {results.tasks.length > 0 && (
                <div>
                  <div className="px-2 mb-1 text-xs font-medium text-slate-400">Tasks</div>
                  <div className="space-y-0.5">
                    {results.tasks.map((task) => (
                      <button
                        key={task.id}
                        type="button"
                        onClick={() => {
                          close();
                          openEditTask(task);
                        }}
                        className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <CheckSquare className="w-4 h-4 text-slate-400 shrink-0" />
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-medium truncate ${
                                task.status === 'completed'
                                  ? 'line-through text-slate-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {task.priority} priority
                              {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                              {task.tags.length > 0
                                ? ` · ${task.tags.map((t) => `#${t.name}`).join(' ')}`
                                : ''}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.projects.length > 0 && (
                <div>
                  <div className="px-2 mb-1 text-xs font-medium text-slate-400">Projects</div>
                  <div className="space-y-0.5">
                    {results.projects.map((proj) => (
                      <button
                        key={proj.id}
                        type="button"
                        onClick={() => {
                          close();
                          setActiveView('projects');
                          setSelectedProjectId(proj.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <FolderKanban className="w-4 h-4 shrink-0" style={{ color: proj.color }} />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {proj.name}
                          </div>
                          {proj.deadline && (
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Deadline {proj.deadline}
                            </div>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.categories.length > 0 && (
                <div>
                  <div className="px-2 mb-1 text-xs font-medium text-slate-400">Categories</div>
                  <div className="space-y-0.5">
                    {results.categories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          close();
                          setActiveView('all-tasks');
                          setSelectedCategoryId(cat.id);
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <TagIcon className="w-4 h-4 shrink-0" style={{ color: cat.color }} />
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {cat.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.topics.length > 0 && (
                <div>
                  <div className="px-2 mb-1 text-xs font-medium text-slate-400">Study Topics</div>
                  <div className="space-y-0.5">
                    {results.topics.map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => {
                          close();
                          setActiveView('study');
                        }}
                        className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <BookOpen className="w-4 h-4 text-[#1459F5] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {topic.title}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {topic.subjectName} · {topic.chapter}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
