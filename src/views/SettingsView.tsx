import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Edit2,
  Loader2,
  LogOut,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { TaskPriority } from '../types';

const CATEGORY_COLORS = [
  '#4F46E5',
  '#7C3AED',
  '#0284C7',
  '#0D9488',
  '#16A34A',
  '#D97706',
  '#EA580C',
  '#DC2626',
  '#64748B',
];

export function SettingsView() {
  const {
    user,
    settings,
    categories,
    tasks,
    updateProfile,
    changePassword,
    updateSettings,
    createCategory,
    updateCategory,
    deleteCategory,
    logout,
    pushToast,
  } = useWorkspace();

  // Profile state
  const [name, setName] = useState(user?.name ?? '');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  // Password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Preferences state
  const [theme, setTheme] = useState<'light' | 'dark'>(settings?.theme ?? 'light');
  const [defaultPriority, setDefaultPriority] = useState<TaskPriority>(
    settings?.defaultPriority ?? 'medium',
  );
  const [focusMins, setFocusMins] = useState(settings?.pomodoroFocusMinutes ?? 25);
  const [shortMins, setShortMins] = useState(settings?.pomodoroShortBreakMinutes ?? 5);
  const [longMins, setLongMins] = useState(settings?.pomodoroLongBreakMinutes ?? 15);
  const [weekStartsOn, setWeekStartsOn] = useState<0 | 1>(settings?.weekStartsOn ?? 1);
  const [notifyDeadlines, setNotifyDeadlines] = useState(settings?.notifyDeadlines ?? true);
  const [notifyOverdue, setNotifyOverdue] = useState(settings?.notifyOverdue ?? true);
  const [notifyDaily, setNotifyDaily] = useState(settings?.notifyDaily ?? true);
  const [notifyStudy, setNotifyStudy] = useState(settings?.notifyStudy ?? true);
  const [browserNotifications, setBrowserNotifications] = useState(
    settings?.browserNotifications ?? false,
  );
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Categories CRUD state
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState('#4F46E5');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatColor, setEditCatColor] = useState('#4F46E5');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (user) setName(user.name);
  }, [user]);

  useEffect(() => {
    if (!settings) return;
    setTheme(settings.theme);
    setDefaultPriority(settings.defaultPriority);
    setFocusMins(settings.pomodoroFocusMinutes);
    setShortMins(settings.pomodoroShortBreakMinutes);
    setLongMins(settings.pomodoroLongBreakMinutes);
    setWeekStartsOn(settings.weekStartsOn);
    setNotifyDeadlines(settings.notifyDeadlines);
    setNotifyOverdue(settings.notifyOverdue);
    setNotifyDaily(settings.notifyDaily);
    setNotifyStudy(settings.notifyStudy);
    setBrowserNotifications(settings.browserNotifications);
  }, [settings]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setProfileError('Name must be at least 2 characters.');
      return;
    }
    setProfileError(null);
    setSavingProfile(true);
    try {
      await updateProfile(name.trim());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile.';
      setProfileError(msg);
      pushToast(msg, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }
    setSavingPassword(true);
    try {
      await changePassword(user?.hasPassword ? currentPassword : undefined, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleToggleBrowserNotifications = async (enabled: boolean) => {
    if (enabled) {
      if (!('Notification' in window)) {
        pushToast('Browser notifications are not supported in this browser.', 'error');
        return;
      }
      const permission = await window.Notification.requestPermission();
      if (permission !== 'granted') {
        pushToast('Browser notification permission was not granted.', 'error');
        setBrowserNotifications(false);
        return;
      }
    }
    setBrowserNotifications(enabled);
    try {
      await updateSettings({ browserNotifications: enabled });
    } catch (err) {
      setBrowserNotifications(!enabled);
      pushToast(err instanceof Error ? err.message : 'Failed to update notification setting.', 'error');
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    try {
      await updateSettings({
        theme,
        defaultPriority,
        pomodoroFocusMinutes: focusMins,
        pomodoroShortBreakMinutes: shortMins,
        pomodoroLongBreakMinutes: longMins,
        weekStartsOn,
        notifyDeadlines,
        notifyOverdue,
        notifyDaily,
        notifyStudy,
        browserNotifications,
      });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save preferences.', 'error');
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await createCategory(newCatName.trim(), newCatColor);
      setNewCatName('');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not add category.', 'error');
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const data = await apiRequest<Record<string, unknown>>('/api/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `taskflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      pushToast('Workspace backup downloaded (JSON).', 'success');
    } catch {
      pushToast('Failed to export data.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleExportCsv = () => {
    const headers = ['Title', 'Status', 'Priority', 'Due Date', 'Recurrence', 'Description'];
    const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = tasks.map((t) =>
      [
        escape(t.title),
        escape(t.status),
        escape(t.priority),
        escape(t.dueDate ?? ''),
        escape(t.recurrence),
        escape(t.description),
      ].join(','),
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taskflow-tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Tasks exported (CSV).', 'success');
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Manage your profile, security, workspace defaults, categories, notifications, and data export.
        </p>
      </div>

      {/* Profile Management */}
      <section className="p-4 sm:p-6 tf-card">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Profile</h2>
        {profileError && (
          <div className="mt-3 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
            {profileError}
          </div>
        )}
        <form onSubmit={handleSaveProfile} className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Email Address
            </label>
            <input
              type="email"
              disabled
              value={user?.email ?? ''}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
            >
              {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Profile</span>
            </button>
          </div>
        </form>
      </section>

      {/* Change Password */}
      <section className="p-4 sm:p-6 tf-card">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          {user?.hasPassword ? 'Change Password' : 'Set Account Password'}
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {user?.hasPassword
            ? 'Update your email/password sign-in credentials.'
            : 'Add a password to also sign in with email and password alongside Google.'}
        </p>

        {passwordError && (
          <div className="mt-3 p-2.5 rounded-lg bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
            {passwordError}
          </div>
        )}

        <form onSubmit={handleChangePassword} className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          {user?.hasPassword && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Current Password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 characters"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Confirm Password
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-medium flex items-center gap-1.5"
            >
              {savingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Update Password</span>
            </button>
          </div>
        </form>
      </section>

      {/* Workspace Preferences & Notifications */}
      <section className="p-4 sm:p-6 tf-card">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          Workspace Preferences & Notifications
        </h2>
        <form onSubmit={handleSavePreferences} className="mt-4 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Theme
              </label>
              <select
                value={theme}
                onChange={(e) => {
                  const next = e.target.value as 'light' | 'dark';
                  setTheme(next);
                  updateSettings({ theme: next }).catch((err) => {
                    pushToast(err instanceof Error ? err.message : 'Failed to update theme.', 'error');
                  });
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default Task Priority
              </label>
              <select
                value={defaultPriority}
                onChange={(e) => setDefaultPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Week Starting Day
              </label>
              <select
                value={weekStartsOn}
                onChange={(e) => setWeekStartsOn(Number(e.target.value) as 0 | 1)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Pomodoro Focus (min)
              </label>
              <input
                type="number"
                min={5}
                max={120}
                value={focusMins}
                onChange={(e) => setFocusMins(Number(e.target.value) || 25)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Short Break (min)
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={shortMins}
                onChange={(e) => setShortMins(Number(e.target.value) || 5)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Long Break (min)
              </label>
              <input
                type="number"
                min={5}
                max={60}
                value={longMins}
                onChange={(e) => setLongMins(Number(e.target.value) || 15)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notification Preferences
            </div>
            {[
              {
                label: 'Upcoming deadline reminders (today & tomorrow)',
                checked: notifyDeadlines,
                onChange: setNotifyDeadlines,
              },
              {
                label: 'Overdue task alerts',
                checked: notifyOverdue,
                onChange: setNotifyOverdue,
              },
              {
                label: 'Daily task digest reminder',
                checked: notifyDaily,
                onChange: setNotifyDaily,
              },
              {
                label: 'Study revision & upcoming exam reminders',
                checked: notifyStudy,
                onChange: setNotifyStudy,
              },
            ].map((item) => (
              <label key={item.label} className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.onChange(e.target.checked)}
                  className="rounded border-slate-300 text-[#1459F5] focus:ring-[#1459F5]"
                />
                <span>{item.label}</span>
              </label>
            ))}

            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={browserNotifications}
                onChange={(e) => handleToggleBrowserNotifications(e.target.checked)}
                className="rounded border-slate-300 text-[#1459F5] focus:ring-[#1459F5]"
              />
              <span>Enable Browser Push Notifications (requests browser permission)</span>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPrefs}
              className="px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
            >
              {savingPrefs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Preferences</span>
            </button>
          </div>
        </form>
      </section>

      {/* Manage Categories */}
      <section className="p-4 sm:p-6 tf-card space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Task Categories
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create, rename, recolor, or remove categories for your tasks.
          </p>
        </div>

        <form onSubmit={handleAddCategory} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder="New category name..."
            className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <div className="flex items-center gap-1.5">
            {CATEGORY_COLORS.slice(0, 6).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNewCatColor(c)}
                className={`w-5 h-5 rounded-xs ${
                  newCatColor === c ? 'ring-2 ring-offset-2 ring-indigo-600' : ''
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Category</span>
          </button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {categories.map((cat) => (
            <div key={cat.id} className="py-2.5 flex items-center justify-between gap-3">
              {editingCatId === cat.id ? (
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="text"
                    value={editCatName}
                    onChange={(e) => setEditCatName(e.target.value)}
                    className="flex-1 px-2.5 py-1 text-sm rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                  <input
                    type="color"
                    value={editCatColor}
                    onChange={(e) => setEditCatColor(e.target.value)}
                    className="w-7 h-7 rounded cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!editCatName.trim()) return;
                      try {
                        await updateCategory(cat.id, editCatName.trim(), editCatColor);
                        setEditingCatId(null);
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : 'Could not update category.', 'error');
                      }
                    }}
                    className="p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingCatId(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-700 rounded"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: cat.color }}
                    />
                    <span className="text-sm text-slate-800 dark:text-slate-200">{cat.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(cat.id);
                        setEditCatName(cat.name);
                        setEditCatColor(cat.color);
                      }}
                      aria-label={`Edit ${cat.name}`}
                      className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteCategory(cat.id).catch((err) => {
                          pushToast(err instanceof Error ? err.message : 'Could not delete category.', 'error');
                        });
                      }}
                      aria-label={`Delete ${cat.name}`}
                      className="p-1.5 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Data Export & Account Session */}
      <section className="p-4 sm:p-6 tf-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Data Export & Account
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Download a portable copy of your workspace data or sign out of your account.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Tasks CSV</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>
    </div>
  );
}
