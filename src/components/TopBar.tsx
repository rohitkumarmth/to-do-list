import React, { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  Bell,
  Calendar as CalendarIcon,
  LogOut,
  Menu,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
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
    setQuickAddOpen,
    updateSettings,
    logout,
  } = useWorkspace();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const currentTheme = settings?.theme ?? 'light';
  const now = new Date();
  const formattedToday = format(now, 'EEEE, MMMM d');
  const shortToday = format(now, 'EEE, MMM d');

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

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleToggleTheme = () => {
    void updateSettings({ theme: currentTheme === 'dark' ? 'light' : 'dark' }).catch(() => {
      // Errors are surfaced via network retry / workspace notifications
    });
  };

  return (
    <header className="h-14 sm:h-16 w-full max-w-full sticky top-0 z-30 bg-[#F5F6F8]/95 dark:bg-[#0D0F12]/95 backdrop-blur-md border-b border-black/[0.04] dark:border-white/[0.05] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sm:gap-4">
      {/* Left: Mobile Sidebar Toggle + Adaptive Title / Date Breadcrumb */}
      <div className="flex items-center gap-1.5 sm:gap-3 flex-1 min-w-0 overflow-hidden">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 -ml-1 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-white/10 transition-colors shrink-0"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Compact Mobile Title + Short Date Stack (< 640px) — prevents date/title/icon overlap */}
        <div className="sm:hidden flex flex-col min-w-0 flex-1 overflow-hidden">
          <span className="text-[14px] font-bold tracking-tight text-slate-900 dark:text-white truncate leading-tight">
            {VIEW_TITLES[activeView]}
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate leading-tight">
            {breadcrumbSuffix ? `${shortToday} · ${breadcrumbSuffix}` : shortToday}
          </span>
        </div>

        {/* Tablet & Desktop Date + Active View Breadcrumb (>= 640px) — preserves Reference Image 1 */}
        <div className="hidden sm:flex items-center gap-2.5 min-w-0 overflow-hidden text-[13px]">
          <span className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium whitespace-nowrap shrink-0">
            <CalendarIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
            <span className="hidden md:inline">{formattedToday}</span>
            <span className="md:hidden">{shortToday}</span>
          </span>

          {activeView !== 'dashboard' && (
            <>
              <span className="text-slate-300 dark:text-slate-700 shrink-0">·</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {VIEW_TITLES[activeView]}
              </span>
            </>
          )}

          {breadcrumbSuffix && (
            <>
              <span className="text-slate-300 dark:text-slate-700 shrink-0">/</span>
              <span className="text-slate-500 dark:text-slate-400 truncate">
                {breadcrumbSuffix}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Responsive Utility Controls & User Account */}
      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        {/* Search Trigger */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search workspace"
          title="Search workspace (Ctrl+K)"
          className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 rounded-xl bg-white dark:bg-[#16181D] border border-black/[0.06] dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:border-slate-300 dark:hover:border-white/15 transition-colors flex items-center justify-center sm:gap-2 whitespace-nowrap shrink-0"
        >
          <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden md:inline font-mono text-[10px] text-slate-400 dark:text-slate-500 pl-1">
            ⌘K
          </kbd>
        </button>

        {/* Mobile Quick Add Trigger (accessible directly in compact mobile header) */}
        <button
          type="button"
          onClick={() => setQuickAddOpen(true)}
          aria-label="Quick add task"
          title="Quick Add Task"
          className="sm:hidden w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 rounded-xl bg-[#EDF3FF] dark:bg-blue-950/60 text-[#1459F5] dark:text-blue-400 hover:bg-[#DFE9FF] dark:hover:bg-blue-900/60 transition-colors flex items-center justify-center shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>

        <span
          className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-white/10 mx-1"
          aria-hidden="true"
        />

        {/* Desktop & Tablet Theme Toggle (moved into mobile account menu on < 640px) */}
        <button
          type="button"
          onClick={handleToggleTheme}
          aria-label={`Switch to ${currentTheme === 'dark' ? 'light' : 'dark'} theme`}
          title={`Switch to ${currentTheme === 'dark' ? 'light' : 'dark'} theme`}
          className="hidden sm:inline-flex p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 transition-colors shrink-0"
        >
          {currentTheme === 'dark' ? (
            <Sun className="w-[18px] h-[18px]" />
          ) : (
            <Moon className="w-[18px] h-[18px]" />
          )}
        </button>

        {/* Notifications Bell */}
        <button
          type="button"
          onClick={onToggleNotifications}
          aria-label="Open notifications"
          title="Notifications"
          className="relative w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 sm:w-auto sm:h-auto sm:p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10 transition-colors flex items-center justify-center shrink-0"
        >
          <Bell className="w-[18px] h-[18px]" />
          {unreadCount > 0 && (
            <span className="absolute top-0.5 right-0.5 sm:top-1 sm:right-1 min-w-[15px] h-[15px] px-1 rounded-full bg-[#E55B5B] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        <span
          className="hidden sm:block w-px h-5 bg-slate-200 dark:bg-white/10 mx-1"
          aria-hidden="true"
        />

        {/* User Profile: Desktop Settings shortcut + Mobile Accessible Actions Menu */}
        {user && (
          <div className="relative shrink-0" ref={mobileMenuRef}>
            {/* Mobile Avatar Button (opens compact menu with Theme, Settings, Sign Out) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="Account and quick actions"
              aria-expanded={mobileMenuOpen}
              aria-haspopup="menu"
              className="sm:hidden w-8 h-8 min-[360px]:w-9 min-[360px]:h-9 rounded-full flex items-center justify-center hover:bg-white dark:hover:bg-white/10 transition-colors"
            >
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1459F5] to-[#38BDF8] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
            </button>

            {/* Desktop & Tablet Profile Pill */}
            <button
              type="button"
              onClick={() => setActiveView('settings')}
              className="hidden sm:flex items-center gap-2.5 pl-1 pr-1 sm:pr-2.5 py-1 rounded-full hover:bg-white dark:hover:bg-white/10 transition-colors"
              title="Account & Settings"
            >
              <div className="w-7 h-7 rounded-full bg-gradient-to-br from-[#1459F5] to-[#38BDF8] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <span className="hidden md:inline text-[13px] font-medium text-slate-700 dark:text-slate-200 max-w-[130px] truncate">
                {user.name}
              </span>
            </button>

            {/* Mobile Dropdown Menu (< 640px) */}
            {mobileMenuOpen && (
              <div
                role="menu"
                className="sm:hidden absolute right-0 mt-2 w-56 rounded-2xl bg-white dark:bg-[#16181D] border border-black/[0.08] dark:border-white/[0.1] shadow-xl py-1.5 z-50"
              >
                <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {user.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </div>
                </div>

                <div className="p-1.5 space-y-0.5">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleToggleTheme();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    {currentTheme === 'dark' ? (
                      <Sun className="w-4 h-4 text-amber-500 shrink-0" />
                    ) : (
                      <Moon className="w-4 h-4 text-slate-500 shrink-0" />
                    )}
                    <span>{currentTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveView('settings');
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors"
                  >
                    <Settings className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>Settings & Account</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void logout();
                    }}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
