import React, { useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarClock,
  CheckCheck,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { AppNotification } from '../types';

interface NotificationCenterProps {
  open: boolean;
  onClose: () => void;
}

export function NotificationCenter({ open, onClose }: NotificationCenterProps) {
  const {
    notifications,
    tasks,
    syncNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    openEditTask,
    setActiveView,
  } = useWorkspace();

  const [refreshing, setRefreshing] = useState(false);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await syncNotifications();
    } finally {
      setRefreshing(false);
    }
  };

  const handleNotificationClick = async (item: AppNotification) => {
    if (!item.isRead) {
      await markNotificationRead(item.id);
    }
    if (item.entityType === 'task' && item.entityId) {
      const task = tasks.find((t) => t.id === item.entityId);
      if (task) {
        openEditTask(task);
        onClose();
        return;
      }
    }
    if (item.entityType === 'study_topic' || item.entityType === 'study_subject') {
      setActiveView('study');
      onClose();
      return;
    }
    if (item.type === 'daily') {
      setActiveView('my-day');
      onClose();
    }
  };

  const getIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'overdue':
        return <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />;
      case 'deadline':
      case 'reminder':
        return <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />;
      case 'study':
        return <BookOpen className="w-4 h-4 text-[#1459F5] dark:text-blue-400 shrink-0" />;
      default:
        return <Bell className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/30"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 w-full max-w-md h-full bg-white dark:bg-[#16181D] border-l border-black/[0.06] dark:border-white/[0.08] flex flex-col shadow-2xl">
        <div className="h-16 px-5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Notifications</h2>
            {unreadCount > 0 && (
              <span className="text-xs font-mono tabular-nums text-[#1459F5] dark:text-blue-400 font-medium">
                {unreadCount} unread
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              title="Check for new alerts"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                title="Mark all as read"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <CheckCheck className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <div className="py-16 px-6 text-center">
              <Bell className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                All caught up
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Upcoming deadlines, overdue task alerts, and study revision reminders will appear
                here automatically without duplicates.
              </p>
            </div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className={`p-4 flex items-start gap-3 transition-colors ${
                  item.isRead
                    ? 'bg-white dark:bg-[#16181D]'
                    : 'bg-[#EDF3FF]/60 dark:bg-blue-950/25'
                }`}
              >
                <div className="mt-0.5">{getIcon(item.type)}</div>
                <button
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.message}
                  </p>
                  <div className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                    {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => dismissNotification(item.id)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
