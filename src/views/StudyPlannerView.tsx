import React, { useMemo, useState } from 'react';
import { differenceInCalendarDays, format, parseISO, subDays } from 'date-fns';
import { BookOpen, Clock, Loader2, Plus, Sparkles, Trash2, X } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AiStudyPanel } from '../components/AiStudyPanel';
import { useWorkspace } from '../context/WorkspaceContext';
import type { StudyTopicStatus } from '../types';

const STATUS_LABELS: Record<StudyTopicStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
  needs_revision: 'Needs Revision',
};

const SUBJECT_COLORS = ['#4F46E5', '#7C3AED', '#0284C7', '#0D9488', '#16A34A', '#D97706', '#DC2626'];

export function StudyPlannerView() {
  const {
    studySubjects,
    studyLogs,
    createSubject,
    deleteSubject,
    createTopic,
    updateTopic,
    deleteTopic,
    logStudyHours,
    openCreateTask,
  } = useWorkspace();

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedSubjectId, setSelectedSubjectId] = useState<number | null>(null);
  const [showStudyAi, setShowStudyAi] = useState(false);

  // Subject Modal State
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [subName, setSubName] = useState('');
  const [subDesc, setSubDesc] = useState('');
  const [subExamDate, setSubExamDate] = useState('');
  const [subTargetHours, setSubTargetHours] = useState('2');
  const [subColor, setSubColor] = useState('#4F46E5');
  const [savingSubject, setSavingSubject] = useState(false);

  // Topic Form State
  const [topicChapter, setTopicChapter] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [topicRevisionDate, setTopicRevisionDate] = useState('');
  const [savingTopic, setSavingTopic] = useState(false);

  // Study Log Modal State
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logSubjectId, setLogSubjectId] = useState('');
  const [logTopicId, setLogTopicId] = useState('');
  const [logDate, setLogDate] = useState(todayStr);
  const [logHours, setLogHours] = useState('1.5');
  const [logNotes, setLogNotes] = useState('');
  const [savingLog, setSavingLog] = useState(false);

  const activeSubject = useMemo(() => {
    if (selectedSubjectId) {
      const found = studySubjects.find((s) => s.id === selectedSubjectId);
      if (found) return found;
    }
    return studySubjects[0] ?? null;
  }, [studySubjects, selectedSubjectId]);

  const metrics = useMemo(() => {
    const allTopics = studySubjects.flatMap((s) => s.topics);
    const completedTopics = allTopics.filter((t) => t.status === 'completed').length;
    const syllabusPct =
      allTopics.length > 0 ? Math.round((completedTopics / allTopics.length) * 100) : 0;

    const todayHours = studyLogs
      .filter((l) => l.logDate === todayStr)
      .reduce((sum, l) => sum + l.hours, 0);
    const totalTargetHours = studySubjects.reduce((sum, s) => sum + s.targetHoursPerDay, 0);

    const totalHoursLogged = studyLogs.reduce((sum, l) => sum + l.hours, 0);

    const upcomingRevisions = studySubjects
      .flatMap((s) =>
        s.topics
          .filter((t) => Boolean(t.nextRevisionDate))
          .map((t) => ({ ...t, subjectName: s.name, subjectColor: s.color })),
      )
      .sort((a, b) => (a.nextRevisionDate ?? '').localeCompare(b.nextRevisionDate ?? ''));

    const upcomingExams = studySubjects
      .filter((s) => s.examDate && s.examDate >= todayStr)
      .sort((a, b) => (a.examDate ?? '').localeCompare(b.examDate ?? ''));

    return {
      totalTopics: allTopics.length,
      completedTopics,
      syllabusPct,
      todayHours: Number(todayHours.toFixed(1)),
      totalTargetHours: Number(totalTargetHours.toFixed(1)),
      totalHoursLogged: Number(totalHoursLogged.toFixed(1)),
      upcomingRevisions,
      upcomingExams,
    };
  }, [studySubjects, studyLogs, todayStr]);

  const weeklyStudyData = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = subDays(new Date(), 6 - i);
      const iso = format(d, 'yyyy-MM-dd');
      const hrs = studyLogs
        .filter((l) => l.logDate === iso)
        .reduce((acc, l) => acc + l.hours, 0);
      return {
        day: format(d, 'EEE'),
        Hours: Number(hrs.toFixed(2)),
      };
    });
  }, [studyLogs]);

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    setSavingSubject(true);
    try {
      const created = await createSubject({
        name: subName.trim(),
        description: subDesc.trim(),
        examDate: subExamDate || null,
        targetHoursPerDay: Number(subTargetHours) || 2,
        color: subColor,
      });
      setSelectedSubjectId(created.id);
      setSubName('');
      setSubDesc('');
      setSubExamDate('');
      setSubjectModalOpen(false);
    } finally {
      setSavingSubject(false);
    }
  };

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSubject || !topicChapter.trim() || !topicTitle.trim()) return;
    setSavingTopic(true);
    try {
      await createTopic({
        subjectId: activeSubject.id,
        chapter: topicChapter.trim(),
        title: topicTitle.trim(),
        nextRevisionDate: topicRevisionDate || null,
      });
      setTopicChapter('');
      setTopicTitle('');
      setTopicRevisionDate('');
    } finally {
      setSavingTopic(false);
    }
  };

  const handleLogStudy = async (e: React.FormEvent) => {
    e.preventDefault();
    const sid = Number(logSubjectId || activeSubject?.id);
    const hrs = Number(logHours);
    if (!sid || !hrs || hrs <= 0) return;
    setSavingLog(true);
    try {
      await logStudyHours({
        subjectId: sid,
        topicId: logTopicId ? Number(logTopicId) : null,
        logDate,
        hours: hrs,
        notes: logNotes.trim(),
      });
      setLogNotes('');
      setLogModalOpen(false);
    } finally {
      setSavingLog(false);
    }
  };

  const logModalSubject = studySubjects.find(
    (s) => s.id === Number(logSubjectId || activeSubject?.id),
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Study Planner
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Track subjects, syllabus chapters, exam countdowns, daily hours, and revision schedules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <button
            type="button"
            onClick={() => setShowStudyAi((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              showStudyAi
                ? 'bg-[#EDF3FF] dark:bg-blue-950/60 border-[#1459F5]/40 dark:border-blue-700 text-[#1459F5] dark:text-blue-300'
                : 'border-black/[0.08] dark:border-white/10 bg-white dark:bg-[#16181D] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>{showStudyAi ? 'Hide AI Study Assistant' : 'AI Study Assistant'}</span>
          </button>
          {studySubjects.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setLogSubjectId(String(activeSubject?.id ?? studySubjects[0].id));
                setLogTopicId('');
                setLogDate(todayStr);
                setLogModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>Log Study Hours</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSubjectModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" />
            <span>Add Subject</span>
          </button>
        </div>
      </div>

      {/* Inline AI Study Assistant */}
      {showStudyAi && (
        <AiStudyPanel defaultSubject={activeSubject?.name} persistToChat={false} />
      )}

      {/* Study Progress Dashboard KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 tf-card min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Syllabus Completion
          </div>
          <div className="mt-2 text-2xl font-bold font-mono tabular-nums text-[#1459F5] dark:text-blue-400">
            {metrics.syllabusPct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.completedTopics} of {metrics.totalTopics} topics completed
          </div>
        </div>

        <div className="p-4 sm:p-5 tf-card min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Today&apos;s Study Hours
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-white">
            {metrics.todayHours}h
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Daily target: {metrics.totalTargetHours || 0}h
          </div>
        </div>

        <div className="p-4 sm:p-5 tf-card min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total Hours Logged
          </div>
          <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {metrics.totalHoursLogged}h
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Across {studySubjects.length} subject{studySubjects.length === 1 ? '' : 's'}
          </div>
        </div>

        <div className="p-4 sm:p-5 tf-card min-w-0">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Next Exam
          </div>
          {metrics.upcomingExams.length > 0 ? (
            <>
              <div className="mt-2 text-2xl font-semibold font-mono tabular-nums text-amber-600 dark:text-amber-400">
                {differenceInCalendarDays(
                  parseISO(metrics.upcomingExams[0].examDate!),
                  new Date(),
                )}
                d
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                {metrics.upcomingExams[0].name} ({metrics.upcomingExams[0].examDate})
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-2xl font-semibold font-mono text-slate-400">—</div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                No exam date set
              </div>
            </>
          )}
        </div>
      </section>

      {studySubjects.length === 0 ? (
        <div className="p-12 tf-card text-center">
          <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Start planning your syllabus
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Add subjects like DBMS, Operating Systems, or Algorithms to track chapters, exam dates,
            and revision schedules.
          </p>
          <button
            type="button"
            onClick={() => setSubjectModalOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add First Subject</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Subjects List */}
          <div className="lg:col-span-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Subjects</h2>
            <div className="space-y-2.5">
              {studySubjects.map((subject) => {
                const done = subject.topics.filter((t) => t.status === 'completed').length;
                const total = subject.topics.length;
                const pct = total > 0 ? Math.round((done / total) * 100) : 0;
                const isSelected = activeSubject?.id === subject.id;

                return (
                  <div
                    key={subject.id}
                    onClick={() => setSelectedSubjectId(subject.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedSubjectId(subject.id);
                      }
                    }}
                    className={`p-4 rounded-[20px] border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#EDF3FF]/70 dark:bg-blue-950/35 border-[#1459F5]/40 dark:border-blue-600'
                        : 'bg-white dark:bg-[#16181D] border-black/[0.06] dark:border-white/[0.07] hover:border-slate-300 dark:hover:border-white/15'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: subject.color }}
                        />
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {subject.name}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteSubject(subject.id);
                        }}
                        aria-label={`Delete ${subject.name}`}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                      <span className="font-mono tabular-nums">
                        {subject.targetHoursPerDay}h/day target
                      </span>
                      {subject.examDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Exam {subject.examDate}</span>
                        </>
                      )}
                    </div>

                    <div className="mt-3">
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-slate-500 tabular-nums">
                          {done}/{total} topics
                        </span>
                        <span className="font-mono font-medium tabular-nums text-slate-700 dark:text-slate-300">
                          {pct}%
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: subject.color }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Weekly Study Hours Mini Chart */}
            <div className="p-4 tf-card">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-3">
                Daily Study Hours (7 Days)
              </h3>
              <div className="h-36 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={weeklyStudyData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} width={24} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid rgba(148,163,184,0.25)',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="Hours" fill="#1459F5" radius={[6, 6, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Active Subject Chapters & Topics + Revision Schedule */}
          <div className="lg:col-span-8 space-y-6">
            {activeSubject && (
              <div className="p-5 tf-card space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      {activeSubject.name} — Chapters & Topics
                    </h2>
                    {activeSubject.description && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {activeSubject.description}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      openCreateTask({
                        title: `Study: ${activeSubject.name}`,
                        dueDate: todayStr,
                        priority: 'high',
                      })
                    }
                    className="text-xs font-semibold text-[#1459F5] dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    + Create Study Task
                  </button>
                </div>

                {/* Add Topic Form */}
                <form
                  onSubmit={handleAddTopic}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                >
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Chapter
                    </label>
                    <input
                      type="text"
                      required
                      value={topicChapter}
                      onChange={(e) => setTopicChapter(e.target.value)}
                      placeholder="Unit 1 / Ch 3"
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Topic Title
                    </label>
                    <input
                      type="text"
                      required
                      value={topicTitle}
                      onChange={(e) => setTopicTitle(e.target.value)}
                      placeholder="Normalization & BCNF"
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Revision Date
                    </label>
                    <input
                      type="date"
                      value={topicRevisionDate}
                      onChange={(e) => setTopicRevisionDate(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="submit"
                      disabled={savingTopic}
                      className="w-full py-2 px-3 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium"
                    >
                      Add
                    </button>
                  </div>
                </form>

                {/* Topics Table */}
                {activeSubject.topics.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
                    No chapters or topics added to {activeSubject.name} yet.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeSubject.topics.map((topic) => (
                      <div
                        key={topic.id}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {topic.chapter}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {topic.studyHoursLogged}h logged
                            </span>
                            {topic.nextRevisionDate && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={`font-mono tabular-nums ${
                                    topic.nextRevisionDate <= todayStr &&
                                    topic.status !== 'completed'
                                      ? 'text-amber-600 dark:text-amber-400 font-medium'
                                      : ''
                                  }`}
                                >
                                  Revise {topic.nextRevisionDate}
                                </span>
                              </>
                            )}
                          </div>
                          <div
                            className={`mt-0.5 text-sm font-medium ${
                              topic.status === 'completed'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {topic.title}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                          <select
                            aria-label={`Status for ${topic.title}`}
                            value={topic.status}
                            onChange={(e) =>
                              updateTopic(topic.id, {
                                status: e.target.value as StudyTopicStatus,
                              })
                            }
                            className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 max-w-full"
                          >
                            {Object.entries(STATUS_LABELS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </select>

                          <input
                            type="date"
                            aria-label={`Revision date for ${topic.title}`}
                            value={topic.nextRevisionDate ?? ''}
                            onChange={(e) =>
                              updateTopic(topic.id, {
                                nextRevisionDate: e.target.value || null,
                              })
                            }
                            className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 max-w-full"
                          />

                          <button
                            type="button"
                            onClick={() => deleteTopic(activeSubject.id, topic.id)}
                            aria-label={`Delete ${topic.title}`}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Revision Schedule Panel */}
            <div className="p-5 tf-card">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
                Revision Schedule
              </h2>
              {metrics.upcomingRevisions.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Set a revision date on any topic to build your spaced-repetition revision queue.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {metrics.upcomingRevisions.slice(0, 8).map((rev) => (
                    <div
                      key={rev.id}
                      className="py-2.5 flex items-center justify-between gap-3 text-sm"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {rev.title}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {rev.subjectName} · {rev.chapter} · {STATUS_LABELS[rev.status]}
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums shrink-0 ${
                          rev.nextRevisionDate! <= todayStr
                            ? 'text-amber-600 dark:text-amber-400 font-semibold'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {rev.nextRevisionDate}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {subjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setSubjectModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md tf-card shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Add Study Subject
              </h2>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateSubject} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject Name
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="e.g. Database Management Systems"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Description / Syllabus Scope
                </label>
                <input
                  type="text"
                  value={subDesc}
                  onChange={(e) => setSubDesc(e.target.value)}
                  placeholder="GATE CS + Semester Exam syllabus"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Exam Date
                  </label>
                  <input
                    type="date"
                    value={subExamDate}
                    onChange={(e) => setSubExamDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Daily Target (hrs)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="16"
                    value={subTargetHours}
                    onChange={(e) => setSubTargetHours(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Accent Color
                </label>
                <div className="flex gap-2">
                  {SUBJECT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setSubColor(c)}
                      className={`w-6 h-6 rounded-md ${
                        subColor === c ? 'ring-2 ring-offset-2 ring-indigo-600' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSubject}
                  className="px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  {savingSubject && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Subject</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Study Hours Modal */}
      {logModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setLogModalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-md tf-card shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Log Study Session
              </h2>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleLogStudy} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <select
                  value={logSubjectId}
                  onChange={(e) => {
                    setLogSubjectId(e.target.value);
                    setLogTopicId('');
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {studySubjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              {logModalSubject && logModalSubject.topics.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Topic (optional)
                  </label>
                  <select
                    value={logTopicId}
                    onChange={(e) => setLogTopicId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="">General Subject Study</option>
                    {logModalSubject.topics.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.chapter}: {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Hours Studied
                  </label>
                  <input
                    type="number"
                    required
                    step="0.25"
                    min="0.25"
                    max="24"
                    value={logHours}
                    onChange={(e) => setLogHours(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <input
                  type="text"
                  value={logNotes}
                  onChange={(e) => setLogNotes(e.target.value)}
                  placeholder="Solved 20 GATE PYQs..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLog}
                  className="px-4 py-2 rounded-lg bg-[#1459F5] hover:bg-[#0E4AD8] text-white text-xs font-medium flex items-center gap-1.5"
                >
                  {savingLog && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Log Hours</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
