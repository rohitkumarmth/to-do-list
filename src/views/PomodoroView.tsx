import React, { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, format, isSameDay, subDays } from 'date-fns';
import {
  Check,
  CheckCircle2,
  Clock,
  Coffee,
  Flame,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import type { FocusMode, Task } from '../types';

interface AmbientTrack {
  id: string;
  title: string;
  subtitle: string;
  freq: number;
  type: 'brown' | 'rain' | 'drone';
}

const AMBIENT_TRACKS: AmbientTrack[] = [
  { id: 'warm-brown', title: 'Warm Brown Noise', subtitle: 'Deep Focus Studio', freq: 180, type: 'brown' },
  { id: 'soft-rain', title: 'Soft Studio Rain', subtitle: 'Filtered Ambient Noise', freq: 620, type: 'rain' },
  { id: 'binaural-hum', title: 'Calm Alpha Drone', subtitle: '144 Hz Harmonic Pad', freq: 144, type: 'drone' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSector(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const clampedEnd = Math.min(Math.max(endAngle, 0.5), 359.6);
  const start = polarToCartesian(cx, cy, r, clampedEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = clampedEnd - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    end.x,
    end.y,
    'A',
    r,
    r,
    0,
    largeArcFlag,
    1,
    start.x,
    start.y,
    'Z',
  ].join(' ');
}

export function PomodoroView() {
  const {
    settings,
    tasks,
    focusSessions,
    saveFocusSession,
    updateSettings,
    updateTask,
    openCreateTask,
  } = useWorkspace();

  const [focusMins, setFocusMins] = useState(settings?.pomodoroFocusMinutes ?? 25);
  const [shortMins, setShortMins] = useState(settings?.pomodoroShortBreakMinutes ?? 5);
  const [longMins, setLongMins] = useState(settings?.pomodoroLongBreakMinutes ?? 15);
  const [showDurationsPanel, setShowDurationsPanel] = useState(false);

  const [mode, setMode] = useState<FocusMode>('focus');
  const [secondsLeft, setSecondsLeft] = useState((settings?.pomodoroFocusMinutes ?? 25) * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [linkedTaskId, setLinkedTaskId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [selectedDayOffset, setSelectedDayOffset] = useState(0); // 0 = today

  // Real Web Audio API Ambient Focus Soundscape state
  const [trackIndex, setTrackIndex] = useState(0);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioVolume, setAudioVolume] = useState(0.35);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const sourceRef = useRef<AudioNode | null>(null);

  const intervalRef = useRef<number | null>(null);

  const getDurationForMode = (m: FocusMode, f = focusMins, s = shortMins, l = longMins) => {
    if (m === 'focus') return f;
    if (m === 'short_break') return s;
    return l;
  };

  useEffect(() => {
    if (settings && !isRunning) {
      setFocusMins(settings.pomodoroFocusMinutes);
      setShortMins(settings.pomodoroShortBreakMinutes);
      setLongMins(settings.pomodoroLongBreakMinutes);
      setSecondsLeft(
        getDurationForMode(
          mode,
          settings.pomodoroFocusMinutes,
          settings.pomodoroShortBreakMinutes,
          settings.pomodoroLongBreakMinutes,
        ) * 60,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings]);

  // Cleanup Web Audio on unmount
  const stopAmbientAudio = () => {
    try {
      if (sourceRef.current && 'stop' in sourceRef.current && typeof (sourceRef.current as OscillatorNode).stop === 'function') {
        (sourceRef.current as OscillatorNode).stop();
      }
      sourceRef.current?.disconnect();
      gainNodeRef.current?.disconnect();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    } catch {
      // Ignore audio cleanup errors
    }
    sourceRef.current = null;
    gainNodeRef.current = null;
    audioCtxRef.current = null;
  };

  const startAmbientTrack = (track: AmbientTrack, volume: number) => {
    stopAmbientAudio();
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.01, volume * 0.18), ctx.currentTime);
      gain.connect(ctx.destination);

      if (track.type === 'drone') {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(track.freq, ctx.currentTime);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(320, ctx.currentTime);
        osc.connect(filter);
        filter.connect(gain);
        osc.start();
        sourceRef.current = osc;
      } else {
        const bufferSize = ctx.sampleRate * 2;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const output = buffer.getChannelData(0);
        let lastOut = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          if (track.type === 'brown') {
            output[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = output[i];
            output[i] *= 3.2;
          } else {
            output[i] = white * 0.35;
          }
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        noise.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(track.freq, ctx.currentTime);
        noise.connect(filter);
        filter.connect(gain);
        noise.start();
        sourceRef.current = noise;
      }

      audioCtxRef.current = ctx;
      gainNodeRef.current = gain;
    } catch {
      // Ignore browser autoplay constraints
    }
  };

  useEffect(() => {
    return () => stopAmbientAudio();
  }, []);

  useEffect(() => {
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        Math.max(0.001, audioVolume * 0.18),
        audioCtxRef.current.currentTime,
        0.08,
      );
    }
  }, [audioVolume]);

  const handleToggleAudio = () => {
    if (audioPlaying) {
      stopAmbientAudio();
      setAudioPlaying(false);
    } else {
      startAmbientTrack(AMBIENT_TRACKS[trackIndex], audioVolume);
      setAudioPlaying(true);
    }
  };

  const handleCycleTrack = (dir: -1 | 1) => {
    const nextIdx = (trackIndex + dir + AMBIENT_TRACKS.length) % AMBIENT_TRACKS.length;
    setTrackIndex(nextIdx);
    if (audioPlaying) {
      startAmbientTrack(AMBIENT_TRACKS[nextIdx], audioVolume);
    }
  };

  const playCompletionTone = () => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.55);
    } catch {
      // Ignore autoplay restrictions
    }
  };

  const handleCompleteSession = async (completedMinutes?: number) => {
    setIsRunning(false);
    const mins = completedMinutes ?? getDurationForMode(mode);
    setSaving(true);
    try {
      await saveFocusSession({
        taskId: linkedTaskId,
        mode,
        durationMinutes: Math.max(1, Math.round(mins)),
      });
      playCompletionTone();
    } finally {
      setSaving(false);
    }
    const nextMode: FocusMode = mode === 'focus' ? 'short_break' : 'focus';
    setMode(nextMode);
    setSecondsLeft(getDurationForMode(nextMode) * 60);
  };

  useEffect(() => {
    if (!isRunning) {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }

    intervalRef.current = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (intervalRef.current) window.clearInterval(intervalRef.current);
          void handleCompleteSession();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (intervalRef.current) {
        window.clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, mode, linkedTaskId]);

  const switchMode = (nextMode: FocusMode) => {
    setIsRunning(false);
    setShowDurationsPanel(false);
    setMode(nextMode);
    setSecondsLeft(getDurationForMode(nextMode) * 60);
  };

  const handleReset = () => {
    setIsRunning(false);
    setSecondsLeft(getDurationForMode(mode) * 60);
  };

  const handleSaveDurations = async () => {
    try {
      await updateSettings({
        pomodoroFocusMinutes: focusMins,
        pomodoroShortBreakMinutes: shortMins,
        pomodoroLongBreakMinutes: longMins,
      });
      if (!isRunning) {
        setSecondsLeft(getDurationForMode(mode, focusMins, shortMins, longMins) * 60);
      }
      setShowDurationsPanel(false);
    } catch {
      // Keep panel open if saving fails so user can retry
    }
  };

  const totalSeconds = getDurationForMode(mode) * 60;
  const minutesDisplay = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secondsDisplay = String(secondsLeft % 60).padStart(2, '0');

  // Analog 60-minute clock face geometry (25:00 = 150deg, matching Reference Image 3!)
  const dialAngle = Math.min((secondsLeft / 3600) * 360, 359.5);
  const handEnd = polarToCartesian(150, 150, 114, dialAngle);
  const ticks = useMemo(() => Array.from({ length: 60 }, (_, i) => i), []);

  const now = new Date();
  const todayStr = format(now, 'yyyy-MM-dd');
  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'completed'),
    [tasks],
  );
  const linkedTask = useMemo(
    () => (linkedTaskId ? tasks.find((t) => t.id === linkedTaskId) ?? null : null),
    [linkedTaskId, tasks],
  );

  // 5-day calendar strip centered near today
  const miniStripDays = useMemo(() => {
    return Array.from({ length: 5 }, (_, i) => {
      const offset = i - 1; // yesterday, today, +1, +2, +3
      const date = addDays(now, offset);
      return { offset, date };
    });
  }, [now]);

  const selectedStripDate = addDays(now, selectedDayOffset);

  const selectedDayFocusSummary = useMemo(() => {
    const daySessions = focusSessions.filter(
      (s) => s.mode === 'focus' && isSameDay(new Date(s.completedAt), selectedStripDate),
    );
    const totalMins = daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
    const hrs = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    const latestSession = daySessions[0] ?? null;
    const latestTask =
      latestSession?.taskId ? tasks.find((t) => t.id === latestSession.taskId) ?? null : null;
    return {
      count: daySessions.length,
      totalMins,
      hrs,
      mins,
      pct: Math.min(100, Math.round((totalMins / 240) * 100)),
      latestSession,
      latestTask,
    };
  }, [focusSessions, selectedStripDate, tasks]);

  // 28-Day (7x4) Coral Heatmap computed from real focusSessions
  const heatmapDays = useMemo(() => {
    const minutesByIso = new Map<string, number>();
    for (const s of focusSessions) {
      if (s.mode !== 'focus') continue;
      const iso = format(new Date(s.completedAt), 'yyyy-MM-dd');
      minutesByIso.set(iso, (minutesByIso.get(iso) ?? 0) + s.durationMinutes);
    }

    return Array.from({ length: 28 }, (_, i) => {
      const day = subDays(now, 27 - i);
      const iso = format(day, 'yyyy-MM-dd');
      const mins = minutesByIso.get(iso) ?? 0;
      let shade = 'bg-[#F5D6D6]/20 border border-white/[0.04]';
      if (mins >= 90) shade = 'bg-[#8F272B]';
      else if (mins >= 50) shade = 'bg-[#E55B5B]';
      else if (mins >= 25) shade = 'bg-[#EE9090]';
      else if (mins > 0) shade = 'bg-[#F4C7C7]';
      return { iso, label: format(day, 'MMM d'), mins, shade };
    });
  }, [focusSessions, now]);

  const activeTrack = AMBIENT_TRACKS[trackIndex];

  const handleQuickCompleteTask = async (task: Task) => {
    await updateTask(task.id, { status: 'completed' });
    if (linkedTaskId === task.id) setLinkedTaskId(null);
  };

  return (
    <div className="space-y-6">
      {/* Deep Charcoal Focus Studio Shell (Reference Image 3) */}
      <section className="rounded-[24px] sm:rounded-[28px] bg-[#161618] text-white border border-white/[0.08] shadow-[0_18px_48px_rgba(15,23,42,0.22)] p-4 sm:p-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
          {/* LEFT STUDIO COLUMN (7 cols): Segmented Pill Bar, Analog Pie Dial, Soundscape & Task Card */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-6 min-w-0">
            {/* Top Segmented Pill Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap items-center gap-1 p-1.5 rounded-2xl sm:rounded-full bg-[#0D0D0F] border border-white/[0.07] max-w-full">
                <button
                  type="button"
                  onClick={() => switchMode('focus')}
                  className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    mode === 'focus' && !showDurationsPanel
                      ? 'bg-[#E55B5B] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('short_break')}
                  className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    mode === 'short_break' && !showDurationsPanel
                      ? 'bg-[#E55B5B] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Coffee className="w-3.5 h-3.5" />
                  <span>Short Break</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('long_break')}
                  className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    mode === 'long_break' && !showDurationsPanel
                      ? 'bg-[#E55B5B] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Long Break</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowDurationsPanel((p) => !p)}
                  className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    showDurationsPanel
                      ? 'bg-[#E55B5B] text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>Settings</span>
                </button>
              </div>
            </div>

            {/* Inline Custom Durations Panel (when Settings pill active) */}
            {showDurationsPanel ? (
              <div className="my-4 p-4 sm:p-6 rounded-2xl bg-[#0D0D0F] border border-white/[0.08] space-y-5 max-w-md mx-auto w-full">
                <div>
                  <h2 className="text-base font-bold text-white">Timer Intervals</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Customize your Pomodoro session and break lengths in minutes.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Focus (min)</label>
                    <input
                      type="number"
                      min={5}
                      max={120}
                      value={focusMins}
                      onChange={(e) => setFocusMins(Number(e.target.value) || 25)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-white/10 bg-[#161618] text-white focus:outline-none focus:border-[#E55B5B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Short Break</label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={shortMins}
                      onChange={(e) => setShortMins(Number(e.target.value) || 5)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-white/10 bg-[#161618] text-white focus:outline-none focus:border-[#E55B5B]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1.5">Long Break</label>
                    <input
                      type="number"
                      min={5}
                      max={60}
                      value={longMins}
                      onChange={(e) => setLongMins(Number(e.target.value) || 15)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl border border-white/10 bg-[#161618] text-white focus:outline-none focus:border-[#E55B5B]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDurationsPanel(false)}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDurations}
                    className="px-5 py-2 rounded-xl bg-[#E55B5B] hover:bg-[#D84B4B] text-white text-xs font-semibold"
                  >
                    Save Durations
                  </button>
                </div>
              </div>
            ) : (
              /* Signature Analog Radial Pie-Wedge Dial (Reference Image 3) */
              <div className="flex flex-col items-center justify-center py-2">
                <div className="relative w-52 h-52 min-[360px]:w-60 min-[360px]:h-60 sm:w-[276px] sm:h-[276px]">
                  <svg viewBox="0 0 300 300" className="w-full h-full">
                    <defs>
                      <linearGradient id="coralPieGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#E96D6D" />
                        <stop offset="100%" stopColor="#F29B9B" />
                      </linearGradient>
                    </defs>

                    {/* 60 Perimeter Radial Ticks */}
                    {ticks.map((t) => {
                      const angle = t * 6;
                      const isMajor = t % 5 === 0;
                      const outer = polarToCartesian(150, 150, 134, angle);
                      const inner = polarToCartesian(150, 150, isMajor ? 117 : 124, angle);
                      return (
                        <line
                          key={t}
                          x1={inner.x}
                          y1={inner.y}
                          x2={outer.x}
                          y2={outer.y}
                          stroke={isMajor ? '#8E7B7C' : '#403B3C'}
                          strokeWidth={isMajor ? 2.6 : 1.5}
                          strokeLinecap="round"
                        />
                      );
                    })}

                    {/* Blush Pink Clock Face */}
                    <circle cx="150" cy="150" r="92" fill="#F5D7D7" />

                    {/* Coral-Red Live Pie Sector */}
                    {secondsLeft > 0 && (
                      <path
                        d={describePieSector(150, 150, 92, 0, dialAngle)}
                        fill="url(#coralPieGrad)"
                      />
                    )}

                    {/* Bold Coral Clock Hand */}
                    <line
                      x1="150"
                      y1="150"
                      x2={handEnd.x}
                      y2={handEnd.y}
                      stroke="#F04444"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />

                    {/* Crisp Elevated White Center Hub */}
                    <circle cx="150" cy="150" r="24" fill="#EAEAEA" opacity="0.55" />
                    <circle cx="150" cy="150" r="19" fill="#FFFFFF" />
                  </svg>
                </div>

                {/* Tabular Time Display */}
                <div className="mt-2 text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-white/95">
                  {minutesDisplay}:{secondsDisplay}
                </div>
                {linkedTask && (
                  <p className="mt-1 text-xs text-[#F29B9B] font-medium truncate max-w-full px-2">
                    Focusing on: {linkedTask.title}
                  </p>
                )}

                {/* Primary Controls */}
                <div className="mt-5 flex items-center justify-center gap-2.5 sm:gap-3 w-full">
                  <button
                    type="button"
                    onClick={handleReset}
                    title="Reset timer"
                    aria-label="Reset timer"
                    className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0D0D0F] border border-white/10 hover:border-white/25 text-slate-300 hover:text-white flex items-center justify-center transition-colors shrink-0"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsRunning((r) => !r)}
                    className="inline-flex items-center justify-center gap-2 px-5 sm:px-9 py-2.5 sm:py-3 rounded-xl bg-[#E55B5B] hover:bg-[#D94A4A] text-white text-xs sm:text-sm font-semibold shadow-[0_8px_22px_rgba(229,91,91,0.32)] transition-all whitespace-nowrap"
                  >
                    {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    <span>{isRunning ? 'Pause session' : 'Start session'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const elapsedMins = Math.max(
                        1,
                        Math.round((totalSeconds - secondsLeft) / 60) || getDurationForMode(mode),
                      );
                      void handleCompleteSession(elapsedMins);
                    }}
                    title="Complete and log session now"
                    aria-label="Log session now"
                    className="w-11 h-11 rounded-xl bg-[#0D0D0F] border border-white/10 hover:border-[#E55B5B]/60 text-slate-300 hover:text-[#F29B9B] disabled:opacity-50 flex items-center justify-center transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Split Cards: Focus Soundscape + Task Checklist (Reference Image 3) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Real Web Audio Focus Soundscape Card */}
              <div className="rounded-2xl bg-[#0D0D0F] border border-white/[0.07] p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-base font-bold text-white">Focus Audio</div>
                    <div className="text-xs text-slate-400 truncate mt-0.5">
                      {activeTrack.title} · {activeTrack.subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAudioVolume((v) => (v > 0 ? 0 : 0.35))}
                    aria-label={audioVolume === 0 ? 'Unmute focus audio' : 'Mute focus audio'}
                    className="w-7 h-7 rounded-full border border-[#E55B5B]/50 text-[#E55B5B] flex items-center justify-center shrink-0 hover:bg-[#E55B5B]/15 transition-colors"
                  >
                    {audioVolume === 0 ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>

                {/* Volume Slider styled like Reference Image 3 red progress bar */}
                <div className="space-y-1">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioVolume}
                    onChange={(e) => setAudioVolume(Number(e.target.value))}
                    aria-label="Ambient volume"
                    className="w-full h-1.5 rounded-full accent-[#E55B5B] bg-white/10 cursor-pointer"
                  />
                </div>

                <div className="flex items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => handleCycleTrack(-1)}
                    aria-label="Previous ambient track"
                    className="p-1.5 text-[#E55B5B]/80 hover:text-[#E55B5B] transition-colors"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleAudio}
                    aria-label={audioPlaying ? 'Pause focus sound' : 'Play focus sound'}
                    className="w-10 h-10 rounded-full bg-[#E55B5B] hover:bg-[#D94A4A] text-white flex items-center justify-center shadow-md transition-colors"
                  >
                    {audioPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCycleTrack(1)}
                    aria-label="Next ambient track"
                    className="p-1.5 text-[#E55B5B]/80 hover:text-[#E55B5B] transition-colors"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Linked Task Checklist Card */}
              <div className="rounded-2xl bg-[#0D0D0F] border border-white/[0.07] p-5 flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-bold text-white">Task</h2>
                  <button
                    type="button"
                    onClick={() => openCreateTask({ dueDate: todayStr })}
                    aria-label="Add focus task"
                    title="Add task"
                    className="w-7 h-7 rounded-full border border-[#E55B5B]/60 text-[#E55B5B] hover:bg-[#E55B5B] hover:text-white flex items-center justify-center transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-2 flex-1 max-h-36 overflow-y-auto pr-1">
                  {activeTasks.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">
                      No pending tasks. Click + to add one.
                    </p>
                  ) : (
                    activeTasks.slice(0, 6).map((task) => {
                      const isLinked = linkedTaskId === task.id;
                      return (
                        <div
                          key={task.id}
                          className={`flex items-center gap-2.5 px-2 py-1.5 rounded-lg transition-colors ${
                            isLinked ? 'bg-[#E55B5B]/15 text-white' : 'text-slate-300 hover:bg-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleQuickCompleteTask(task)}
                            title="Mark completed"
                            aria-label={`Complete ${task.title}`}
                            className="w-4 h-4 rounded-[4px] bg-white/10 hover:bg-[#E55B5B] border border-white/15 flex items-center justify-center shrink-0 transition-colors"
                          >
                            <Check className="w-2.5 h-2.5 opacity-0 hover:opacity-100 text-white" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setLinkedTaskId(isLinked ? null : task.id)}
                            className="text-xs text-left truncate flex-1"
                          >
                            {task.title}
                          </button>
                          {isLinked && (
                            <span className="text-[10px] font-semibold text-[#F29B9B] shrink-0">
                              Active
                            </span>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT STUDIO COLUMN (5 cols): Focus Calendar Timeline + 7x4 Coral Progress Report */}
          <div className="lg:col-span-5 flex flex-col gap-5">
            {/* Focus Calendar & Day Block Card (Reference Image 3) */}
            <div className="rounded-2xl bg-[#0D0D0F] border border-white/[0.07] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">Calendar</h2>
                <button
                  type="button"
                  onClick={() => setSelectedDayOffset(0)}
                  className="px-3 py-1 rounded-full border border-[#E55B5B]/40 text-[11px] font-medium text-[#F29B9B] hover:bg-[#E55B5B]/10 transition-colors"
                >
                  Today
                </button>
              </div>

              {/* 5-Day Interactive Strip */}
              <div className="grid grid-cols-5 gap-2">
                {miniStripDays.map(({ offset, date }) => {
                  const isSelected = offset === selectedDayOffset;
                  return (
                    <button
                      key={offset}
                      type="button"
                      onClick={() => setSelectedDayOffset(offset)}
                      className={`py-2.5 rounded-xl flex flex-col items-center justify-center transition-colors ${
                        isSelected
                          ? 'bg-[#6F272B] border border-[#E55B5B]/60 text-white'
                          : 'bg-[#17171A] border border-white/[0.05] text-slate-400 hover:text-white'
                      }`}
                    >
                      <span className="text-[10px] font-medium opacity-80">
                        {format(date, 'EEE')}
                      </span>
                      <span className="mt-1 text-sm font-bold font-mono tabular-nums">
                        {format(date, 'd')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Focus Summary Line + Slim Coral Progress Bar */}
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-300 font-mono tabular-nums">
                  <span>{selectedDayFocusSummary.count} focus blocks</span>
                  <span className="text-white font-semibold">
                    {selectedDayFocusSummary.hrs}H {selectedDayFocusSummary.mins}M Focus
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#E55B5B] transition-all duration-300"
                    style={{ width: `${Math.max(selectedDayFocusSummary.pct, 8)}%` }}
                  />
                </div>
              </div>

              {/* Visual Focus Block Preview */}
              <div className="flex items-stretch gap-3 pt-1">
                <div className="flex flex-col justify-between text-[10px] font-mono text-slate-500 py-1 shrink-0">
                  <span>09:00</span>
                  <span>10:00</span>
                  <span>11:00</span>
                </div>
                <div className="flex-1 rounded-xl bg-[#663638]/75 border border-[#E55B5B]/25 p-5 flex flex-col items-center justify-center text-center min-h-[116px]">
                  <span className="text-sm font-semibold text-white">
                    {linkedTask
                      ? linkedTask.title
                      : selectedDayFocusSummary.latestTask
                        ? selectedDayFocusSummary.latestTask.title
                        : selectedDayFocusSummary.count > 0
                          ? 'Deep Focus Session'
                          : 'Ready for Deep Focus'}
                  </span>
                  <span className="mt-1 text-[11px] text-[#F2B8B8]">
                    {isRunning
                      ? `${minutesDisplay}:${secondsDisplay} remaining`
                      : selectedDayFocusSummary.count > 0
                        ? `${selectedDayFocusSummary.totalMins} min logged on ${format(selectedStripDate, 'MMM d')}`
                        : 'Select a task on the left or press Start session'}
                  </span>
                </div>
              </div>
            </div>

            {/* 7x4 Coral Heatmap Progress Report Card (Reference Image 3) */}
            <div className="rounded-2xl bg-[#0D0D0F] border border-white/[0.07] p-5 flex-1 flex flex-col justify-between space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white">Progress Report</h2>
                <span className="px-3 py-1 rounded-full border border-[#E55B5B]/40 text-[11px] font-medium text-[#F29B9B]">
                  Last 4 Weeks
                </span>
              </div>

              <div>
                <div className="grid grid-cols-7 gap-2 mb-2">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                    <div key={d} className="text-center text-[10px] text-slate-500 font-medium">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-2">
                  {heatmapDays.map((cell) => (
                    <div
                      key={cell.iso}
                      title={`${cell.label}: ${cell.mins} min focused`}
                      className={`aspect-square rounded-[7px] transition-transform hover:scale-105 ${cell.shade}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                <span>Less focus</span>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-[3px] bg-[#F5D6D6]/20" />
                  <span className="w-3 h-3 rounded-[3px] bg-[#F4C7C7]" />
                  <span className="w-3 h-3 rounded-[3px] bg-[#EE9090]" />
                  <span className="w-3 h-3 rounded-[3px] bg-[#E55B5B]" />
                  <span className="w-3 h-3 rounded-[3px] bg-[#8F272B]" />
                </div>
                <span>More focus</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Recent Focus Sessions History Card */}
      <section className="tf-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-[15px] font-bold text-slate-950 dark:text-white">
              Recent Focus Sessions
            </h2>
            <p className="text-xs text-slate-400 dark:text-slate-500">
              Persisted automatically to your workspace analytics
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400">
            {focusSessions.filter((s) => s.mode === 'focus').length} total sessions
          </span>
        </div>

        {focusSessions.length === 0 ? (
          <div className="py-8 rounded-2xl bg-[#F7F8FA] dark:bg-white/[0.03] text-center text-xs text-slate-400 dark:text-slate-500">
            Completed Pomodoro focus sessions will appear here.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-72 overflow-y-auto">
            {focusSessions.slice(0, 15).map((s) => {
              const task = s.taskId ? tasks.find((t) => t.id === s.taskId) : null;
              return (
                <div
                  key={s.id}
                  className="py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {task ? task.title : s.mode === 'focus' ? 'Deep Focus Block' : 'Break'}
                    </div>
                    <div className="text-slate-400 dark:text-slate-500 mt-0.5">
                      {format(new Date(s.completedAt), 'MMM d, h:mm a')}
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#FEE2E2] dark:bg-red-950/50 text-[#B91C1C] dark:text-red-300 font-mono tabular-nums font-semibold shrink-0">
                    {s.durationMinutes}m
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
