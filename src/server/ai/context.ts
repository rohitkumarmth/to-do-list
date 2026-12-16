import { format, startOfMonth, startOfWeek, subDays, subWeeks } from 'date-fns';
import { asc, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  aiActionLogs,
  aiUserPreferences,
  categories,
  focusSessions,
  habitLogs,
  habits,
  projects,
  studyLogs,
  studySubjects,
  studyTopics,
  tasks,
} from '../../db/schema.ts';

export interface WorkspaceAiContext {
  todayIso: string;
  dayOfWeek: string;
  preferences: {
    preferredWorkingHours: string;
    preferredStudyDurationMinutes: number;
    dailyProductivityGoal: string;
    taskOrganizationStyle: string;
    favoriteCategories: string[];
    customInstructions: string;
  };
  categories: Array<{ id: number; name: string }>;
  projects: Array<{
    id: number;
    name: string;
    status: string;
    deadline: string | null;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
  }>;
  tasks: Array<{
    id: number;
    title: string;
    description: string;
    status: string;
    priority: string;
    dueDate: string | null;
    startDate: string | null;
    categoryName: string | null;
    projectName: string | null;
    isOverdue: boolean;
    completedAt: string | null;
  }>;
  studySubjects: Array<{
    id: number;
    name: string;
    examDate: string | null;
    targetHoursPerDay: number;
    totalTopics: number;
    completedTopics: number;
    unfinishedTopics: Array<{ id: number; chapter: string; title: string; status: string; nextRevisionDate: string | null }>;
  }>;
  stats: {
    totalTasks: number;
    completedTasks: number;
    pendingTasks: number;
    overdueTasks: number;
    dueTodayTasks: number;
    completedThisWeek: number;
    completedLastWeek: number;
    completedThisMonth: number;
    tasksByDayLoad: Array<{ date: string; count: number; titles: string[] }>;
    categoryDistribution: Array<{ name: string; total: number; pending: number; completed: number }>;
    studyHoursThisWeek: number;
    studyHoursLastWeek: number;
    studyHoursTotal: number;
    focusMinutesThisWeek: number;
    focusMinutesLastWeek: number;
    focusSessionsThisWeek: number;
    habitConsistency30dPct: number;
    habitSummaries: Array<{ name: string; frequency: string; completionsLast30d: number }>;
  };
}

export async function getOrCreateAiPreferences(userId: number) {
  const existing = await db
    .select()
    .from(aiUserPreferences)
    .where(eq(aiUserPreferences.userId, userId))
    .limit(1);

  if (existing.length > 0) return existing[0];

  const [created] = await db
    .insert(aiUserPreferences)
    .values({ userId })
    .onConflictDoNothing({ target: aiUserPreferences.userId })
    .returning();

  if (created) return created;

  const [refetched] = await db
    .select()
    .from(aiUserPreferences)
    .where(eq(aiUserPreferences.userId, userId))
    .limit(1);
  return refetched;
}

export async function buildWorkspaceAiContext(
  userId: number,
  clientTodayIso?: string,
): Promise<WorkspaceAiContext> {
  const now = new Date();
  const todayIso =
    clientTodayIso && /^\d{4}-\d{2}-\d{2}$/.test(clientTodayIso)
      ? clientTodayIso
      : format(now, 'yyyy-MM-dd');
  const dayOfWeek = format(now, 'EEEE');

  const [
    prefs,
    catRows,
    projRows,
    taskRows,
    subjectRows,
    topicRows,
    studyLogRows,
    focusRows,
    habitRows,
    habitLogRows,
  ] = await Promise.all([
    getOrCreateAiPreferences(userId),
    db.select().from(categories).where(eq(categories.userId, userId)).orderBy(asc(categories.id)),
    db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.createdAt)),
    db.select().from(tasks).where(eq(tasks.userId, userId)).orderBy(desc(tasks.createdAt)),
    db.select().from(studySubjects).where(eq(studySubjects.userId, userId)).orderBy(asc(studySubjects.id)),
    db.select().from(studyTopics).where(eq(studyTopics.userId, userId)).orderBy(asc(studyTopics.id)),
    db.select().from(studyLogs).where(eq(studyLogs.userId, userId)).orderBy(desc(studyLogs.logDate)),
    db.select().from(focusSessions).where(eq(focusSessions.userId, userId)).orderBy(desc(focusSessions.completedAt)),
    db.select().from(habits).where(eq(habits.userId, userId)).orderBy(asc(habits.id)),
    db.select().from(habitLogs).where(eq(habitLogs.userId, userId)),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c.name]));
  const projMap = new Map(projRows.map((p) => [p.id, p.name]));

  const thisWeekStart = startOfWeek(now, { weekStartsOn: 1 });
  const lastWeekStart = subWeeks(thisWeekStart, 1);
  const thisMonthStart = startOfMonth(now);
  const thisWeekIso = format(thisWeekStart, 'yyyy-MM-dd');
  const lastWeekIso = format(lastWeekStart, 'yyyy-MM-dd');
  const thirtyDaysAgoIso = format(subDays(now, 30), 'yyyy-MM-dd');

  const mappedTasks = taskRows.map((t) => ({
    id: t.id,
    title: t.title,
    description: t.description.slice(0, 240),
    status: t.status,
    priority: t.priority,
    dueDate: t.dueDate,
    startDate: t.startDate,
    categoryName: t.categoryId ? (catMap.get(t.categoryId) ?? null) : null,
    projectName: t.projectId ? (projMap.get(t.projectId) ?? null) : null,
    isOverdue: t.status !== 'completed' && Boolean(t.dueDate && t.dueDate < todayIso),
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
  }));

  const pendingTasksList = mappedTasks.filter((t) => t.status !== 'completed');
  const completedTasksList = mappedTasks.filter((t) => t.status === 'completed');

  const completedThisWeek = completedTasksList.filter(
    (t) => t.completedAt && new Date(t.completedAt) >= thisWeekStart,
  ).length;
  const completedLastWeek = completedTasksList.filter(
    (t) =>
      t.completedAt &&
      new Date(t.completedAt) >= lastWeekStart &&
      new Date(t.completedAt) < thisWeekStart,
  ).length;
  const completedThisMonth = completedTasksList.filter(
    (t) => t.completedAt && new Date(t.completedAt) >= thisMonthStart,
  ).length;

  // Per-day pending workload
  const dayLoadMap = new Map<string, string[]>();
  for (const t of pendingTasksList) {
    if (!t.dueDate) continue;
    const list = dayLoadMap.get(t.dueDate) ?? [];
    list.push(t.title);
    dayLoadMap.set(t.dueDate, list);
  }
  const tasksByDayLoad = Array.from(dayLoadMap.entries())
    .map(([date, titles]) => ({ date, count: titles.length, titles }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // Category distribution
  const catDistMap = new Map<string, { total: number; pending: number; completed: number }>();
  for (const t of mappedTasks) {
    const key = t.categoryName ?? 'Uncategorized';
    const entry = catDistMap.get(key) ?? { total: 0, pending: 0, completed: 0 };
    entry.total += 1;
    if (t.status === 'completed') entry.completed += 1;
    else entry.pending += 1;
    catDistMap.set(key, entry);
  }
  const categoryDistribution = Array.from(catDistMap.entries())
    .map(([name, counts]) => ({ name, ...counts }))
    .sort((a, b) => b.total - a.total);

  // Study hours
  const studyHoursThisWeek = Number(
    studyLogRows
      .filter((l) => l.logDate >= thisWeekIso)
      .reduce((acc, l) => acc + l.hours, 0)
      .toFixed(2),
  );
  const studyHoursLastWeek = Number(
    studyLogRows
      .filter((l) => l.logDate >= lastWeekIso && l.logDate < thisWeekIso)
      .reduce((acc, l) => acc + l.hours, 0)
      .toFixed(2),
  );
  const studyHoursTotal = Number(
    studyLogRows.reduce((acc, l) => acc + l.hours, 0).toFixed(2),
  );

  // Focus sessions
  const focusOnly = focusRows.filter((f) => f.mode === 'focus');
  const focusThisWeekList = focusOnly.filter((f) => f.completedAt >= thisWeekStart);
  const focusLastWeekList = focusOnly.filter(
    (f) => f.completedAt >= lastWeekStart && f.completedAt < thisWeekStart,
  );
  const focusMinutesThisWeek = focusThisWeekList.reduce((acc, f) => acc + f.durationMinutes, 0);
  const focusMinutesLastWeek = focusLastWeekList.reduce((acc, f) => acc + f.durationMinutes, 0);

  // Habits 30-day consistency
  const recentHabitLogs = habitLogRows.filter((l) => l.completed && l.logDate >= thirtyDaysAgoIso);
  const logsByHabit = new Map<number, number>();
  for (const l of recentHabitLogs) {
    logsByHabit.set(l.habitId, (logsByHabit.get(l.habitId) ?? 0) + 1);
  }
  const habitSummaries = habitRows.map((h) => ({
    name: h.name,
    frequency: h.frequency,
    completionsLast30d: logsByHabit.get(h.id) ?? 0,
  }));
  const habitConsistency30dPct =
    habitRows.length > 0
      ? Math.round((recentHabitLogs.length / (habitRows.length * 30)) * 100)
      : 0;

  // Projects summary
  const projectSummaries = projRows.map((p) => {
    const pTasks = mappedTasks.filter((t) => t.projectName === p.name);
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      deadline: p.deadline,
      totalTasks: pTasks.length,
      completedTasks: pTasks.filter((t) => t.status === 'completed').length,
      overdueTasks: pTasks.filter((t) => t.isOverdue).length,
    };
  });

  // Study subjects summary
  const studySubjectSummaries = subjectRows.map((s) => {
    const sTopics = topicRows.filter((t) => t.subjectId === s.id);
    const unfinished = sTopics
      .filter((t) => t.status !== 'completed')
      .map((t) => ({
        id: t.id,
        chapter: t.chapter,
        title: t.title,
        status: t.status,
        nextRevisionDate: t.nextRevisionDate,
      }));
    return {
      id: s.id,
      name: s.name,
      examDate: s.examDate,
      targetHoursPerDay: s.targetHoursPerDay,
      totalTopics: sTopics.length,
      completedTopics: sTopics.length - unfinished.length,
      unfinishedTopics: unfinished.slice(0, 20),
    };
  });

  return {
    todayIso,
    dayOfWeek,
    preferences: {
      preferredWorkingHours: prefs.preferredWorkingHours,
      preferredStudyDurationMinutes: prefs.preferredStudyDurationMinutes,
      dailyProductivityGoal: prefs.dailyProductivityGoal,
      taskOrganizationStyle: prefs.taskOrganizationStyle,
      favoriteCategories: prefs.favoriteCategories ?? [],
      customInstructions: prefs.customInstructions,
    },
    categories: catRows.map((c) => ({ id: c.id, name: c.name })),
    projects: projectSummaries,
    tasks: mappedTasks.slice(0, 120),
    studySubjects: studySubjectSummaries,
    stats: {
      totalTasks: mappedTasks.length,
      completedTasks: completedTasksList.length,
      pendingTasks: pendingTasksList.length,
      overdueTasks: pendingTasksList.filter((t) => t.isOverdue).length,
      dueTodayTasks: pendingTasksList.filter((t) => t.dueDate === todayIso).length,
      completedThisWeek,
      completedLastWeek,
      completedThisMonth,
      tasksByDayLoad,
      categoryDistribution,
      studyHoursThisWeek,
      studyHoursLastWeek,
      studyHoursTotal,
      focusMinutesThisWeek,
      focusMinutesLastWeek,
      focusSessionsThisWeek: focusThisWeekList.length,
      habitConsistency30dPct,
      habitSummaries,
    },
  };
}

export async function logAiUsage(params: {
  userId: number;
  conversationId?: number | null;
  feature: string;
  actionType: string;
  status: 'success' | 'approved' | 'rejected' | 'error';
  itemCount?: number;
  latencyMs?: number;
  model?: string;
}) {
  try {
    await db.insert(aiActionLogs).values({
      userId: params.userId,
      conversationId: params.conversationId ?? null,
      feature: params.feature,
      actionType: params.actionType,
      status: params.status,
      itemCount: params.itemCount ?? 1,
      latencyMs: params.latencyMs ?? null,
      model: params.model ?? 'gemini-4-hydrogen',
    });
  } catch (err) {
    console.error('Failed to record AI usage metadata:', err);
  }
}
