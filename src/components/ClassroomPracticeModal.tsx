import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  HelpCircle,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  X,
  XCircle,
} from 'lucide-react';
import type { GeneratedQuestionDraft, QuestionDifficulty, QuestionType } from '../types';

interface ClassroomPracticeModalProps {
  title: string;
  subjectLabel: string;
  levelLabel: string;
  globalStimulus?: string;
  drafts: GeneratedQuestionDraft[];
  accentColor: string;
  onClose: () => void;
}

const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'Pilihan Ganda Kompleks',
  true_false: 'Benar / Salah',
  matching: 'Menjodohkan',
  short_answer: 'Isian Singkat',
  essay: 'Esai / Uraian',
};

const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  mudah: 'Mudah',
  sedang: 'Sedang',
  sulit: 'Sulit',
  hots: 'HOTS',
};

function parseCorrectSet(raw: string): Set<string> {
  return new Set(
    String(raw || '')
      .split(/[,;|/]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
}

function parseMatchingPairs(
  item: GeneratedQuestionDraft
): Array<{ left: string; right: string }> {
  const raw = String(item.correct_answer || '').trim();
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as Array<{ left?: unknown; right?: unknown }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((p, i) => ({
          left: String(p.left || item.options[i]?.option_label || `Premis ${i + 1}`).trim(),
          right: String(p.right || item.options[i]?.option_text || '').trim(),
        }));
      }
    } catch {
      // fallback below
    }
  }
  return item.options.map((o, i) => ({
    left: String(o.option_label || `Premis ${i + 1}`).trim(),
    right: String(o.option_text || '').trim(),
  }));
}

function isTrueAnswer(raw: string): boolean {
  const lower = String(raw || '').trim().toLowerCase();
  return lower === 'benar' || lower === 'true' || lower === 'b' || lower === 't';
}

export function ClassroomPracticeModal({
  title,
  subjectLabel,
  levelLabel,
  globalStimulus = '',
  drafts,
  accentColor,
  onClose,
}: ClassroomPracticeModalProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showStimulus, setShowStimulus] = useState(true);
  const [singleAnswers, setSingleAnswers] = useState<Record<string, string>>({});
  const [multiAnswers, setMultiAnswers] = useState<Record<string, string[]>>({});
  const [matchingAnswers, setMatchingAnswers] = useState<Record<string, Record<number, string>>>({});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>({});
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [timerDurationSec, setTimerDurationSec] = useState<number>(0);
  const [customSecondsInput, setCustomSecondsInput] = useState<string>('45');
  const [showTimerMenu, setShowTimerMenu] = useState<boolean>(false);
  const [isTimerRunning, setIsTimerRunning] = useState<boolean>(false);
  const [timerState, setTimerState] = useState<{ questionIdx: number; remaining: number }>({
    questionIdx: 0,
    remaining: 0,
  });
  const activeNavBtnRef = useRef<HTMLButtonElement | null>(null);
  const timerMenuRef = useRef<HTMLDivElement | null>(null);

  const safeIndex = Math.min(currentIndex, Math.max(0, drafts.length - 1));
  const currentItem = drafts[safeIndex];
  const remainingSeconds =
    timerDurationSec > 0
      ? timerState.questionIdx === safeIndex
        ? timerState.remaining
        : timerDurationSec
      : 0;

  function goToQuestion(nextIndex: number) {
    const clamped = Math.max(0, Math.min(drafts.length - 1, nextIndex));
    setCurrentIndex(clamped);
    setTimerState({ questionIdx: clamped, remaining: timerDurationSec });
  }

  function applyTimerDuration(sec: number) {
    const clean = Math.max(0, Math.min(3600, Math.round(sec)));
    setTimerDurationSec(clean);
    setTimerState({ questionIdx: safeIndex, remaining: clean });
    setIsTimerRunning(clean > 0);
    setShowTimerMenu(false);
  }

  useEffect(() => {
    activeNavBtnRef.current?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: 'smooth',
    });
  }, [safeIndex]);

  useEffect(() => {
    if (!showTimerMenu) return;
    function handleOutsideClick(e: MouseEvent) {
      if (timerMenuRef.current && !timerMenuRef.current.contains(e.target as Node)) {
        setShowTimerMenu(false);
      }
    }
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [showTimerMenu]);

  useEffect(() => {
    if (timerDurationSec <= 0 || !isTimerRunning) return;
    if (remainingSeconds <= 0) {
      if (safeIndex < drafts.length - 1) {
        const nextIdx = safeIndex + 1;
        setCurrentIndex(nextIdx);
        setTimerState({ questionIdx: nextIdx, remaining: timerDurationSec });
      } else {
        setIsTimerRunning(false);
      }
      return;
    }

    const tick = window.setTimeout(() => {
      setTimerState({
        questionIdx: safeIndex,
        remaining: Math.max(0, remainingSeconds - 1),
      });
    }, 1000);

    return () => window.clearTimeout(tick);
  }, [timerDurationSec, isTimerRunning, remainingSeconds, safeIndex, drafts.length]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (showTimerMenu) {
          setShowTimerMenu(false);
        } else {
          onClose();
        }
      } else if (e.key === 'ArrowRight') {
        goToQuestion(safeIndex + 1);
      } else if (e.key === 'ArrowLeft') {
        goToQuestion(safeIndex - 1);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Deterministic shuffled right choices per matching question
  const shuffledMatchingRight = useMemo(() => {
    const map: Record<string, string[]> = {};
    drafts.forEach((d) => {
      if (d.type !== 'matching') return;
      const pairs = parseMatchingPairs(d);
      const rights = pairs.map((p) => p.right).filter(Boolean);
      // Simple deterministic rotation/sort so order doesn't trivially match 1-to-1
      const sorted = [...rights].sort((a, b) => a.localeCompare(b, 'id'));
      map[d.temp_id] = sorted;
    });
    return map;
  }, [drafts]);

  if (!currentItem) return null;

  const itemId = currentItem.temp_id;
  const isRevealed = Boolean(revealedMap[itemId]);
  const itemStimulus = (currentItem.stimulus_text || '').trim() || globalStimulus.trim();
  const hasStimulusOrImage = Boolean(itemStimulus || currentItem.image_data_url);

  const matchingPairs =
    currentItem.type === 'matching' ? parseMatchingPairs(currentItem) : [];
  const matchingRightPool = shuffledMatchingRight[itemId] || [];

  function evaluateItemCorrect(item: GeneratedQuestionDraft): boolean | null {
    const id = item.temp_id;
    if (item.type === 'multiple_choice') {
      const chosen = (singleAnswers[id] || '').trim().toUpperCase();
      if (!chosen) return null;
      return parseCorrectSet(item.correct_answer).has(chosen);
    }
    if (item.type === 'complex_multiple_choice') {
      const chosen = multiAnswers[id] || [];
      if (chosen.length === 0) return null;
      const expected = parseCorrectSet(item.correct_answer);
      const chosenSet = new Set(chosen.map((c) => c.toUpperCase()));
      if (chosenSet.size !== expected.size) return false;
      for (const c of chosenSet) {
        if (!expected.has(c)) return false;
      }
      return true;
    }
    if (item.type === 'true_false') {
      const chosen = singleAnswers[id];
      if (!chosen) return null;
      const expected = isTrueAnswer(item.correct_answer) ? 'Benar' : 'Salah';
      return chosen === expected;
    }
    if (item.type === 'matching') {
      const pairs = parseMatchingPairs(item);
      const map = matchingAnswers[id] || {};
      if (Object.keys(map).length === 0) return null;
      return pairs.every((p, idx) => (map[idx] || '').trim() === p.right.trim());
    }
    if (item.type === 'short_answer') {
      const typed = (textAnswers[id] || '').trim().toLowerCase();
      if (!typed) return null;
      const expected = String(item.correct_answer || '').trim().toLowerCase();
      return typed === expected;
    }
    return null;
  }

  const checkedCount = drafts.filter((d) => Boolean(revealedMap[d.temp_id])).length;

  function handleResetAll() {
    setSingleAnswers({});
    setMultiAnswers({});
    setMatchingAnswers({});
    setTextAnswers({});
    setRevealedMap({});
    setCurrentIndex(0);
    setTimerState({ questionIdx: 0, remaining: timerDurationSec });
    if (timerDurationSec > 0) {
      setIsTimerRunning(true);
    }
  }

  function formatCountdown(totalSec: number): string {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function toggleMultiChoice(label: string) {
    if (isRevealed) return;
    setMultiAnswers((prev) => {
      const current = prev[itemId] || [];
      const exists = current.includes(label);
      const next = exists ? current.filter((x) => x !== label) : [...current, label];
      return { ...prev, [itemId]: next };
    });
  }

  const formattedAnswerSummary = (() => {
    if (currentItem.type === 'matching') {
      return matchingPairs.map((p, i) => `${i + 1}. ${p.left} → ${p.right}`).join('   |   ');
    }
    if (currentItem.type === 'true_false') {
      return isTrueAnswer(currentItem.correct_answer) ? 'Benar' : 'Salah';
    }
    return String(currentItem.correct_answer || '-');
  })();

  const itemEval = isRevealed ? evaluateItemCorrect(currentItem) : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mode Latihan & Review Kelas"
      className="fixed inset-0 z-50 bg-[#FAF8FF] text-[#1A1B23] flex flex-col"
    >
      {/* Top Classroom Presenter Bar */}
      <header className="bg-white border-b border-[#C4C5D7] px-3.5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="inline-flex items-center justify-center w-8 h-8 rounded-xl text-white shrink-0"
            style={{ backgroundColor: accentColor }}
          >
            <Presentation className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-bold text-[#1A1B23] truncate">
              Mode Latihan Kelas · {title}
            </div>
            <div className="text-[11px] sm:text-xs text-[#434655] truncate">
              {subjectLabel} · {levelLabel} · Soal {safeIndex + 1}/{drafts.length}
            </div>
          </div>
        </div>

        <div className="w-full sm:w-auto min-w-0 flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          {/* Timer Configuration & Controls */}
          <div ref={timerMenuRef} className="relative flex items-center gap-1">
            <button
              type="button"
              onClick={() => setShowTimerMenu((v) => !v)}
              className={`px-3 py-1.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                timerDurationSec > 0
                  ? remainingSeconds <= 5
                    ? 'bg-red-50 border-[#BA1A1A] text-[#BA1A1A]'
                    : remainingSeconds <= 10
                      ? 'bg-amber-50 border-amber-500 text-amber-800'
                      : 'bg-[#F3F2FE] border-[#0037B0] text-[#0037B0]'
                  : 'bg-white border-[#C4C5D7] hover:border-[#0037B0] text-[#434655] hover:text-[#1A1B23]'
              }`}
              title="Atur timer pindah soal otomatis"
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="tabular-nums font-mono">
                {timerDurationSec > 0 ? formatCountdown(remainingSeconds) : 'Timer'}
              </span>
            </button>

            {timerDurationSec > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (remainingSeconds <= 0) {
                    setTimerState({ questionIdx: safeIndex, remaining: timerDurationSec });
                    setIsTimerRunning(true);
                  } else {
                    setIsTimerRunning((r) => !r);
                  }
                }}
                aria-label={isTimerRunning ? 'Jeda timer' : 'Mulai timer'}
                title={isTimerRunning ? 'Jeda timer' : 'Lanjutkan timer'}
                className="w-8 h-8 rounded-full bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-[#1A1B23] inline-flex items-center justify-center cursor-pointer"
              >
                {isTimerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
            )}

            {showTimerMenu && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-2xl bg-white border border-[#C4C5D7] shadow-xl p-3.5 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#1A1B23]">Timer Pindah Soal</span>
                  {timerDurationSec > 0 && (
                    <button
                      type="button"
                      onClick={() => applyTimerDuration(0)}
                      className="text-[11px] font-semibold text-[#BA1A1A] hover:underline cursor-pointer"
                    >
                      Matikan
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[15, 30, 45, 60, 90, 120].map((sec) => {
                    const active = timerDurationSec === sec;
                    return (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => applyTimerDuration(sec)}
                        className={`px-2 py-1.5 rounded-xl border text-xs font-semibold tabular-nums cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#0037B0] border-[#0037B0] text-white'
                            : 'bg-[#F3F2FE]/70 border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]'
                        }`}
                      >
                        {sec} dtk
                      </button>
                    );
                  })}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Number(customSecondsInput);
                    if (Number.isFinite(parsed) && parsed >= 5) {
                      applyTimerDuration(parsed);
                    }
                  }}
                  className="pt-2 border-t border-[#C4C5D7]/60 space-y-1.5"
                >
                  <label className="block text-[11px] font-semibold text-[#434655]">
                    Atur sendiri (detik, min. 5):
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={5}
                      max={3600}
                      value={customSecondsInput}
                      onChange={(e) => setCustomSecondsInput(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-mono text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-xl bg-[#0037B0] text-white text-xs font-semibold shrink-0 cursor-pointer hover:opacity-90"
                    >
                      Set
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {hasStimulusOrImage && (
            <button
              type="button"
              onClick={() => setShowStimulus((v) => !v)}
              className="px-3 py-1.5 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#1A1B23] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showStimulus ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showStimulus ? 'Tutup Stimulus' : 'Stimulus'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleResetAll}
            className="px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#434655] hover:text-[#1A1B23] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Ulangi</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-full bg-[#1A1B23] hover:opacity-90 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <main className="flex-1 overflow-y-auto px-3 sm:px-6 py-3 sm:py-5">
        <div
          className={
            showStimulus && hasStimulusOrImage
              ? 'max-w-6xl mx-auto rounded-2xl border border-[#C4C5D7] bg-white overflow-hidden shadow-xs lg:overflow-visible lg:border-0 lg:bg-transparent lg:shadow-none lg:grid lg:grid-cols-12 lg:gap-5 lg:items-start'
              : 'max-w-3xl mx-auto'
          }
        >
          {/* Stimulus & Image Panel (Unified top band on mobile, left side-by-side column on desktop) */}
          {showStimulus && hasStimulusOrImage && (
            <div className="bg-[#F3F2FE]/85 border-b border-[#C4C5D7] p-3.5 max-h-44 overflow-y-auto lg:max-h-[calc(100vh-9.5rem)] lg:col-span-5 lg:rounded-2xl lg:border lg:p-5 lg:shadow-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-[#0037B0] uppercase tracking-wide">
                <span className="inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Stimulus Soal {safeIndex + 1}</span>
                </span>
              </div>

              {currentItem.image_data_url && (
                <div className="flex justify-center">
                  <img
                    src={currentItem.image_data_url}
                    alt={`Ilustrasi soal ${safeIndex + 1}`}
                    className="max-h-32 sm:max-h-52 rounded-xl border border-[#C4C5D7] bg-white object-contain"
                  />
                </div>
              )}

              {itemStimulus && (
                <p className="text-xs sm:text-sm lg:text-[15px] text-[#1A1B23] leading-relaxed whitespace-pre-line">
                  {itemStimulus}
                </p>
              )}
            </div>
          )}

          {/* Question Stem & Interactive Options Panel */}
          <div
            className={
              showStimulus && hasStimulusOrImage
                ? 'p-3.5 sm:p-5 lg:col-span-7 lg:surface-card lg:rounded-2xl space-y-3.5 sm:space-y-4'
                : 'surface-card rounded-2xl p-4 sm:p-6 space-y-3.5 sm:space-y-4'
            }
          >
            {/* Compact Question Metadata Strip */}
            <div className="space-y-2 pb-2.5 border-b border-[#C4C5D7]/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white tabular-nums"
                    style={{ backgroundColor: accentColor }}
                  >
                    Soal {safeIndex + 1} / {drafts.length}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EDEDF9] border border-[#C4C5D7] text-[11px] font-semibold text-[#1A1B23]">
                    {TYPE_LABELS[currentItem.type]}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#C4C5D7] font-mono text-[11px] font-semibold text-[#0037B0]">
                    {currentItem.bloom_level || 'C3'} · {DIFFICULTY_LABELS[currentItem.difficulty]}
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  {timerDurationSec > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold tabular-nums border ${
                        remainingSeconds === 0
                          ? 'bg-red-50 border-[#BA1A1A] text-[#BA1A1A]'
                          : remainingSeconds <= 5
                            ? 'bg-red-50 border-[#BA1A1A]/60 text-[#BA1A1A]'
                            : remainingSeconds <= 10
                              ? 'bg-amber-50 border-amber-400 text-amber-800'
                              : 'bg-[#F3F2FE] border-[#C4C5D7] text-[#0037B0]'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      <span>
                        {remainingSeconds === 0 && safeIndex >= drafts.length - 1
                          ? 'Waktu habis'
                          : formatCountdown(remainingSeconds)}
                      </span>
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-[#434655] tabular-nums">
                    Dibahas: {checkedCount}/{drafts.length}
                  </span>
                </div>
              </div>

              {timerDurationSec > 0 && (
                <div className="w-full h-1.5 rounded-full bg-[#EDEDF9] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      remainingSeconds <= 5
                        ? 'bg-[#BA1A1A]'
                        : remainingSeconds <= 10
                          ? 'bg-amber-500'
                          : 'bg-[#0037B0]'
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, (remainingSeconds / timerDurationSec) * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>

            <h2 className="text-sm sm:text-lg font-semibold text-[#1A1B23] leading-snug sm:leading-relaxed whitespace-pre-line">
              {currentItem.question_text}
            </h2>

            {/* Interactive Options / Input */}
            {currentItem.type === 'multiple_choice' && (
              <div className="grid grid-cols-1 gap-2">
                {currentItem.options.map((opt, idx) => {
                  const label = (opt.option_label || String.fromCharCode(65 + idx))
                    .trim()
                    .toUpperCase();
                  const isSelected = (singleAnswers[itemId] || '').toUpperCase() === label;
                  const isCorrect = parseCorrectSet(currentItem.correct_answer).has(label);

                  let cardStyle =
                    'bg-[#F3F2FE]/60 border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0] hover:bg-[#F3F2FE]';
                  if (isRevealed) {
                    if (isCorrect) {
                      cardStyle =
                        'bg-emerald-50 border-[#15803D] text-emerald-950 ring-2 ring-[#15803D]/20';
                    } else if (isSelected && !isCorrect) {
                      cardStyle = 'bg-red-50 border-[#BA1A1A] text-red-950';
                    } else {
                      cardStyle = 'bg-white border-[#C4C5D7]/60 text-[#434655] opacity-75';
                    }
                  } else if (isSelected) {
                    cardStyle =
                      'bg-white border-[#0037B0] text-[#0037B0] ring-2 ring-[#0037B0]/20';
                  }

                  return (
                    <button
                      key={`${itemId}_${label}_${idx}`}
                      type="button"
                      disabled={isRevealed}
                      onClick={() =>
                        setSingleAnswers((prev) => ({ ...prev, [itemId]: label }))
                      }
                      className={`w-full text-left px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${cardStyle}`}
                    >
                      <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                            isRevealed && isCorrect
                              ? 'bg-[#15803D] text-white'
                              : isSelected
                                ? 'bg-[#0037B0] text-white'
                                : 'bg-white border border-[#C4C5D7] text-[#1A1B23]'
                          }`}
                        >
                          {label}
                        </span>
                        <span className="text-sm sm:text-[15px] leading-snug pt-0.5">
                          {opt.option_text}
                        </span>
                      </div>

                      {isRevealed && isCorrect && (
                        <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" />
                      )}
                      {isRevealed && isSelected && !isCorrect && (
                        <XCircle className="w-5 h-5 text-[#BA1A1A] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {currentItem.type === 'complex_multiple_choice' && (
              <div className="space-y-2">
                <p className="text-[11px] sm:text-xs font-semibold text-[#434655]">
                  Pilih lebih dari satu jawaban yang benar:
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {currentItem.options.map((opt, idx) => {
                    const label = (opt.option_label || String.fromCharCode(65 + idx))
                      .trim()
                      .toUpperCase();
                    const chosenList = multiAnswers[itemId] || [];
                    const isSelected = chosenList.includes(label);
                    const isCorrect = parseCorrectSet(currentItem.correct_answer).has(label);

                    let cardStyle =
                      'bg-[#F3F2FE]/60 border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]';
                    if (isRevealed) {
                      if (isCorrect) {
                        cardStyle =
                          'bg-emerald-50 border-[#15803D] text-emerald-950 ring-2 ring-[#15803D]/20';
                      } else if (isSelected && !isCorrect) {
                        cardStyle = 'bg-red-50 border-[#BA1A1A] text-red-950';
                      } else {
                        cardStyle = 'bg-white border-[#C4C5D7]/60 text-[#434655] opacity-75';
                      }
                    } else if (isSelected) {
                      cardStyle =
                        'bg-white border-[#0037B0] text-[#0037B0] ring-2 ring-[#0037B0]/20';
                    }

                    return (
                      <button
                        key={`${itemId}_cm_${label}_${idx}`}
                        type="button"
                        disabled={isRevealed}
                        onClick={() => toggleMultiChoice(label)}
                        className={`w-full text-left px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer disabled:cursor-default ${cardStyle}`}
                      >
                        <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                              isRevealed && isCorrect
                                ? 'bg-[#15803D] text-white'
                                : isSelected
                                  ? 'bg-[#0037B0] text-white'
                                  : 'bg-white border border-[#C4C5D7] text-[#1A1B23]'
                            }`}
                          >
                            {isSelected ? '✓' : label}
                          </span>
                          <span className="text-sm sm:text-[15px] leading-snug pt-0.5">
                            {opt.option_text}
                          </span>
                        </div>

                        {isRevealed && isCorrect && (
                          <CheckCircle2 className="w-5 h-5 text-[#15803D] shrink-0" />
                        )}
                        {isRevealed && isSelected && !isCorrect && (
                          <XCircle className="w-5 h-5 text-[#BA1A1A] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {currentItem.type === 'true_false' && (
              <div className="grid grid-cols-2 gap-3">
                {(['Benar', 'Salah'] as const).map((choice) => {
                  const isSelected = singleAnswers[itemId] === choice;
                  const expected = isTrueAnswer(currentItem.correct_answer) ? 'Benar' : 'Salah';
                  const isCorrect = choice === expected;

                  let cardStyle =
                    'bg-[#F3F2FE]/60 border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]';
                  if (isRevealed) {
                    if (isCorrect) {
                      cardStyle =
                        'bg-emerald-50 border-[#15803D] text-emerald-950 ring-2 ring-[#15803D]/20';
                    } else if (isSelected && !isCorrect) {
                      cardStyle = 'bg-red-50 border-[#BA1A1A] text-red-950';
                    } else {
                      cardStyle = 'bg-white border-[#C4C5D7]/60 text-[#434655] opacity-75';
                    }
                  } else if (isSelected) {
                    cardStyle =
                      'bg-white border-[#0037B0] text-[#0037B0] ring-2 ring-[#0037B0]/20';
                  }

                  return (
                    <button
                      key={choice}
                      type="button"
                      disabled={isRevealed}
                      onClick={() =>
                        setSingleAnswers((prev) => ({ ...prev, [itemId]: choice }))
                      }
                      className={`px-4 py-3.5 rounded-xl border text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:cursor-default ${cardStyle}`}
                    >
                      <span>{choice}</span>
                      {isRevealed && isCorrect && <CheckCircle2 className="w-5 h-5 text-[#15803D]" />}
                      {isRevealed && isSelected && !isCorrect && (
                        <XCircle className="w-5 h-5 text-[#BA1A1A]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {currentItem.type === 'matching' && (
              <div className="space-y-2">
                {matchingPairs.map((pair, pIdx) => {
                  const chosen = matchingAnswers[itemId]?.[pIdx] || '';
                  const isPairCorrect = chosen.trim() === pair.right.trim();
                  return (
                    <div
                      key={`${itemId}_match_${pIdx}`}
                      className={`p-3 rounded-xl border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center ${
                        isRevealed
                          ? isPairCorrect
                            ? 'bg-emerald-50 border-[#15803D]'
                            : 'bg-amber-50 border-amber-300'
                          : 'bg-[#F3F2FE]/60 border-[#C4C5D7]'
                      }`}
                    >
                      <div className="sm:col-span-6 text-sm font-medium text-[#1A1B23]">
                        {pIdx + 1}. {pair.left}
                      </div>
                      <div className="sm:col-span-6">
                        <select
                          disabled={isRevealed}
                          value={chosen}
                          onChange={(e) =>
                            setMatchingAnswers((prev) => ({
                              ...prev,
                              [itemId]: {
                                ...(prev[itemId] || {}),
                                [pIdx]: e.target.value,
                              },
                            }))
                          }
                          aria-label={`Pasangan untuk ${pair.left}`}
                          className="w-full px-3 py-2 rounded-xl bg-white border border-[#C4C5D7] text-xs sm:text-sm font-medium text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
                        >
                          <option value="">-- Pilih pasangan --</option>
                          {matchingRightPool.map((rightOpt, rIdx) => (
                            <option key={`${rightOpt}_${rIdx}`} value={rightOpt}>
                              {rightOpt}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {(currentItem.type === 'short_answer' || currentItem.type === 'essay') && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[#434655]">
                  Catatan Jawaban Kelas (Opsional sebelum cek kunci):
                </label>
                <textarea
                  rows={currentItem.type === 'essay' ? 3 : 2}
                  disabled={isRevealed}
                  value={textAnswers[itemId] || ''}
                  onChange={(e) =>
                    setTextAnswers((prev) => ({ ...prev, [itemId]: e.target.value }))
                  }
                  placeholder="Ketik jawaban hasil diskusi kelas..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] text-sm sm:text-base text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
                />
              </div>
            )}

            {/* Action Reveal Button */}
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() =>
                  setRevealedMap((prev) => ({ ...prev, [itemId]: !prev[itemId] }))
                }
                style={{ backgroundColor: isRevealed ? '#2E3039' : accentColor }}
                className="px-5 py-2.5 rounded-full text-white text-xs sm:text-sm font-semibold btn-3d-primary inline-flex items-center gap-2 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
                <span>
                  {isRevealed ? 'Sembunyikan Kunci & Pembahasan' : 'Cek Kunci & Pembahasan'}
                </span>
              </button>

              {isRevealed && itemEval !== null && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold ${
                    itemEval
                      ? 'bg-emerald-50 text-[#15803D] border border-[#15803D]/40'
                      : 'bg-red-50 text-[#BA1A1A] border border-[#BA1A1A]/40'
                  }`}
                >
                  {itemEval ? (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Jawaban Kelas Tepat</span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-4 h-4" />
                      <span>Belum Tepat — Bahas Kunci</span>
                    </>
                  )}
                </span>
              )}
            </div>

            {/* Revealed Key & Explanation */}
            {isRevealed && (
              <div className="p-4 rounded-2xl bg-emerald-50/80 border border-[#15803D]/30 space-y-2">
                <div className="text-xs font-bold text-[#15803D] uppercase tracking-wide">
                  Kunci Jawaban &amp; Pembahasan
                </div>
                <p className="text-sm sm:text-base font-bold text-[#1A1B23]">
                  Kunci: {formattedAnswerSummary}
                </p>
                {currentItem.explanation && (
                  <p className="text-xs sm:text-sm text-[#1A1B23]/90 leading-relaxed whitespace-pre-line">
                    {currentItem.explanation}
                  </p>
                )}
                {currentItem.scoring_guideline && (
                  <p className="text-[11px] sm:text-xs text-[#434655] pt-0.5">
                    Pedoman Skor: {currentItem.scoring_guideline}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Bottom Slide Navigation */}
      <footer className="bg-white border-t border-[#C4C5D7] px-4 sm:px-8 py-3 shrink-0">
        <div className="max-w-4xl mx-auto flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="order-1 sm:order-2 flex items-center gap-1.5 overflow-x-auto sm:overflow-visible sm:flex-wrap sm:justify-center sm:flex-1 py-0.5">
            {drafts.map((d, idx) => {
              const active = idx === safeIndex;
              const revealed = Boolean(revealedMap[d.temp_id]);
              return (
                <button
                  key={d.temp_id}
                  ref={active ? activeNavBtnRef : null}
                  type="button"
                  onClick={() => goToQuestion(idx)}
                  aria-label={`Soal ${idx + 1}`}
                  className={`w-8 h-8 shrink-0 rounded-full text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0037B0] text-white'
                      : revealed
                        ? 'bg-emerald-100 text-[#15803D] border border-[#15803D]/40'
                        : 'bg-[#F3F2FE] text-[#434655] border border-[#C4C5D7] hover:border-[#0037B0]'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          <div className="order-2 sm:contents flex items-center justify-between gap-2.5">
            <button
              type="button"
              disabled={safeIndex <= 0}
              onClick={() => goToQuestion(safeIndex - 1)}
              className="sm:order-1 flex-1 sm:flex-initial justify-center px-4 py-2 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#1A1B23] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Sebelumnya</span>
            </button>

            <button
              type="button"
              disabled={safeIndex >= drafts.length - 1}
              onClick={() => goToQuestion(safeIndex + 1)}
              style={{ backgroundColor: accentColor }}
              className="sm:order-3 flex-1 sm:flex-initial justify-center px-4 py-2 rounded-full text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>Berikutnya</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
