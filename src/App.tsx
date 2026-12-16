import React, { useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { AuthView } from './components/AuthView';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { NotificationCenter } from './components/NotificationCenter';
import { QuickAddModal } from './components/QuickAddModal';
import { Sidebar } from './components/Sidebar';
import { TaskDrawer } from './components/TaskDrawer';
import { TopBar } from './components/TopBar';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import { AiAssistantView } from './views/AiAssistantView';
import { AnalyticsView } from './views/AnalyticsView';
import { CalendarView } from './views/CalendarView';
import { DashboardView } from './views/DashboardView';
import { HabitTrackerView } from './views/HabitTrackerView';
import { KanbanView } from './views/KanbanView';
import { PomodoroView } from './views/PomodoroView';
import { ProjectsView } from './views/ProjectsView';
import { SettingsView } from './views/SettingsView';
import { StudyPlannerView } from './views/StudyPlannerView';
import { TasksListView } from './views/TasksListView';

function TaskFlowShell() {
  const {
    authLoading,
    user,
    activeView,
    setActiveView,
    error,
    refreshWorkspace,
    toasts,
    dismissToast,
  } = useWorkspace();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F5F6F8] dark:bg-[#0D0F12] flex flex-col items-center justify-center gap-3 text-slate-500 dark:text-slate-400">
        <Loader2 className="w-6 h-6 animate-spin text-[#1459F5]" />
        <p className="text-sm font-medium">Loading TaskFlow workspace...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthView />;
  }

  const renderView = () => {
    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'ai-assistant':
        return <AiAssistantView />;
      case 'my-day':
        return <TasksListView mode="my-day" />;
      case 'upcoming':
        return <TasksListView mode="upcoming" />;
      case 'all-tasks':
        return <TasksListView mode="all-tasks" />;
      case 'completed':
        return <TasksListView mode="completed" />;
      case 'overdue':
        return <TasksListView mode="overdue" />;
      case 'calendar':
        return <CalendarView />;
      case 'kanban':
        return <KanbanView />;
      case 'projects':
        return <ProjectsView />;
      case 'study':
        return <StudyPlannerView />;
      case 'pomodoro':
        return <PomodoroView />;
      case 'habits':
        return <HabitTrackerView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F5F6F8] dark:bg-[#0D0F12] text-slate-900 dark:text-slate-100 flex">
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="flex-1 min-w-0 max-w-full flex flex-col">
        <TopBar
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onToggleNotifications={() => setNotificationsOpen((prev) => !prev)}
        />

        <main className="flex-1 w-full min-w-0 max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 py-4 sm:py-7">
          {error && (
            <div className="mb-6 p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200/80 dark:border-red-900 flex items-center justify-between gap-4 text-sm text-red-700 dark:text-red-300">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => refreshWorkspace()}
                className="text-xs font-semibold underline whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}
          {renderView()}
        </main>
      </div>

      {/* Global Overlays */}
      <TaskDrawer />
      <QuickAddModal />
      <GlobalSearchModal />
      <NotificationCenter
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />

      {/* Floating AI Assistant Launcher */}
      {activeView !== 'ai-assistant' && (
        <button
          type="button"
          onClick={() => setActiveView('ai-assistant')}
          aria-label="Open AI Productivity Assistant"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[#0B0C0E] dark:bg-[#1459F5] hover:bg-slate-800 dark:hover:bg-[#0F4AD1] text-white text-xs font-semibold shadow-[0_8px_24px_rgba(15,23,42,0.22)] transition-all"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] dark:text-white" />
          <span className="hidden sm:inline">AI Assistant</span>
        </button>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          className={`fixed left-3 right-3 sm:left-auto sm:right-5 z-50 flex flex-col gap-2 sm:max-w-sm ${
            activeView !== 'ai-assistant' ? 'bottom-16' : 'bottom-5'
          }`}
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`px-4 py-2.5 rounded-2xl border shadow-lg text-xs font-medium flex items-center justify-between gap-3 ${
                toast.tone === 'error'
                  ? 'bg-red-600 text-white border-red-700'
                  : toast.tone === 'success'
                    ? 'bg-[#0B0C0E] dark:bg-white text-white dark:text-slate-900 border-black/10'
                    : 'bg-white dark:bg-[#1E2028] text-slate-900 dark:text-slate-100 border-black/[0.08] dark:border-white/10'
              }`}
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <WorkspaceProvider>
      <TaskFlowShell />
    </WorkspaceProvider>
  );
}
