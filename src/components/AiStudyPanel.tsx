import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { apiRequest } from '../lib/api';
import type { AiProposedAction, AiStudyQuestion } from '../types';
import { AiActionConfirmationCard } from './AiActionConfirmationCard';
import { AiFormattedText } from './AiFormattedText';

export const CORE_STUDY_SUBJECTS = [
  'Data Structures and Algorithms',
  'Operating Systems',
  'Database Management Systems',
  'Computer Networks',
  'Computer Organization',
  'Theory of Computation',
  'Compiler Design',
  'Engineering Mathematics',
  'General Aptitude',
];

export type StudyAssistAction =
  | 'explain'
  | 'study_plan'
  | 'practice_questions'
  | 'syllabus_analysis'
  | 'revision_schedule';

const STUDY_MODES: Array<{ id: StudyAssistAction; label: string }> = [
  { id: 'explain', label: 'Explain Concept' },
  { id: 'study_plan', label: 'Study Plan' },
  { id: 'practice_questions', label: 'Practice Questions' },
  { id: 'syllabus_analysis', label: 'Syllabus Analysis' },
  { id: 'revision_schedule', label: 'Revision Schedule' },
];

interface AiStudyPanelProps {
  defaultSubject?: string;
  conversationId?: number | null;
  persistToChat?: boolean;
  onResultToChat?: (payload: { conversationId: number | null; message: unknown }) => void;
  compact?: boolean;
}

export function AiStudyPanel({
  defaultSubject,
  conversationId,
  persistToChat = false,
  onResultToChat,
  compact = false,
}: AiStudyPanelProps) {
  const { studySubjects, pushToast } = useWorkspace();

  const subjectOptions = useMemo(() => {
    const names = new Set<string>(studySubjects.map((s) => s.name));
    for (const preset of CORE_STUDY_SUBJECTS) {
      names.add(preset);
    }
    return Array.from(names);
  }, [studySubjects]);

  const [subject, setSubject] = useState<string>(
    defaultSubject || studySubjects[0]?.name || CORE_STUDY_SUBJECTS[0],
  );
  const [topic, setTopic] = useState('');
  const [action, setAction] = useState<StudyAssistAction>('explain');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    markdown: string;
    questions: AiStudyQuestion[];
    proposedActions: AiProposedAction[];
  } | null>(null);
  const [revealedAnswers, setRevealedAnswers] = useState<Record<number, boolean>>({});

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setLoading(true);
    setRevealedAnswers({});
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const data = await apiRequest<{
        conversationId: number | null;
        message: unknown;
        markdown: string;
        questions: AiStudyQuestion[];
        proposedActions: AiProposedAction[];
      }>('/api/ai/study-assist', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: conversationId ?? undefined,
          subject: subject.trim(),
          topic: topic.trim(),
          action,
          today,
          persistToChat,
        }),
      });

      if (persistToChat && onResultToChat) {
        onResultToChat({ conversationId: data.conversationId, message: data.message });
      } else {
        setResult({
          markdown: data.markdown,
          questions: data.questions ?? [],
          proposedActions: data.proposedActions ?? [],
        });
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Unable to generate study assistance.',
        'error',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={`${
        compact ? 'p-5' : 'p-6'
      } tf-card space-y-4`}
    >
      <div className="flex items-center gap-2">
        <BookOpen className="w-4 h-4 text-[#1459F5] dark:text-blue-400" />
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          AI Study Assistant
        </h3>
      </div>

      <form onSubmit={handleRun} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-5">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Subject
            </label>
            <select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {subjectOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-4">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Topic (optional)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Deadlocks, BCNF, Dijkstra"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
              Assistance Mode
            </label>
            <select
              value={action}
              onChange={(e) => setAction(e.target.value as StudyAssistAction)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {STUDY_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            Supports GATE CS subjects and your custom Study Planner syllabus.
          </span>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-semibold disabled:opacity-50 transition-colors shadow-xs"
          >
            {loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{loading ? 'Generating...' : 'Run Study Assistant'}</span>
          </button>
        </div>
      </form>

      {/* Inline Result (when used inside StudyPlannerView) */}
      {!persistToChat && result && (
        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
          <AiFormattedText content={result.markdown} />

          {result.questions.length > 0 && (
            <div className="space-y-2.5">
              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Practice Questions ({result.questions.length})
              </h4>
              {result.questions.map((q, idx) => {
                const isOpen = Boolean(revealedAnswers[idx]);
                return (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-2"
                  >
                    <p className="text-xs font-medium text-slate-900 dark:text-white">
                      Q{idx + 1}. {q.question}
                    </p>
                    {q.options && q.options.length > 0 && (
                      <ul className="space-y-1 pl-4 list-disc text-xs text-slate-600 dark:text-slate-300">
                        {q.options.map((opt, optIdx) => (
                          <li key={optIdx}>{opt}</li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setRevealedAnswers((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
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
                          <span>Show answer & explanation</span>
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
          )}

          {result.proposedActions.length > 0 && (
            <AiActionConfirmationCard actions={result.proposedActions} />
          )}
        </div>
      )}
    </div>
  );
}
