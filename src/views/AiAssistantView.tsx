import React, { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  Brain,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Eraser,
  FolderGit2,
  History,
  ListOrdered,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { AiActionConfirmationCard } from '../components/AiActionConfirmationCard';
import { AiFormattedText } from '../components/AiFormattedText';
import { AiMemoryPanel } from '../components/AiMemoryPanel';
import { AiStudyPanel } from '../components/AiStudyPanel';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest, apiStreamPost } from '../lib/api';
import type {
  AiConversation,
  AiMessage,
  AiStudyQuestion,
  AiUserPreferences,
} from '../types';

type AssistantMode =
  | 'chat'
  | 'planner'
  | 'prioritize'
  | 'project'
  | 'study'
  | 'analytics'
  | 'workload'
  | 'memory';

const MODES: Array<{
  id: AssistantMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'planner', label: 'Daily Planner', icon: CalendarClock },
  { id: 'prioritize', label: 'Prioritize', icon: ListOrdered },
  { id: 'project', label: 'Project Breakdown', icon: FolderGit2 },
  { id: 'study', label: 'Study Assistant', icon: BookOpen },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'workload', label: 'Workload Audit', icon: ShieldAlert },
  { id: 'memory', label: 'AI Memory', icon: Brain },
];

const SUGGESTED_PROMPTS = [
  'Create a task to complete DBMS assignment tomorrow with high priority.',
  'Show all my pending tasks and highlight anything overdue.',
  'How productive was I this week? Use my real TaskFlow stats.',
  'Which task should I complete first based on deadlines and urgency?',
  'Show me tasks that are overdue right now.',
  'Help me plan a realistic schedule for today.',
];

const ANALYTICS_PROMPTS = [
  'How productive was I this week?',
  'Which category takes most of my time?',
  'How many tasks are still pending or overdue?',
  'Summarize my monthly completion trend and focus hours.',
];

function InlineStudyQuestions({ questions }: { questions: AiStudyQuestion[] }) {
  const [openMap, setOpenMap] = useState<Record<number, boolean>>({});
  return (
    <div className="mt-3 space-y-2">
      <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
        Practice Questions ({questions.length})
      </div>
      {questions.map((q, idx) => {
        const isOpen = Boolean(openMap[idx]);
        return (
          <div
            key={idx}
            className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 space-y-1.5"
          >
            <p className="text-xs font-medium text-slate-900 dark:text-white">
              Q{idx + 1}. {q.question}
            </p>
            {q.options && q.options.length > 0 && (
              <ul className="pl-4 list-disc text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                {q.options.map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            )}
            <button
              type="button"
              onClick={() => setOpenMap((prev) => ({ ...prev, [idx]: !prev[idx] }))}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#1459F5] dark:text-blue-400 hover:underline"
            >
              {isOpen ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Hide answer</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Reveal answer</span>
                </>
              )}
            </button>
            {isOpen && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Answer: {q.answer}
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {q.explanation}
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AiAssistantView() {
  const { pushToast } = useWorkspace();
  const todayStr = format(new Date(), 'yyyy-MM-dd');

  const [mode, setMode] = useState<AssistantMode>('chat');
  const [conversations, setConversations] = useState<AiConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AiMessage[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  // Streaming Chat State
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // Tool Form States
  const [runningTool, setRunningTool] = useState(false);
  const [planDate, setPlanDate] = useState(todayStr);
  const [planAvailability, setPlanAvailability] = useState('09:00 AM - 06:00 PM');
  const [planNotes, setPlanNotes] = useState('');

  const [projectObjective, setProjectObjective] = useState('');
  const [projectDeadline, setProjectDeadline] = useState('');

  const [analyticsQuestion, setAnalyticsQuestion] = useState('');

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest<{ conversations: AiConversation[] }>('/api/ai/conversations');
      setConversations(data.conversations ?? []);
      return data.conversations ?? [];
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to load conversation history.',
        'error',
      );
      return [];
    }
  }, [pushToast]);

  const loadMessages = useCallback(
    async (convId: number) => {
      setLoadingMessages(true);
      try {
        const data = await apiRequest<{ messages: AiMessage[] }>(
          `/api/ai/conversations/${convId}/messages`,
        );
        setMessages(data.messages ?? []);
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Unable to load messages.',
          'error',
        );
      } finally {
        setLoadingMessages(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingList(true);
      const [list, prefRes] = await Promise.all([
        loadConversations(),
        apiRequest<{ preferences: AiUserPreferences }>('/api/ai/preferences').catch(() => null),
      ]);
      if (!active) return;
      if (prefRes?.preferences?.preferredWorkingHours) {
        setPlanAvailability(prefRes.preferences.preferredWorkingHours);
      }
      if (list.length > 0) {
        setActiveConversationId(list[0].id);
        await loadMessages(list[0].id);
      }
      setLoadingList(false);
    })();
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [loadConversations, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamingText]);

  const handleSelectConversation = async (id: number) => {
    setActiveConversationId(id);
    setMobileHistoryOpen(false);
    if (mode === 'memory') setMode('chat');
    await loadMessages(id);
  };

  const handleNewConversation = async () => {
    try {
      const data = await apiRequest<{ conversation: AiConversation }>('/api/ai/conversations', {
        method: 'POST',
        body: JSON.stringify({ title: 'New Conversation', mode: 'assistant' }),
      });
      setConversations((prev) => [data.conversation, ...prev]);
      setActiveConversationId(data.conversation.id);
      setMessages([]);
      setMobileHistoryOpen(false);
      if (mode === 'memory') setMode('chat');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to start conversation.', 'error');
    }
  };

  const handleClearConversation = async () => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }
    try {
      await apiRequest(`/api/ai/conversations/${activeConversationId}/clear`, {
        method: 'POST',
      });
      setMessages([]);
      pushToast('Conversation cleared.', 'default');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to clear conversation.', 'error');
    }
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      await apiRequest(`/api/ai/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
      pushToast('Conversation deleted.', 'default');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete conversation.', 'error');
    }
  };

  const sendChatMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || streaming || runningTool) return;

    setInput('');
    setStreaming(true);
    setStreamingText('');

    const optimisticUserMsg: AiMessage = {
      id: -Date.now(),
      conversationId: activeConversationId ?? 0,
      userId: 0,
      role: 'user',
      content: trimmed,
      metadata: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    let resolvedConvId = activeConversationId;

    try {
      await apiStreamPost(
        '/api/ai/chat/stream',
        {
          conversationId: activeConversationId ?? undefined,
          message: trimmed,
          today: todayStr,
        },
        {
          onMeta: (meta) => {
            resolvedConvId = meta.conversationId;
            setActiveConversationId(meta.conversationId);
          },
          onDelta: (delta) => {
            setStreamingText((prev) => prev + delta);
          },
          onDone: (payload) => {
            const assistantMsg = payload.message as AiMessage;
            resolvedConvId = payload.conversationId;
            setActiveConversationId(payload.conversationId);
            setStreamingText('');
            setMessages((prev) => [...prev, assistantMsg]);
          },
          onError: (errMsg) => {
            pushToast(errMsg, 'error');
          },
        },
        controller.signal,
      );

      if (resolvedConvId) {
        await loadConversations();
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        pushToast(
          err instanceof Error ? err.message : 'Unable to reach AI assistant.',
          'error',
        );
      }
      setStreamingText('');
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  const handleStopStream = () => {
    abortRef.current?.abort();
    setStreaming(false);
    setStreamingText('');
  };

  const syncAfterToolCall = async (convId: number | null) => {
    if (convId) {
      setActiveConversationId(convId);
      await Promise.all([loadConversations(), loadMessages(convId)]);
    }
  };

  const handleRunDailyPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planAvailability.trim() || runningTool) return;
    setRunningTool(true);
    try {
      const data = await apiRequest<{ conversationId: number }>('/api/ai/daily-plan', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          targetDate: planDate,
          availability: planAvailability.trim(),
          focusNotes: planNotes.trim() || undefined,
        }),
      });
      setPlanNotes('');
      await syncAfterToolCall(data.conversationId);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to generate daily plan.', 'error');
    } finally {
      setRunningTool(false);
    }
  };

  const handleRunPrioritize = async () => {
    if (runningTool) return;
    setRunningTool(true);
    try {
      const data = await apiRequest<{ conversationId: number }>('/api/ai/prioritize', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          today: todayStr,
        }),
      });
      await syncAfterToolCall(data.conversationId);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to prioritize tasks.', 'error');
    } finally {
      setRunningTool(false);
    }
  };

  const handleRunProjectBreakdown = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectObjective.trim() || runningTool) return;
    setRunningTool(true);
    try {
      const data = await apiRequest<{ conversationId: number }>('/api/ai/project-breakdown', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          objective: projectObjective.trim(),
          targetDeadline: projectDeadline || null,
          today: todayStr,
        }),
      });
      setProjectObjective('');
      setProjectDeadline('');
      await syncAfterToolCall(data.conversationId);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to break down project.', 'error');
    } finally {
      setRunningTool(false);
    }
  };

  const handleRunAnalytics = async (questionOverride?: string) => {
    if (runningTool) return;
    setRunningTool(true);
    try {
      const q = (questionOverride ?? analyticsQuestion).trim();
      const data = await apiRequest<{ conversationId: number }>('/api/ai/analytics-report', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          question: q || undefined,
          today: todayStr,
        }),
      });
      setAnalyticsQuestion('');
      await syncAfterToolCall(data.conversationId);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to generate productivity report.',
        'error',
      );
    } finally {
      setRunningTool(false);
    }
  };

  const handleRunWorkloadAudit = async () => {
    if (runningTool) return;
    setRunningTool(true);
    try {
      const data = await apiRequest<{ conversationId: number }>('/api/ai/workload-analyze', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId ?? undefined,
          today: todayStr,
        }),
      });
      await syncAfterToolCall(data.conversationId);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to audit workload.', 'error');
    } finally {
      setRunningTool(false);
    }
  };

  const handleMessageActionResolved = (
    messageId: number,
    status: 'applied' | 'partially_applied' | 'cancelled',
    appliedIds: string[],
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.metadata
          ? {
              ...m,
              metadata: {
                ...m.metadata,
                actionStatus: status,
                appliedActionIds: appliedIds,
              },
            }
          : m,
      ),
    );
  };

  const activeConversation = conversations.find((c) => c.id === activeConversationId) ?? null;

  const historySidebar = (
    <div className="h-full flex flex-col tf-card overflow-hidden">
      <div className="p-3.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleNewConversation}
          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold transition-colors shadow-xs"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Conversation</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileHistoryOpen(false)}
          aria-label="Close conversation history"
          className="xl:hidden p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loadingList ? (
          <div className="py-8 flex justify-center">
            <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
          </div>
        ) : conversations.length === 0 ? (
          <p className="px-3 py-6 text-xs text-center text-slate-400 dark:text-slate-500">
            Start a conversation or run a productivity tool to see your history here.
          </p>
        ) : (
          conversations.map((conv) => {
            const isSelected = conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                  isSelected
                    ? 'bg-[#EDF3FF] dark:bg-blue-950/60 text-[#1459F5] dark:text-blue-300 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectConversation(conv.id)}
                  className="flex-1 text-left truncate"
                >
                  {conv.title}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(conv.id)}
                  aria-label={`Delete ${conv.title}`}
                  className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 transition-opacity shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header + Mode Switcher */}
      <div className="flex flex-col gap-3.5 sm:gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 min-w-0">
              <Sparkles className="w-5 h-5 text-[#1459F5] dark:text-blue-400 shrink-0" />
              <span className="truncate">AI Productivity Assistant</span>
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Manage tasks in natural language, plan your day, break down projects, and analyze real
              workspace progress with approval-first safety.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <button
              type="button"
              onClick={() => setMobileHistoryOpen(true)}
              className="xl:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>History</span>
            </button>
            <button
              type="button"
              onClick={handleClearConversation}
              disabled={messages.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
            >
              <Eraser className="w-3.5 h-3.5 shrink-0" />
              <span>Clear Chat</span>
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1.5">
          {MODES.map((m) => {
            const Icon = m.icon;
            const active = mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? 'bg-[#1459F5] border-[#1459F5] text-white shadow-xs'
                    : 'bg-white dark:bg-[#16181D] border-black/[0.06] dark:border-white/[0.08] text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.05]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Desktop Conversation Sidebar */}
        <aside className="hidden xl:block xl:col-span-3 h-[calc(100vh-17rem)] sticky top-20">
          {historySidebar}
        </aside>

        {/* Mobile History Drawer */}
        {mobileHistoryOpen && (
          <div className="fixed inset-0 z-50 xl:hidden flex">
            <div
              className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
              onClick={() => setMobileHistoryOpen(false)}
            />
            <div className="relative z-10 w-80 max-w-[85vw] h-full p-3 bg-slate-50 dark:bg-slate-950">
              {historySidebar}
            </div>
          </div>
        )}

        {/* Right Primary Canvas */}
        <div className="xl:col-span-9 space-y-4">
          {mode === 'memory' ? (
            <AiMemoryPanel
              onPreferencesChange={(prefs) => {
                if (prefs.preferredWorkingHours) {
                  setPlanAvailability(prefs.preferredWorkingHours);
                }
              }}
            />
          ) : (
            <>
              {/* Active Mode Tool Panel */}
              {mode === 'planner' && (
                <form
                  onSubmit={handleRunDailyPlan}
                  className="p-5 tf-card space-y-4"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      AI Daily Planner
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Provide your real available hours. The assistant schedules your pending tasks,
                      overdue priorities, and study blocks strictly within your window.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Target Date
                      </label>
                      <input
                        type="date"
                        required
                        value={planDate}
                        onChange={(e) => setPlanDate(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Your Available Time Slots
                      </label>
                      <input
                        type="text"
                        required
                        value={planAvailability}
                        onChange={(e) => setPlanAvailability(e.target.value)}
                        placeholder="e.g. 08:00 AM - 12:00 PM, 02:00 PM - 06:00 PM"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Focus Notes (optional)
                      </label>
                      <input
                        type="text"
                        value={planNotes}
                        onChange={(e) => setPlanNotes(e.target.value)}
                        placeholder="Prioritize GATE DBMS & assignment"
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={runningTool}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium disabled:opacity-50"
                    >
                      {runningTool ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CalendarClock className="w-3.5 h-3.5" />
                      )}
                      <span>{runningTool ? 'Building Schedule...' : 'Generate Daily Schedule'}</span>
                    </button>
                  </div>
                </form>
              )}

              {mode === 'prioritize' && (
                <div className="p-5 tf-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Intelligent Task Prioritization
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Ranks your pending tasks by deadline proximity, overdue risk, importance, and
                      effort. Priority changes require your approval before saving.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningTool}
                    onClick={handleRunPrioritize}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium whitespace-nowrap disabled:opacity-50 shrink-0"
                  >
                    {runningTool ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ListOrdered className="w-3.5 h-3.5" />
                    )}
                    <span>{runningTool ? 'Analyzing Tasks...' : 'Analyze & Rank Tasks'}</span>
                  </button>
                </div>
              )}

              {mode === 'project' && (
                <form
                  onSubmit={handleRunProjectBreakdown}
                  className="p-5 tf-card space-y-3"
                >
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Project Breakdown Assistant
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Describe a large objective to generate structured phases, dependencies, effort
                      estimates, and tasks ready for confirmation.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-9">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Project Objective
                      </label>
                      <input
                        type="text"
                        required
                        value={projectObjective}
                        onChange={(e) => setProjectObjective(e.target.value)}
                        placeholder="e.g. I want to build a full-stack college management system."
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        Target Deadline (optional)
                      </label>
                      <input
                        type="date"
                        value={projectDeadline}
                        onChange={(e) => setProjectDeadline(e.target.value)}
                        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={runningTool}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium disabled:opacity-50"
                    >
                      {runningTool ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FolderGit2 className="w-3.5 h-3.5" />
                      )}
                      <span>{runningTool ? 'Decomposing Project...' : 'Generate Project Plan'}</span>
                    </button>
                  </div>
                </form>
              )}

              {mode === 'study' && (
                <AiStudyPanel
                  conversationId={activeConversationId}
                  persistToChat
                  onResultToChat={({ conversationId }) => {
                    void syncAfterToolCall(conversationId);
                  }}
                />
              )}

              {mode === 'analytics' && (
                <div className="p-5 tf-card space-y-3">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Productivity Analytics Assistant
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Generates factual insights strictly from your recorded PostgreSQL tasks,
                      categories, study logs, focus sessions, and habits.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ANALYTICS_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={runningTool}
                        onClick={() => handleRunAnalytics(q)}
                        className="px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.04] text-xs text-slate-700 dark:text-slate-300 hover:border-[#1459F5] transition-colors disabled:opacity-50"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={analyticsQuestion}
                      onChange={(e) => setAnalyticsQuestion(e.target.value)}
                      placeholder="Ask a custom question about your productivity..."
                      className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      disabled={runningTool}
                      onClick={() => handleRunAnalytics()}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium disabled:opacity-50 shrink-0"
                    >
                      {runningTool ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <BarChart3 className="w-3.5 h-3.5" />
                      )}
                      <span>Analyze</span>
                    </button>
                  </div>
                </div>
              )}

              {mode === 'workload' && (
                <div className="p-5 tf-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Smart Deadline & Workload Analysis
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Detects overloaded days, approaching deadlines, overdue projects, and study
                      conflicts — suggesting balanced dates without auto-rescheduling.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={runningTool}
                    onClick={handleRunWorkloadAudit}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium whitespace-nowrap disabled:opacity-50 shrink-0"
                  >
                    {runningTool ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <ShieldAlert className="w-3.5 h-3.5" />
                    )}
                    <span>{runningTool ? 'Auditing Workload...' : 'Run Workload Audit'}</span>
                  </button>
                </div>
              )}

              {/* Conversational Thread Card */}
              <div className="tf-card flex flex-col min-h-[520px] max-h-[calc(100vh-15rem)] overflow-hidden">
                {/* Thread Header */}
                <div className="px-3.5 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate min-w-0">
                    {activeConversation?.title || 'New Conversation'}
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                    {messages.length} message{messages.length === 1 ? '' : 's'}
                  </div>
                </div>

                {/* Messages Scroll Area */}
                <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 sm:py-5 space-y-5">
                  {loadingMessages ? (
                    <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-4 h-4 animate-spin text-[#1459F5]" />
                      <span>Loading conversation...</span>
                    </div>
                  ) : messages.length === 0 && !streaming ? (
                    <div className="py-8 max-w-2xl mx-auto space-y-6">
                      <div className="text-center space-y-1.5">
                        <div className="w-11 h-11 rounded-2xl bg-[#EDF3FF] dark:bg-blue-950/70 text-[#1459F5] dark:text-blue-400 flex items-center justify-center mx-auto">
                          <Sparkles className="w-5 h-5" />
                        </div>
                        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                          How can I help organize your work today?
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Ask about your real tasks, create or update deadlines with confirmation,
                          or switch tools above for structured planning.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {SUGGESTED_PROMPTS.map((prompt) => (
                          <button
                            key={prompt}
                            type="button"
                            onClick={() => sendChatMessage(prompt)}
                            className="p-3.5 text-left rounded-2xl border border-black/[0.06] dark:border-white/[0.07] bg-[#F8F9FB] dark:bg-white/[0.03] hover:border-[#1459F5] dark:hover:border-blue-500 text-xs text-slate-700 dark:text-slate-300 transition-colors leading-relaxed"
                          >
                            {prompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {messages.map((msg) => {
                        const isUser = msg.role === 'user';
                        const meta = msg.metadata;

                        return (
                          <div
                            key={msg.id}
                            className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`max-w-[92%] sm:max-w-[85%] rounded-2xl px-4 py-3 ${
                                isUser
                                  ? 'bg-[#1459F5] text-white'
                                  : 'bg-[#F8F9FB] dark:bg-white/[0.03] border border-black/[0.06] dark:border-white/[0.07] text-slate-900 dark:text-slate-100 w-full'
                              }`}
                            >
                              {isUser ? (
                                <p className="text-sm whitespace-pre-wrap leading-relaxed">
                                  {msg.content}
                                </p>
                              ) : (
                                <div>
                                  <AiFormattedText content={msg.content} />

                                  {/* Clarification Callout */}
                                  {meta?.needsClarification && meta.clarificationQuestion && (
                                    <div className="mt-3 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300">
                                      <span className="font-semibold">Clarification needed: </span>
                                      {meta.clarificationQuestion}
                                    </div>
                                  )}

                                  {/* Schedule Timeline */}
                                  {meta?.schedule && meta.schedule.length > 0 && (
                                    <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                                      <div className="px-3.5 py-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                                        <span>Daily Schedule</span>
                                        {meta.scheduleDate && (
                                          <span className="font-mono tabular-nums text-slate-500">
                                            {meta.scheduleDate}
                                          </span>
                                        )}
                                      </div>
                                      <div className="divide-y divide-slate-100 dark:divide-slate-800">
                                        {meta.schedule.map((block, idx) => (
                                          <div
                                            key={idx}
                                            className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                          >
                                            <div className="flex items-start sm:items-center gap-3 min-w-0">
                                              <span className="font-mono tabular-nums font-medium text-[#1459F5] dark:text-blue-400 shrink-0">
                                                {block.startTime} – {block.endTime}
                                              </span>
                                              <div className="min-w-0">
                                                <div className="font-medium text-slate-900 dark:text-white">
                                                  {block.title}
                                                </div>
                                                {block.notes && (
                                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                                    {block.notes}
                                                  </div>
                                                )}
                                              </div>
                                            </div>
                                            <div className="text-[11px] text-slate-500 shrink-0 capitalize">
                                              {block.priority}
                                              {block.categoryName ? ` · ${block.categoryName}` : ''}
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Prioritization Ranking */}
                                  {meta?.prioritization && meta.prioritization.length > 0 && (
                                    <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
                                      {meta.prioritization.map((rec) => (
                                        <div key={rec.taskId} className="p-3.5 space-y-1 text-xs">
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div className="font-semibold text-slate-900 dark:text-white">
                                              <span className="font-mono text-[#1459F5] dark:text-blue-400 mr-2">
                                                #{rec.rank}
                                              </span>
                                              {rec.title}
                                            </div>
                                            <div className="font-mono text-[11px] text-slate-500 capitalize">
                                              {rec.currentPriority === rec.recommendedPriority
                                                ? `${rec.currentPriority} priority`
                                                : `${rec.currentPriority} -> ${rec.recommendedPriority}`}
                                              {rec.dueDate ? ` · Due ${rec.dueDate}` : ''}
                                            </div>
                                          </div>
                                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                                            {rec.explanation}
                                          </p>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Workload Warnings */}
                                  {meta?.workloadWarnings && meta.workloadWarnings.length > 0 && (
                                    <div className="mt-3 space-y-2">
                                      {meta.workloadWarnings.map((w, idx) => (
                                        <div
                                          key={idx}
                                          className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
                                            w.severity === 'high'
                                              ? 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/60 text-red-800 dark:text-red-300'
                                              : w.severity === 'medium'
                                                ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/60 text-amber-800 dark:text-amber-300'
                                                : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                                          }`}
                                        >
                                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                          <div>
                                            <div className="font-semibold">
                                              {w.title}
                                              {w.date ? ` (${w.date})` : ''}
                                            </div>
                                            <p className="mt-0.5 opacity-90">{w.detail}</p>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Study Questions */}
                                  {meta?.studyQuestions && meta.studyQuestions.length > 0 && (
                                    <InlineStudyQuestions questions={meta.studyQuestions} />
                                  )}

                                  {/* Action Confirmation Card */}
                                  {meta?.proposedActions && meta.proposedActions.length > 0 && (
                                    <AiActionConfirmationCard
                                      conversationId={activeConversationId}
                                      messageId={msg.id}
                                      actions={meta.proposedActions}
                                      actionStatus={meta.actionStatus}
                                      appliedActionIds={meta.appliedActionIds}
                                      onResolved={(st, ids) =>
                                        handleMessageActionResolved(msg.id, st, ids)
                                      }
                                    />
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Live Streaming Bubble */}
                      {streaming && (
                        <div className="flex justify-start">
                          <div className="max-w-[92%] sm:max-w-[85%] w-full rounded-xl px-4 py-3 bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                            {streamingText ? (
                              <AiFormattedText content={streamingText} />
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-slate-500">
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1459F5]" />
                                <span>Analyzing your workspace...</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                      <div ref={messagesEndRef} />
                    </>
                  )}
                </div>

                {/* Chat Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendChatMessage(input);
                  }}
                  className="p-3.5 border-t border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#16181D] shrink-0"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void sendChatMessage(input);
                        }
                      }}
                      placeholder="Ask TaskFlow AI to create a task, query deadlines, or plan your day..."
                      className="flex-1 resize-none px-4 py-2.5 text-sm rounded-xl border border-black/[0.08] dark:border-white/[0.1] bg-[#F8F9FB] dark:bg-[#0D0F12] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#1459F5] max-h-36"
                    />
                    {streaming ? (
                      <button
                        type="button"
                        onClick={handleStopStream}
                        aria-label="Stop response"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shrink-0"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>Stop</span>
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!input.trim() || runningTool}
                        aria-label="Send message"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold disabled:opacity-40 shrink-0 transition-colors shadow-xs"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Send</span>
                      </button>
                    )}
                  </div>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
