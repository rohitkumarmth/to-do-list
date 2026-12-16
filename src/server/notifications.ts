import { addDays, format } from 'date-fns';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  notifications,
  studySubjects,
  studyTopics,
  tasks,
  userSettings,
} from '../db/schema.ts';

export async function syncUserNotifications(userId: number) {
  try {
    const todayStr = format(new Date(), 'yyyy-MM-dd');
    const tomorrowStr = format(addDays(new Date(), 1), 'yyyy-MM-dd');
    const inThreeDaysStr = format(addDays(new Date(), 3), 'yyyy-MM-dd');

    const [settingsRow] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);

    const notifyOverdue = settingsRow?.notifyOverdue ?? true;
    const notifyDeadlines = settingsRow?.notifyDeadlines ?? true;
    const notifyDaily = settingsRow?.notifyDaily ?? true;
    const notifyStudy = settingsRow?.notifyStudy ?? true;

    const pendingTasks = await db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), ne(tasks.status, 'completed')));

    const toInsert: Array<{
      userId: number;
      dedupeKey: string;
      type: string;
      title: string;
      message: string;
      entityType: string;
      entityId: number | null;
    }> = [];

    let dueTodayCount = 0;

    for (const task of pendingTasks) {
      if (task.dueDate) {
        if (task.dueDate < todayStr && notifyOverdue) {
          toInsert.push({
            userId,
            dedupeKey: `overdue:task:${task.id}:${todayStr}`,
            type: 'overdue',
            title: `Overdue: ${task.title}`,
            message: `Deadline passed on ${task.dueDate}. Reschedule or complete this task.`,
            entityType: 'task',
            entityId: task.id,
          });
        } else if (task.dueDate === todayStr) {
          dueTodayCount += 1;
          if (notifyDeadlines) {
            toInsert.push({
              userId,
              dedupeKey: `deadline:today:task:${task.id}:${todayStr}`,
              type: 'deadline',
              title: `Due today: ${task.title}`,
              message: `Scheduled for today with ${task.priority} priority.`,
              entityType: 'task',
              entityId: task.id,
            });
          }
        } else if (task.dueDate === tomorrowStr && notifyDeadlines) {
          toInsert.push({
            userId,
            dedupeKey: `deadline:tomorrow:task:${task.id}:${tomorrowStr}`,
            type: 'deadline',
            title: `Upcoming tomorrow: ${task.title}`,
            message: `Due on ${task.dueDate}. Plan ahead to finish on time.`,
            entityType: 'task',
            entityId: task.id,
          });
        }
      }

      if (task.reminderAt) {
        const reminderDate = new Date(task.reminderAt);
        if (!Number.isNaN(reminderDate.getTime()) && reminderDate.getTime() <= Date.now()) {
          toInsert.push({
            userId,
            dedupeKey: `reminder:task:${task.id}:${task.reminderAt}`,
            type: 'reminder',
            title: `Reminder: ${task.title}`,
            message: task.description || 'Scheduled task reminder triggered.',
            entityType: 'task',
            entityId: task.id,
          });
        }
      }
    }

    if (notifyDaily && dueTodayCount > 0) {
      toInsert.push({
        userId,
        dedupeKey: `daily:digest:${todayStr}`,
        type: 'daily',
        title: `${dueTodayCount} task${dueTodayCount === 1 ? '' : 's'} scheduled for today`,
        message: 'Review My Day to prioritize your key work and focus blocks.',
        entityType: 'view',
        entityId: null,
      });
    }

    if (notifyStudy) {
      const topics = await db
        .select()
        .from(studyTopics)
        .where(eq(studyTopics.userId, userId));

      for (const topic of topics) {
        if (
          topic.nextRevisionDate &&
          topic.nextRevisionDate <= todayStr &&
          topic.status !== 'completed'
        ) {
          toInsert.push({
            userId,
            dedupeKey: `study:revision:${topic.id}:${todayStr}`,
            type: 'study',
            title: `Revision due: ${topic.title}`,
            message: `Chapter "${topic.chapter}" was scheduled for revision on ${topic.nextRevisionDate}.`,
            entityType: 'study_topic',
            entityId: topic.id,
          });
        }
      }

      const subjects = await db
        .select()
        .from(studySubjects)
        .where(eq(studySubjects.userId, userId));

      for (const subject of subjects) {
        if (subject.examDate && subject.examDate >= todayStr && subject.examDate <= inThreeDaysStr) {
          toInsert.push({
            userId,
            dedupeKey: `study:exam:${subject.id}:${subject.examDate}`,
            type: 'study',
            title: `Upcoming exam: ${subject.name}`,
            message: `Exam scheduled on ${subject.examDate}. Review pending chapters in Study Planner.`,
            entityType: 'study_subject',
            entityId: subject.id,
          });
        }
      }
    }

    if (toInsert.length > 0) {
      await db
        .insert(notifications)
        .values(toInsert)
        .onConflictDoNothing({
          target: [notifications.userId, notifications.dedupeKey],
        });
    }

    return await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(50);
  } catch (error) {
    console.error('Failed to sync notifications:', error);
    return [];
  }
}
