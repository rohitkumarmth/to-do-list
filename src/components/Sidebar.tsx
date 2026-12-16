import React from 'react';
import { format } from 'date-fns';
import {
  AlertCircle,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ChevronsLeft,
  ChevronsRight,
  Flame,
  FolderKanban,
  Home,
  Kanban,
  ListTodo,
  LogOut,
  Plus,
  PlusCircle,
  Settings,
  Sparkles,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AppView } from '../types';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export function Sidebar({
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
}: SidebarProps) {
  const {
    user,
    tasks,
    projects,
    categories,
    activeView,
    selectedCategoryId,
    selectedProjectId,
    setActiveView,
    setSelectedProjectId,
    setSelectedCategoryId,
    setQuickAddOpen,
    logout,
  } = useWorkspace();

  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const counts = {
    myDay: tasks.filter((t) => t.status !== 'completed' && t.dueDate === todayStr).length,
    upcoming: tasks.filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate > todayStr).length,
    all: tasks.filter((t) => t.status !== 'completed').length,
    completed: tasks.filter((t) => t.status === 'completed').length,
    overdue: tasks.filter((t) => t.status !== 'completed' && t.dueDate && t.dueDate < todayStr).length,
  };

  const navigate = (view: AppView) => {
    setActiveView(view);
    setSelectedProjectId(null);
    setSelectedCategoryId(null);
    onCloseMobile();
  };

  const navGroups: Array<{
    label: string;
    items: Array<{
      id: AppView;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      count?: number;
      urgent?: boolean;
    }>;
  }> = [
    {
      label: 'GENERAL',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: Home },
        { id: 'ai-assistant', label: 'AI Assistant', icon: Sparkles },
        { id: 'my-day', label: 'My Day', icon: Sun, count: counts.myDay },
        { id: 'upcoming', label: 'Upcoming', icon: CalendarClock, count: counts.upcoming },
        { id: 'overdue', label: 'Overdue', icon: AlertCircle, count: counts.overdue, urgent: counts.overdue > 0 },
        { id: 'all-tasks', label: 'All Tasks', icon: ListTodo, count: counts.all },
        { id: 'completed', label: 'Completed', icon: CheckCircle2, count: counts.completed },
      ],
    },
    {
      label: 'WORKSPACE',
      items: [
        { id: 'calendar', label: 'Calendar', icon: Calendar },
        { id: 'kanban', label: 'Kanban Board', icon: Kanban },
        { id: 'projects', label: 'Projects', icon: FolderKanban },
        { id: 'study', label: 'Study Planner', icon: BookOpen },
        { id: 'pomodoro', label: 'Focus Timer', icon: Timer },
        { id: 'habits', label: 'Habit Tracker', icon: Flame },
        { id: 'analytics', label: 'Analytics', icon: BarChart3 },
      ],
    },
  ];

  const activeProjects = projects.filter((p) => p.status !== 'archived').slice(0, 5);

  const renderSidebarBody = (isCollapsed: boolean) => (
    <div className="h-full flex flex-col bg-white dark:bg-[#14161B] border-r border-black/[0.06] dark:border-white/[0.07] select-none">
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center shrink-0 ${
          isCollapsed ? 'justify-center px-2' : 'justify-between px-5'
        }`}
      >
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="flex items-center gap-2.5 text-left group"
          title="TaskFlow Dashboard"
        >
          {/* Signature 2x2 geometric dot mark from Reference Image 1 */}
          <div className="grid grid-cols-2 gap-[3px] w-6 h-6 p-0.5 shrink-0" aria-hidden="true">
            <span className="rounded-full bg-slate-900 dark:bg-white transition-transform group-hover:scale-105" />
            <span className="rounded-full bg-[#2563EB] transition-transform group-hover:scale-110" />
            <span className="rounded-full bg-slate-900 dark:bg-white transition-transform group-hover:scale-105" />
            <span className="rounded-full bg-slate-900 dark:bg-white transition-transform group-hover:scale-105" />
          </div>
          {!isCollapsed && (
            <span className="text-[17px] font-bold tracking-tight font-display text-slate-900 dark:text-white whitespace-nowrap">
              TaskFlow
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary "+ Create" Button (Reference Image 1) */}
      <div className={`pb-3 shrink-0 ${isCollapsed ? 'px-3' : 'px-4'}`}>
        <button
          type="button"
          onClick={() => {
            setQuickAddOpen(true);
            onCloseMobile();
          }}
          title="Quick Add Task (Ctrl+J)"
          className={`w-full flex items-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/10 bg-white dark:bg-white/[0.04] hover:bg-slate-50 dark:hover:bg-white/[0.08] text-slate-800 dark:text-slate-100 text-[13px] font-semibold shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-all ${
            isCollapsed ? 'justify-center p-2.5' : 'px-3.5 py-2.5'
          }`}
        >
          <PlusCircle className="w-4 h-4 text-slate-700 dark:text-slate-200 shrink-0" />
          {!isCollapsed && <span>Create</span>}
        </button>
      </div>

      {/* Scrollable Navigation */}
      <nav className={`flex-1 overflow-y-auto py-2 space-y-5 ${isCollapsed ? 'px-2.5' : 'px-3.5'}`}>
        {navGroups.map((group) => (
          <div key={group.label}>
            {!isCollapsed && (
              <div className="px-2.5 mb-1.5 text-[10px] font-semibold tracking-[0.08em] text-slate-400 dark:text-slate-500">
                {group.label}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeView === item.id && selectedCategoryId === null && selectedProjectId === null;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    title={isCollapsed ? item.label : undefined}
                    className={`w-full flex items-center rounded-xl text-[13px] transition-colors whitespace-nowrap ${
                      isCollapsed ? 'justify-center p-2.5 relative' : 'justify-between px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-[#ECEEF2] dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 font-medium hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-[17px] h-[17px] shrink-0 ${
                          isActive
                            ? item.id === 'ai-assistant'
                              ? 'text-[#1459F5] dark:text-blue-400'
                              : 'text-slate-900 dark:text-white'
                            : item.urgent
                              ? 'text-red-500'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      />
                      {!isCollapsed && <span className="truncate">{item.label}</span>}
                    </span>

                    {!isCollapsed && typeof item.count === 'number' && item.count > 0 && (
                      <span
                        className={`text-xs font-mono tabular-nums shrink-0 ${
                          item.urgent
                            ? 'text-red-600 dark:text-red-400 font-semibold'
                            : isActive
                              ? 'text-slate-900 dark:text-white font-semibold'
                              : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}

                    {isCollapsed && item.urgent && (
                      <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-red-500" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        {/* My Projects quick list (Reference Image 1 "MY WORKSPACE" section) */}
        {!isCollapsed && activeProjects.length > 0 && (
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-[0.08em] text-slate-400 dark:text-slate-500">
                MY PROJECTS
              </span>
              <button
                type="button"
                onClick={() => navigate('projects')}
                title="Manage projects"
                aria-label="Manage projects"
                className="w-5 h-5 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-0.5">
              {activeProjects.map((project) => {
                const projectTaskCount = tasks.filter(
                  (t) => t.status !== 'completed' && t.projectId === project.id,
                ).length;
                const isSelected = activeView === 'projects' && selectedProjectId === project.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      setActiveView('projects');
                      setSelectedCategoryId(null);
                      setSelectedProjectId(project.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#ECEEF2] dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-[4px] shrink-0"
                        style={{ backgroundColor: project.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{project.name}</span>
                    </span>
                    {projectTaskCount > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {projectTaskCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Categories quick filter */}
        {!isCollapsed && categories.length > 0 && (
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-[0.08em] text-slate-400 dark:text-slate-500">
                CATEGORIES
              </span>
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="text-[11px] text-slate-400 hover:text-[#1459F5] dark:hover:text-blue-400 transition-colors"
              >
                Edit
              </button>
            </div>
            <div className="space-y-0.5">
              {categories.map((cat) => {
                const catCount = tasks.filter(
                  (t) => t.status !== 'completed' && t.categoryId === cat.id,
                ).length;
                const isSelected = activeView === 'all-tasks' && selectedCategoryId === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setActiveView('all-tasks');
                      setSelectedProjectId(null);
                      setSelectedCategoryId(cat.id);
                      onCloseMobile();
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-xl text-[12.5px] font-medium transition-colors ${
                      isSelected
                        ? 'bg-[#ECEEF2] dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: cat.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{cat.name}</span>
                    </span>
                    {catCount > 0 && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {catCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      {/* Bottom Settings & Sign Out Footer */}
      <div className={`py-3 border-t border-black/[0.06] dark:border-white/[0.07] shrink-0 space-y-1 ${isCollapsed ? 'px-2.5' : 'px-3.5'}`}>
        <button
          type="button"
          onClick={() => navigate('settings')}
          title={isCollapsed ? 'Settings' : undefined}
          className={`w-full flex items-center rounded-xl text-[13px] font-medium transition-colors ${
            isCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-3 py-2'
          } ${
            activeView === 'settings'
              ? 'bg-[#ECEEF2] dark:bg-white/[0.1] text-slate-950 dark:text-white font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-slate-100'
          }`}
        >
          <Settings className="w-[17px] h-[17px] shrink-0" />
          {!isCollapsed && <span>Settings</span>}
        </button>

        {user && (
          <div
            className={`pt-2 mt-1 border-t border-slate-100 dark:border-white/[0.06] flex items-center ${
              isCollapsed ? 'justify-center' : 'justify-between gap-2 px-2'
            }`}
          >
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                  {user.email}
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar with edge collapse button (Reference Image 1) */}
      <aside
        className={`hidden lg:block shrink-0 h-screen sticky top-0 z-30 transition-[width] duration-200 relative ${
          collapsed ? 'w-[74px]' : 'w-[248px]'
        }`}
      >
        {renderSidebarBody(collapsed)}

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute top-[22px] -right-3 z-40 w-6 h-6 rounded-full bg-white dark:bg-[#1E2028] border border-slate-200 dark:border-white/15 shadow-sm flex items-center justify-center text-slate-400 hover:text-slate-800 dark:hover:text-white transition-colors"
        >
          {collapsed ? (
            <ChevronsRight className="w-3.5 h-3.5" />
          ) : (
            <ChevronsLeft className="w-3.5 h-3.5" />
          )}
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-[272px] max-w-[85vw] h-full z-10">
            {renderSidebarBody(false)}
          </aside>
        </div>
      )}
    </>
  );
}
