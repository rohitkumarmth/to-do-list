import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGoogle } from '../lib/firebase';
import { apiRequest, clearMemorySessionToken, setMemorySessionToken } from '../lib/api';
import type {
  AppNotification,
  AppView,
  Category,
  FocusMode,
  FocusSession,
  Habit,
  Project,
  StudyLog,
  StudySubject,
  StudyTopic,
  Subtask,
  Tag,
  Task,
  TaskAttachment,
  TaskPriority,
  TaskRecurrence,
  TaskStatus,
  UserProfile,
  UserSettingsData,
  WorkspaceBootstrap,
} from '../types';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'error';
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  notes?: string;
  attachments?: TaskAttachment[];
  status?: TaskStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrence?: TaskRecurrence;
  categoryId?: number | null;
  projectId?: number | null;
  subtasks?: string[];
  tags?: string[];
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  notes?: string;
  attachments?: TaskAttachment[];
  status?: TaskStatus;
  priority?: TaskPriority;
  startDate?: string | null;
  dueDate?: string | null;
  reminderAt?: string | null;
  recurrence?: TaskRecurrence;
  categoryId?: number | null;
  projectId?: number | null;
  position?: number;
  tags?: string[];
}

interface WorkspaceContextValue {
  authLoading: boolean;
  dataLoading: boolean;
  error: string | null;
  user: UserProfile | null;
  settings: UserSettingsData | null;
  categories: Category[];
  projects: Project[];
  tasks: Task[];
  tags: Tag[];
  habits: Habit[];
  focusSessions: FocusSession[];
  studySubjects: StudySubject[];
  studyLogs: StudyLog[];
  notifications: AppNotification[];
  toasts: ToastItem[];
  activeView: AppView;
  selectedProjectId: number | null;
  selectedCategoryId: number | null;
  editingTask: Task | null;
  isTaskDrawerOpen: boolean;
  taskDraftDefaults: Partial<CreateTaskInput> | null;
  isQuickAddOpen: boolean;
  isSearchOpen: boolean;
  setActiveView: (view: AppView) => void;
  setSelectedProjectId: (id: number | null) => void;
  setSelectedCategoryId: (id: number | null) => void;
  openCreateTask: (defaults?: Partial<CreateTaskInput>) => void;
  openEditTask: (task: Task) => void;
  closeTaskDrawer: () => void;
  setQuickAddOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  pushToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  refreshWorkspace: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  loginWithGooglePopup: () => Promise<void>;
  logout: () => Promise<void>;
  createTask: (input: CreateTaskInput) => Promise<Task>;
  updateTask: (id: number, input: UpdateTaskInput) => Promise<Task>;
  deleteTask: (id: number) => Promise<void>;
  addSubtask: (taskId: number, title: string) => Promise<Subtask>;
  toggleSubtask: (taskId: number, subtaskId: number, isCompleted: boolean) => Promise<void>;
  deleteSubtask: (taskId: number, subtaskId: number) => Promise<void>;
  createCategory: (name: string, color: string) => Promise<Category>;
  updateCategory: (id: number, name: string, color: string) => Promise<Category>;
  deleteCategory: (id: number) => Promise<void>;
  createProject: (input: Partial<Project> & { name: string }) => Promise<Project>;
  updateProject: (id: number, input: Partial<Project>) => Promise<Project>;
  deleteProject: (id: number) => Promise<void>;
  createSubject: (input: Partial<StudySubject> & { name: string }) => Promise<StudySubject>;
  updateSubject: (id: number, input: Partial<StudySubject>) => Promise<void>;
  deleteSubject: (id: number) => Promise<void>;
  createTopic: (input: {
    subjectId: number;
    chapter: string;
    title: string;
    status?: StudyTopic['status'];
    nextRevisionDate?: string | null;
    notes?: string;
  }) => Promise<StudyTopic>;
  updateTopic: (id: number, input: Partial<StudyTopic>) => Promise<void>;
  deleteTopic: (subjectId: number, topicId: number) => Promise<void>;
  logStudyHours: (input: {
    subjectId: number;
    topicId?: number | null;
    logDate: string;
    hours: number;
    notes?: string;
  }) => Promise<void>;
  saveFocusSession: (input: {
    taskId?: number | null;
    mode: FocusMode;
    durationMinutes: number;
  }) => Promise<FocusSession>;
  createHabit: (input: {
    name: string;
    description?: string;
    frequency: 'daily' | 'weekly';
    targetPerWeek: number;
    color: string;
  }) => Promise<Habit>;
  updateHabit: (id: number, input: Partial<Habit>) => Promise<void>;
  deleteHabit: (id: number) => Promise<void>;
  toggleHabitLog: (habitId: number, logDate: string) => Promise<void>;
  syncNotifications: () => Promise<void>;
  markNotificationRead: (id: number) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  dismissNotification: (id: number) => Promise<void>;
  updateProfile: (name: string) => Promise<void>;
  changePassword: (currentPassword: string | undefined, newPassword: string) => Promise<void>;
  updateSettings: (patch: Partial<UserSettingsData>) => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettingsData | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSession[]>([]);
  const [studySubjects, setStudySubjects] = useState<StudySubject[]>([]);
  const [studyLogs, setStudyLogs] = useState<StudyLog[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [isTaskDrawerOpen, setIsTaskDrawerOpen] = useState(false);
  const [taskDraftDefaults, setTaskDraftDefaults] = useState<Partial<CreateTaskInput> | null>(null);
  const [isQuickAddOpen, setQuickAddOpen] = useState(false);
  const [isSearchOpen, setSearchOpen] = useState(false);

  const notifiedIdsRef = useRef<Set<number>>(new Set());

  const pushToast = useCallback((message: string, tone: 'default' | 'success' | 'error' = 'default') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applyTheme = useCallback((theme: 'light' | 'dark') => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, []);

  const hydrateBootstrap = useCallback(
    (data: WorkspaceBootstrap) => {
      setUser(data.user);
      setSettings(data.settings);
      setCategories(data.categories);
      setProjects(data.projects);
      setTasks(data.tasks);
      setTags(data.tags);
      setHabits(data.habits);
      setFocusSessions(data.focusSessions);
      setStudySubjects(data.studySubjects);
      setStudyLogs(data.studyLogs);
      setNotifications(data.notifications);
      if (data.settings?.theme) {
        applyTheme(data.settings.theme);
      }

      // Send browser notifications for newly detected unread alerts if permitted
      if (
        data.settings?.browserNotifications &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        const freshUnread = data.notifications
          .filter((n) => !n.isRead && !notifiedIdsRef.current.has(n.id))
          .slice(0, 3);
        for (const item of freshUnread) {
          notifiedIdsRef.current.add(item.id);
          try {
            new window.Notification(item.title, { body: item.message });
          } catch {
            // Ignore browser notification restrictions inside iframes
          }
        }
      }
    },
    [applyTheme],
  );

  const refreshWorkspace = useCallback(async () => {
    setDataLoading(true);
    setError(null);
    try {
      const data = await apiRequest<WorkspaceBootstrap>('/api/bootstrap');
      hydrateBootstrap(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace.';
      setError(msg);
      throw err;
    } finally {
      setDataLoading(false);
    }
  }, [hydrateBootstrap]);

  // Initial auth check: listen to Firebase auth AND check HttpOnly session cookie
  useEffect(() => {
    let mounted = true;
    let initialResolved = false;

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!mounted) return;
      try {
        if (fbUser) {
          clearMemorySessionToken();
          const data = await apiRequest<WorkspaceBootstrap>('/api/bootstrap');
          if (mounted) hydrateBootstrap(data);
        } else {
          // Try existing HttpOnly session cookie
          try {
            const data = await apiRequest<WorkspaceBootstrap>('/api/bootstrap');
            if (mounted) hydrateBootstrap(data);
          } catch {
            if (mounted) {
              setUser(null);
            }
          }
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Session initialization error');
        }
      } finally {
        if (mounted && !initialResolved) {
          initialResolved = true;
          setAuthLoading(false);
        }
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [hydrateBootstrap]);

  // Global keyboard shortcuts: Cmd/Ctrl+K (Search), Cmd/Ctrl+J (Quick Add)
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setQuickAddOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setMemorySessionToken(res.token);
      await refreshWorkspace();
      pushToast(`Welcome back, ${res.user.name}.`, 'success');
    },
    [refreshWorkspace, pushToast],
  );

  const registerWithEmail = useCallback(
    async (name: string, email: string, password: string) => {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      });
      setMemorySessionToken(res.token);
      await refreshWorkspace();
      pushToast('Account created. Welcome to TaskFlow.', 'success');
    },
    [refreshWorkspace, pushToast],
  );

  const loginWithGooglePopup = useCallback(async () => {
    clearMemorySessionToken();
    await signInWithGoogle();
    await refreshWorkspace();
    pushToast('Signed in with Google.', 'success');
  }, [refreshWorkspace, pushToast]);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    try {
      await logOutFirebase();
    } catch {
      // Ignore if not signed in via Firebase
    }
    clearMemorySessionToken();
    setUser(null);
    setSettings(null);
    setTasks([]);
    setProjects([]);
    setCategories([]);
    setHabits([]);
    setFocusSessions([]);
    setStudySubjects([]);
    setStudyLogs([]);
    setNotifications([]);
    setActiveView('dashboard');
    applyTheme('light');
  }, [applyTheme]);

  const openCreateTask = useCallback((defaults?: Partial<CreateTaskInput>) => {
    setEditingTask(null);
    setTaskDraftDefaults(defaults ?? null);
    setIsTaskDrawerOpen(true);
  }, []);

  const openEditTask = useCallback((task: Task) => {
    setTaskDraftDefaults(null);
    setEditingTask(task);
    setIsTaskDrawerOpen(true);
  }, []);

  const closeTaskDrawer = useCallback(() => {
    setIsTaskDrawerOpen(false);
    setEditingTask(null);
    setTaskDraftDefaults(null);
  }, []);

  const createTask = useCallback(
    async (input: CreateTaskInput) => {
      const res = await apiRequest<{ task: Task }>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setTasks((prev) => [res.task, ...prev]);
      if (res.task.tags.length > 0) {
        setTags((prev) => {
          const map = new Map(prev.map((t) => [t.id, t]));
          for (const tag of res.task.tags) map.set(tag.id, tag);
          return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
        });
      }
      pushToast('Task created.', 'success');
      return res.task;
    },
    [pushToast],
  );

  const updateTask = useCallback(
    async (id: number, input: UpdateTaskInput) => {
      const res = await apiRequest<{ task: Task; recurringTask?: Task | null }>(`/api/tasks/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      setTasks((prev) => {
        const updated = prev.map((t) => (t.id === id ? res.task : t));
        if (res.recurringTask) {
          return [res.recurringTask, ...updated];
        }
        return updated;
      });
      setEditingTask((prev) => (prev && prev.id === id ? res.task : prev));
      if (res.recurringTask) {
        pushToast(`Completed! Next recurring task scheduled for ${res.recurringTask.dueDate ?? 'next cycle'}.`, 'success');
      }
      return res.task;
    },
    [pushToast],
  );

  const deleteTask = useCallback(
    async (id: number) => {
      await apiRequest(`/api/tasks/${id}`, { method: 'DELETE' });
      setTasks((prev) => prev.filter((t) => t.id !== id));
      setEditingTask((prev) => (prev && prev.id === id ? null : prev));
      pushToast('Task deleted.');
    },
    [pushToast],
  );

  const addSubtask = useCallback(async (taskId: number, title: string) => {
    const res = await apiRequest<{ subtask: Subtask }>(`/api/tasks/${taskId}/subtasks`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, subtasks: [...t.subtasks, res.subtask] } : t)),
    );
    setEditingTask((prev) =>
      prev && prev.id === taskId ? { ...prev, subtasks: [...prev.subtasks, res.subtask] } : prev,
    );
    return res.subtask;
  }, []);

  const toggleSubtask = useCallback(async (taskId: number, subtaskId: number, isCompleted: boolean) => {
    const res = await apiRequest<{ subtask: Subtask }>(`/api/subtasks/${subtaskId}`, {
      method: 'PATCH',
      body: JSON.stringify({ isCompleted }),
    });
    const updater = (t: Task) =>
      t.id === taskId
        ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subtaskId ? res.subtask : s)) }
        : t;
    setTasks((prev) => prev.map(updater));
    setEditingTask((prev) => (prev ? updater(prev) : prev));
  }, []);

  const deleteSubtask = useCallback(async (taskId: number, subtaskId: number) => {
    await apiRequest(`/api/subtasks/${subtaskId}`, { method: 'DELETE' });
    const updater = (t: Task) =>
      t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subtaskId) } : t;
    setTasks((prev) => prev.map(updater));
    setEditingTask((prev) => (prev ? updater(prev) : prev));
  }, []);

  const createCategory = useCallback(
    async (name: string, color: string) => {
      const res = await apiRequest<{ category: Category }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name, color }),
      });
      setCategories((prev) => [...prev, res.category]);
      pushToast(`Category "${name}" added.`, 'success');
      return res.category;
    },
    [pushToast],
  );

  const updateCategory = useCallback(
    async (id: number, name: string, color: string) => {
      const res = await apiRequest<{ category: Category }>(`/api/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name, color }),
      });
      setCategories((prev) => prev.map((c) => (c.id === id ? res.category : c)));
      pushToast('Category updated.', 'success');
      return res.category;
    },
    [pushToast],
  );

  const deleteCategory = useCallback(
    async (id: number) => {
      await apiRequest(`/api/categories/${id}`, { method: 'DELETE' });
      setCategories((prev) => prev.filter((c) => c.id !== id));
      setTasks((prev) => prev.map((t) => (t.categoryId === id ? { ...t, categoryId: null } : t)));
      if (selectedCategoryId === id) setSelectedCategoryId(null);
      pushToast('Category deleted.');
    },
    [selectedCategoryId, pushToast],
  );

  const createProject = useCallback(
    async (input: Partial<Project> & { name: string }) => {
      const res = await apiRequest<{ project: Project }>('/api/projects', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setProjects((prev) => [res.project, ...prev]);
      pushToast(`Project "${res.project.name}" created.`, 'success');
      return res.project;
    },
    [pushToast],
  );

  const updateProject = useCallback(
    async (id: number, input: Partial<Project>) => {
      const res = await apiRequest<{ project: Project }>(`/api/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      setProjects((prev) => prev.map((p) => (p.id === id ? res.project : p)));
      pushToast('Project updated.', 'success');
      return res.project;
    },
    [pushToast],
  );

  const deleteProject = useCallback(
    async (id: number) => {
      await apiRequest(`/api/projects/${id}`, { method: 'DELETE' });
      setProjects((prev) => prev.filter((p) => p.id !== id));
      setTasks((prev) => prev.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)));
      if (selectedProjectId === id) setSelectedProjectId(null);
      pushToast('Project deleted.');
    },
    [selectedProjectId, pushToast],
  );

  const createSubject = useCallback(
    async (input: Partial<StudySubject> & { name: string }) => {
      const res = await apiRequest<{ subject: StudySubject }>('/api/study/subjects', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setStudySubjects((prev) => [...prev, res.subject]);
      pushToast(`Subject "${res.subject.name}" added.`, 'success');
      return res.subject;
    },
    [pushToast],
  );

  const updateSubject = useCallback(
    async (id: number, input: Partial<StudySubject>) => {
      const res = await apiRequest<{ subject: Omit<StudySubject, 'topics'> }>(
        `/api/study/subjects/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(input),
        },
      );
      setStudySubjects((prev) =>
        prev.map((s) => (s.id === id ? { ...s, ...res.subject } : s)),
      );
      pushToast('Subject updated.', 'success');
    },
    [pushToast],
  );

  const deleteSubject = useCallback(
    async (id: number) => {
      await apiRequest(`/api/study/subjects/${id}`, { method: 'DELETE' });
      setStudySubjects((prev) => prev.filter((s) => s.id !== id));
      setStudyLogs((prev) => prev.filter((l) => l.subjectId !== id));
      pushToast('Subject removed.');
    },
    [pushToast],
  );

  const createTopic = useCallback(
    async (input: {
      subjectId: number;
      chapter: string;
      title: string;
      status?: StudyTopic['status'];
      nextRevisionDate?: string | null;
      notes?: string;
    }) => {
      const res = await apiRequest<{ topic: StudyTopic }>('/api/study/topics', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setStudySubjects((prev) =>
        prev.map((s) =>
          s.id === input.subjectId ? { ...s, topics: [...s.topics, res.topic] } : s,
        ),
      );
      pushToast('Study topic added.', 'success');
      return res.topic;
    },
    [pushToast],
  );

  const updateTopic = useCallback(async (id: number, input: Partial<StudyTopic>) => {
    const res = await apiRequest<{ topic: StudyTopic }>(`/api/study/topics/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    setStudySubjects((prev) =>
      prev.map((s) =>
        s.id === res.topic.subjectId
          ? { ...s, topics: s.topics.map((t) => (t.id === id ? res.topic : t)) }
          : s,
      ),
    );
  }, []);

  const deleteTopic = useCallback(
    async (subjectId: number, topicId: number) => {
      await apiRequest(`/api/study/topics/${topicId}`, { method: 'DELETE' });
      setStudySubjects((prev) =>
        prev.map((s) =>
          s.id === subjectId ? { ...s, topics: s.topics.filter((t) => t.id !== topicId) } : s,
        ),
      );
      pushToast('Topic deleted.');
    },
    [pushToast],
  );

  const logStudyHours = useCallback(
    async (input: {
      subjectId: number;
      topicId?: number | null;
      logDate: string;
      hours: number;
      notes?: string;
    }) => {
      const res = await apiRequest<{ log: StudyLog; topic: StudyTopic | null }>('/api/study/logs', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setStudyLogs((prev) => [res.log, ...prev]);
      if (res.topic) {
        setStudySubjects((prev) =>
          prev.map((s) =>
            s.id === res.topic!.subjectId
              ? { ...s, topics: s.topics.map((t) => (t.id === res.topic!.id ? res.topic! : t)) }
              : s,
          ),
        );
      }
      pushToast(`Logged ${input.hours}h of study.`, 'success');
    },
    [pushToast],
  );

  const saveFocusSession = useCallback(
    async (input: { taskId?: number | null; mode: FocusMode; durationMinutes: number }) => {
      const res = await apiRequest<{ session: FocusSession }>('/api/focus-sessions', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setFocusSessions((prev) => [res.session, ...prev]);
      pushToast(
        input.mode === 'focus'
          ? `Focus session saved (${input.durationMinutes} min).`
          : `Break logged (${input.durationMinutes} min).`,
        'success',
      );
      return res.session;
    },
    [pushToast],
  );

  const createHabit = useCallback(
    async (input: {
      name: string;
      description?: string;
      frequency: 'daily' | 'weekly';
      targetPerWeek: number;
      color: string;
    }) => {
      const res = await apiRequest<{ habit: Habit }>('/api/habits', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      setHabits((prev) => [...prev, res.habit]);
      pushToast(`Habit "${res.habit.name}" created.`, 'success');
      return res.habit;
    },
    [pushToast],
  );

  const updateHabit = useCallback(
    async (id: number, input: Partial<Habit>) => {
      const res = await apiRequest<{ habit: Omit<Habit, 'logs'> }>(`/api/habits/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      setHabits((prev) => prev.map((h) => (h.id === id ? { ...h, ...res.habit } : h)));
      pushToast('Habit updated.', 'success');
    },
    [pushToast],
  );

  const deleteHabit = useCallback(
    async (id: number) => {
      await apiRequest(`/api/habits/${id}`, { method: 'DELETE' });
      setHabits((prev) => prev.filter((h) => h.id !== id));
      pushToast('Habit deleted.');
    },
    [pushToast],
  );

  const toggleHabitLog = useCallback(async (habitId: number, logDate: string) => {
    const res = await apiRequest<{
      completed: boolean;
      logDate?: string;
      log?: { id: number; habitId: number; userId: number; logDate: string; completed: boolean };
    }>(`/api/habits/${habitId}/toggle`, {
      method: 'POST',
      body: JSON.stringify({ logDate }),
    });

    setHabits((prev) =>
      prev.map((h) => {
        if (h.id !== habitId) return h;
        if (res.completed && res.log) {
          return { ...h, logs: [res.log, ...h.logs.filter((l) => l.logDate !== logDate)] };
        }
        return { ...h, logs: h.logs.filter((l) => l.logDate !== logDate) };
      }),
    );
  }, []);

  const syncNotifications = useCallback(async () => {
    const res = await apiRequest<{ notifications: AppNotification[] }>('/api/notifications/sync', {
      method: 'POST',
    });
    setNotifications(res.notifications);
  }, []);

  const markNotificationRead = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, []);

  const dismissNotification = useCallback(async (id: number) => {
    await apiRequest(`/api/notifications/${id}`, { method: 'DELETE' });
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const updateProfile = useCallback(
    async (name: string) => {
      const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
        method: 'POST',
        body: JSON.stringify({ name }),
      });
      setUser(res.user);
      pushToast('Profile updated.', 'success');
    },
    [pushToast],
  );

  const changePassword = useCallback(
    async (currentPassword: string | undefined, newPassword: string) => {
      await apiRequest('/api/profile/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setUser((prev) => (prev ? { ...prev, hasPassword: true } : prev));
      pushToast('Password updated successfully.', 'success');
    },
    [pushToast],
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettingsData>) => {
      const res = await apiRequest<{ settings: UserSettingsData }>('/api/settings', {
        method: 'POST',
        body: JSON.stringify(patch),
      });
      setSettings(res.settings);
      if (patch.theme) {
        applyTheme(patch.theme);
      }
      pushToast('Settings saved.', 'success');
    },
    [applyTheme, pushToast],
  );

  return (
    <WorkspaceContext.Provider
      value={{
        authLoading,
        dataLoading,
        error,
        user,
        settings,
        categories,
        projects,
        tasks,
        tags,
        habits,
        focusSessions,
        studySubjects,
        studyLogs,
        notifications,
        toasts,
        activeView,
        selectedProjectId,
        selectedCategoryId,
        editingTask,
        isTaskDrawerOpen,
        taskDraftDefaults,
        isQuickAddOpen,
        isSearchOpen,
        setActiveView,
        setSelectedProjectId,
        setSelectedCategoryId,
        openCreateTask,
        openEditTask,
        closeTaskDrawer,
        setQuickAddOpen,
        setSearchOpen,
        pushToast,
        dismissToast,
        refreshWorkspace,
        loginWithEmail,
        registerWithEmail,
        loginWithGooglePopup,
        logout,
        createTask,
        updateTask,
        deleteTask,
        addSubtask,
        toggleSubtask,
        deleteSubtask,
        createCategory,
        updateCategory,
        deleteCategory,
        createProject,
        updateProject,
        deleteProject,
        createSubject,
        updateSubject,
        deleteSubject,
        createTopic,
        updateTopic,
        deleteTopic,
        logStudyHours,
        saveFocusSession,
        createHabit,
        updateHabit,
        deleteHabit,
        toggleHabitLog,
        syncNotifications,
        markNotificationRead,
        markAllNotificationsRead,
        dismissNotification,
        updateProfile,
        changePassword,
        updateSettings,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}
