import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export interface TaskAttachment {
  id: string;
  name: string;
  url: string;
  type: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  avatarUrl: text('avatar_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userSettings = pgTable('user_settings', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  theme: text('theme').notNull().default('light'),
  defaultPriority: text('default_priority').notNull().default('medium'),
  pomodoroFocusMinutes: integer('pomodoro_focus_minutes').notNull().default(25),
  pomodoroShortBreakMinutes: integer('pomodoro_short_break_minutes').notNull().default(5),
  pomodoroLongBreakMinutes: integer('pomodoro_long_break_minutes').notNull().default(15),
  weekStartsOn: integer('week_starts_on').notNull().default(1), // 0 = Sunday, 1 = Monday
  notifyDeadlines: boolean('notify_deadlines').notNull().default(true),
  notifyOverdue: boolean('notify_overdue').notNull().default(true),
  notifyDaily: boolean('notify_daily').notNull().default(true),
  notifyStudy: boolean('notify_study').notNull().default(true),
  browserNotifications: boolean('browser_notifications').notNull().default(false),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    color: text('color').notNull().default('#4F46E5'),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('categories_user_id_idx').on(table.userId),
    uniqueIndex('categories_user_name_uidx').on(table.userId, table.name),
  ],
);

export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    startDate: text('start_date'), // YYYY-MM-DD
    deadline: text('deadline'), // YYYY-MM-DD
    color: text('color').notNull().default('#4F46E5'),
    status: text('status').notNull().default('active'), // active | on_hold | completed | archived
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('projects_user_id_idx').on(table.userId)],
);

export const tasks = pgTable(
  'tasks',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    notes: text('notes').notNull().default(''),
    attachments: jsonb('attachments').$type<TaskAttachment[]>().notNull().default([]),
    status: text('status').notNull().default('todo'), // todo | in_progress | completed
    priority: text('priority').notNull().default('medium'), // low | medium | high | urgent
    startDate: text('start_date'), // YYYY-MM-DD
    dueDate: text('due_date'), // YYYY-MM-DD
    reminderAt: text('reminder_at'), // ISO string or YYYY-MM-DDTHH:mm
    recurrence: text('recurrence').notNull().default('none'), // none | daily | weekly | monthly
    categoryId: integer('category_id').references(() => categories.id, { onDelete: 'set null' }),
    projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
    position: integer('position').notNull().default(0),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tasks_user_id_idx').on(table.userId),
    index('tasks_due_date_idx').on(table.userId, table.dueDate),
    index('tasks_status_idx').on(table.userId, table.status),
    index('tasks_project_id_idx').on(table.projectId),
    index('tasks_category_id_idx').on(table.categoryId),
  ],
);

export const subtasks = pgTable(
  'subtasks',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    isCompleted: boolean('is_completed').notNull().default(false),
    position: integer('position').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('subtasks_task_id_idx').on(table.taskId)],
);

export const tags = pgTable(
  'tags',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    color: text('color').notNull().default('#6366F1'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('tags_user_id_idx').on(table.userId),
    uniqueIndex('tags_user_name_uidx').on(table.userId, table.name),
  ],
);

export const taskTags = pgTable(
  'task_tags',
  {
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    tagId: integer('tag_id')
      .references(() => tags.id, { onDelete: 'cascade' })
      .notNull(),
  },
  (table) => [primaryKey({ columns: [table.taskId, table.tagId] })],
);

export const habits = pgTable(
  'habits',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    frequency: text('frequency').notNull().default('daily'), // daily | weekly
    targetPerWeek: integer('target_per_week').notNull().default(7),
    color: text('color').notNull().default('#16A34A'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('habits_user_id_idx').on(table.userId)],
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: serial('id').primaryKey(),
    habitId: integer('habit_id')
      .references(() => habits.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    completed: boolean('completed').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('habit_logs_user_id_idx').on(table.userId),
    uniqueIndex('habit_logs_habit_date_uidx').on(table.habitId, table.logDate),
  ],
);

export const focusSessions = pgTable(
  'focus_sessions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    taskId: integer('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    mode: text('mode').notNull().default('focus'), // focus | short_break | long_break
    durationMinutes: integer('duration_minutes').notNull(),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [index('focus_sessions_user_id_idx').on(table.userId)],
);

export const studySubjects = pgTable(
  'study_subjects',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    color: text('color').notNull().default('#4F46E5'),
    examDate: text('exam_date'), // YYYY-MM-DD
    targetHoursPerDay: real('target_hours_per_day').notNull().default(2),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('study_subjects_user_id_idx').on(table.userId)],
);

export const studyTopics = pgTable(
  'study_topics',
  {
    id: serial('id').primaryKey(),
    subjectId: integer('subject_id')
      .references(() => studySubjects.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    chapter: text('chapter').notNull(),
    title: text('title').notNull(),
    status: text('status').notNull().default('not_started'), // not_started | in_progress | completed | needs_revision
    studyHoursLogged: real('study_hours_logged').notNull().default(0),
    nextRevisionDate: text('next_revision_date'), // YYYY-MM-DD
    notes: text('notes').notNull().default(''),
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('study_topics_subject_id_idx').on(table.subjectId),
    index('study_topics_user_id_idx').on(table.userId),
  ],
);

export const studyLogs = pgTable(
  'study_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    subjectId: integer('subject_id')
      .references(() => studySubjects.id, { onDelete: 'cascade' })
      .notNull(),
    topicId: integer('topic_id').references(() => studyTopics.id, { onDelete: 'set null' }),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    hours: real('hours').notNull(),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('study_logs_user_id_idx').on(table.userId),
    index('study_logs_date_idx').on(table.userId, table.logDate),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    type: text('type').notNull(), // deadline | overdue | daily | study | reminder
    title: text('title').notNull(),
    message: text('message').notNull(),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_id_idx').on(table.userId),
    uniqueIndex('notifications_user_dedupe_uidx').on(table.userId, table.dedupeKey),
  ],
);

export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull().default('New Conversation'),
    mode: text('mode').notNull().default('assistant'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('ai_conversations_user_id_idx').on(table.userId)],
);

export const aiMessages = pgTable(
  'ai_messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => aiConversations.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown> | null>().default(null),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_messages_conversation_id_idx').on(table.conversationId),
    index('ai_messages_user_id_idx').on(table.userId),
  ],
);

export const aiUserPreferences = pgTable('ai_user_preferences', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  preferredWorkingHours: text('preferred_working_hours').notNull().default('09:00 AM - 06:00 PM'),
  preferredStudyDurationMinutes: integer('preferred_study_duration_minutes').notNull().default(60),
  dailyProductivityGoal: text('daily_productivity_goal')
    .notNull()
    .default('Complete top 3 high-priority tasks and 2 focused study sessions'),
  taskOrganizationStyle: text('task_organization_style').notNull().default('priority_first'),
  favoriteCategories: jsonb('favorite_categories').$type<string[]>().notNull().default([]),
  customInstructions: text('custom_instructions').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiActionLogs = pgTable(
  'ai_action_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    conversationId: integer('conversation_id').references(() => aiConversations.id, {
      onDelete: 'set null',
    }),
    feature: text('feature').notNull(),
    actionType: text('action_type').notNull(),
    status: text('status').notNull(), // success | approved | rejected | error
    itemCount: integer('item_count').notNull().default(1),
    latencyMs: integer('latency_ms'),
    model: text('model').notNull().default('gemini-4-hydrogen'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('ai_action_logs_user_id_idx').on(table.userId),
    index('ai_action_logs_created_at_idx').on(table.createdAt),
  ],
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  settings: one(userSettings, {
    fields: [users.id],
    references: [userSettings.userId],
  }),
  aiPreferences: one(aiUserPreferences, {
    fields: [users.id],
    references: [aiUserPreferences.userId],
  }),
  categories: many(categories),
  projects: many(projects),
  tasks: many(tasks),
  tags: many(tags),
  habits: many(habits),
  focusSessions: many(focusSessions),
  studySubjects: many(studySubjects),
  notifications: many(notifications),
  aiConversations: many(aiConversations),
  aiActionLogs: many(aiActionLogs),
}));

export const aiConversationsRelations = relations(aiConversations, ({ one, many }) => ({
  user: one(users, { fields: [aiConversations.userId], references: [users.id] }),
  messages: many(aiMessages),
}));

export const aiMessagesRelations = relations(aiMessages, ({ one }) => ({
  conversation: one(aiConversations, {
    fields: [aiMessages.conversationId],
    references: [aiConversations.id],
  }),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  user: one(users, { fields: [tasks.userId], references: [users.id] }),
  category: one(categories, { fields: [tasks.categoryId], references: [categories.id] }),
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  subtasks: many(subtasks),
  taskTags: many(taskTags),
}));

export const subtasksRelations = relations(subtasks, ({ one }) => ({
  task: one(tasks, { fields: [subtasks.taskId], references: [tasks.id] }),
}));

export const taskTagsRelations = relations(taskTags, ({ one }) => ({
  task: one(tasks, { fields: [taskTags.taskId], references: [tasks.id] }),
  tag: one(tags, { fields: [taskTags.tagId], references: [tags.id] }),
}));

export const studySubjectsRelations = relations(studySubjects, ({ many }) => ({
  topics: many(studyTopics),
  logs: many(studyLogs),
}));

export const studyTopicsRelations = relations(studyTopics, ({ one }) => ({
  subject: one(studySubjects, { fields: [studyTopics.subjectId], references: [studySubjects.id] }),
}));

export const habitsRelations = relations(habits, ({ many }) => ({
  logs: many(habitLogs),
}));
