import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { WorkspaceAiContext } from './context.ts';
import type {
  AiDashboardBriefing,
  AiPriorityRecommendation,
  AiProposedAction,
  AiScheduleBlock,
  AiStudyQuestion,
  AiWorkloadWarning,
} from '../../types/index.ts';

const AI_MODELS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-4-neon'] as const;
const MODEL_TIMEOUT_MS = 18_000;

const ai = new GoogleGenAI({
  apiKey: process.env['GEMINI_API_KEY'],
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function ensureApiKey() {
  if (!process.env['GEMINI_API_KEY']) {
    throw new Error(
      'AI assistant is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
    );
  }
}

function isTransientModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(503|429|UNAVAILABLE|RESOURCE_EXHAUSTED|TIMEOUT|high demand|overloaded|try again)\b/i.test(
    msg,
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`TIMEOUT: ${label} exceeded ${ms}ms`)), ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function createJsonInteraction(params: {
  input: string;
  system_instruction: string;
  schema: Record<string, unknown>;
}) {
  let lastError: unknown = null;
  for (const model of AI_MODELS) {
    try {
      return await withTimeout(
        ai.interactions.create({
          model,
          input: params.input,
          system_instruction: params.system_instruction,
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
        }),
        MODEL_TIMEOUT_MS,
        model,
      );
    } catch (err) {
      lastError = err;
      if (!isTransientModelError(err)) throw err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('AI service is temporarily busy. Please try again shortly.');
}

function summarizeContextForPrompt(ctx: WorkspaceAiContext): string {
  const pending = ctx.tasks.filter((t) => t.status !== 'completed').slice(0, 50);
  const completedRecent = ctx.tasks.filter((t) => t.status === 'completed').slice(0, 15);

  return JSON.stringify(
    {
      today: `${ctx.todayIso} (${ctx.dayOfWeek})`,
      userPreferences: ctx.preferences,
      categories: ctx.categories.map((c) => c.name),
      projects: ctx.projects,
      pendingTasks: pending.map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        dueDate: t.dueDate,
        category: t.categoryName,
        project: t.projectName,
        overdue: t.isOverdue,
      })),
      recentCompletedTasks: completedRecent.map((t) => ({
        id: t.id,
        title: t.title,
        category: t.categoryName,
        completedAt: t.completedAt,
      })),
      studySubjects: ctx.studySubjects,
      stats: ctx.stats,
    },
    null,
    2,
  );
}

// ============================================================================
// 1. STREAMING CONVERSATIONAL ASSISTANT
// ============================================================================

export async function createAssistantChatStream(params: {
  userMessage: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  context: WorkspaceAiContext;
}) {
  ensureApiKey();

  const systemInstruction = `You are TaskFlow AI, an intelligent personal productivity and academic assistant integrated into the user's real PostgreSQL TaskFlow workspace.

Current Date: ${params.context.todayIso} (${params.context.dayOfWeek})

STRICT RULES:
1. Ground EVERY answer in the user's ACTUAL workspace JSON below. Never fabricate tasks, counts, study hours, or statistics.
2. When the user asks to create, update, reschedule, mark complete, or delete tasks, clearly state the exact changes you are proposing in plain language and tell them they can review and approve them in the Action Confirmation card below. NEVER claim you already mutated the database without approval.
3. For destructive requests (deleting tasks), explicitly warn them and ask them to confirm via the confirmation card.
4. For ambiguous dates (like "sometime next week" without a day) or ambiguous task references (multiple matching tasks), ask a concise clarifying question instead of guessing.
5. For daily plans, respect the user's preferred working hours (${params.context.preferences.preferredWorkingHours}) and ask for their specific availability if they have conflicting events or haven't specified hours.
6. Respect the user's custom preferences: ${params.context.preferences.customInstructions || 'None specified'}.
7. Keep responses structured, clear, concise, and actionable using clean markdown headings and bullet points.

USER WORKSPACE SNAPSHOT:
${summarizeContextForPrompt(params.context)}`;

  const recentHistory = params.history.slice(-10);
  const inputSteps = [
    ...recentHistory.map((m) =>
      m.role === 'user'
        ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
        : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] },
    ),
    { type: 'user_input' as const, content: [{ type: 'text' as const, text: params.userMessage }] },
  ];

  async function* resilientStream() {
    let lastError: unknown = null;
    for (const model of AI_MODELS) {
      let emittedAny = false;
      try {
        const stream = await withTimeout(
          ai.interactions.create({
            model,
            input: inputSteps,
            system_instruction: systemInstruction,
            generation_config: { thinking_level: 'low' },
            stream: true,
            store: false,
          }),
          MODEL_TIMEOUT_MS,
          model,
        );
        for await (const event of stream) {
          if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
            emittedAny = true;
          }
          yield event;
        }
        return;
      } catch (err) {
        lastError = err;
        if (emittedAny || !isTransientModelError(err)) {
          throw err;
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error('AI service is temporarily busy. Please try again shortly.');
  }

  return resilientStream();
}

// ============================================================================
// 2. NATURAL LANGUAGE TASK ACTION EXTRACTION (STRUCTURED JSON)
// ============================================================================

export async function extractProposedActions(params: {
  userMessage: string;
  context: WorkspaceAiContext;
}): Promise<{
  needsClarification: boolean;
  clarificationQuestion: string;
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const prompt = `Analyze this user message in TaskFlow and determine whether the user is requesting ANY data modification (creating, updating, rescheduling, completing, or deleting tasks, creating projects, or adding study topics).

Today is ${params.context.todayIso} (${params.context.dayOfWeek}).
User message: "${params.userMessage}"

Workspace context:
${summarizeContextForPrompt(params.context)}

STRICT RULES:
- If the user is only asking a question ("Show my pending tasks", "How productive was I?", "Explain deadlocks"), return proposedActions: [] and needsClarification: false.
- If the user asks to create, move/reschedule, update, complete, or delete a task:
  - For update_task or delete_task, you MUST match an existing numeric taskId from pendingTasks or recentCompletedTasks. If multiple tasks match ambiguously or no matching task exists, set needsClarification: true with a clear clarificationQuestion and return proposedActions: [].
  - If the user gives an ambiguous date (e.g. "later", "soon", "sometime next week") on a reschedule/move request, set needsClarification: true and ask for the exact date instead of guessing.
  - For delete_task, always set isDestructive: true.
  - Convert relative dates like "tomorrow", "Friday", "next Monday" into exact YYYY-MM-DD dates relative to ${params.context.todayIso}.
  - Match categoryName to one of the user's existing categories when applicable.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You extract safe, structured workspace action proposals for user confirmation. Return strictly valid JSON.',
    schema: {
      type: 'object',
        properties: {
          needsClarification: { type: 'boolean' },
          clarificationQuestion: { type: 'string' },
          actions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                type: {
                  type: 'string',
                  enum: ['create_task', 'update_task', 'delete_task', 'create_project', 'create_study_topic'],
                },
                label: { type: 'string' },
                rationale: { type: 'string' },
                isDestructive: { type: 'boolean' },
                taskId: { type: ['integer', 'null'] },
                title: { type: ['string', 'null'] },
                description: { type: ['string', 'null'] },
                dueDate: { type: ['string', 'null'] },
                priority: { type: ['string', 'null'], enum: ['low', 'medium', 'high', 'urgent', null] },
                status: { type: ['string', 'null'], enum: ['todo', 'in_progress', 'completed', null] },
                categoryName: { type: ['string', 'null'] },
                projectName: { type: ['string', 'null'] },
                subjectName: { type: ['string', 'null'] },
                chapter: { type: ['string', 'null'] },
                nextRevisionDate: { type: ['string', 'null'] },
              },
              required: ['type', 'label', 'rationale'],
            },
          },
        },
        required: ['needsClarification', 'clarificationQuestion', 'actions'],
      },
  });

  const raw = interaction.output_text?.trim() || '{}';
  const parsed = JSON.parse(raw) as {
    needsClarification?: boolean;
    clarificationQuestion?: string;
    actions?: Array<Record<string, unknown>>;
  };

  const validTaskIds = new Set(params.context.tasks.map((t) => t.id));
  const proposedActions: AiProposedAction[] = [];

  for (const item of parsed.actions ?? []) {
    const type = item.type as AiProposedAction['type'];
    const taskId = typeof item.taskId === 'number' ? item.taskId : undefined;
    if ((type === 'update_task' || type === 'delete_task') && (!taskId || !validTaskIds.has(taskId))) {
      continue;
    }

    proposedActions.push({
      id: `act_${crypto.randomUUID().slice(0, 8)}`,
      type,
      label: String(item.label || type),
      rationale: String(item.rationale || ''),
      isDestructive: type === 'delete_task' || Boolean(item.isDestructive),
      taskId,
      title: typeof item.title === 'string' ? item.title : undefined,
      description: typeof item.description === 'string' ? item.description : undefined,
      dueDate:
        typeof item.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate)
          ? item.dueDate
          : null,
      priority:
        typeof item.priority === 'string' &&
        ['low', 'medium', 'high', 'urgent'].includes(item.priority)
          ? (item.priority as AiProposedAction['priority'])
          : undefined,
      status:
        typeof item.status === 'string' && ['todo', 'in_progress', 'completed'].includes(item.status)
          ? (item.status as AiProposedAction['status'])
          : undefined,
      categoryName: typeof item.categoryName === 'string' ? item.categoryName : null,
      projectName: typeof item.projectName === 'string' ? item.projectName : null,
      subjectName: typeof item.subjectName === 'string' ? item.subjectName : undefined,
      chapter: typeof item.chapter === 'string' ? item.chapter : undefined,
      nextRevisionDate:
        typeof item.nextRevisionDate === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(item.nextRevisionDate)
          ? item.nextRevisionDate
          : null,
    });
  }

  return {
    needsClarification: Boolean(parsed.needsClarification),
    clarificationQuestion: parsed.clarificationQuestion || '',
    proposedActions,
  };
}

// ============================================================================
// 3. AI DAILY PLANNER
// ============================================================================

export async function generateDailyPlan(params: {
  targetDate: string;
  availability: string;
  focusNotes?: string;
  context: WorkspaceAiContext;
}): Promise<{
  summary: string;
  needsAvailabilityClarification: boolean;
  schedule: AiScheduleBlock[];
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const prompt = `Build an intelligent, realistic daily schedule for ${params.targetDate}.

User's stated availability: "${params.availability}"
Additional focus goals: "${params.focusNotes || 'None'}"
Preferred study block length: ${params.context.preferences.preferredStudyDurationMinutes} minutes.
Daily productivity goal: ${params.context.preferences.dailyProductivityGoal}

Workspace data:
${summarizeContextForPrompt(params.context)}

RULES:
- NEVER invent time slots outside the user's stated availability ("${params.availability}").
- Prioritize overdue tasks, urgent/high priority tasks due on or near ${params.targetDate}, and study topics due for revision.
- Include brief transition buffers between deep work blocks.
- For each schedule block, specify startTime (e.g. "08:00 AM"), endTime (e.g. "09:00 AM"), title, categoryName, priority, taskId (existing task ID if scheduling an existing task, else null), and notes.
- Only include realistic blocks that fit cleanly inside the stated hours.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are an executive daily planning engine. Produce realistic, non-overlapping time-blocked schedules in valid JSON.',
    schema: {
      type: 'object',
        properties: {
          summary: { type: 'string' },
          needsAvailabilityClarification: { type: 'boolean' },
          schedule: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                startTime: { type: 'string' },
                endTime: { type: 'string' },
                title: { type: 'string' },
                categoryName: { type: ['string', 'null'] },
                priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                taskId: { type: ['integer', 'null'] },
                notes: { type: 'string' },
              },
              required: ['startTime', 'endTime', 'title', 'categoryName', 'priority', 'notes'],
            },
          },
        },
        required: ['summary', 'needsAvailabilityClarification', 'schedule'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    summary?: string;
    needsAvailabilityClarification?: boolean;
    schedule?: AiScheduleBlock[];
  };

  const validTaskIds = new Set(params.context.tasks.map((t) => t.id));
  const schedule = (parsed.schedule ?? []).map((block) => ({
    ...block,
    taskId: block.taskId && validTaskIds.has(block.taskId) ? block.taskId : null,
  }));

  // Convert schedule blocks into confirmable TaskFlow actions (update existing task date or create new scheduled task)
  const proposedActions: AiProposedAction[] = schedule.map((block) => {
    const timeLabel = `${block.startTime} – ${block.endTime}`;
    if (block.taskId) {
      return {
        id: `plan_${crypto.randomUUID().slice(0, 8)}`,
        type: 'update_task',
        taskId: block.taskId,
        label: `Schedule "${block.title}" (${timeLabel})`,
        title: block.title,
        dueDate: params.targetDate,
        priority: block.priority,
        categoryName: block.categoryName,
        description: `${timeLabel}${block.notes ? ` · ${block.notes}` : ''}`,
        rationale: `Scheduled for ${timeLabel} on ${params.targetDate}`,
      };
    }
    return {
      id: `plan_${crypto.randomUUID().slice(0, 8)}`,
      type: 'create_task',
      label: `${timeLabel}: ${block.title}`,
      title: `${block.title} (${timeLabel})`,
      dueDate: params.targetDate,
      priority: block.priority,
      categoryName: block.categoryName,
      description: block.notes || `Planned block for ${timeLabel}`,
      rationale: `New planned block (${timeLabel})`,
    };
  });

  return {
    summary: parsed.summary || `Generated daily schedule for ${params.targetDate}.`,
    needsAvailabilityClarification: Boolean(parsed.needsAvailabilityClarification),
    schedule,
    proposedActions,
  };
}

// ============================================================================
// 4. INTELLIGENT TASK PRIORITIZATION
// ============================================================================

export async function generateTaskPrioritization(context: WorkspaceAiContext): Promise<{
  summary: string;
  recommendations: AiPriorityRecommendation[];
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const pending = context.tasks.filter((t) => t.status !== 'completed');
  if (pending.length === 0) {
    return {
      summary: 'You have no pending tasks to prioritize right now.',
      recommendations: [],
      proposedActions: [],
    };
  }

  const prompt = `Rank and evaluate the user's pending tasks to recommend what should be completed first.

Today is ${context.todayIso}.
Analyze:
1. Overdue status
2. Deadline proximity
3. Importance & project impact
4. Current priority vs recommended priority
5. Estimated effort & logical dependencies

Pending tasks:
${JSON.stringify(pending.slice(0, 40), null, 2)}

Return the top 10 prioritized tasks ordered from rank 1 (do first) upward, with a clear, concrete explanation for each.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are a strict productivity prioritization advisor. Only reference task IDs that exist in the provided list. Return valid JSON.',
    schema: {
      type: 'object',
        properties: {
          summary: { type: 'string' },
          recommendations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                taskId: { type: 'integer' },
                rank: { type: 'integer' },
                recommendedPriority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                estimatedMinutes: { type: ['integer', 'null'] },
                explanation: { type: 'string' },
              },
              required: ['taskId', 'rank', 'recommendedPriority', 'explanation'],
            },
          },
        },
        required: ['summary', 'recommendations'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    summary?: string;
    recommendations?: Array<{
      taskId: number;
      rank: number;
      recommendedPriority: 'low' | 'medium' | 'high' | 'urgent';
      estimatedMinutes?: number | null;
      explanation: string;
    }>;
  };

  const taskMap = new Map(pending.map((t) => [t.id, t]));
  const recommendations: AiPriorityRecommendation[] = [];
  const proposedActions: AiProposedAction[] = [];

  for (const rec of parsed.recommendations ?? []) {
    const task = taskMap.get(rec.taskId);
    if (!task) continue;
    recommendations.push({
      taskId: task.id,
      title: task.title,
      currentPriority: task.priority as AiPriorityRecommendation['currentPriority'],
      recommendedPriority: rec.recommendedPriority,
      rank: rec.rank,
      dueDate: task.dueDate,
      explanation: rec.explanation,
      estimatedMinutes: rec.estimatedMinutes ?? null,
    });

    if (task.priority !== rec.recommendedPriority) {
      proposedActions.push({
        id: `prio_${crypto.randomUUID().slice(0, 8)}`,
        type: 'update_task',
        taskId: task.id,
        label: `Set "${task.title}" to ${rec.recommendedPriority} priority`,
        title: task.title,
        priority: rec.recommendedPriority,
        dueDate: task.dueDate,
        categoryName: task.categoryName,
        rationale: rec.explanation,
      });
    }
  }

  return {
    summary: parsed.summary || 'Tasks ranked by urgency, deadline proximity, and impact.',
    recommendations: recommendations.sort((a, b) => a.rank - b.rank),
    proposedActions,
  };
}

// ============================================================================
// 5. PROJECT BREAKDOWN ASSISTANT
// ============================================================================

export async function generateProjectBreakdown(params: {
  objective: string;
  targetDeadline?: string | null;
  context: WorkspaceAiContext;
}): Promise<{
  projectName: string;
  projectDescription: string;
  summary: string;
  phases: Array<{
    phaseName: string;
    tasks: Array<{
      title: string;
      description: string;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      dueDate: string;
      estimatedMinutes: number;
      dependencies: string[];
      categoryName: string | null;
    }>;
  }>;
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const prompt = `Break down the following project objective into clear development phases and actionable tasks.

Objective: "${params.objective}"
Today's date: ${params.context.todayIso}
Target deadline: ${params.targetDeadline || 'Not specified — suggest realistic staggered dates over the next 4 to 6 weeks'}
Available categories: ${params.context.categories.map((c) => c.name).join(', ')}

Requirements:
1. Create a crisp projectName and projectDescription.
2. Break into 3 to 5 logical phases (e.g., Architecture & Schema, Backend API, Frontend UI, Testing & Deployment).
3. Include 2 to 4 concrete tasks per phase (total 8 to 14 tasks), each with realistic dueDate (YYYY-MM-DD), priority, estimatedMinutes, dependencies (names of prerequisite tasks), and matched categoryName.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are a Principal Engineering Architect breaking down projects into realistic, phased deliverables. Return strictly valid JSON.',
    schema: {
      type: 'object',
        properties: {
          projectName: { type: 'string' },
          projectDescription: { type: 'string' },
          summary: { type: 'string' },
          suggestedDeadline: { type: 'string' },
          phases: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                phaseName: { type: 'string' },
                tasks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      title: { type: 'string' },
                      description: { type: 'string' },
                      priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
                      dueDate: { type: 'string' },
                      estimatedMinutes: { type: 'integer' },
                      dependencies: { type: 'array', items: { type: 'string' } },
                      categoryName: { type: ['string', 'null'] },
                    },
                    required: [
                      'title',
                      'description',
                      'priority',
                      'dueDate',
                      'estimatedMinutes',
                      'dependencies',
                    ],
                  },
                },
              },
              required: ['phaseName', 'tasks'],
            },
          },
        },
        required: ['projectName', 'projectDescription', 'summary', 'phases'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    projectName: string;
    projectDescription: string;
    summary: string;
    suggestedDeadline?: string;
    phases: Array<{
      phaseName: string;
      tasks: Array<{
        title: string;
        description: string;
        priority: 'low' | 'medium' | 'high' | 'urgent';
        dueDate: string;
        estimatedMinutes: number;
        dependencies: string[];
        categoryName: string | null;
      }>;
    }>;
  };

  const validDeadline =
    params.targetDeadline ||
    (parsed.suggestedDeadline && /^\d{4}-\d{2}-\d{2}$/.test(parsed.suggestedDeadline)
      ? parsed.suggestedDeadline
      : null);

  const proposedActions: AiProposedAction[] = [
    {
      id: `proj_${crypto.randomUUID().slice(0, 8)}`,
      type: 'create_project',
      label: `Create Project: ${parsed.projectName}`,
      title: parsed.projectName,
      projectName: parsed.projectName,
      description: parsed.projectDescription,
      projectDeadline: validDeadline,
      projectColor: '#4F46E5',
      rationale: 'Container project for all generated milestone tasks',
    },
  ];

  for (const phase of parsed.phases ?? []) {
    for (const t of phase.tasks ?? []) {
      const due = /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? t.dueDate : null;
      const depsText =
        t.dependencies && t.dependencies.length > 0
          ? ` Dependencies: ${t.dependencies.join(', ')}.`
          : '';
      proposedActions.push({
        id: `ptask_${crypto.randomUUID().slice(0, 8)}`,
        type: 'create_task',
        label: `[${phase.phaseName}] ${t.title}`,
        title: t.title,
        description: `${t.description} (Est. ${t.estimatedMinutes} min.${depsText})`,
        dueDate: due,
        priority: t.priority,
        categoryName: t.categoryName || 'Projects',
        projectName: parsed.projectName,
        estimatedMinutes: t.estimatedMinutes,
        phase: phase.phaseName,
        dependencies: t.dependencies ?? [],
        rationale: `${phase.phaseName} · ~${t.estimatedMinutes}m`,
      });
    }
  }

  return {
    projectName: parsed.projectName,
    projectDescription: parsed.projectDescription,
    summary: parsed.summary,
    phases: parsed.phases ?? [],
    proposedActions,
  };
}

// ============================================================================
// 6. AI STUDY ASSISTANT
// ============================================================================

export async function generateStudyAssistance(params: {
  subject: string;
  topic: string;
  action: 'explain' | 'study_plan' | 'practice_questions' | 'syllabus_analysis' | 'revision_schedule';
  context: WorkspaceAiContext;
}): Promise<{
  markdown: string;
  questions: AiStudyQuestion[];
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const prompt = `Assist the student with their CS/GATE/academic study request.

Subject: "${params.subject}"
Topic: "${params.topic || 'Full Subject Overview'}"
Requested mode: "${params.action}"
Today's date: ${params.context.todayIso}
Preferred study session duration: ${params.context.preferences.preferredStudyDurationMinutes} minutes.

User's current Study Planner data:
${JSON.stringify(params.context.studySubjects, null, 2)}

Instructions by mode:
- "explain": Give a crystal-clear, structured technical explanation with key definitions, intuition, time/space complexity or formulas, worked example, and common exam pitfalls.
- "study_plan": Build a topic-wise study plan with daily study targets and concrete study tasks/topics.
- "practice_questions": Provide 5 high-quality conceptual & exam-style practice questions (mix of MCQ and numerical/short answer) with accurate answers and concise explanations.
- "syllabus_analysis": Analyze the user's real syllabus completion from their Study Planner data, highlight unfinished topics, identify bottlenecks, and propose concrete study topics/tasks.
- "revision_schedule": Build a spaced-repetition revision schedule (Day +1, +3, +7, +14) with specific YYYY-MM-DD dates from ${params.context.todayIso} and propose study tasks/topics to save.

Also populate proposedStudyItems (up to 6 concrete topics or study tasks the user may choose to save into TaskFlow).`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are an expert Computer Science & GATE Professor and Study Coach. Be technically rigorous and accurate. Return strictly valid JSON.',
    schema: {
      type: 'object',
        properties: {
          markdown: { type: 'string' },
          questions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' } },
                answer: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['question', 'answer', 'explanation'],
            },
          },
          proposedStudyItems: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                kind: { type: 'string', enum: ['study_topic', 'study_task'] },
                chapter: { type: 'string' },
                title: { type: 'string' },
                dueDate: { type: ['string', 'null'] },
                priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
              },
              required: ['kind', 'chapter', 'title', 'priority'],
            },
          },
        },
        required: ['markdown', 'questions', 'proposedStudyItems'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    markdown?: string;
    questions?: AiStudyQuestion[];
    proposedStudyItems?: Array<{
      kind: 'study_topic' | 'study_task';
      chapter: string;
      title: string;
      dueDate?: string | null;
      priority: 'low' | 'medium' | 'high' | 'urgent';
    }>;
  };

  const proposedActions: AiProposedAction[] = (parsed.proposedStudyItems ?? []).map((item) => {
    const validDate =
      item.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(item.dueDate) ? item.dueDate : null;
    if (item.kind === 'study_topic') {
      return {
        id: `stopic_${crypto.randomUUID().slice(0, 8)}`,
        type: 'create_study_topic',
        label: `Add topic "${item.title}" to ${params.subject}`,
        title: item.title,
        subjectName: params.subject,
        chapter: item.chapter || 'General',
        nextRevisionDate: validDate,
        dueDate: validDate,
        priority: item.priority,
        categoryName: 'GATE Preparation',
        rationale: `Study Planner topic under ${params.subject} · ${item.chapter}`,
      };
    }
    return {
      id: `stask_${crypto.randomUUID().slice(0, 8)}`,
      type: 'create_task',
      label: `Study Task: ${item.title}`,
      title: `${params.subject}: ${item.title}`,
      description: `Chapter: ${item.chapter}`,
      dueDate: validDate,
      priority: item.priority,
      categoryName: 'GATE Preparation',
      rationale: `Scheduled study session for ${params.subject}`,
    };
  });

  return {
    markdown: parsed.markdown || 'Study guide generated.',
    questions: parsed.questions ?? [],
    proposedActions,
  };
}

// ============================================================================
// 7. PRODUCTIVITY ANALYSIS ASSISTANT
// ============================================================================

export async function generateProductivityReport(params: {
  question?: string;
  context: WorkspaceAiContext;
}): Promise<{
  markdown: string;
  highlights: Array<{ label: string; value: string; note: string }>;
  recommendations: string[];
}> {
  ensureApiKey();

  const prompt = `Generate a grounded productivity analysis strictly from the user's real PostgreSQL statistics below.
User question (if specific): "${params.question || 'Give me a comprehensive weekly & monthly productivity report with improvement recommendations.'}"

REAL DATABASE STATISTICS (DO NOT INVENT NUMBERS):
${JSON.stringify(
  {
    today: params.context.todayIso,
    stats: params.context.stats,
    projects: params.context.projects,
    preferences: params.context.preferences,
  },
  null,
  2,
)}

Provide:
1. markdown: Clear executive report covering weekly comparison (this week vs last week), monthly completions, category breakdown, study time, focus blocks, habit consistency, and root causes of any pending/overdue tasks.
2. highlights: 4 concise key metrics directly reflecting the real numbers above.
3. recommendations: 3 to 5 specific, actionable improvement recommendations grounded in their actual data.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are a quantitative productivity analyst. Cite ONLY real statistics from the JSON payload; never fabricate figures. Return strictly valid JSON.',
    schema: {
      type: 'object',
        properties: {
          markdown: { type: 'string' },
          highlights: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['label', 'value', 'note'],
            },
          },
          recommendations: { type: 'array', items: { type: 'string' } },
        },
        required: ['markdown', 'highlights', 'recommendations'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    markdown?: string;
    highlights?: Array<{ label: string; value: string; note: string }>;
    recommendations?: string[];
  };

  return {
    markdown: parsed.markdown || 'Productivity report generated.',
    highlights: parsed.highlights ?? [],
    recommendations: parsed.recommendations ?? [],
  };
}

// ============================================================================
// 8. SMART DEADLINE & WORKLOAD ANALYZER
// ============================================================================

export async function analyzeWorkload(context: WorkspaceAiContext): Promise<{
  summary: string;
  warnings: AiWorkloadWarning[];
  proposedActions: AiProposedAction[];
}> {
  ensureApiKey();

  const pending = context.tasks.filter((t) => t.status !== 'completed');

  const prompt = `Audit the user's deadlines, daily workload density, overdue projects, and study revision schedules.

Today is ${context.todayIso}.
Pending tasks & dates:
${JSON.stringify(pending.slice(0, 50), null, 2)}

Per-day pending task density:
${JSON.stringify(context.stats.tasksByDayLoad, null, 2)}

Projects:
${JSON.stringify(context.projects, null, 2)}

Study subjects & exams/revisions:
${JSON.stringify(context.studySubjects, null, 2)}

Identify:
1. Overloaded days (3+ tasks stacked on one day)
2. Approaching high-priority deadlines or overdue items
3. Overdue projects
4. Conflicting study exam/revision dates with heavy task days

Propose realistic rescheduling moves (proposedMoves) ONLY referencing existing numeric taskId values, spreading tasks to lighter days starting from ${context.todayIso}. Remember the user must explicitly approve any move before it happens.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction:
      'You are a workload balancing advisor. Only propose moves for existing task IDs. Return strictly valid JSON.',
    schema: {
      type: 'object',
        properties: {
          summary: { type: 'string' },
          warnings: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                severity: { type: 'string', enum: ['high', 'medium', 'low'] },
                type: { type: 'string' },
                title: { type: 'string' },
                detail: { type: 'string' },
                date: { type: ['string', 'null'] },
              },
              required: ['severity', 'type', 'title', 'detail'],
            },
          },
          proposedMoves: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                taskId: { type: 'integer' },
                newDueDate: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['taskId', 'newDueDate', 'reason'],
            },
          },
        },
        required: ['summary', 'warnings', 'proposedMoves'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    summary?: string;
    warnings?: AiWorkloadWarning[];
    proposedMoves?: Array<{ taskId: number; newDueDate: string; reason: string }>;
  };

  const taskMap = new Map(pending.map((t) => [t.id, t]));
  const proposedActions: AiProposedAction[] = [];

  for (const move of parsed.proposedMoves ?? []) {
    const task = taskMap.get(move.taskId);
    if (!task || !/^\d{4}-\d{2}-\d{2}$/.test(move.newDueDate)) continue;
    if (task.dueDate === move.newDueDate) continue;
    proposedActions.push({
      id: `bal_${crypto.randomUUID().slice(0, 8)}`,
      type: 'update_task',
      taskId: task.id,
      label: `Move "${task.title}" from ${task.dueDate ?? 'unscheduled'} → ${move.newDueDate}`,
      title: task.title,
      dueDate: move.newDueDate,
      priority: task.priority as AiProposedAction['priority'],
      categoryName: task.categoryName,
      rationale: move.reason,
    });
  }

  return {
    summary: parsed.summary || 'Workload analysis complete.',
    warnings: parsed.warnings ?? [],
    proposedActions,
  };
}

// ============================================================================
// 9. DASHBOARD AI BRIEFING WIDGET
// ============================================================================

export async function generateDashboardBriefing(
  context: WorkspaceAiContext,
): Promise<AiDashboardBriefing> {
  const pending = context.tasks.filter((t) => t.status !== 'completed');
  const priorityScore: Record<string, number> = { urgent: 4, high: 3, medium: 2, low: 1 };

  // Deterministic top task selection grounded in real DB data
  const rankedPending = [...pending].sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const pDiff = (priorityScore[b.priority] ?? 2) - (priorityScore[a.priority] ?? 2);
    if (pDiff !== 0) return pDiff;
    if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    if (a.dueDate) return -1;
    if (b.dueDate) return 1;
    return 0;
  });

  const top = rankedPending[0] ?? null;
  const overloadedDay = context.stats.tasksByDayLoad.find((d) => d.count >= 4) ?? null;

  const statsSnapshot = {
    pendingCount: context.stats.pendingTasks,
    overdueCount: context.stats.overdueTasks,
    dueTodayCount: context.stats.dueTodayTasks,
    completedThisWeek: context.stats.completedThisWeek,
  };

  if (!process.env['GEMINI_API_KEY']) {
    throw new Error('GEMINI_API_KEY is not configured.');
  }

  const prompt = `Produce a brief, high-signal daily productivity briefing for the user's TaskFlow Dashboard widget.

Today: ${context.todayIso} (${context.dayOfWeek})
Top candidate task: ${top ? JSON.stringify(top) : 'None'}
Heaviest single day load: ${overloadedDay ? JSON.stringify(overloadedDay) : 'Balanced'}
Real stats: ${JSON.stringify(context.stats)}
Preferences: ${JSON.stringify(context.preferences)}

Return concise JSON:
- topTaskReason: 1 short sentence explaining why the top candidate task should be tackled first (or empty string if no pending tasks).
- recommendations: Exactly 3 concise, specific daily recommendations (each under 18 words) grounded in real counts/tasks.
- workloadWarning: 1 concise warning string if there are overdue tasks or overloaded days (>=4 tasks on one day), otherwise null.
- dailyInsight: 1 concise encouraging insight referencing real weekly/study/habit data.`;

  const interaction = await createJsonInteraction({
    input: prompt,
    system_instruction: 'Return crisp, factual dashboard productivity guidance as valid JSON.',
    schema: {
      type: 'object',
        properties: {
          topTaskReason: { type: 'string' },
          recommendations: { type: 'array', items: { type: 'string' } },
          workloadWarning: { type: ['string', 'null'] },
          dailyInsight: { type: 'string' },
        },
        required: ['topTaskReason', 'recommendations', 'workloadWarning', 'dailyInsight'],
      },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
    topTaskReason?: string;
    recommendations?: string[];
    workloadWarning?: string | null;
    dailyInsight?: string;
  };

  return {
    generatedAt: new Date().toISOString(),
    topTask: top
      ? {
          id: top.id,
          title: top.title,
          priority: top.priority as AiDashboardBriefing['topTask'] extends infer T
            ? T extends { priority: infer P }
              ? P
              : never
            : never,
          dueDate: top.dueDate,
          reason:
            parsed.topTaskReason ||
            (top.isOverdue
              ? `Overdue since ${top.dueDate} with ${top.priority} priority.`
              : `Highest priority active item${top.dueDate ? ` due ${top.dueDate}` : ''}.`),
        }
      : null,
    recommendations: (parsed.recommendations ?? []).slice(0, 3),
    workloadWarning: parsed.workloadWarning ?? null,
    dailyInsight:
      parsed.dailyInsight ||
      `Completed ${context.stats.completedThisWeek} task(s) and logged ${context.stats.studyHoursThisWeek}h of study this week.`,
    statsSnapshot,
  };
}
