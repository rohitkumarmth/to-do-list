export type TaskStatus = 'todo' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';
export type ProjectStatus = 'active' | 'on_hold' | 'completed' | 'archived';
export type StudyTopicStatus = 'not_started' | 'in_progress' | 'completed' | 'needs_revision';
export type FocusMode = 'focus' | 'short_break' | 'long_break';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  hasPassword: boolean;
}

export interface UserSettingsData {
  id: number;
  userId: number;
  theme: 'light' | 'dark';
  defaultPriority: TaskPriority;
  pomodoroFocusMinutes: number;
  pomodoroShortBreakMinutes: number;
  pomodoroLongBreakMinutes: number;
  weekStartsOn: 0 | 1;
  notifyDeadlines: boolean;
  notifyOverdue: boolean;
  notifyDaily: boolean;
  notifyStudy: boolean;
  browserNotifications: boolean;
}

export interface Category {
  id: number;
  userId: number;
  name: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Project {
  id: number;
  userId: number;
  name: string;
  description: string;
  startDate: string | null;
  deadline: string | null;
  color: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface Subtask {
  id: number;
  taskId: number;
  userId: number;
  title: string;
  isCompleted: boolean;
  position: number;
  createdAt: string;
}

export interface Tag {
  id: number;
  userId: number;
  name: string;
  color: string;
}

export interface TaskAttachment {
  id: string;
  name: string;
  url: string;
  type: string;
}

export interface Task {
  id: number;
  userId: number;
  title: string;
  description: string;
  notes: string;
  attachments: TaskAttachment[];
  status: TaskStatus;
  priority: TaskPriority;
  startDate: string | null;
  dueDate: string | null;
  reminderAt: string | null;
  recurrence: TaskRecurrence;
  categoryId: number | null;
  projectId: number | null;
  position: number;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  subtasks: Subtask[];
  tags: Tag[];
}

export interface HabitLog {
  id: number;
  habitId: number;
  userId: number;
  logDate: string;
  completed: boolean;
}

export interface Habit {
  id: number;
  userId: number;
  name: string;
  description: string;
  frequency: 'daily' | 'weekly';
  targetPerWeek: number;
  color: string;
  createdAt: string;
  updatedAt: string;
  logs: HabitLog[];
}

export interface FocusSession {
  id: number;
  userId: number;
  taskId: number | null;
  mode: FocusMode;
  durationMinutes: number;
  completedAt: string;
}

export interface StudyTopic {
  id: number;
  subjectId: number;
  userId: number;
  chapter: string;
  title: string;
  status: StudyTopicStatus;
  studyHoursLogged: number;
  nextRevisionDate: string | null;
  notes: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StudyLog {
  id: number;
  userId: number;
  subjectId: number;
  topicId: number | null;
  logDate: string;
  hours: number;
  notes: string;
  createdAt: string;
}

export interface StudySubject {
  id: number;
  userId: number;
  name: string;
  description: string;
  color: string;
  examDate: string | null;
  targetHoursPerDay: number;
  createdAt: string;
  updatedAt: string;
  topics: StudyTopic[];
}

export interface AppNotification {
  id: number;
  userId: number;
  dedupeKey: string;
  type: 'deadline' | 'overdue' | 'daily' | 'study' | 'reminder';
  title: string;
  message: string;
  entityType: string | null;
  entityId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface WorkspaceBootstrap {
  user: UserProfile;
  settings: UserSettingsData;
  categories: Category[];
  projects: Project[];
  tasks: Task[];
  tags: Tag[];
  habits: Habit[];
  focusSessions: FocusSession[];
  studySubjects: StudySubject[];
  studyLogs: StudyLog[];
  notifications: AppNotification[];
}

export type AiActionType =
  | 'create_task'
  | 'update_task'
  | 'delete_task'
  | 'create_project'
  | 'create_study_topic';

export interface AiProposedAction {
  id: string;
  type: AiActionType;
  label: string;
  rationale: string;
  isDestructive?: boolean;
  // Target identifiers for update/delete
  taskId?: number;
  // Task fields
  title?: string;
  description?: string;
  dueDate?: string | null;
  startDate?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  categoryName?: string | null;
  projectName?: string | null;
  estimatedMinutes?: number | null;
  phase?: string | null;
  dependencies?: string[];
  // Project fields
  projectDeadline?: string | null;
  projectColor?: string;
  // Study topic fields
  subjectName?: string;
  chapter?: string;
  nextRevisionDate?: string | null;
}

export interface AiScheduleBlock {
  startTime: string;
  endTime: string;
  title: string;
  categoryName: string | null;
  priority: TaskPriority;
  taskId?: number | null;
  notes?: string;
}

export interface AiPriorityRecommendation {
  taskId: number;
  title: string;
  currentPriority: TaskPriority;
  recommendedPriority: TaskPriority;
  rank: number;
  dueDate: string | null;
  explanation: string;
  estimatedMinutes: number | null;
}

export interface AiWorkloadWarning {
  severity: 'high' | 'medium' | 'low';
  type: string;
  title: string;
  detail: string;
  date?: string | null;
}

export interface AiStudyQuestion {
  question: string;
  options?: string[];
  answer: string;
  explanation: string;
}

export interface AiMessageMetadata {
  proposedActions?: AiProposedAction[];
  actionStatus?: 'pending' | 'partially_applied' | 'applied' | 'cancelled';
  appliedActionIds?: string[];
  schedule?: AiScheduleBlock[];
  scheduleDate?: string;
  prioritization?: AiPriorityRecommendation[];
  workloadWarnings?: AiWorkloadWarning[];
  studyQuestions?: AiStudyQuestion[];
  needsClarification?: boolean;
  clarificationQuestion?: string;
}

export interface AiConversation {
  id: number;
  userId: number;
  title: string;
  mode: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: number;
  conversationId: number;
  userId: number;
  role: 'user' | 'assistant';
  content: string;
  metadata: AiMessageMetadata | null;
  createdAt: string;
}

export interface AiUserPreferences {
  id?: number;
  userId?: number;
  preferredWorkingHours: string;
  preferredStudyDurationMinutes: number;
  dailyProductivityGoal: string;
  taskOrganizationStyle: 'priority_first' | 'deadline_first' | 'time_blocking' | 'project_grouped';
  favoriteCategories: string[];
  customInstructions: string;
  updatedAt?: string;
}

export interface AiDashboardBriefing {
  generatedAt: string;
  topTask: {
    id: number;
    title: string;
    priority: TaskPriority;
    dueDate: string | null;
    reason: string;
  } | null;
  recommendations: string[];
  workloadWarning: string | null;
  dailyInsight: string;
  statsSnapshot: {
    pendingCount: number;
    overdueCount: number;
    dueTodayCount: number;
    completedThisWeek: number;
  };
}

export type AppView =
  | 'dashboard'
  | 'ai-assistant'
  | 'my-day'
  | 'upcoming'
  | 'all-tasks'
  | 'completed'
  | 'overdue'
  | 'calendar'
  | 'kanban'
  | 'projects'
  | 'study'
  | 'pomodoro'
  | 'habits'
  | 'analytics'
  | 'settings';
