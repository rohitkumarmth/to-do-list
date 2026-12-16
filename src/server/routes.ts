import crypto from 'node:crypto';
import { addDays, addMonths, addWeeks, format, parseISO } from 'date-fns';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { Router, type Response } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  categories,
  focusSessions,
  habitLogs,
  habits,
  notifications,
  projects,
  studyLogs,
  studySubjects,
  studyTopics,
  subtasks,
  tags,
  taskTags,
  tasks,
  userSettings,
  users,
  type TaskAttachment,
} from '../db/schema.ts';
import { ensureUserDefaults } from '../db/users.ts';
import {
  SESSION_COOKIE_NAME,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../lib/session.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { parseNaturalLanguageTask } from './gemini.ts';
import { syncUserNotifications } from './notifications.ts';
import { aiRouter } from './ai/routes.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'taskflow' });
});

function setSessionCookie(res: Response, token: string): void {
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function clearSessionCookie(res: Response): void {
  const cookieParts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=None',
    'Secure',
    'Partitioned',
    'Max-Age=0',
  ];
  res.setHeader('Set-Cookie', cookieParts.join('; '));
}

function parseIntParam(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function isSafeAttachmentUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const attachmentSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(160),
  url: z
    .string()
    .min(1)
    .max(2000)
    .refine(isSafeAttachmentUrl, 'Attachment URL must start with http:// or https://'),
  type: z.string().max(64).default('link'),
});

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD date')
  .nullable()
  .optional();

function computeNextRecurrenceDate(currentDueDate: string | null, recurrence: string): string | null {
  if (recurrence === 'none') return null;
  const base = currentDueDate ? parseISO(currentDueDate) : new Date();
  if (recurrence === 'daily') return format(addDays(base, 1), 'yyyy-MM-dd');
  if (recurrence === 'weekly') return format(addWeeks(base, 1), 'yyyy-MM-dd');
  if (recurrence === 'monthly') return format(addMonths(base, 1), 'yyyy-MM-dd');
  return null;
}

async function hydrateTasks(userId: number, taskRows: Array<typeof tasks.$inferSelect>) {
  if (taskRows.length === 0) return [];
  const taskIds = taskRows.map((t) => t.id);

  const [allSubtasks, allTaskTagRows] = await Promise.all([
    db
      .select()
      .from(subtasks)
      .where(and(eq(subtasks.userId, userId), inArray(subtasks.taskId, taskIds)))
      .orderBy(asc(subtasks.position), asc(subtasks.id)),
    db
      .select({
        taskId: taskTags.taskId,
        tag: tags,
      })
      .from(taskTags)
      .innerJoin(tags, eq(taskTags.tagId, tags.id))
      .where(and(eq(tags.userId, userId), inArray(taskTags.taskId, taskIds))),
  ]);

  const subtasksByTask = new Map<number, typeof allSubtasks>();
  for (const st of allSubtasks) {
    const list = subtasksByTask.get(st.taskId) ?? [];
    list.push(st);
    subtasksByTask.set(st.taskId, list);
  }

  const tagsByTask = new Map<number, Array<typeof tags.$inferSelect>>();
  for (const row of allTaskTagRows) {
    const list = tagsByTask.get(row.taskId) ?? [];
    list.push(row.tag);
    tagsByTask.set(row.taskId, list);
  }

  return taskRows.map((task) => ({
    ...task,
    subtasks: subtasksByTask.get(task.id) ?? [],
    tags: tagsByTask.get(task.id) ?? [],
  }));
}

async function syncTaskTags(userId: number, taskId: number, tagNames: string[]) {
  const cleaned = Array.from(
    new Set(
      tagNames
        .map((t) => t.trim().toLowerCase().replace(/^#/, '').slice(0, 32))
        .filter((t) => t.length > 0),
    ),
  );

  await db.delete(taskTags).where(eq(taskTags.taskId, taskId));
  if (cleaned.length === 0) return;

  for (const name of cleaned) {
    await db
      .insert(tags)
      .values({ userId, name })
      .onConflictDoNothing({ target: [tags.userId, tags.name] });
  }

  const userTagRows = await db
    .select()
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.name, cleaned)));

  if (userTagRows.length > 0) {
    await db
      .insert(taskTags)
      .values(userTagRows.map((t) => ({ taskId, tagId: t.id })))
      .onConflictDoNothing();
  }
}

// ============================================================================
// AUTHENTICATION ROUTES
// ============================================================================

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Please enter a valid email address').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

apiRouter.post('/auth/register', async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in instead.' });
      return;
    }

    const passwordHash = hashPassword(parsed.data.password);
    const uid = `local:${crypto.randomUUID()}`;

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        name: parsed.data.name,
        passwordHash,
      })
      .returning();

    await ensureUserDefaults(created.id);

    const token = signSessionToken({ userId: created.id, uid: created.uid, email: created.email });
    setSessionCookie(res, token);

    res.status(201).json({
      token,
      user: {
        id: created.id,
        uid: created.uid,
        email: created.email,
        name: created.name,
        avatarUrl: created.avatarUrl,
        hasPassword: true,
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Could not create account. Please try again.' });
  }
});

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

apiRouter.post('/auth/login', async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!user || !user.passwordHash || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    await ensureUserDefaults(user.id);
    const token = signSessionToken({ userId: user.id, uid: user.uid, email: user.email });
    setSessionCookie(res, token);

    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        email: user.email,
        name: user.name,
        avatarUrl: user.avatarUrl,
        hasPassword: true,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

apiRouter.post('/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ user: req.dbUser });
});

// ============================================================================
// WORKSPACE BOOTSTRAP
// ============================================================================

apiRouter.get('/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    await ensureUserDefaults(userId);
    const syncedNotifications = await syncUserNotifications(userId);

    const [
      settingsRows,
      categoryRows,
      projectRows,
      taskRows,
      tagRows,
      habitRows,
      habitLogRows,
      focusRows,
      subjectRows,
      topicRows,
      studyLogRows,
    ] = await Promise.all([
      db.select().from(userSettings).where(eq(userSettings.userId, userId)).limit(1),
      db.select().from(categories).where(eq(categories.userId, userId)).orderBy(asc(categories.id)),
      db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.createdAt)),
      db
        .select()
        .from(tasks)
        .where(eq(tasks.userId, userId))
        .orderBy(asc(tasks.position), desc(tasks.createdAt)),
      db.select().from(tags).where(eq(tags.userId, userId)).orderBy(asc(tags.name)),
      db.select().from(habits).where(eq(habits.userId, userId)).orderBy(asc(habits.createdAt)),
      db.select().from(habitLogs).where(eq(habitLogs.userId, userId)).orderBy(desc(habitLogs.logDate)),
      db
        .select()
        .from(focusSessions)
        .where(eq(focusSessions.userId, userId))
        .orderBy(desc(focusSessions.completedAt))
        .limit(200),
      db
        .select()
        .from(studySubjects)
        .where(eq(studySubjects.userId, userId))
        .orderBy(asc(studySubjects.createdAt)),
      db
        .select()
        .from(studyTopics)
        .where(eq(studyTopics.userId, userId))
        .orderBy(asc(studyTopics.chapter), asc(studyTopics.id)),
      db
        .select()
        .from(studyLogs)
        .where(eq(studyLogs.userId, userId))
        .orderBy(desc(studyLogs.logDate))
        .limit(300),
    ]);

    const hydratedTasks = await hydrateTasks(userId, taskRows);

    const logsByHabit = new Map<number, typeof habitLogRows>();
    for (const log of habitLogRows) {
      const list = logsByHabit.get(log.habitId) ?? [];
      list.push(log);
      logsByHabit.set(log.habitId, list);
    }

    const hydratedHabits = habitRows.map((h) => ({
      ...h,
      logs: logsByHabit.get(h.id) ?? [],
    }));

    const topicsBySubject = new Map<number, typeof topicRows>();
    for (const topic of topicRows) {
      const list = topicsBySubject.get(topic.subjectId) ?? [];
      list.push(topic);
      topicsBySubject.set(topic.subjectId, list);
    }

    const hydratedSubjects = subjectRows.map((s) => ({
      ...s,
      topics: topicsBySubject.get(s.id) ?? [],
    }));

    res.json({
      user: req.dbUser,
      settings: settingsRows[0],
      categories: categoryRows,
      projects: projectRows,
      tasks: hydratedTasks,
      tags: tagRows,
      habits: hydratedHabits,
      focusSessions: focusRows,
      studySubjects: hydratedSubjects,
      studyLogs: studyLogRows,
      notifications: syncedNotifications,
    });
  } catch (error) {
    console.error('Bootstrap error:', error);
    res.status(500).json({ error: 'Failed to load workspace data.' });
  }
});

// ============================================================================
// TASKS & SUBTASKS
// ============================================================================

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required').max(240),
  description: z.string().max(4000).optional().default(''),
  notes: z.string().max(10000).optional().default(''),
  attachments: z.array(attachmentSchema).max(20).optional().default([]),
  status: z.enum(['todo', 'in_progress', 'completed']).optional().default('todo'),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  startDate: dateStringSchema,
  dueDate: dateStringSchema,
  reminderAt: z.string().max(64).nullable().optional(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).optional().default('none'),
  categoryId: z.number().int().positive().nullable().optional(),
  projectId: z.number().int().positive().nullable().optional(),
  subtasks: z.array(z.string().trim().min(1).max(200)).max(50).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional().default([]),
});

apiRouter.post('/tasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task payload' });
      return;
    }

    const data = parsed.data;

    // Verify categoryId / projectId ownership if provided
    if (data.categoryId) {
      const [cat] = await db
        .select({ id: categories.id })
        .from(categories)
        .where(and(eq(categories.id, data.categoryId), eq(categories.userId, userId)))
        .limit(1);
      if (!cat) {
        res.status(400).json({ error: 'Selected category not found.' });
        return;
      }
    }
    if (data.projectId) {
      const [proj] = await db
        .select({ id: projects.id })
        .from(projects)
        .where(and(eq(projects.id, data.projectId), eq(projects.userId, userId)))
        .limit(1);
      if (!proj) {
        res.status(400).json({ error: 'Selected project not found.' });
        return;
      }
    }

    const [created] = await db
      .insert(tasks)
      .values({
        userId,
        title: data.title,
        description: data.description,
        notes: data.notes,
        attachments: data.attachments as TaskAttachment[],
        status: data.status,
        priority: data.priority,
        startDate: data.startDate ?? null,
        dueDate: data.dueDate ?? null,
        reminderAt: data.reminderAt ?? null,
        recurrence: data.recurrence,
        categoryId: data.categoryId ?? null,
        projectId: data.projectId ?? null,
        completedAt: data.status === 'completed' ? new Date() : null,
      })
      .returning();

    if (data.subtasks.length > 0) {
      await db.insert(subtasks).values(
        data.subtasks.map((title, idx) => ({
          taskId: created.id,
          userId,
          title,
          position: idx,
        })),
      );
    }

    if (data.tags.length > 0) {
      await syncTaskTags(userId, created.id, data.tags);
    }

    const [hydrated] = await hydrateTasks(userId, [created]);
    res.status(201).json({ task: hydrated });
  } catch (error) {
    console.error('Create task error:', error);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().max(4000).optional(),
  notes: z.string().max(10000).optional(),
  attachments: z.array(attachmentSchema).max(20).optional(),
  status: z.enum(['todo', 'in_progress', 'completed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  startDate: dateStringSchema,
  dueDate: dateStringSchema,
  reminderAt: z.string().max(64).nullable().optional(),
  recurrence: z.enum(['none', 'daily', 'weekly', 'monthly']).optional(),
  categoryId: z.number().int().positive().nullable().optional(),
  projectId: z.number().int().positive().nullable().optional(),
  position: z.number().int().min(0).optional(),
  tags: z.array(z.string().trim().min(1).max(32)).max(15).optional(),
});

apiRouter.patch('/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }

    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid task update' });
      return;
    }

    const [existing] = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const data = parsed.data;
    const updates: Partial<typeof tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.title !== undefined) updates.title = data.title;
    if (data.description !== undefined) updates.description = data.description;
    if (data.notes !== undefined) updates.notes = data.notes;
    if (data.attachments !== undefined) updates.attachments = data.attachments as TaskAttachment[];
    if (data.priority !== undefined) updates.priority = data.priority;
    if (data.startDate !== undefined) updates.startDate = data.startDate;
    if (data.dueDate !== undefined) updates.dueDate = data.dueDate;
    if (data.reminderAt !== undefined) updates.reminderAt = data.reminderAt;
    if (data.recurrence !== undefined) updates.recurrence = data.recurrence;
    if (data.categoryId !== undefined) updates.categoryId = data.categoryId;
    if (data.projectId !== undefined) updates.projectId = data.projectId;
    if (data.position !== undefined) updates.position = data.position;

    const transitioningToCompleted =
      data.status === 'completed' && existing.status !== 'completed';

    if (data.status !== undefined) {
      updates.status = data.status;
      if (data.status === 'completed') {
        updates.completedAt = existing.completedAt ?? new Date();
      } else {
        updates.completedAt = null;
      }
    }

    const [updated] = await db
      .update(tasks)
      .set(updates)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning();

    if (data.tags !== undefined) {
      await syncTaskTags(userId, id, data.tags);
    }

    let recurringHydrated = null;
    const effectiveRecurrence = updated.recurrence;
    if (transitioningToCompleted && effectiveRecurrence !== 'none') {
      const nextDueDate = computeNextRecurrenceDate(updated.dueDate, effectiveRecurrence);
      const [nextTask] = await db
        .insert(tasks)
        .values({
          userId,
          title: updated.title,
          description: updated.description,
          notes: updated.notes,
          attachments: updated.attachments,
          status: 'todo',
          priority: updated.priority,
          startDate: nextDueDate,
          dueDate: nextDueDate,
          recurrence: effectiveRecurrence,
          categoryId: updated.categoryId,
          projectId: updated.projectId,
        })
        .returning();

      // Copy tags and reset subtasks for next occurrence
      const [existingSubs, existingTags] = await Promise.all([
        db.select().from(subtasks).where(eq(subtasks.taskId, id)),
        db.select().from(taskTags).where(eq(taskTags.taskId, id)),
      ]);
      if (existingSubs.length > 0) {
        await db.insert(subtasks).values(
          existingSubs.map((s) => ({
            taskId: nextTask.id,
            userId,
            title: s.title,
            isCompleted: false,
            position: s.position,
          })),
        );
      }
      if (existingTags.length > 0) {
        await db
          .insert(taskTags)
          .values(existingTags.map((tt) => ({ taskId: nextTask.id, tagId: tt.tagId })))
          .onConflictDoNothing();
      }
      const [hydratedNext] = await hydrateTasks(userId, [nextTask]);
      recurringHydrated = hydratedNext;
    }

    const [hydrated] = await hydrateTasks(userId, [updated]);
    res.json({ task: hydrated, recurringTask: recurringHydrated });
  } catch (error) {
    console.error('Update task error:', error);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

apiRouter.delete('/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }

    const deleted = await db
      .delete(tasks)
      .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
      .returning({ id: tasks.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete task error:', error);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

apiRouter.post('/tasks/:id/subtasks', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const taskId = parseIntParam(req.params['id']);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID' });
      return;
    }

    const parsed = z.object({ title: z.string().trim().min(1).max(200) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Subtask title is required' });
      return;
    }

    const [ownerTask] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
      .limit(1);

    if (!ownerTask) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }

    const [created] = await db
      .insert(subtasks)
      .values({
        taskId,
        userId,
        title: parsed.data.title,
      })
      .returning();

    res.status(201).json({ subtask: created });
  } catch (error) {
    console.error('Create subtask error:', error);
    res.status(500).json({ error: 'Failed to add subtask.' });
  }
});

apiRouter.patch('/subtasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }

    const parsed = z
      .object({
        title: z.string().trim().min(1).max(200).optional(),
        isCompleted: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid subtask update' });
      return;
    }

    const [updated] = await db
      .update(subtasks)
      .set(parsed.data)
      .where(and(eq(subtasks.id, id), eq(subtasks.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Subtask not found' });
      return;
    }

    res.json({ subtask: updated });
  } catch (error) {
    console.error('Update subtask error:', error);
    res.status(500).json({ error: 'Failed to update subtask.' });
  }
});

apiRouter.delete('/subtasks/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid subtask ID' });
      return;
    }

    const deleted = await db
      .delete(subtasks)
      .where(and(eq(subtasks.id, id), eq(subtasks.userId, userId)))
      .returning({ id: subtasks.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Subtask not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete subtask error:', error);
    res.status(500).json({ error: 'Failed to delete subtask.' });
  }
});

// ============================================================================
// CATEGORIES
// ============================================================================

const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color').default('#4F46E5'),
});

apiRouter.post('/categories', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category' });
      return;
    }

    const [created] = await db
      .insert(categories)
      .values({
        userId,
        name: parsed.data.name,
        color: parsed.data.color,
        isDefault: false,
      })
      .returning();

    res.status(201).json({ category: created });
  } catch (error: unknown) {
    const err = error as { code?: string };
    if (err?.code === '23505') {
      res.status(409).json({ error: 'A category with that name already exists.' });
      return;
    }
    console.error('Create category error:', error);
    res.status(500).json({ error: 'Failed to create category.' });
  }
});

apiRouter.patch('/categories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid category ID' });
      return;
    }

    const parsed = categorySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category update' });
      return;
    }

    const [updated] = await db
      .update(categories)
      .set(parsed.data)
      .where(and(eq(categories.id, id), eq(categories.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    res.json({ category: updated });
  } catch (error) {
    console.error('Update category error:', error);
    res.status(500).json({ error: 'Failed to update category.' });
  }
});

apiRouter.delete('/categories/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid category ID' });
      return;
    }

    const deleted = await db
      .delete(categories)
      .where(and(eq(categories.id, id), eq(categories.userId, userId)))
      .returning({ id: categories.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete category error:', error);
    res.status(500).json({ error: 'Failed to delete category.' });
  }
});

// ============================================================================
// PROJECTS
// ============================================================================

const projectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required').max(120),
  description: z.string().max(2000).optional().default(''),
  startDate: dateStringSchema,
  deadline: dateStringSchema,
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#4F46E5'),
  status: z.enum(['active', 'on_hold', 'completed', 'archived']).optional().default('active'),
});

apiRouter.post('/projects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project' });
      return;
    }

    const [created] = await db
      .insert(projects)
      .values({
        userId,
        name: parsed.data.name,
        description: parsed.data.description,
        startDate: parsed.data.startDate ?? null,
        deadline: parsed.data.deadline ?? null,
        color: parsed.data.color,
        status: parsed.data.status,
      })
      .returning();

    res.status(201).json({ project: created });
  } catch (error) {
    console.error('Create project error:', error);
    res.status(500).json({ error: 'Failed to create project.' });
  }
});

apiRouter.patch('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const parsed = projectSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project update' });
      return;
    }

    const [updated] = await db
      .update(projects)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ project: updated });
  } catch (error) {
    console.error('Update project error:', error);
    res.status(500).json({ error: 'Failed to update project.' });
  }
});

apiRouter.delete('/projects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid project ID' });
      return;
    }

    const deleted = await db
      .delete(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning({ id: projects.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete project error:', error);
    res.status(500).json({ error: 'Failed to delete project.' });
  }
});

// ============================================================================
// STUDY PLANNER
// ============================================================================

const subjectSchema = z.object({
  name: z.string().trim().min(1, 'Subject name is required').max(120),
  description: z.string().max(1000).optional().default(''),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#4F46E5'),
  examDate: dateStringSchema,
  targetHoursPerDay: z.number().min(0.25).max(16).optional().default(2),
});

apiRouter.post('/study/subjects', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = subjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid subject' });
      return;
    }

    const [created] = await db
      .insert(studySubjects)
      .values({
        userId,
        name: parsed.data.name,
        description: parsed.data.description,
        color: parsed.data.color,
        examDate: parsed.data.examDate ?? null,
        targetHoursPerDay: parsed.data.targetHoursPerDay,
      })
      .returning();

    res.status(201).json({ subject: { ...created, topics: [] } });
  } catch (error) {
    console.error('Create subject error:', error);
    res.status(500).json({ error: 'Failed to create subject.' });
  }
});

apiRouter.patch('/study/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid subject ID' });
      return;
    }

    const parsed = subjectSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid subject update' });
      return;
    }

    const [updated] = await db
      .update(studySubjects)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(studySubjects.id, id), eq(studySubjects.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    res.json({ subject: updated });
  } catch (error) {
    console.error('Update subject error:', error);
    res.status(500).json({ error: 'Failed to update subject.' });
  }
});

apiRouter.delete('/study/subjects/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid subject ID' });
      return;
    }

    const deleted = await db
      .delete(studySubjects)
      .where(and(eq(studySubjects.id, id), eq(studySubjects.userId, userId)))
      .returning({ id: studySubjects.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete subject error:', error);
    res.status(500).json({ error: 'Failed to delete subject.' });
  }
});

const topicSchema = z.object({
  subjectId: z.number().int().positive(),
  chapter: z.string().trim().min(1, 'Chapter is required').max(120),
  title: z.string().trim().min(1, 'Topic title is required').max(200),
  status: z.enum(['not_started', 'in_progress', 'completed', 'needs_revision']).optional().default('not_started'),
  studyHoursLogged: z.number().min(0).max(1000).optional().default(0),
  nextRevisionDate: dateStringSchema,
  notes: z.string().max(4000).optional().default(''),
});

apiRouter.post('/study/topics', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = topicSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study topic' });
      return;
    }

    const [subject] = await db
      .select({ id: studySubjects.id })
      .from(studySubjects)
      .where(and(eq(studySubjects.id, parsed.data.subjectId), eq(studySubjects.userId, userId)))
      .limit(1);

    if (!subject) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }

    const [created] = await db
      .insert(studyTopics)
      .values({
        subjectId: parsed.data.subjectId,
        userId,
        chapter: parsed.data.chapter,
        title: parsed.data.title,
        status: parsed.data.status,
        studyHoursLogged: parsed.data.studyHoursLogged,
        nextRevisionDate: parsed.data.nextRevisionDate ?? null,
        notes: parsed.data.notes,
        completedAt: parsed.data.status === 'completed' ? new Date() : null,
      })
      .returning();

    res.status(201).json({ topic: created });
  } catch (error) {
    console.error('Create topic error:', error);
    res.status(500).json({ error: 'Failed to create study topic.' });
  }
});

apiRouter.patch('/study/topics/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid topic ID' });
      return;
    }

    const parsed = topicSchema.omit({ subjectId: true }).partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid topic update' });
      return;
    }

    const updates: Partial<typeof studyTopics.$inferInsert> = {
      ...parsed.data,
      updatedAt: new Date(),
    };
    if (parsed.data.status === 'completed') {
      updates.completedAt = new Date();
    } else if (parsed.data.status) {
      updates.completedAt = null;
    }

    const [updated] = await db
      .update(studyTopics)
      .set(updates)
      .where(and(eq(studyTopics.id, id), eq(studyTopics.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Topic not found' });
      return;
    }
    res.json({ topic: updated });
  } catch (error) {
    console.error('Update topic error:', error);
    res.status(500).json({ error: 'Failed to update topic.' });
  }
});

apiRouter.delete('/study/topics/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid topic ID' });
      return;
    }

    const deleted = await db
      .delete(studyTopics)
      .where(and(eq(studyTopics.id, id), eq(studyTopics.userId, userId)))
      .returning({ id: studyTopics.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Topic not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete topic error:', error);
    res.status(500).json({ error: 'Failed to delete topic.' });
  }
});

const studyLogSchema = z.object({
  subjectId: z.number().int().positive(),
  topicId: z.number().int().positive().nullable().optional(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  hours: z.number().min(0.1).max(24),
  notes: z.string().max(1000).optional().default(''),
});

apiRouter.post('/study/logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = studyLogSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study log' });
      return;
    }

    const [subject] = await db
      .select({ id: studySubjects.id })
      .from(studySubjects)
      .where(and(eq(studySubjects.id, parsed.data.subjectId), eq(studySubjects.userId, userId)))
      .limit(1);

    if (!subject) {
      res.status(404).json({ error: 'Subject not found' });
      return;
    }

    const [created] = await db
      .insert(studyLogs)
      .values({
        userId,
        subjectId: parsed.data.subjectId,
        topicId: parsed.data.topicId ?? null,
        logDate: parsed.data.logDate,
        hours: parsed.data.hours,
        notes: parsed.data.notes,
      })
      .returning();

    let updatedTopic = null;
    if (parsed.data.topicId) {
      const [topic] = await db
        .select()
        .from(studyTopics)
        .where(and(eq(studyTopics.id, parsed.data.topicId), eq(studyTopics.userId, userId)))
        .limit(1);
      if (topic) {
        const [t] = await db
          .update(studyTopics)
          .set({
            studyHoursLogged: Number((topic.studyHoursLogged + parsed.data.hours).toFixed(2)),
            updatedAt: new Date(),
          })
          .where(eq(studyTopics.id, topic.id))
          .returning();
        updatedTopic = t;
      }
    }

    res.status(201).json({ log: created, topic: updatedTopic });
  } catch (error) {
    console.error('Create study log error:', error);
    res.status(500).json({ error: 'Failed to log study session.' });
  }
});

// ============================================================================
// POMODORO FOCUS SESSIONS
// ============================================================================

const focusSessionSchema = z.object({
  taskId: z.number().int().positive().nullable().optional(),
  mode: z.enum(['focus', 'short_break', 'long_break']).default('focus'),
  durationMinutes: z.number().int().min(1).max(180),
});

apiRouter.post('/focus-sessions', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = focusSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid focus session' });
      return;
    }

    if (parsed.data.taskId) {
      const [task] = await db
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.id, parsed.data.taskId), eq(tasks.userId, userId)))
        .limit(1);
      if (!task) {
        res.status(404).json({ error: 'Linked task not found' });
        return;
      }
    }

    const [created] = await db
      .insert(focusSessions)
      .values({
        userId,
        taskId: parsed.data.taskId ?? null,
        mode: parsed.data.mode,
        durationMinutes: parsed.data.durationMinutes,
      })
      .returning();

    res.status(201).json({ session: created });
  } catch (error) {
    console.error('Create focus session error:', error);
    res.status(500).json({ error: 'Failed to save focus session.' });
  }
});

// ============================================================================
// HABITS & LOGS
// ============================================================================

const habitSchema = z.object({
  name: z.string().trim().min(1, 'Habit name is required').max(100),
  description: z.string().max(400).optional().default(''),
  frequency: z.enum(['daily', 'weekly']).default('daily'),
  targetPerWeek: z.number().int().min(1).max(7).default(7),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#16A34A'),
});

apiRouter.post('/habits', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = habitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid habit' });
      return;
    }

    const [created] = await db
      .insert(habits)
      .values({
        userId,
        ...parsed.data,
      })
      .returning();

    res.status(201).json({ habit: { ...created, logs: [] } });
  } catch (error) {
    console.error('Create habit error:', error);
    res.status(500).json({ error: 'Failed to create habit.' });
  }
});

apiRouter.patch('/habits/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid habit ID' });
      return;
    }

    const parsed = habitSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid habit update' });
      return;
    }

    const [updated] = await db
      .update(habits)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(and(eq(habits.id, id), eq(habits.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Habit not found' });
      return;
    }
    res.json({ habit: updated });
  } catch (error) {
    console.error('Update habit error:', error);
    res.status(500).json({ error: 'Failed to update habit.' });
  }
});

apiRouter.delete('/habits/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid habit ID' });
      return;
    }

    const deleted = await db
      .delete(habits)
      .where(and(eq(habits.id, id), eq(habits.userId, userId)))
      .returning({ id: habits.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Habit not found' });
      return;
    }
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete habit error:', error);
    res.status(500).json({ error: 'Failed to delete habit.' });
  }
});

apiRouter.post('/habits/:id/toggle', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const habitId = parseIntParam(req.params['id']);
    if (!habitId) {
      res.status(400).json({ error: 'Invalid habit ID' });
      return;
    }

    const parsed = z.object({ logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid YYYY-MM-DD logDate is required' });
      return;
    }

    const [ownerHabit] = await db
      .select({ id: habits.id })
      .from(habits)
      .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
      .limit(1);

    if (!ownerHabit) {
      res.status(404).json({ error: 'Habit not found' });
      return;
    }

    const [existing] = await db
      .select()
      .from(habitLogs)
      .where(and(eq(habitLogs.habitId, habitId), eq(habitLogs.logDate, parsed.data.logDate)))
      .limit(1);

    if (existing) {
      await db.delete(habitLogs).where(eq(habitLogs.id, existing.id));
      res.json({ completed: false, logDate: parsed.data.logDate });
      return;
    }

    const [created] = await db
      .insert(habitLogs)
      .values({
        habitId,
        userId,
        logDate: parsed.data.logDate,
        completed: true,
      })
      .returning();

    res.json({ completed: true, log: created });
  } catch (error) {
    console.error('Toggle habit error:', error);
    res.status(500).json({ error: 'Failed to update habit log.' });
  }
});

// ============================================================================
// NOTIFICATIONS
// ============================================================================

apiRouter.post('/notifications/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await syncUserNotifications(req.dbUser!.id);
    res.json({ notifications: list });
  } catch (error) {
    console.error('Sync notifications error:', error);
    res.status(500).json({ error: 'Failed to refresh notifications.' });
  }
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID' });
      return;
    }

    const [updated] = await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Notification not found' });
      return;
    }
    res.json({ notification: updated });
  } catch (error) {
    console.error('Mark notification read error:', error);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

apiRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.userId, req.dbUser!.id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Mark all read error:', error);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

apiRouter.delete('/notifications/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const id = parseIntParam(req.params['id']);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID' });
      return;
    }

    await db
      .delete(notifications)
      .where(and(eq(notifications.id, id), eq(notifications.userId, userId)));
    res.json({ ok: true, id });
  } catch (error) {
    console.error('Delete notification error:', error);
    res.status(500).json({ error: 'Failed to dismiss notification.' });
  }
});

// ============================================================================
// PROFILE, PASSWORD, SETTINGS & EXPORT
// ============================================================================

const handleUpdateProfile = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = z.object({ name: z.string().trim().min(2).max(80) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Name must be between 2 and 80 characters.' });
      return;
    }

    const [updated] = await db
      .update(users)
      .set({ name: parsed.data.name, updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();

    res.json({
      user: {
        id: updated.id,
        uid: updated.uid,
        email: updated.email,
        name: updated.name,
        avatarUrl: updated.avatarUrl,
        hasPassword: Boolean(updated.passwordHash),
      },
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
};

apiRouter.patch('/profile', requireAuth, handleUpdateProfile);
apiRouter.post('/profile', requireAuth, handleUpdateProfile);

apiRouter.post('/profile/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(8, 'New password must be at least 8 characters').max(128),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input' });
      return;
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    if (user.passwordHash) {
      if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
    }

    const nextHash = hashPassword(parsed.data.newPassword);
    await db
      .update(users)
      .set({ passwordHash: nextHash, updatedAt: new Date() })
      .where(eq(users.id, userId));

    res.json({ ok: true, hasPassword: true });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

const settingsUpdateSchema = z.object({
  theme: z.enum(['light', 'dark']).optional(),
  defaultPriority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  pomodoroFocusMinutes: z.number().int().min(5).max(120).optional(),
  pomodoroShortBreakMinutes: z.number().int().min(1).max(30).optional(),
  pomodoroLongBreakMinutes: z.number().int().min(5).max(60).optional(),
  weekStartsOn: z.union([z.literal(0), z.literal(1)]).optional(),
  notifyDeadlines: z.boolean().optional(),
  notifyOverdue: z.boolean().optional(),
  notifyDaily: z.boolean().optional(),
  notifyStudy: z.boolean().optional(),
  browserNotifications: z.boolean().optional(),
});

const handleUpdateSettings = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = settingsUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
      return;
    }

    await ensureUserDefaults(userId);
    const [updated] = await db
      .update(userSettings)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(userSettings.userId, userId))
      .returning();

    res.json({ settings: updated });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
};

apiRouter.patch('/settings', requireAuth, handleUpdateSettings);
apiRouter.post('/settings', requireAuth, handleUpdateSettings);

apiRouter.get('/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [
      categoryRows,
      projectRows,
      taskRows,
      habitRows,
      habitLogRows,
      focusRows,
      subjectRows,
      topicRows,
      studyLogRows,
    ] = await Promise.all([
      db.select().from(categories).where(eq(categories.userId, userId)),
      db.select().from(projects).where(eq(projects.userId, userId)),
      db.select().from(tasks).where(eq(tasks.userId, userId)),
      db.select().from(habits).where(eq(habits.userId, userId)),
      db.select().from(habitLogs).where(eq(habitLogs.userId, userId)),
      db.select().from(focusSessions).where(eq(focusSessions.userId, userId)),
      db.select().from(studySubjects).where(eq(studySubjects.userId, userId)),
      db.select().from(studyTopics).where(eq(studyTopics.userId, userId)),
      db.select().from(studyLogs).where(eq(studyLogs.userId, userId)),
    ]);

    const hydratedTasks = await hydrateTasks(userId, taskRows);

    res.json({
      exportedAt: new Date().toISOString(),
      account: {
        name: req.dbUser!.name,
        email: req.dbUser!.email,
      },
      categories: categoryRows,
      projects: projectRows,
      tasks: hydratedTasks,
      habits: habitRows,
      habitLogs: habitLogRows,
      focusSessions: focusRows,
      studySubjects: subjectRows,
      studyTopics: topicRows,
      studyLogs: studyLogRows,
    });
  } catch (error) {
    console.error('Export error:', error);
    res.status(500).json({ error: 'Failed to export workspace data.' });
  }
});

// ============================================================================
// AI NATURAL-LANGUAGE QUICK ADD
// ============================================================================

apiRouter.post('/ai/parse-task', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const parsed = z
      .object({
        text: z.string().trim().min(2, 'Enter a task phrase to parse').max(400),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
      return;
    }

    const userCats = await db
      .select({ name: categories.name })
      .from(categories)
      .where(eq(categories.userId, userId));

    const todayIso = parsed.data.today || format(new Date(), 'yyyy-MM-dd');
    const result = await parseNaturalLanguageTask(
      parsed.data.text,
      todayIso,
      userCats.map((c) => c.name),
    );

    res.json({ parsed: result });
  } catch (error: unknown) {
    console.error('AI parse task error:', error);
    const message =
      error instanceof Error ? error.message : 'Unable to parse task with AI right now.';
    res.status(502).json({ error: message });
  }
});

// ============================================================================
// TASKFLOW 2.0 AI PRODUCTIVITY ASSISTANT ROUTES
// ============================================================================

apiRouter.use('/ai', aiRouter);

