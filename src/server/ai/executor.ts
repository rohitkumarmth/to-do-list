import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  aiMessages,
  categories,
  projects,
  studySubjects,
  studyTopics,
  tasks,
} from '../../db/schema.ts';
import { logAiUsage } from './context.ts';

export const proposedActionSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum([
    'create_task',
    'update_task',
    'delete_task',
    'create_project',
    'create_study_topic',
  ]),
  label: z.string().max(240).optional().default(''),
  rationale: z.string().max(600).optional().default(''),
  isDestructive: z.boolean().optional(),
  taskId: z.number().int().positive().optional(),
  title: z.string().trim().min(1).max(240).optional(),
  description: z.string().max(4000).optional(),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  startDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  status: z.enum(['todo', 'in_progress', 'completed']).optional(),
  categoryName: z.string().max(80).nullable().optional(),
  projectName: z.string().max(120).nullable().optional(),
  projectDeadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
  projectColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  subjectName: z.string().max(120).optional(),
  chapter: z.string().max(120).optional(),
  nextRevisionDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional(),
});

export type ValidatedAiAction = z.infer<typeof proposedActionSchema>;

export interface ExecutionSummary {
  appliedIds: string[];
  results: Array<{ id: string; type: string; ok: boolean; detail: string }>;
}

export async function executeApprovedActions(params: {
  userId: number;
  conversationId?: number | null;
  messageId?: number | null;
  actions: ValidatedAiAction[];
}): Promise<ExecutionSummary> {
  const { userId, conversationId, messageId, actions } = params;

  const [userCategories, userProjects, userSubjects] = await Promise.all([
    db.select().from(categories).where(eq(categories.userId, userId)),
    db.select().from(projects).where(eq(projects.userId, userId)),
    db.select().from(studySubjects).where(eq(studySubjects.userId, userId)),
  ]);

  const categoryByName = new Map(userCategories.map((c) => [c.name.toLowerCase(), c.id]));
  const projectByName = new Map(userProjects.map((p) => [p.name.toLowerCase(), p.id]));
  const subjectByName = new Map(userSubjects.map((s) => [s.name.toLowerCase(), s.id]));

  // Execute create_project first so tasks in the same batch can link to the new project
  const ordered = [
    ...actions.filter((a) => a.type === 'create_project'),
    ...actions.filter((a) => a.type !== 'create_project'),
  ];

  const appliedIds: string[] = [];
  const results: Array<{ id: string; type: string; ok: boolean; detail: string }> = [];

  for (const act of ordered) {
    try {
      if (act.type === 'create_project') {
        const projName = (act.projectName || act.title || '').trim();
        if (!projName) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Missing project name' });
          continue;
        }
        const existingId = projectByName.get(projName.toLowerCase());
        if (existingId) {
          appliedIds.push(act.id);
          results.push({
            id: act.id,
            type: act.type,
            ok: true,
            detail: `Using existing project "${projName}"`,
          });
          continue;
        }
        const [createdProj] = await db
          .insert(projects)
          .values({
            userId,
            name: projName,
            description: act.description ?? '',
            deadline: act.projectDeadline ?? act.dueDate ?? null,
            color: act.projectColor ?? '#4F46E5',
            status: 'active',
          })
          .returning();
        projectByName.set(createdProj.name.toLowerCase(), createdProj.id);
        appliedIds.push(act.id);
        results.push({
          id: act.id,
          type: act.type,
          ok: true,
          detail: `Created project "${createdProj.name}"`,
        });
      } else if (act.type === 'create_task') {
        const taskTitle = (act.title || act.label || '').trim();
        if (!taskTitle) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Missing task title' });
          continue;
        }
        const catId = act.categoryName
          ? (categoryByName.get(act.categoryName.toLowerCase()) ?? null)
          : null;
        const projId = act.projectName
          ? (projectByName.get(act.projectName.toLowerCase()) ?? null)
          : null;

        const [createdTask] = await db
          .insert(tasks)
          .values({
            userId,
            title: taskTitle,
            description: act.description ?? '',
            status: act.status ?? 'todo',
            priority: act.priority ?? 'medium',
            startDate: act.startDate ?? null,
            dueDate: act.dueDate ?? null,
            categoryId: catId,
            projectId: projId,
            completedAt: act.status === 'completed' ? new Date() : null,
          })
          .returning();

        appliedIds.push(act.id);
        results.push({
          id: act.id,
          type: act.type,
          ok: true,
          detail: `Created task "${createdTask.title}"`,
        });
      } else if (act.type === 'update_task') {
        if (!act.taskId) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Missing taskId' });
          continue;
        }
        const [existing] = await db
          .select()
          .from(tasks)
          .where(and(eq(tasks.id, act.taskId), eq(tasks.userId, userId)))
          .limit(1);

        if (!existing) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Task not found' });
          continue;
        }

        const updates: Partial<typeof tasks.$inferInsert> = {
          updatedAt: new Date(),
        };
        if (act.title) updates.title = act.title;
        if (act.description !== undefined) updates.description = act.description;
        if (act.dueDate !== undefined) updates.dueDate = act.dueDate;
        if (act.priority) updates.priority = act.priority;
        if (act.status) {
          updates.status = act.status;
          updates.completedAt = act.status === 'completed' ? existing.completedAt ?? new Date() : null;
        }
        if (act.categoryName) {
          const catId = categoryByName.get(act.categoryName.toLowerCase());
          if (catId) updates.categoryId = catId;
        }
        if (act.projectName) {
          const projId = projectByName.get(act.projectName.toLowerCase());
          if (projId) updates.projectId = projId;
        }

        const [updated] = await db
          .update(tasks)
          .set(updates)
          .where(and(eq(tasks.id, act.taskId), eq(tasks.userId, userId)))
          .returning();

        appliedIds.push(act.id);
        results.push({
          id: act.id,
          type: act.type,
          ok: true,
          detail: `Updated "${updated.title}"`,
        });
      } else if (act.type === 'delete_task') {
        if (!act.taskId) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Missing taskId' });
          continue;
        }
        const deleted = await db
          .delete(tasks)
          .where(and(eq(tasks.id, act.taskId), eq(tasks.userId, userId)))
          .returning({ title: tasks.title });

        if (deleted.length === 0) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Task not found' });
          continue;
        }
        appliedIds.push(act.id);
        results.push({
          id: act.id,
          type: act.type,
          ok: true,
          detail: `Deleted task "${deleted[0].title}"`,
        });
      } else if (act.type === 'create_study_topic') {
        const subjectName = (act.subjectName || 'General Studies').trim();
        let subjectId = subjectByName.get(subjectName.toLowerCase());
        if (!subjectId) {
          const [createdSubject] = await db
            .insert(studySubjects)
            .values({
              userId,
              name: subjectName,
              color: '#4F46E5',
              targetHoursPerDay: 2,
            })
            .returning();
          subjectId = createdSubject.id;
          subjectByName.set(subjectName.toLowerCase(), subjectId);
        }

        const topicTitle = (act.title || act.label || '').trim();
        if (!topicTitle) {
          results.push({ id: act.id, type: act.type, ok: false, detail: 'Missing topic title' });
          continue;
        }

        await db.insert(studyTopics).values({
          userId,
          subjectId,
          chapter: (act.chapter || 'Core Concepts').trim(),
          title: topicTitle,
          status: 'not_started',
          nextRevisionDate: act.nextRevisionDate ?? act.dueDate ?? null,
        });

        appliedIds.push(act.id);
        results.push({
          id: act.id,
          type: act.type,
          ok: true,
          detail: `Added topic "${topicTitle}" to ${subjectName}`,
        });
      }
    } catch (err) {
      console.error('Failed to execute approved AI action:', err);
      results.push({
        id: act.id,
        type: act.type,
        ok: false,
        detail: 'Execution failed',
      });
    }
  }

  // Update persisted message metadata if messageId was provided
  if (messageId) {
    const [msgRow] = await db
      .select()
      .from(aiMessages)
      .where(and(eq(aiMessages.id, messageId), eq(aiMessages.userId, userId)))
      .limit(1);
    if (msgRow && msgRow.metadata) {
      const meta = msgRow.metadata as Record<string, unknown>;
      const prevApplied = Array.isArray(meta.appliedActionIds)
        ? (meta.appliedActionIds as string[])
        : [];
      const mergedApplied = Array.from(new Set([...prevApplied, ...appliedIds]));
      const totalProposed = Array.isArray(meta.proposedActions)
        ? meta.proposedActions.length
        : appliedIds.length;
      const nextStatus =
        mergedApplied.length >= totalProposed ? 'applied' : 'partially_applied';

      await db
        .update(aiMessages)
        .set({
          metadata: {
            ...meta,
            appliedActionIds: mergedApplied,
            actionStatus: nextStatus,
          },
        })
        .where(and(eq(aiMessages.id, messageId), eq(aiMessages.userId, userId)));
    }
  }

  await logAiUsage({
    userId,
    conversationId,
    feature: 'action_execute',
    actionType: ordered.map((a) => a.type).slice(0, 3).join(',') || 'batch',
    status: appliedIds.length > 0 ? 'approved' : 'error',
    itemCount: appliedIds.length,
  });

  return { appliedIds, results };
}
