import React from 'react';
import { format } from 'date-fns';
import { Bell, Calendar as CalendarIcon, Menu, Moon, Search, Sun } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AppView } from '../types';

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'Dashboard',
  'ai-assistant': 'AI Assistant',
  'my-day': 'My Day',
  upcoming: 'Upcoming',
  'all-tasks': 'All Tasks',
  completed: 'Completed',
  overdue: 'Overdue',
  calendar: 'Calendar',
  kanban: 'Kanban Board',
  projects: 'Projects',
  study: 'Study Planner',
  pomodoro: 'Focus Timer',
  habits: 'Habit Tracker',
  analytics: 'Analytics',
  settings: 'Settings',
};

interface TopBarProps {
  onOpenMobileMenu: () => void;
  onToggleNotifications: () => void;
}

export function TopBar({ onOpenMobileMenu, onToggleNotifications }: TopBarProps) {
  const {
    user,
    activeView,
    selectedCategoryId,
    selectedProjectId,
    categories,
    projects,
    notifications,
    settings,
    setActiveView,
    setSearchOpen,
    updateSettings,
  } = useWorkspace();

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const currentTheme = settings?.theme ?? 'light';
  const formattedToday = format(new Date(), 'EEEE, MMMM d');

  const selectedCategory = selectedCategoryId
    ? categories.find((c) => c.id === selectedCategoryId)
    : null;
  const selectedProject = selectedProjectId
    ? projects.find((p) => p.id === selectedProjectId)
    : null;

  const breadcrumbSuffix = selectedProject
    ? selectedProject.name
    : selectedCategory
      ? selectedCategory.name
      : null;

  const initials = (user?.name || 'TF')
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const handleToggleTheme = () => {
    void updateSettings({ theme: currentTheme === 'dark' ? 'light' : 'dark' }).catch(() => {
      // Errors are surfaced via network retry / workspace notifications
    });
  };

  return (
    <header className="h-16 sticky top-0 z-20 bg-[#F5F6F8]/90 dark:bg-[#0D0F12]/90 backdrop-blur-md border-b border-black/[0.04] dark:border-white/[0.05] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      {/* Left: Mobile toggle + Date display (Reference Image 1) + Active View Context */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 rounded-xl text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 min-w-0 text-[13px]">
          <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap">
            <CalendarIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            <span>{formattedToday}</span>
          </span>

          {activeView !== 'dashboard' && (
            <>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {VIEW_TITLES[activeView]}
              </span>
            </>
          )}

          {breadcrumbSuffix && (
            <>
              <span className="text-slate-300 dark:text-slate-700">/</span>
              <span className="text-slate-500 dark:text-slate-400 truncate">{breadcrumbSuffix}</span>
            </>
          )}
        </div>
      </div>

      {/* Right: Clean utility icons & User Profile Pill (Reference Image 1) */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          title="Search workspace (Ctrl+K)"
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/15 transition-colors whitespace-nowrap"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden md:inline font-mono text-[10px] text-slate-400 dark:text-slate-500 pl-1">
            ⌘K
          </kbd>
        </button>

        <span className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-white/10 mx-1" aria-hidden="true" />

        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={`Switch to ${currentTheme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${currentTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 transition-colors"
        >
          {currentTheme === 'dark' ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
        </button>

        <button
          type="button"
          onClick={onToggleNotifications}
          aria-label="Open notifications"
          title="Notifications"
          className="relative p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 transition-colors"
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#E55B5B] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <span className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-white/10 mx-1" aria-hidden="true" />

        {user && (
          <button
            type="button"
            onClick={() => setActiveView('settings')}
            className="flex items-center gap-2.5 pl-1 pr-2.5 py-1 rounded-full hover:bg-white dark:hover:bg-white/10 transition-colors"
            title="Account & Settings"
          >
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1459F5] to-[#38BDF8] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
              {initials}
            </div>
            <span className="hidden md:inline text-[13px] font-medium text-slate-700 dark:text-slate-200 max-w-[130px] truncate">
              {user.name}
            </span>
          </button>
        )}
      </div>
    </header>
  );
}
