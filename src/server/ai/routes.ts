import { and, asc, desc, eq } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  aiActionLogs,
  aiConversations,
  aiMessages,
  aiUserPreferences,
} from '../../db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  buildWorkspaceAiContext,
  getOrCreateAiPreferences,
  logAiUsage,
} from './context.ts';
import { executeApprovedActions, proposedActionSchema } from './executor.ts';
import { createAiRateLimiter } from './rateLimit.ts';
import {
  analyzeWorkload,
  createAssistantChatStream,
  extractProposedActions,
  generateDailyPlan,
  generateDashboardBriefing,
  generateProductivityReport,
  generateProjectBreakdown,
  generateStudyAssistance,
  generateTaskPrioritization,
} from './services.ts';

export const aiRouter = Router();

const aiRateLimit = createAiRateLimiter(25, 60_000);

function parseId(raw: string | undefined): number | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function ensureConversation(
  userId: number,
  conversationId: number | undefined,
  fallbackTitle: string,
  mode = 'assistant',
) {
  if (conversationId) {
    const [found] = await db
      .select()
      .from(aiConversations)
      .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)))
      .limit(1);
    if (found) return found;
  }

  const [created] = await db
    .insert(aiConversations)
    .values({
      userId,
      title: fallbackTitle.slice(0, 80),
      mode,
    })
    .returning();
  return created;
}

// ============================================================================
// CONVERSATIONS & MESSAGE HISTORY
// ============================================================================

aiRouter.get('/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(aiConversations)
      .where(eq(aiConversations.userId, req.dbUser!.id))
      .orderBy(desc(aiConversations.updatedAt))
      .limit(40);
    res.json({ conversations: rows });
  } catch (err) {
    console.error('List conversations error:', err);
    res.status(500).json({ error: 'Failed to load conversations.' });
  }
});

aiRouter.post('/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        title: z.string().trim().min(1).max(100).optional().default('New Conversation'),
        mode: z.string().max(40).optional().default('assistant'),
      })
      .safeParse(req.body ?? {});

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conversation payload.' });
      return;
    }

    const [created] = await db
      .insert(aiConversations)
      .values({
        userId: req.dbUser!.id,
        title: parsed.data.title,
        mode: parsed.data.mode,
      })
      .returning();

    res.status(201).json({ conversation: created });
  } catch (err) {
    console.error('Create conversation error:', err);
    res.status(500).json({ error: 'Failed to create conversation.' });
  }
});

aiRouter.get('/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parseId(req.params['id']);
    if (!convId) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }

    const [conv] = await db
      .select({ id: aiConversations.id })
      .from(aiConversations)
      .where(and(eq(aiConversations.id, convId), eq(aiConversations.userId, req.dbUser!.id)))
      .limit(1);

    if (!conv) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }

    const msgs = await db
      .select()
      .from(aiMessages)
      .where(and(eq(aiMessages.conversationId, convId), eq(aiMessages.userId, req.dbUser!.id)))
      .orderBy(asc(aiMessages.id));

    res.json({ messages: msgs });
  } catch (err) {
    console.error('Fetch messages error:', err);
    res.status(500).json({ error: 'Failed to load conversation messages.' });
  }
});

aiRouter.post('/conversations/:id/clear', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parseId(req.params['id']);
    if (!convId) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }

    await db
      .delete(aiMessages)
      .where(and(eq(aiMessages.conversationId, convId), eq(aiMessages.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Clear conversation error:', err);
    res.status(500).json({ error: 'Failed to clear conversation.' });
  }
});

aiRouter.delete('/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = parseId(req.params['id']);
    if (!convId) {
      res.status(400).json({ error: 'Invalid conversation ID.' });
      return;
    }

    const deleted = await db
      .delete(aiConversations)
      .where(and(eq(aiConversations.id, convId), eq(aiConversations.userId, req.dbUser!.id)))
      .returning({ id: aiConversations.id });

    if (deleted.length === 0) {
      res.status(404).json({ error: 'Conversation not found.' });
      return;
    }
    res.json({ ok: true, id: convId });
  } catch (err) {
    console.error('Delete conversation error:', err);
    res.status(500).json({ error: 'Failed to delete conversation.' });
  }
});

// ============================================================================
// STREAMING CONVERSATIONAL CHAT + ACTION PROPOSALS
// ============================================================================

const chatSchema = z.object({
  conversationId: z.number().int().positive().optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(3000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

aiRouter.post('/chat/stream', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
    return;
  }

  try {
    const conv = await ensureConversation(
      userId,
      parsed.data.conversationId,
      parsed.data.message,
      'assistant',
    );

    const priorMsgs = await db
      .select()
      .from(aiMessages)
      .where(and(eq(aiMessages.conversationId, conv.id), eq(aiMessages.userId, userId)))
      .orderBy(asc(aiMessages.id));

    // Persist user message
    const [userMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'user',
        content: parsed.data.message,
      })
      .returning();

    // Update conversation title if it was default
    if (priorMsgs.length === 0 && conv.title === 'New Conversation') {
      await db
        .update(aiConversations)
        .set({
          title: parsed.data.message.slice(0, 64),
          updatedAt: new Date(),
        })
        .where(eq(aiConversations.id, conv.id));
    } else {
      await db
        .update(aiConversations)
        .set({ updatedAt: new Date() })
        .where(eq(aiConversations.id, conv.id));
    }

    const context = await buildWorkspaceAiContext(userId, parsed.data.today);

    // Begin SSE streaming response
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('meta', { conversationId: conv.id, userMessageId: userMsg.id });

    const likelyMutationIntent =
      /\b(create|add|new|make|schedule|move|reschedule|postpone|defer|shift|change|update|edit|modify|rename|mark|complete|finish|done|delete|remove|drop|cancel|set|assign|prioritize|reprioritize|break\s*down|plan|remind)\b/i.test(
        parsed.data.message,
      );

    // Start streaming text and conditional parallel action extraction
    const actionExtractionPromise = likelyMutationIntent
      ? extractProposedActions({
          userMessage: parsed.data.message,
          context,
        }).catch((err) => {
          console.error('Action extraction warning:', err);
          return { needsClarification: false, clarificationQuestion: '', proposedActions: [] };
        })
      : Promise.resolve({
          needsClarification: false,
          clarificationQuestion: '',
          proposedActions: [],
        });

    let fullText = '';
    const stream = await createAssistantChatStream({
      userMessage: parsed.data.message,
      history: priorMsgs.map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      context,
    });

    for await (const event of stream) {
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        sendEvent('delta', { text: event.delta.text });
      }
    }

    const extracted = await actionExtractionPromise;
    const metadata =
      extracted.proposedActions.length > 0 || extracted.needsClarification
        ? {
            proposedActions: extracted.proposedActions,
            actionStatus: extracted.proposedActions.length > 0 ? 'pending' : undefined,
            appliedActionIds: [],
            needsClarification: extracted.needsClarification,
            clarificationQuestion: extracted.clarificationQuestion || undefined,
          }
        : null;

    if (!fullText.trim()) {
      fullText = extracted.clarificationQuestion || 'Here is what I found in your workspace.';
    }

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: fullText,
        metadata,
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'chat',
      actionType: extracted.proposedActions.length > 0 ? 'chat_with_actions' : 'chat_reply',
      status: 'success',
      itemCount: Math.max(1, extracted.proposedActions.length),
      latencyMs: Date.now() - startedAt,
    });

    sendEvent('done', { message: assistantMsg, conversationId: conv.id });
    res.end();
  } catch (err) {
    console.error('Streaming chat error:', err);
    await logAiUsage({
      userId,
      feature: 'chat',
      actionType: 'chat_reply',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    const message =
      err instanceof Error ? err.message : 'AI assistant encountered an unexpected error.';
    if (res.headersSent) {
      res.write(`event: error\ndata: ${JSON.stringify({ error: message })}\n\n`);
      res.end();
    } else {
      res.status(502).json({ error: message });
    }
  }
});

// ============================================================================
// SPECIALIZED AI WORKSPACE ENGINES
// ============================================================================

aiRouter.post('/daily-plan', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        targetDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        availability: z.string().trim().min(3, 'Please specify your available time window').max(240),
        focusNotes: z.string().max(500).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid planner request.' });
      return;
    }

    const context = await buildWorkspaceAiContext(userId, parsed.data.targetDate);
    const result = await generateDailyPlan({
      targetDate: parsed.data.targetDate,
      availability: parsed.data.availability,
      focusNotes: parsed.data.focusNotes,
      context,
    });

    const conv = await ensureConversation(
      userId,
      parsed.data.conversationId,
      `Daily Plan (${parsed.data.targetDate})`,
      'planner',
    );

    await db.insert(aiMessages).values({
      conversationId: conv.id,
      userId,
      role: 'user',
      content: `Generate a daily plan for ${parsed.data.targetDate}. Available: ${parsed.data.availability}${
        parsed.data.focusNotes ? `. Focus: ${parsed.data.focusNotes}` : ''
      }`,
    });

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: result.summary,
        metadata: {
          schedule: result.schedule,
          scheduleDate: parsed.data.targetDate,
          proposedActions: result.proposedActions,
          actionStatus: result.proposedActions.length > 0 ? 'pending' : undefined,
          appliedActionIds: [],
        },
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'daily_plan',
      actionType: 'generate_plan',
      status: 'success',
      itemCount: result.schedule.length,
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: conv.id, message: assistantMsg, ...result });
  } catch (err) {
    console.error('Daily plan error:', err);
    await logAiUsage({
      userId,
      feature: 'daily_plan',
      actionType: 'generate_plan',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate daily plan.',
    });
  }
});

aiRouter.post('/prioritize', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body ?? {});

    const context = await buildWorkspaceAiContext(userId, parsed.success ? parsed.data.today : undefined);
    const result = await generateTaskPrioritization(context);

    const conv = await ensureConversation(
      userId,
      parsed.success ? parsed.data.conversationId : undefined,
      'Task Prioritization Analysis',
      'prioritize',
    );

    await db.insert(aiMessages).values({
      conversationId: conv.id,
      userId,
      role: 'user',
      content: 'Analyze my pending tasks and recommend which task I should complete first.',
    });

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: result.summary,
        metadata: {
          prioritization: result.recommendations,
          proposedActions: result.proposedActions,
          actionStatus: result.proposedActions.length > 0 ? 'pending' : undefined,
          appliedActionIds: [],
        },
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'prioritize',
      actionType: 'rank_tasks',
      status: 'success',
      itemCount: result.recommendations.length,
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: conv.id, message: assistantMsg, ...result });
  } catch (err) {
    console.error('Prioritize error:', err);
    await logAiUsage({
      userId,
      feature: 'prioritize',
      actionType: 'rank_tasks',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to prioritize tasks.',
    });
  }
});

aiRouter.post('/project-breakdown', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        objective: z.string().trim().min(5, 'Describe your project objective in more detail').max(1500),
        targetDeadline: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid project objective.' });
      return;
    }

    const context = await buildWorkspaceAiContext(userId, parsed.data.today);
    const result = await generateProjectBreakdown({
      objective: parsed.data.objective,
      targetDeadline: parsed.data.targetDeadline,
      context,
    });

    const conv = await ensureConversation(
      userId,
      parsed.data.conversationId,
      `Project: ${result.projectName}`,
      'project_breakdown',
    );

    await db.insert(aiMessages).values({
      conversationId: conv.id,
      userId,
      role: 'user',
      content: `Break down this project objective: "${parsed.data.objective}"${
        parsed.data.targetDeadline ? ` (Target deadline: ${parsed.data.targetDeadline})` : ''
      }`,
    });

    const phaseOutline = result.phases
      .map(
        (ph, idx) =>
          `### Phase ${idx + 1}: ${ph.phaseName}\n` +
          ph.tasks
            .map(
              (t) =>
                `- **${t.title}** (${t.priority}, ~${t.estimatedMinutes}m, due ${t.dueDate})${
                  t.dependencies.length > 0 ? ` — *depends on: ${t.dependencies.join(', ')}*` : ''
                }`,
            )
            .join('\n'),
      )
      .join('\n\n');

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: `**${result.projectName}**\n\n${result.summary}\n\n${phaseOutline}`,
        metadata: {
          proposedActions: result.proposedActions,
          actionStatus: 'pending',
          appliedActionIds: [],
        },
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'project_breakdown',
      actionType: 'decompose_project',
      status: 'success',
      itemCount: result.proposedActions.length,
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: conv.id, message: assistantMsg, ...result });
  } catch (err) {
    console.error('Project breakdown error:', err);
    await logAiUsage({
      userId,
      feature: 'project_breakdown',
      actionType: 'decompose_project',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to break down project.',
    });
  }
});

aiRouter.post('/study-assist', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        subject: z.string().trim().min(2).max(120),
        topic: z.string().trim().max(200).optional().default(''),
        action: z.enum([
          'explain',
          'study_plan',
          'practice_questions',
          'syllabus_analysis',
          'revision_schedule',
        ]),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        persistToChat: z.boolean().optional().default(true),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study request.' });
      return;
    }

    const context = await buildWorkspaceAiContext(userId, parsed.data.today);
    const result = await generateStudyAssistance({
      subject: parsed.data.subject,
      topic: parsed.data.topic,
      action: parsed.data.action,
      context,
    });

    let convId: number | null = null;
    let assistantMsg = null;

    if (parsed.data.persistToChat) {
      const conv = await ensureConversation(
        userId,
        parsed.data.conversationId,
        `Study: ${parsed.data.subject}`,
        'study',
      );
      convId = conv.id;

      await db.insert(aiMessages).values({
        conversationId: conv.id,
        userId,
        role: 'user',
        content: `Study Assistant (${parsed.data.action.replace('_', ' ')}): ${parsed.data.subject}${
          parsed.data.topic ? ` — ${parsed.data.topic}` : ''
        }`,
      });

      const [saved] = await db
        .insert(aiMessages)
        .values({
          conversationId: conv.id,
          userId,
          role: 'assistant',
          content: result.markdown,
          metadata: {
            studyQuestions: result.questions,
            proposedActions: result.proposedActions,
            actionStatus: result.proposedActions.length > 0 ? 'pending' : undefined,
            appliedActionIds: [],
          },
        })
        .returning();
      assistantMsg = saved;
    }

    await logAiUsage({
      userId,
      conversationId: convId,
      feature: 'study_assist',
      actionType: parsed.data.action,
      status: 'success',
      itemCount: Math.max(1, result.questions.length + result.proposedActions.length),
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: convId, message: assistantMsg, ...result });
  } catch (err) {
    console.error('Study assist error:', err);
    await logAiUsage({
      userId,
      feature: 'study_assist',
      actionType: 'study_assist',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate study assistance.',
    });
  }
});

aiRouter.post('/analytics-report', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        question: z.string().max(600).optional(),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body ?? {});

    const context = await buildWorkspaceAiContext(
      userId,
      parsed.success ? parsed.data.today : undefined,
    );
    const result = await generateProductivityReport({
      question: parsed.success ? parsed.data.question : undefined,
      context,
    });

    const conv = await ensureConversation(
      userId,
      parsed.success ? parsed.data.conversationId : undefined,
      'Productivity Analytics Report',
      'analytics',
    );

    await db.insert(aiMessages).values({
      conversationId: conv.id,
      userId,
      role: 'user',
      content:
        (parsed.success && parsed.data.question) ||
        'Analyze my weekly and monthly productivity using my real workspace data.',
    });

    const recsBlock =
      result.recommendations.length > 0
        ? `\n\n### Improvement Recommendations\n${result.recommendations.map((r) => `- ${r}`).join('\n')}`
        : '';

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: `${result.markdown}${recsBlock}`,
        metadata: null,
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'analytics',
      actionType: 'productivity_report',
      status: 'success',
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: conv.id, message: assistantMsg, stats: context.stats, ...result });
  } catch (err) {
    console.error('Analytics report error:', err);
    await logAiUsage({
      userId,
      feature: 'analytics',
      actionType: 'productivity_report',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to generate productivity report.',
    });
  }
});

aiRouter.post('/workload-analyze', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().optional(),
        today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
      .safeParse(req.body ?? {});

    const context = await buildWorkspaceAiContext(
      userId,
      parsed.success ? parsed.data.today : undefined,
    );
    const result = await analyzeWorkload(context);

    const conv = await ensureConversation(
      userId,
      parsed.success ? parsed.data.conversationId : undefined,
      'Workload & Deadline Balance',
      'workload',
    );

    await db.insert(aiMessages).values({
      conversationId: conv.id,
      userId,
      role: 'user',
      content: 'Audit my deadlines, overloaded days, and study schedule conflicts.',
    });

    const [assistantMsg] = await db
      .insert(aiMessages)
      .values({
        conversationId: conv.id,
        userId,
        role: 'assistant',
        content: result.summary,
        metadata: {
          workloadWarnings: result.warnings,
          proposedActions: result.proposedActions,
          actionStatus: result.proposedActions.length > 0 ? 'pending' : undefined,
          appliedActionIds: [],
        },
      })
      .returning();

    await logAiUsage({
      userId,
      conversationId: conv.id,
      feature: 'workload',
      actionType: 'workload_audit',
      status: 'success',
      itemCount: result.warnings.length,
      latencyMs: Date.now() - startedAt,
    });

    res.json({ conversationId: conv.id, message: assistantMsg, ...result });
  } catch (err) {
    console.error('Workload analyze error:', err);
    await logAiUsage({
      userId,
      feature: 'workload',
      actionType: 'workload_audit',
      status: 'error',
      latencyMs: Date.now() - startedAt,
    });
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to analyze workload.',
    });
  }
});

const briefingCache = new Map<
  string,
  { fingerprint: string; expiresAt: number; briefing: Awaited<ReturnType<typeof generateDashboardBriefing>> }
>();

aiRouter.get('/dashboard-briefing', requireAuth, aiRateLimit, async (req: AuthRequest, res) => {
  const startedAt = Date.now();
  const userId = req.dbUser!.id;
  try {
    const today = typeof req.query['today'] === 'string' ? req.query['today'] : undefined;
    const forceRefresh = req.query['refresh'] === '1';
    const context = await buildWorkspaceAiContext(userId, today);

    const cacheKey = `${userId}:${context.todayIso}`;
    const fingerprint = `${context.stats.totalTasks}:${context.stats.pendingTasks}:${context.stats.overdueTasks}:${context.stats.completedThisWeek}:${context.tasks[0]?.id ?? 0}`;
    const cached = briefingCache.get(cacheKey);

    if (!forceRefresh && cached && cached.fingerprint === fingerprint && cached.expiresAt > Date.now()) {
      res.json({ briefing: cached.briefing, cached: true });
      return;
    }

    const briefing = await generateDashboardBriefing(context);
    briefingCache.set(cacheKey, {
      fingerprint,
      expiresAt: Date.now() + 5 * 60_000,
      briefing,
    });

    await logAiUsage({
      userId,
      feature: 'dashboard_briefing',
      actionType: 'briefing',
      status: 'success',
      latencyMs: Date.now() - startedAt,
    });

    res.json({ briefing });
  } catch (err) {
    console.error('Dashboard briefing error:', err);
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load AI daily briefing.',
    });
  }
});

// ============================================================================
// ACTION CONFIRMATION EXECUTION & CANCELLATION
// ============================================================================

aiRouter.post('/actions/execute', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().nullable().optional(),
        messageId: z.number().int().positive().nullable().optional(),
        actions: z.array(proposedActionSchema).min(1, 'Select at least one action to approve').max(30),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid action payload.' });
      return;
    }

    const summary = await executeApprovedActions({
      userId: req.dbUser!.id,
      conversationId: parsed.data.conversationId,
      messageId: parsed.data.messageId,
      actions: parsed.data.actions,
    });

    res.json(summary);
  } catch (err) {
    console.error('Execute AI actions error:', err);
    res.status(500).json({ error: 'Failed to execute approved actions.' });
  }
});

aiRouter.post('/actions/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = z
      .object({
        conversationId: z.number().int().positive().nullable().optional(),
        messageId: z.number().int().positive(),
      })
      .safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid cancellation request.' });
      return;
    }

    const userId = req.dbUser!.id;
    const [msgRow] = await db
      .select()
      .from(aiMessages)
      .where(and(eq(aiMessages.id, parsed.data.messageId), eq(aiMessages.userId, userId)))
      .limit(1);

    if (msgRow && msgRow.metadata) {
      await db
        .update(aiMessages)
        .set({
          metadata: {
            ...(msgRow.metadata as Record<string, unknown>),
            actionStatus: 'cancelled',
          },
        })
        .where(and(eq(aiMessages.id, parsed.data.messageId), eq(aiMessages.userId, userId)));
    }

    await logAiUsage({
      userId,
      conversationId: parsed.data.conversationId,
      feature: 'action_execute',
      actionType: 'cancel_proposals',
      status: 'rejected',
      itemCount: 0,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('Cancel AI actions error:', err);
    res.status(500).json({ error: 'Failed to cancel actions.' });
  }
});

// ============================================================================
// AI MEMORY & USER PREFERENCES + USAGE METADATA
// ============================================================================

aiRouter.get('/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const prefs = await getOrCreateAiPreferences(req.dbUser!.id);
    res.json({ preferences: prefs });
  } catch (err) {
    console.error('Get AI preferences error:', err);
    res.status(500).json({ error: 'Failed to load AI preferences.' });
  }
});

const preferencesSchema = z.object({
  preferredWorkingHours: z.string().trim().min(3).max(120).optional(),
  preferredStudyDurationMinutes: z.number().int().min(15).max(240).optional(),
  dailyProductivityGoal: z.string().trim().min(2).max(300).optional(),
  taskOrganizationStyle: z
    .enum(['priority_first', 'deadline_first', 'time_blocking', 'project_grouped'])
    .optional(),
  favoriteCategories: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
  customInstructions: z.string().max(1000).optional(),
});

aiRouter.put('/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid preferences.' });
      return;
    }

    const userId = req.dbUser!.id;
    await getOrCreateAiPreferences(userId);
    const [updated] = await db
      .update(aiUserPreferences)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(aiUserPreferences.userId, userId))
      .returning();

    res.json({ preferences: updated });
  } catch (err) {
    console.error('Update AI preferences error:', err);
    res.status(500).json({ error: 'Failed to save AI preferences.' });
  }
});

aiRouter.delete('/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    await db.delete(aiUserPreferences).where(eq(aiUserPreferences.userId, userId));
    const fresh = await getOrCreateAiPreferences(userId);
    res.json({ preferences: fresh, ok: true });
  } catch (err) {
    console.error('Reset AI preferences error:', err);
    res.status(500).json({ error: 'Failed to reset AI preferences.' });
  }
});

aiRouter.get('/usage-logs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const logs = await db
      .select()
      .from(aiActionLogs)
      .where(eq(aiActionLogs.userId, req.dbUser!.id))
      .orderBy(desc(aiActionLogs.createdAt))
      .limit(25);
    res.json({ logs });
  } catch (err) {
    console.error('Fetch AI usage logs error:', err);
    res.status(500).json({ error: 'Failed to load AI usage logs.' });
  }
});
