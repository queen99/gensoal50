import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  Code2,
  Cpu,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  IdCard,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  Presentation,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { auth, formatReadableError } from '../lib/firebase';
import { UserApiKeyPanel } from './UserApiKeyPanel';
import {
  bankItemToDrafts,
  buildDraftsFromExternalJson,
  cleanChatGptCopyArtifacts,
  createSubject,
  DEFAULT_AI_CONFIG,
  deleteQuestionBank,
  ensureSubjectExists,
  getOrCreateAiConfig,
  getUserAiKey,
  listAiUsageLogs,
  recordAiUsageLog,
  saveAiConfig,
  saveQuestionBank,
  splitLeadingStimulusFromQuestionText,
} from '../lib/firestoreService';
import { exportDraftsToDocx, type WordExportMode } from '../lib/wordExport';
import {
  buildCbtExport,
  buildSchoolClassChoices,
  CBT_EXPORT_OPTIONS,
  deriveSchoolSubjectNames,
  downloadCbtExport,
  prepareDraftsForGoogleForms,
  type CbtExportFormat,
  type CbtExportParams,
} from '../lib/cbtExport';
import { ClassroomPracticeModal } from './ClassroomPracticeModal';
import type {
  AiModelId,
  AiModelOption,
  AiUsageLog,
  AuthSession,
  UserAiKey,
  DifficultyOption,
  GeminiModelId,
  GeneratedQuestionDraft,
  InstitutionAiConfig,
  InstitutionProfile,
  QuestionBankItem,
  QuestionCompositionItem,
  QuestionDifficulty,
  QuestionStatus,
  QuestionType,
  SchoolProfile,
  SubjectItem,
} from '../types';

type SubView = 'generator' | 'usage' | 'config';

interface AiQuestionGeneratorProps {
  session: AuthSession;
  institution: InstitutionProfile;
  schoolProfile?: SchoolProfile | null;
  subjects: SubjectItem[];
  questionBanks: QuestionBankItem[];
  activeViewTab: 'generator' | 'bank';
  subView?: SubView;
  initialUserAiKey?: UserAiKey | null;
  onUserAiKeyChange?: (next: UserAiKey | null) => void;
  onChangeSubView?: (next: SubView) => void;
  onActiveModelChange?: (modelId: string) => void;
  onChangeViewTab: (tab: 'generator' | 'bank') => void;
  onRefreshData: () => Promise<void>;
  demoMode?: boolean;
  initialDemoDrafts?: GeneratedQuestionDraft[];
  initialDemoSubject?: string;
  initialDemoTopic?: string;
  initialDemoStimulus?: string;
}

type ReviewTab = 'drafts' | 'kisikisi' | 'kartu';
type EducationLevel = 'SD' | 'SMP' | 'SMA' | 'SMK';

const GRADE_BY_LEVEL: Record<EducationLevel, string[]> = {
  SD: [
    'Kelas 1 (Fase A)',
    'Kelas 2 (Fase A)',
    'Kelas 3 (Fase B)',
    'Kelas 4 (Fase B)',
    'Kelas 5 (Fase C)',
    'Kelas 6 (Fase C)',
  ],
  SMP: ['Kelas 7 (Fase D)', 'Kelas 8 (Fase D)', 'Kelas 9 (Fase D)'],
  SMA: ['Kelas 10 (Fase E)', 'Kelas 11 (Fase F)', 'Kelas 12 (Fase F)'],
  SMK: ['Kelas 10 (Fase E)', 'Kelas 11 (Fase F)', 'Kelas 12 (Fase F)'],
};

const DEFAULT_SUBJECT_PRESETS = [
  'Matematika',
  'Bahasa Indonesia',
  'Bahasa Inggris',
  'Ilmu Pengetahuan Alam (IPA)',
  'Ilmu Pengetahuan Sosial (IPS)',
  'Pendidikan Pancasila',
  'Informatika',
  'Biologi',
  'Fisika',
  'Kimia',
  'Ekonomi',
  'Sejarah',
  'Pendidikan Agama',
];

const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'Pilihan Ganda Kompleks',
  true_false: 'Benar / Salah',
  short_answer: 'Isian Singkat',
  essay: 'Uraian / Esai',
  matching: 'Menjodohkan',
};

const COMPACT_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'PG Kompleks',
  true_false: 'Benar / Salah',
  short_answer: 'Isian Singkat',
  essay: 'Uraian / Esai',
  matching: 'Menjodohkan',
};

const TYPE_DESCRIPTIONS: Record<QuestionType, string> = {
  multiple_choice: '1 jawaban benar (SD: A–C, SMP: A–D, SMA/SMK: A–E)',
  complex_multiple_choice: 'Lebih dari 1 jawaban benar (SD: A–C, SMP: A–D, SMA/SMK: A–E)',
  true_false: 'Evaluasi kebenaran pernyataan',
  short_answer: 'Jawaban kata kunci atau angka pasti',
  essay: 'Penjelasan mendalam dan langkah penyelesaian',
  matching: 'Pasangan premis kiri & padanan kanan',
};

function getOptionCountForEducationLevel(level: EducationLevel): 3 | 4 | 5 {
  if (level === 'SD') return 3;
  if (level === 'SMA' || level === 'SMK') return 5;
  return 4;
}

const DIFFICULTY_LABELS: Record<QuestionDifficulty, string> = {
  mudah: 'Mudah',
  sedang: 'Sedang',
  sulit: 'Sulit',
  hots: 'HOTS',
};

const DIFFICULTY_TIERS: Array<{
  value: QuestionDifficulty;
  label: string;
  activeClass: string;
}> = [
  {
    value: 'mudah',
    label: 'LOTS',
    activeClass: 'bg-[#15803D] text-white',
  },
  {
    value: 'sedang',
    label: 'MOTS',
    activeClass: 'bg-[#0037B0] text-white',
  },
  {
    value: 'hots',
    label: 'HOTS',
    activeClass: 'bg-[#A73A00] text-white',
  },
];

const STATUS_LABELS: Record<QuestionStatus, string> = {
  approved: 'Disetujui',
  draft: 'Draf',
  needs_revision: 'Perlu Revisi',
};

const DEFAULT_COMPOSITIONS: QuestionCompositionItem[] = [
  { type: 'multiple_choice', count: 3, difficulty: 'sedang', with_stimulus: true },
  { type: 'complex_multiple_choice', count: 0, difficulty: 'hots', with_stimulus: true },
  { type: 'true_false', count: 0, difficulty: 'mudah', with_stimulus: false },
  { type: 'short_answer', count: 0, difficulty: 'sedang', with_stimulus: false },
  { type: 'essay', count: 0, difficulty: 'hots', with_stimulus: true },
  { type: 'matching', count: 0, difficulty: 'sedang', with_stimulus: false },
];

const FALLBACK_MODELS: AiModelOption[] = [
  {
    id: 'gemini-3.1-flash-lite',
    provider: 'gemini',
    label: 'Gemini 3.1 Flash Lite (Super Cepat · Disarankan)',
    description:
      'Mode instan tanpa jeda berpikir panjang (1–3 detik), ideal untuk komposisi banyak tipe soal.',
    available: true,
  },
  {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    label: 'Gemini 4 Hydrogen (Analisis Mendalam)',
    description: 'Cocok untuk soal HOTS kompleks atau pembacaan diagram gambar mendetail.',
    available: true,
  },
  {
    id: 'gpt-4o-mini',
    provider: 'openai',
    label: 'OpenAI GPT-4o Mini (Cepat & Ekonomis)',
    description:
      'Model OpenAI responsif dan hemat biaya untuk menyusun berbagai tipe soal terstruktur.',
    available: false,
  },
  {
    id: 'gpt-4o',
    provider: 'openai',
    label: 'OpenAI GPT-4o (Analisis & HOTS)',
    description:
      'Model unggulan OpenAI untuk soal HOTS, stimulus panjang, dan analisis gambar referensi.',
    available: false,
  },
];

function getProviderForModel(modelId: AiModelId): 'gemini' | 'openai' {
  return modelId.startsWith('gpt-') ? 'openai' : 'gemini';
}

function getShortModelLabel(modelId: AiModelId): string {
  switch (modelId) {
    case 'gemini-3.1-flash-lite':
      return '3.1 Flash Lite';
    case 'gemini-4-hydrogen':
      return '4 Hydrogen';
    case 'gpt-4o-mini':
      return 'GPT-4o Mini';
    case 'gpt-4o':
      return 'GPT-4o';
    default:
      return modelId;
  }
}

function getModelSelectOptionLabel(m: AiModelOption): string {
  let base: string;
  switch (m.id) {
    case 'gemini-3.1-flash-lite':
      base = 'Gemini 3.1 Flash Lite (Cepat)';
      break;
    case 'gemini-4-hydrogen':
      base = 'Gemini 4 Hydrogen (Detail)';
      break;
    case 'gpt-4o-mini':
      base = 'OpenAI GPT-4o Mini (Cepat)';
      break;
    case 'gpt-4o':
      base = 'OpenAI GPT-4o (HOTS)';
      break;
    default:
      base = m.label;
  }
  return m.available ? base : `${base} · Belum aktif`;
}

function defaultBloomLevel(diff: QuestionDifficulty): string {
  if (diff === 'mudah') return 'C1–C2';
  if (diff === 'sedang') return 'C3';
  if (diff === 'sulit') return 'C4';
  return 'C4–C6';
}

function summarizeDifficulty(items: GeneratedQuestionDraft[]): DifficultyOption {
  const diffs = new Set(items.map((d) => d.difficulty));
  if (diffs.size === 1) {
    const only = Array.from(diffs)[0];
    return DIFFICULTY_LABELS[only] as DifficultyOption;
  }
  return 'Campuran';
}

function summarizeQuestionType(items: GeneratedQuestionDraft[]): string {
  const types = new Set(items.map((d) => d.type));
  if (types.size === 1) {
    const only = Array.from(types)[0];
    return TYPE_LABELS[only] || 'Pilihan Ganda';
  }
  return 'Campuran';
}

const SCHOOL_LEVEL_CHOICES = ['SD / MI', 'SMP / MTs', 'SMA / MA', 'SMK'] as const;

const GRADES_BY_SCHOOL_LEVEL: Record<string, string[]> = {
  'SD / MI': ['1', '2', '3', '4', '5', '6'],
  'SMP / MTs': ['7', '8', '9'],
  'SMA / MA': ['10', '11', '12'],
  SMK: ['10', '11', '12'],
};

function deriveSchoolFormDefaults(
  levelLabel: string,
  profileLevel?: string
): { schoolLevel: string; schoolClassGrade: string; rombelRange: string } {
  const combined = `${levelLabel} ${profileLevel || ''}`.toUpperCase();
  let schoolLevel = 'SMP / MTs';
  if (combined.includes('SMK')) {
    schoolLevel = 'SMK';
  } else if (combined.includes('SMA') || combined.includes('MA')) {
    schoolLevel = 'SMA / MA';
  } else if (combined.includes('SD') || combined.includes('MI')) {
    schoolLevel = 'SD / MI';
  } else if (combined.includes('SMP') || combined.includes('MTS')) {
    schoolLevel = 'SMP / MTs';
  }

  const gradeMatch = String(levelLabel || '').match(/\b(1[0-2]|[1-9])\b/);
  const allowedGrades = GRADES_BY_SCHOOL_LEVEL[schoolLevel] || ['7', '8', '9'];
  const schoolClassGrade =
    gradeMatch && allowedGrades.includes(gradeMatch[1])
      ? gradeMatch[1]
      : allowedGrades[allowedGrades.length - 1];

  return {
    schoolLevel,
    schoolClassGrade,
    rombelRange: 'A-G',
  };
}

async function parseApiJson<T>(resp: Response): Promise<T> {
  const rawText = await resp.text();
  const trimmed = rawText.trim();
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();

  if (!trimmed) {
    throw new Error(`Server mengembalikan respons kosong (HTTP ${resp.status}).`);
  }

  if (trimmed.startsWith('<') || contentType.includes('text/html')) {
    if (resp.status === 502 || resp.status === 503 || resp.status === 504) {
      throw new Error(
        `Koneksi ke server AI terputus atau melewati batas waktu (HTTP ${resp.status}). Coba kurangi jumlah soal per proses atau pilih model 3.1 Flash Lite.`
      );
    }
    throw new Error(
      `Server mengembalikan halaman HTML (HTTP ${resp.status}), bukan data JSON API. Silakan muat ulang (Refresh) halaman lalu coba kembali.`
    );
  }

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new Error(`Format respons server tidak valid (HTTP ${resp.status}).`);
  }
}

async function postApiJson<T extends { error?: string }>(
  url: string,
  token: string,
  payload: unknown,
  userKeys?: UserAiKey | null
): Promise<{ ok: boolean; status: number; data: T }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
  if (userKeys?.gemini_api_key?.trim()) {
    headers['x-user-gemini-key'] = userKeys.gemini_api_key.trim();
  }
  if (userKeys?.openai_api_key?.trim()) {
    headers['x-user-openai-key'] = userKeys.openai_api_key.trim();
  }

  const send = () =>
    fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers,
      body: JSON.stringify(payload),
    });

  let resp = await send();

  if (resp.redirected || resp.status === 404) {
    try {
      await fetch('/api/health', {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch {
      // Best-effort session cookie refresh before retrying POST
    }
    resp = await send();
  }

  const data = await parseApiJson<T>(resp);
  if (
    !resp.ok &&
    resp.status === 404 &&
    typeof data.error === 'string' &&
    data.error.includes('(GET ')
  ) {
    throw new Error(
      'Koneksi sesi halaman perlu disegarkan. Silakan muat ulang (Refresh) halaman lalu coba kembali.'
    );
  }

  return { ok: resp.ok, status: resp.status, data };
}

type IllustrationStyleOption = 'auto' | 'cartoon' | 'diagram';

async function compressImageDataUrlForExam(
  dataUrl: string,
  maxChars = 110000
): Promise<string> {
  const raw = (dataUrl || '').trim();
  if (!raw || raw.startsWith('data:image/svg+xml') || raw.length <= maxChars) {
    return raw;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memproses gambar.'));
      el.src = raw;
    });

    const natW = Math.max(160, img.naturalWidth || img.width || 800);
    const natH = Math.max(100, img.naturalHeight || img.height || 450);

    for (const maxWidth of [768, 640, 512]) {
      const scale = Math.min(1, maxWidth / natW);
      const targetW = Math.max(160, Math.round(natW * scale));
      const targetH = Math.max(90, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) break;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      for (const quality of [0.84, 0.74, 0.64, 0.52]) {
        const candidate = canvas.toDataURL('image/jpeg', quality);
        if (candidate.length <= maxChars) {
          return candidate;
        }
      }
    }
    return raw;
  } catch {
    return raw;
  }
}

function buildDemoIllustrationSvgDataUrl(title: string): string {
  const safeTitle = (title || 'Ilustrasi Materi Soal')
    .replace(/[<>&"']/g, ' ')
    .slice(0, 44);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 220">
    <rect width="420" height="220" rx="14" fill="#F3F2FE"/>
    <rect x="16" y="16" width="388" height="188" rx="10" fill="#FFFFFF" stroke="#C4C5D7" stroke-width="1.5"/>
    <circle cx="84" cy="108" r="36" fill="#DBEAFE" stroke="#0037B0" stroke-width="2.5"/>
    <path d="M54 118 Q84 72 114 118" fill="none" stroke="#15803D" stroke-width="3" stroke-linecap="round"/>
    <rect x="144" y="64" width="236" height="16" rx="6" fill="#E8E7F3"/>
    <rect x="144" y="92" width="196" height="12" rx="6" fill="#EDEDF9"/>
    <rect x="144" y="116" width="214" height="12" rx="6" fill="#EDEDF9"/>
    <rect x="144" y="144" width="128" height="24" rx="12" fill="#0037B0"/>
    <text x="208" y="160" font-family="sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF" text-anchor="middle">Pratinjau Ilustrasi AI</text>
    <text x="210" y="42" font-family="sans-serif" font-size="12" font-weight="bold" fill="#1A1B23" text-anchor="middle">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function buildDemoGeneratedDrafts(params: {
  subjectName: string;
  materialTitle: string;
  educationLevel: EducationLevel;
  fullLevelLabel: string;
  compositions: QuestionCompositionItem[];
  stimulusText: string;
  includeExplanation: boolean;
}): GeneratedQuestionDraft[] {
  const optCount = getOptionCountForEducationLevel(params.educationLevel);
  const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, optCount);
  const out: GeneratedQuestionDraft[] = [];
  const topicLabel = params.materialTitle || params.subjectName || 'Materi Pokok';

  let counter = 0;
  for (const comp of params.compositions) {
    for (let i = 0; i < comp.count; i += 1) {
      counter += 1;
      const bloom =
        comp.difficulty === 'hots' || comp.difficulty === 'sulit'
          ? 'C4'
          : comp.difficulty === 'sedang'
            ? 'C3'
            : 'C2';
      const itemStimulus =
        comp.with_stimulus && !params.stimulusText.trim()
          ? `Perhatikan studi kasus ${topicLabel} pada pembelajaran ${params.subjectName} (${params.fullLevelLabel}). Siswa mengamati data perubahan variabel utama yang memengaruhi hasil pengamatan di lingkungan sekitar.`
          : params.stimulusText.trim();

      if (comp.type === 'multiple_choice' || comp.type === 'complex_multiple_choice') {
        const isComplex = comp.type === 'complex_multiple_choice';
        out.push({
          temp_id: `demo_gen_${Date.now().toString(36)}_${counter}`,
          subject_name: params.subjectName,
          material_title: topicLabel,
          type: comp.type,
          difficulty: comp.difficulty,
          bloom_level: bloom,
          specific_indicator: `Peserta didik mampu menganalisis konsep utama ${topicLabel} (${params.fullLevelLabel}).`,
          question_text: isComplex
            ? `[Pratinjau #${counter}] Pilih dua pernyataan yang paling tepat mengenai penerapan konsep ${topicLabel} berdasarkan konteks pembelajaran!`
            : `[Pratinjau #${counter}] Berdasarkan analisis materi ${topicLabel}, kesimpulan yang paling tepat adalah...`,
          options: letters.map((lbl, idx) => ({
            option_label: lbl,
            option_text:
              idx === 0
                ? `Menerapkan prinsip ${topicLabel} secara sistematis dan terukur`
                : idx === 1
                  ? `Menghubungkan faktor pendukung utama terhadap keseimbangan ${topicLabel}`
                  : `Mengabaikan keterkaitan antarvariabel pada kajian ${topicLabel} (opsi ${lbl})`,
          })),
          correct_answer: isComplex ? 'A, B' : 'A',
          explanation: params.includeExplanation
            ? `Pembahasan contoh: prinsip dasar ${topicLabel} menekankan analisis terukur dan keterkaitan antarvariabel.`
            : '',
          scoring_guideline: isComplex ? 'Skor 2 jika memilih A dan B.' : 'Skor 1 jika memilih A.',
          needs_image: false,
          image_prompt: '',
          image_data_url: null,
          with_stimulus: Boolean(comp.with_stimulus && itemStimulus),
          stimulus_text: comp.with_stimulus ? itemStimulus : '',
          quality_warnings: [],
          status: 'draft',
        });
      } else if (comp.type === 'true_false') {
        out.push({
          temp_id: `demo_gen_${Date.now().toString(36)}_${counter}`,
          subject_name: params.subjectName,
          material_title: topicLabel,
          type: 'true_false',
          difficulty: comp.difficulty,
          bloom_level: bloom,
          specific_indicator: `Peserta didik dapat memverifikasi pernyataan tentang ${topicLabel}.`,
          question_text: `[Pratinjau #${counter}] Pernyataan: Pemahaman konsep ${topicLabel} berperan langsung dalam pemecahan masalah kontekstual pada ${params.subjectName}.`,
          options: [
            { option_label: 'Benar', option_text: 'Benar' },
            { option_label: 'Salah', option_text: 'Salah' },
          ],
          correct_answer: 'Benar',
          explanation: params.includeExplanation
            ? `Pernyataan bernilai Benar sesuai kaidah materi ${topicLabel}.`
            : '',
          scoring_guideline: 'Skor 1 jika memilih Benar.',
          with_stimulus: Boolean(comp.with_stimulus && itemStimulus),
          stimulus_text: comp.with_stimulus ? itemStimulus : '',
          quality_warnings: [],
          status: 'draft',
        });
      } else if (comp.type === 'matching') {
        const pairs = [
          { left: `Konsep dasar ${topicLabel}`, right: 'Prinsip kerja utama materi' },
          { left: 'Data pengamatan', right: 'Bukti pendukung analisis' },
          { left: 'Evaluasi hasil', right: 'Penarikan kesimpulan tepat' },
        ];
        out.push({
          temp_id: `demo_gen_${Date.now().toString(36)}_${counter}`,
          subject_name: params.subjectName,
          material_title: topicLabel,
          type: 'matching',
          difficulty: comp.difficulty,
          bloom_level: bloom,
          specific_indicator: `Peserta didik dapat menjodohkan komponen ${topicLabel} dengan perannya.`,
          question_text: `[Pratinjau #${counter}] Jodohkan komponen kajian ${topicLabel} di kolom kiri dengan pasangan tepat di kolom kanan.`,
          options: pairs.map((p) => ({ option_label: p.left, option_text: p.right })),
          correct_answer: JSON.stringify(pairs),
          explanation: params.includeExplanation
            ? 'Setiap komponen dipasangkan menurut fungsi dan keterkaitan ilmiahnya.'
            : '',
          scoring_guideline: 'Skor 1 untuk tiap pasangan yang tepat (maksimal 3).',
          with_stimulus: Boolean(comp.with_stimulus && itemStimulus),
          stimulus_text: comp.with_stimulus ? itemStimulus : '',
          quality_warnings: [],
          status: 'draft',
        });
      } else if (comp.type === 'short_answer') {
        out.push({
          temp_id: `demo_gen_${Date.now().toString(36)}_${counter}`,
          subject_name: params.subjectName,
          material_title: topicLabel,
          type: 'short_answer',
          difficulty: comp.difficulty,
          bloom_level: bloom,
          specific_indicator: `Peserta didik menyebutkan istilah penting pada topik ${topicLabel}.`,
          question_text: `[Pratinjau #${counter}] Tuliskan satu istilah kunci yang paling erat kaitannya dengan fokus utama materi ${topicLabel}!`,
          options: [],
          correct_answer: topicLabel,
          explanation: params.includeExplanation
            ? `Kata kunci jawaban mengacu langsung pada konsep inti ${topicLabel}.`
            : '',
          scoring_guideline: 'Skor 2 jika jawaban sesuai kata kunci.',
          with_stimulus: Boolean(comp.with_stimulus && itemStimulus),
          stimulus_text: comp.with_stimulus ? itemStimulus : '',
          quality_warnings: [],
          status: 'draft',
        });
      } else {
        out.push({
          temp_id: `demo_gen_${Date.now().toString(36)}_${counter}`,
          subject_name: params.subjectName,
          material_title: topicLabel,
          type: 'essay',
          difficulty: comp.difficulty,
          bloom_level: 'C5',
          specific_indicator: `Peserta didik menguraikan solusi terhadap permasalahan ${topicLabel}.`,
          question_text: `[Pratinjau #${counter}] Jelaskan dua langkah penerapan konsep ${topicLabel} untuk menyelesaikan permasalahan nyata di lingkungan sekitar!`,
          options: [],
          correct_answer: `Mengidentifikasi akar permasalahan terkait ${topicLabel} serta menyusun langkah solusi terukur beserta evaluasinya.`,
          explanation: params.includeExplanation
            ? 'Penilaian uraian berfokus pada ketepatan alasan, kejelasan argumen, dan kelayakan solusi.'
            : '',
          scoring_guideline: 'Skor 4 untuk dua langkah tepat lengkap dengan alasan logis.',
          with_stimulus: Boolean(comp.with_stimulus && itemStimulus),
          stimulus_text: comp.with_stimulus ? itemStimulus : '',
          quality_warnings: [],
          status: 'draft',
        });
      }
    }
  }
  return out;
}

const fieldClass =
  'w-full px-3.5 py-2 text-sm text-[#1A1B23] bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-colors';

export function AiQuestionGenerator({
  session,
  institution,
  schoolProfile = null,
  subjects,
  questionBanks,
  activeViewTab,
  subView: controlledSubView,
  initialUserAiKey,
  onUserAiKeyChange,
  onChangeSubView,
  onActiveModelChange,
  onChangeViewTab,
  onRefreshData,
  demoMode = false,
  initialDemoDrafts,
  initialDemoSubject,
  initialDemoTopic,
  initialDemoStimulus,
}: AiQuestionGeneratorProps) {
  const isAdmin = session.role === 'admin';
  const accentColor =
    institution.accent_color && institution.accent_color !== '#1E40AF'
      ? institution.accent_color
      : '#0037B0';

  const [internalSubView, setInternalSubView] = useState<SubView>('generator');
  const subView = controlledSubView ?? internalSubView;
  const setSubView = useCallback(
    (next: SubView) => {
      if (onChangeSubView) onChangeSubView(next);
      else setInternalSubView(next);
    },
    [onChangeSubView]
  );

  const [loadingInit, setLoadingInit] = useState(!demoMode);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [aiConfig, setAiConfig] = useState<InstitutionAiConfig>(DEFAULT_AI_CONFIG);
  const [userAiKey, setUserAiKey] = useState<UserAiKey | null>(initialUserAiKey ?? null);
  const [configDraft, setConfigDraft] = useState<InstitutionAiConfig>(DEFAULT_AI_CONFIG);
  const [savingConfig, setSavingConfig] = useState(false);

  const [availableModels, setAvailableModels] = useState<AiModelOption[]>(FALLBACK_MODELS);
  const [serverReady, setServerReady] = useState(true);
  const [illustrationAvailable, setIllustrationAvailable] = useState(true);

  const [usageLogs, setUsageLogs] = useState<AiUsageLog[]>([]);
  const [usageSummary, setUsageSummary] = useState({ total_calls: 0, success_calls: 0 });

  // Curriculum & Form Parameters
  const [generatorMode, setGeneratorMode] = useState<'server' | 'chatgpt_web'>('server');
  const [educationLevel, setEducationLevel] = useState<EducationLevel>('SMP');
  const [gradePhase, setGradePhase] = useState<string>(GRADE_BY_LEVEL.SMP[0]);
  const [selectedSubjectName, setSelectedSubjectName] = useState<string>(
    initialDemoSubject || subjects[0]?.subject_name || 'Ilmu Pengetahuan Alam (IPA)'
  );
  const [customDemoSubjects, setCustomDemoSubjects] = useState<string[]>([]);
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [savingSubject, setSavingSubject] = useState(false);

  const [curriculum, setCurriculum] = useState('Kurikulum Merdeka');
  const [topic, setTopic] = useState(initialDemoTopic || '');
  const [learningIndicator, setLearningIndicator] = useState('');
  const [stimulus, setStimulus] = useState(initialDemoStimulus || '');
  const [attachStimulusOnSave, setAttachStimulusOnSave] = useState(false);
  const [draftingIndicator, setDraftingIndicator] = useState(false);
  const [draftingStimulus, setDraftingStimulus] = useState(false);
  const [compositions, setCompositions] = useState<QuestionCompositionItem[]>(DEFAULT_COMPOSITIONS);
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [includeExplanation, setIncludeExplanation] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);
  const [includeKeysInWord, setIncludeKeysInWord] = useState(true);
  const [selectedModel, setSelectedModel] = useState<AiModelId>('gemini-3.1-flash-lite');

  // Via chatgpt.com state
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [pastedJson, setPastedJson] = useState(false);
  const [chatGptRawJson, setChatGptRawJson] = useState('');
  const [parsingChatGpt, setParsingChatGpt] = useState(false);
  const chatGptJsonTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Vision / Soal dari Gambar Referensi
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [imageInstruction, setImageInstruction] = useState('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Materi PDF Referensi
  const [sourcePdfDataUrl, setSourcePdfDataUrl] = useState<string | null>(null);
  const [sourcePdfName, setSourcePdfName] = useState('');
  const [sourcePdfText, setSourcePdfText] = useState('');
  const [sourcePdfPages, setSourcePdfPages] = useState(0);
  const [pdfInstruction, setPdfInstruction] = useState('');
  const [extractingPdf, setExtractingPdf] = useState(false);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  // Generation & Review Workbench State
  const [showParams, setShowParams] = useState(true);
  const [showAdvancedParams, setShowAdvancedParams] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | QuestionStatus>('all');
  const [activeDraftIndex, setActiveDraftIndex] = useState(0);
  const [draftDisplayMode, setDraftDisplayMode] = useState<'single' | 'all'>('single');
  const [generating, setGenerating] = useState(false);
  const [generatingSeconds, setGeneratingSeconds] = useState(0);
  const [exportingWord, setExportingWord] = useState(false);
  const [drafts, setDrafts] = useState<GeneratedQuestionDraft[]>(() => initialDemoDrafts ?? []);
  const [reviewTab, setReviewTab] = useState<ReviewTab>('drafts');
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);
  const [generatingImageMap, setGeneratingImageMap] = useState<Record<string, boolean>>({});
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, string>>({});
  const [imageNoticeMap, setImageNoticeMap] = useState<Record<string, string>>({});
  const [draftImageStyleMap, setDraftImageStyleMap] = useState<
    Record<string, IllustrationStyleOption>
  >({});
  const [editingImagePromptId, setEditingImagePromptId] = useState<string | null>(null);
  const [generatingStimulusMap, setGeneratingStimulusMap] = useState<Record<string, boolean>>({});
  const [stimulusErrorMap, setStimulusErrorMap] = useState<Record<string, string>>({});
  const [editingStimulusMap, setEditingStimulusMap] = useState<Record<string, boolean>>({});

  // Bank Soal Filter State
  const [bankSearch, setBankSearch] = useState('');
  const [bankSubjectFilter, setBankSubjectFilter] = useState('all');
  const [bankDifficultyFilter, setBankDifficultyFilter] = useState('all');
  const [confirmDeleteBankId, setConfirmDeleteBankId] = useState<string | null>(null);
  const [exportingBankId, setExportingBankId] = useState<string | null>(null);
  const [cbtMenuOpen, setCbtMenuOpen] = useState(false);
  const [bankCbtMenuId, setBankCbtMenuId] = useState<string | null>(null);
  const [googleFormsModal, setGoogleFormsModal] = useState<{
    variant: 'standard' | 'school';
    filename: string;
    content: string;
    copied: boolean;
    params: Omit<CbtExportParams, 'format'>;
  } | null>(null);
  const [practiceSession, setPracticeSession] = useState<{
    title: string;
    subjectLabel: string;
    levelLabel: string;
    globalStimulus?: string;
    drafts: GeneratedQuestionDraft[];
  } | null>(null);

  const availableSubjectNames = useMemo(
    () =>
      Array.from(
        new Set([
          ...subjects.map((s) => s.subject_name),
          ...customDemoSubjects,
          ...DEFAULT_SUBJECT_PRESETS,
        ])
      ),
    [subjects, customDemoSubjects]
  );

  useEffect(() => {
    const validGrades = GRADE_BY_LEVEL[educationLevel];
    if (!validGrades.includes(gradePhase)) {
      setGradePhase(validGrades[0]);
    }
  }, [educationLevel, gradePhase]);

  useEffect(() => {
    onActiveModelChange?.(generatorMode === 'chatgpt_web' ? 'chatgpt.com' : selectedModel);
  }, [generatorMode, selectedModel, onActiveModelChange]);

  const fullLevelLabel = `${educationLevel} · ${gradePhase}`;

  const canGenerateIllustration = useMemo(
    () =>
      illustrationAvailable ||
      Boolean(userAiKey?.gemini_api_key?.trim()) ||
      Boolean(userAiKey?.openai_api_key?.trim()),
    [illustrationAvailable, userAiKey]
  );

  const syncModelsWithKeys = useCallback(
    async (keys: UserAiKey | null, preferredModel: AiModelId) => {
      const modelsHeaders: Record<string, string> = {};
      if (keys?.gemini_api_key?.trim()) {
        modelsHeaders['x-user-gemini-key'] = keys.gemini_api_key.trim();
      }
      if (keys?.openai_api_key?.trim()) {
        modelsHeaders['x-user-openai-key'] = keys.openai_api_key.trim();
      }

      const modelRes = await fetch('/api/ai/models', {
        headers: modelsHeaders,
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);

      const hasUserGemini = Boolean(keys?.gemini_api_key?.trim());
      const hasUserOpenai = Boolean(keys?.openai_api_key?.trim());
      const hasAnyUserKey = hasUserGemini || hasUserOpenai;

      if (modelRes) {
        setServerReady(Boolean(modelRes.server_ready) || hasAnyUserKey);
        setIllustrationAvailable(Boolean(modelRes.illustration_available) || hasAnyUserKey);
        if (Array.isArray(modelRes.available_models) && modelRes.available_models.length > 0) {
          const loadedModels = (modelRes.available_models as AiModelOption[]).map((m) => ({
            ...m,
            available:
              m.available ||
              (m.provider === 'gemini' && hasUserGemini) ||
              (m.provider === 'openai' && hasUserOpenai),
          }));
          setAvailableModels(loadedModels);
          const preferredAvailable = loadedModels.find(
            (m) => m.id === preferredModel && m.available
          );
          const firstAvailable = loadedModels.find((m) => m.available);
          setSelectedModel(preferredAvailable?.id || firstAvailable?.id || preferredModel);
          return;
        }
      }

      setServerReady(hasAnyUserKey);
      setIllustrationAvailable(hasAnyUserKey);
      setSelectedModel(preferredModel);
    },
    []
  );

  const onUserAiKeyChangeRef = useRef(onUserAiKeyChange);
  onUserAiKeyChangeRef.current = onUserAiKeyChange;
  const initialUserAiKeyRef = useRef(initialUserAiKey);
  initialUserAiKeyRef.current = initialUserAiKey;

  const loadAiWorkspace = useCallback(async () => {
    if (demoMode) {
      setAiConfig(DEFAULT_AI_CONFIG);
      setConfigDraft(DEFAULT_AI_CONFIG);
      const demoKeys = initialUserAiKeyRef.current ?? null;
      setUserAiKey(demoKeys);
      setAvailableModels(FALLBACK_MODELS.map((m) => ({ ...m, available: true })));
      setServerReady(true);
      setIllustrationAvailable(true);
      setUsageLogs([]);
      setUsageSummary({ total_calls: 42, success_calls: 42 });
      setLoadingInit(false);
      return;
    }

    setLoadingInit(true);
    try {
      let keyLoadErr: string | null = null;
      const [cfg, usageRes, myKeys] = await Promise.all([
        getOrCreateAiConfig(),
        listAiUsageLogs().catch(() => ({ logs: [], summary: { total_calls: 0, success_calls: 0 } })),
        getUserAiKey(session.uid).catch((err) => {
          keyLoadErr = formatReadableError(err, 'Gagal memuat API Key pribadi akun.');
          return initialUserAiKeyRef.current ?? null;
        }),
      ]);

      setAiConfig(cfg);
      setConfigDraft(cfg);
      setUserAiKey(myKeys);
      onUserAiKeyChangeRef.current?.(myKeys);
      if (keyLoadErr) {
        setErrorMsg(keyLoadErr);
      }

      const preferredModel: AiModelId = cfg.model || 'gemini-3.1-flash-lite';
      await syncModelsWithKeys(myKeys, preferredModel);

      setUsageLogs(usageRes.logs);
      setUsageSummary(usageRes.summary);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal memuat pengaturan AI.'));
    } finally {
      setLoadingInit(false);
    }
  }, [demoMode, session.uid, syncModelsWithKeys]);

  useEffect(() => {
    void loadAiWorkspace();
  }, [loadAiWorkspace]);

  useEffect(() => {
    if (initialUserAiKey !== undefined) {
      setUserAiKey(initialUserAiKey);
    }
  }, [initialUserAiKey]);

  useEffect(() => {
    if (!generating) {
      setGeneratingSeconds(0);
      return;
    }
    const timer = setInterval(() => {
      setGeneratingSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [generating]);

  async function refreshUsageLogs() {
    try {
      const usageRes = await listAiUsageLogs();
      setUsageLogs(usageRes.logs);
      setUsageSummary(usageRes.summary);
    } catch {
      // Non-blocking refresh
    }
  }

  const activeCompositions = useMemo(
    () => compositions.filter((c) => c.count > 0),
    [compositions]
  );

  const totalQuestionsRequested = useMemo(
    () => activeCompositions.reduce((sum, c) => sum + c.count, 0),
    [activeCompositions]
  );

  function updateCompositionCount(type: QuestionType, delta: number) {
    setCompositions((prev) =>
      prev.map((item) => {
        if (item.type !== type) return item;
        const otherTotal = prev.reduce(
          (sum, c) => (c.type === type ? sum : sum + c.count),
          0
        );
        const maxAllowedForType = Math.min(10, Math.max(0, 20 - otherTotal));
        const nextCount = Math.min(maxAllowedForType, Math.max(0, item.count + delta));
        return { ...item, count: nextCount };
      })
    );
  }

  function setCompositionCountExact(type: QuestionType, rawValue: string) {
    const parsed = Math.max(0, parseInt(rawValue || '0', 10) || 0);
    setCompositions((prev) =>
      prev.map((item) => {
        if (item.type !== type) return item;
        const otherTotal = prev.reduce(
          (sum, c) => (c.type === type ? sum : sum + c.count),
          0
        );
        const maxAllowedForType = Math.min(10, Math.max(0, 20 - otherTotal));
        return { ...item, count: Math.min(maxAllowedForType, parsed) };
      })
    );
  }

  function updateCompositionDifficulty(type: QuestionType, diff: QuestionDifficulty) {
    setCompositions((prev) =>
      prev.map((item) => (item.type === type ? { ...item, difficulty: diff } : item))
    );
  }

  function toggleCompositionStimulus(type: QuestionType) {
    setCompositions((prev) =>
      prev.map((item) =>
        item.type === type ? { ...item, with_stimulus: !item.with_stimulus } : item
      )
    );
  }

  async function handleAddCustomSubject(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = newSubjectName.trim();
    if (!cleanName) return;
    if (demoMode) {
      setCustomDemoSubjects((prev) => Array.from(new Set([cleanName, ...prev])));
      setSelectedSubjectName(cleanName);
      setNewSubjectName('');
      setShowAddSubject(false);
      setSuccessMsg(`Mode Pratinjau: mata pelajaran "${cleanName}" ditambahkan sementara.`);
      return;
    }

    setSavingSubject(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createSubject({
        subject_name: cleanName,
        level: fullLevelLabel,
        actorUid: session.uid,
      });
      setSelectedSubjectName(cleanName);
      setNewSubjectName('');
      setShowAddSubject(false);
      await onRefreshData();
      setSuccessMsg(`Mata pelajaran "${cleanName}" ditambahkan.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menambahkan mata pelajaran.'));
    } finally {
      setSavingSubject(false);
    }
  }

  async function getAuthTokenOrThrow(): Promise<string> {
    const token = await auth.currentUser?.getIdToken();
    if (!token) {
      throw new Error('Sesi login tidak ditemukan. Silakan masuk kembali.');
    }
    return token;
  }

  async function handleDraftIndicator() {
    const baseTopic = topic.trim() || learningIndicator.trim();
    if (!selectedSubjectName || (!baseTopic && !sourcePdfText.trim())) {
      setErrorMsg(
        'Isi Materi / Topik Pokok atau unggah PDF materi terlebih dahulu sebelum meminta AI merumuskan indikator pembelajaran.'
      );
      return;
    }
    if (demoMode) {
      const topicText = baseTopic || selectedSubjectName;
      setLearningIndicator(
        `Disajikan informasi atau studi kasus terkait ${topicText}, peserta didik (${fullLevelLabel}) mampu menganalisis konsep serta memecahkan permasalahan kontekstual secara tepat.`
      );
      setSuccessMsg('Mode Pratinjau: rumusan indikator pembelajaran contoh berhasil disusun.');
      return;
    }
    setDraftingIndicator(true);
    setErrorMsg(null);
    try {
      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{ indicator?: string; error?: string }>(
        '/api/suggest-indicator',
        token,
        {
          subjectName: selectedSubjectName,
          level: fullLevelLabel,
          topic: baseTopic,
          sourcePdfText: sourcePdfText.trim() || undefined,
          curriculum,
          language,
          model: selectedModel,
        },
        userAiKey
      );
      if (!ok || !res.indicator) {
        throw new Error(res.error || 'Gagal menyusun indikator otomatis.');
      }
      setLearningIndicator(res.indicator);
      setSuccessMsg('Rumusan indikator tujuan pembelajaran berhasil disusun.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyusun indikator otomatis.'));
    } finally {
      setDraftingIndicator(false);
    }
  }

  async function handleDraftStimulus() {
    const baseTopic = topic.trim() || learningIndicator.trim();
    const hint = stimulus.trim();
    if (!selectedSubjectName || (!baseTopic && !hint && !sourcePdfText.trim())) {
      setErrorMsg(
        'Isi Materi / Topik Pokok, ide singkat stimulus, atau unggah PDF materi terlebih dahulu.'
      );
      return;
    }
    if (demoMode) {
      const topicText = baseTopic || hint || selectedSubjectName;
      setStimulus(
        `Dalam kajian ${selectedSubjectName} mengenai ${topicText} untuk ${fullLevelLabel}, dilakukan pengamatan terhadap sejumlah indikator utama di lapangan. Hasil pengamatan menunjukkan adanya perubahan terukur yang dipengaruhi oleh interaksi komponen di lingkungan sekitar.`
      );
      setSuccessMsg('Mode Pratinjau: stimulus wacana contoh berhasil disusun.');
      return;
    }
    setDraftingStimulus(true);
    setErrorMsg(null);
    try {
      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{ stimulus?: string; error?: string }>(
        '/api/suggest-stimulus',
        token,
        {
          subjectName: selectedSubjectName,
          level: fullLevelLabel,
          topic: baseTopic,
          stimulusHint: hint,
          sourcePdfText: sourcePdfText.trim() || undefined,
          language,
          model: selectedModel,
        },
        userAiKey
      );
      if (!ok || !res.stimulus) {
        throw new Error(res.error || 'Gagal menyusun stimulus otomatis.');
      }
      setStimulus(res.stimulus);
      setSuccessMsg('Stimulus wacana berhasil disusun otomatis. Anda dapat mengeditnya kembali.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyusun stimulus otomatis.'));
    } finally {
      setDraftingStimulus(false);
    }
  }

  const chatGptPrompt = useMemo(() => {
    const optCount = getOptionCountForEducationLevel(educationLevel);
    const optLetters = ['A', 'B', 'C', 'D', 'E'].slice(0, optCount);
    const maxOptLetter = optLetters[optLetters.length - 1] || 'D';
    const optQuoted = optLetters.map((l) => `"${l}"`).join(',');

    const typeGuides: Record<QuestionType, string> = {
      multiple_choice: `question_type="multiple_choice" (Pilihan Ganda): tepat ${optCount} opsi (${optQuoted}). correct_answer HANYA 1 huruf ("A"-"${maxOptLetter}").`,
      complex_multiple_choice: `question_type="complex_multiple_choice" (Pilihan Ganda Kompleks): tepat ${optCount} opsi (${optQuoted}) dengan minimal 2 opsi benar. correct_answer dipisah koma tanpa spasi, contoh: "A,C".`,
      true_false:
        'question_type="true_false" (Benar-Salah): options=[{"option_label":"Benar","option_text":"Benar"},{"option_label":"Salah","option_text":"Salah"}], correct_answer="Benar" atau "Salah".',
      matching:
        'question_type="matching" (Menjodohkan): 3-4 pasangan. options[].option_label = premis kiri, options[].option_text = padanan kanan benar. correct_answer = JSON string [{"left":"...","right":"..."}].',
      short_answer:
        'question_type="short_answer" (Isian Singkat): options=[], correct_answer=jawaban ringkas pasti.',
      essay:
        'question_type="essay" (Esai/Uraian): options=[], correct_answer=poin rubrik penilaian.',
    };

    const compLines = activeCompositions.map((c, idx) => {
      const diffLabel =
        c.difficulty === 'hots' ? 'HOTS (C4-C6)' : DIFFICULTY_LABELS[c.difficulty];
      const stimRule = c.with_stimulus
        ? 'WAJIB DENGAN STIMULUS KONTEKSTUAL (awali question_text dengan 1 paragraf wacana/studi kasus nyata/tabel data teks 3-5 kalimat + "\\n\\n" + kalimat pertanyaan analitis)'
        : 'Langsung ke inti pertanyaan ringkas';
      return `${idx + 1}. question_type="${c.type}" (${TYPE_LABELS[c.type]}): ${c.count} soal, kesulitan ${diffLabel} — ${stimRule}`;
    });

    const hasContextualStimulus = activeCompositions.some((c) => c.with_stimulus);
    const activeRules = activeCompositions.map((c) => `- ${typeGuides[c.type]}`);

    const lines = [
      `Susun tepat ${totalQuestionsRequested} butir soal ${language === 'en' ? 'berbahasa Inggris akademis' : 'berbahasa Indonesia baku'} untuk evaluasi pembelajaran.`,
      `Mata pelajaran: ${selectedSubjectName} (${fullLevelLabel} · ${curriculum})`,
      topic.trim() ? `Materi / Topik pokok: ${topic.trim()}` : '',
      learningIndicator.trim()
        ? `Indikator / Tujuan pembelajaran: ${learningIndicator.trim()}`
        : '',
      stimulus.trim()
        ? `Stimulus soal acuan bersama (jadikan dasar soal; untuk tipe yang meminta stimulus kontekstual tetap tuliskan konteks lengkapnya di question_text):\n"""\n${stimulus.trim()}\n"""`
        : '',
      sourceImageDataUrl
        ? `Catatan gambar: Saya juga melampirkan gambar/diagram pada chat ini. ${
            imageInstruction.trim()
              ? `Fokus analisis gambar: ${imageInstruction.trim()}.`
              : 'Buat soal berdasarkan gambar yang saya unggah.'
          }`
        : '',
      sourcePdfText.trim()
        ? `Materi dari dokumen PDF (${sourcePdfName || 'materi.pdf'}):${
            pdfInstruction.trim() ? ` Fokus khusus: ${pdfInstruction.trim()}.` : ''
          }\n"""\n${sourcePdfText.trim().slice(0, 12000)}\n"""`
        : sourcePdfDataUrl
          ? `Catatan PDF: Saya juga melampirkan file PDF (${sourcePdfName || 'materi.pdf'}) pada chat ini.${
              pdfInstruction.trim() ? ` Fokus materi PDF: ${pdfInstruction.trim()}.` : ''
            }`
          : '',
      compLines.length > 0
        ? `Komposisi jumlah & tipe soal (WAJIB TEPAT):\n${compLines.join('\n')}`
        : '',
      hasContextualStimulus
        ? 'Aturan Stimulus Kontekstual: Untuk setiap tipe soal bertanda WAJIB DENGAN STIMULUS KONTEKSTUAL, DILARANG membuat pertanyaan pendek 1 kalimat! Awali field "question_text" dengan cerita/kasus kehidupan sehari-hari, hasil pengamatan, cuplikan teks, atau data ringkas (3-5 kalimat), pisahkan dengan "\\n\\n", lalu tulis pertanyaan yang merujuk langsung ke stimulus tersebut.'
        : '',
      activeRules.length > 0 ? `Aturan tiap tipe:\n${activeRules.join('\n')}` : '',
      includeExplanation
        ? 'Sertakan pembahasan singkat yang akurat pada field "explanation", "bloom_level" (misal C3), "specific_indicator", dan "scoring_guideline".'
        : 'Isi field "explanation" dengan "" dan sertakan "bloom_level", "specific_indicator", serta "scoring_guideline".',
      includeImages && !sourceImageDataUrl
        ? 'Evaluasi tiap soal: jika membutuhkan diagram, bangun geometri, grafik, rangkaian, atau ilustrasi visual, isi "needs_image": true dan "image_prompt" berisi deskripsi diagram yang detail.'
        : 'Isi "needs_image": false dan "image_prompt": "".',
      aiConfig.system_instruction ? `Pedoman penyusunan soal: ${aiConfig.system_instruction}` : '',
      'PENTING: Jawab HANYA dengan satu blok JSON valid (tanpa teks pengantar atau penutup) mengikuti struktur persis berikut:',
      '```json',
      '{',
      '  "questions": [',
      '    {',
      `      "question_type": "${activeCompositions[0]?.type || 'multiple_choice'}",`,
      '      "bloom_level": "C3",',
      '      "specific_indicator": "...",',
      '      "question_text": "...",',
      '      "options": [',
      ...optLetters.map(
        (lbl, idx) =>
          `        { "option_label": "${lbl}", "option_text": "..." }${idx < optLetters.length - 1 ? ',' : ''}`
      ),
      '      ],',
      '      "correct_answer": "A",',
      '      "explanation": "...",',
      '      "scoring_guideline": "Skor 1 jika benar",',
      '      "needs_image": false,',
      '      "image_prompt": ""',
      '    }',
      '  ]',
      '}',
      '```',
    ];

    return lines.filter(Boolean).join('\n');
  }, [
    activeCompositions,
    totalQuestionsRequested,
    educationLevel,
    language,
    selectedSubjectName,
    fullLevelLabel,
    curriculum,
    topic,
    learningIndicator,
    stimulus,
    sourceImageDataUrl,
    imageInstruction,
    sourcePdfDataUrl,
    sourcePdfName,
    sourcePdfText,
    pdfInstruction,
    includeExplanation,
    includeImages,
    aiConfig.system_instruction,
  ]);

  async function handleCopyChatGptPrompt() {
    try {
      await navigator.clipboard.writeText(chatGptPrompt);
      setCopiedPrompt(true);
      setSuccessMsg('Prompt untuk chatgpt.com disalin ke clipboard.');
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setErrorMsg('Gagal menyalin otomatis. Silakan blok dan salin teks prompt secara manual.');
    }
  }

  function normalizePastedChatGptText(raw: string): string {
    const hasMarkdownCopyMarkers =
      /&#(?:x[0-9a-f]+|\d+);|\\[ \t]*\r?\n|&(?:amp|lt|gt|quot|apos|nbsp);/i.test(raw);
    return hasMarkdownCopyMarkers ? cleanChatGptCopyArtifacts(raw) : raw;
  }

  async function handlePasteChatGptJson() {
    setErrorMsg(null);
    try {
      if (!navigator.clipboard?.readText) {
        throw new Error('Clipboard API unavailable');
      }
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setErrorMsg('Clipboard masih kosong. Salin balasan JSON dari chatgpt.com terlebih dahulu.');
        return;
      }
      setChatGptRawJson(normalizePastedChatGptText(text));
      setPastedJson(true);
      setTimeout(() => setPastedJson(false), 2200);
    } catch {
      chatGptJsonTextareaRef.current?.focus();
      setErrorMsg(
        'Browser membatasi baca clipboard otomatis. Klik kotak JSON di bawah lalu tekan Ctrl+V (atau Tempel manual).'
      );
    }
  }

  function existingQuestionTextsForSubject(): string[] {
    const texts: string[] = [];
    questionBanks
      .filter((b) => b.subject_name.toLowerCase() === selectedSubjectName.toLowerCase())
      .forEach((b) => {
        b.questions.forEach((q) => {
          const text = (q.question_text || q.pertanyaan || '').trim();
          if (text) texts.push(text);
        });
      });
    return texts.slice(0, 40);
  }

  function getExistingStimulusForDraft(item: GeneratedQuestionDraft): string {
    return item.stimulus_text?.trim() || stimulus.trim() || '';
  }

  async function generateIllustrationForDraft(
    item: GeneratedQuestionDraft,
    overridePrompt?: string,
    overrideStyle?: IllustrationStyleOption
  ) {
    const fallbackPrompt = getExistingStimulusForDraft(item) || item.question_text;
    const rawPrompt = (
      overridePrompt ?? (item.image_prompt || fallbackPrompt)
    ).trim();
    if (!rawPrompt) {
      setErrorMsg('Tuliskan deskripsi gambar terlebih dahulu agar AI dapat menggambar ilustrasi.');
      return;
    }

    const activeStyle = overrideStyle ?? draftImageStyleMap[item.temp_id] ?? 'auto';

    if (demoMode) {
      const demoSvg = buildDemoIllustrationSvgDataUrl(rawPrompt);
      updateDraft(item.temp_id, {
        image_data_url: demoSvg,
        needs_image: true,
        image_prompt: rawPrompt,
      });
      setImageNoticeMap((prev) => ({
        ...prev,
        [item.temp_id]: 'Pratinjau ilustrasi SVG contoh. Generasi gambar AI penuh aktif setelah masuk.',
      }));
      return;
    }

    setGeneratingImageMap((prev) => ({ ...prev, [item.temp_id]: true }));
    setImageErrorMap((prev) => {
      const next = { ...prev };
      delete next[item.temp_id];
      return next;
    });
    setImageNoticeMap((prev) => {
      const next = { ...prev };
      delete next[item.temp_id];
      return next;
    });

    try {
      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{
        image_data_url?: string;
        fallback_note?: string;
        error?: string;
      }>(
        '/api/generate-illustration',
        token,
        {
          prompt: rawPrompt,
          question_text: item.question_text,
          subject_name: item.subject_name,
          model: selectedModel,
          style: activeStyle,
        },
        userAiKey
      );
      if (!ok || !res.image_data_url) {
        throw new Error(res.error || 'AI tidak mengembalikan ilustrasi gambar.');
      }
      const optimizedImage = await compressImageDataUrlForExam(res.image_data_url);
      updateDraft(item.temp_id, {
        image_data_url: optimizedImage,
        needs_image: true,
        image_prompt: rawPrompt,
      });
      if (res.fallback_note) {
        setImageNoticeMap((prev) => ({ ...prev, [item.temp_id]: res.fallback_note! }));
      }
    } catch (err) {
      const msg = formatReadableError(err, 'Ilustrasi AI gagal dibuat.');
      setImageErrorMap((prev) => ({ ...prev, [item.temp_id]: msg }));
    } finally {
      setGeneratingImageMap((prev) => ({ ...prev, [item.temp_id]: false }));
    }
  }

  async function triggerBatchIllustrations(items: GeneratedQuestionDraft[]) {
    const targets = items.filter(
      (q) => q.needs_image && q.image_prompt && !q.image_data_url
    );
    for (const item of targets.slice(0, 4)) {
      await generateIllustrationForDraft(item);
    }
  }

  async function generateStimulusForDraft(item: GeneratedQuestionDraft) {
    if (demoMode) {
      updateDraft(item.temp_id, {
        stimulus_text: `Konteks studi kasus ${item.material_title || topic || selectedSubjectName} (${fullLevelLabel}): peserta didik mengamati fenomena nyata dan menelaah faktor penyebab berdasarkan data pada bacaan.`,
        with_stimulus: true,
      });
      setEditingStimulusMap((prev) => ({ ...prev, [item.temp_id]: true }));
      return;
    }

    setGeneratingStimulusMap((prev) => ({ ...prev, [item.temp_id]: true }));
    setStimulusErrorMap((prev) => {
      const next = { ...prev };
      delete next[item.temp_id];
      return next;
    });

    try {
      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{ stimulus?: string; error?: string }>(
        '/api/suggest-stimulus',
        token,
        {
          subjectName: item.subject_name || selectedSubjectName,
          level: fullLevelLabel,
          topic: item.material_title || topic.trim(),
          stimulusHint: (item.stimulus_text || '').trim(),
          questionContext: item.question_text,
          language,
          model: selectedModel,
        },
        userAiKey
      );
      if (!ok || !res.stimulus) {
        throw new Error(res.error || 'AI tidak mengembalikan stimulus soal.');
      }
      updateDraft(item.temp_id, {
        stimulus_text: res.stimulus,
        with_stimulus: true,
      });
      setEditingStimulusMap((prev) => ({ ...prev, [item.temp_id]: true }));
    } catch (err) {
      const msg = formatReadableError(err, 'Gagal menyusun stimulus dengan AI.');
      setStimulusErrorMap((prev) => ({ ...prev, [item.temp_id]: msg }));
    } finally {
      setGeneratingStimulusMap((prev) => ({ ...prev, [item.temp_id]: false }));
    }
  }

  async function handleParseChatGptResponse() {
    setParsingChatGpt(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (!selectedSubjectName) {
        throw new Error('Mata pelajaran wajib dipilih terlebih dahulu.');
      }
      if (totalQuestionsRequested === 0) {
        throw new Error('Tentukan minimal 1 soal pada salah satu tipe soal terlebih dahulu.');
      }

      const normalizedDrafts = buildDraftsFromExternalJson({
        rawJsonText: chatGptRawJson,
        subjectName: selectedSubjectName,
        materialTitle: topic.trim() || selectedSubjectName,
        levelLabel: fullLevelLabel,
        compositions: activeCompositions,
        includeExplanation,
        existingQuestionTexts: existingQuestionTextsForSubject(),
      });

      if (!demoMode) {
        await recordAiUsageLog({
          actorUid: session.uid,
          actorName: session.name,
          request_type: 'chatgpt_web_import',
          provider: 'openai',
          model: 'chatgpt-web',
          usage_estimate: `${normalizedDrafts.length} soal (${selectedSubjectName})`,
          status: 'success',
        });
      }

      setDrafts(normalizedDrafts);
      setActiveDraftIndex(0);
      setGeneratingImageMap({});
      setImageErrorMap({});
      setGeneratingStimulusMap({});
      setStimulusErrorMap({});
      setEditingStimulusMap({});
      setReviewTab('drafts');
      setStatusFilter('all');
      setShowParams(false);
      setSuccessMsg(
        `${normalizedDrafts.length} draf soal dari chatgpt.com berhasil dimuat dan divalidasi.${
          demoMode ? ' (Mode Pratinjau)' : ' Periksa atau sunting lalu simpan ke Bank Soal.'
        }`
      );
      if (!demoMode) {
        await refreshUsageLogs();
        if (includeImages && !sourceImageDataUrl && canGenerateIllustration) {
          triggerBatchIllustrations(normalizedDrafts);
        }
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal memproses JSON hasil dari chatgpt.com.'));
    } finally {
      setParsingChatGpt(false);
    }
  }

  async function handleSelectSourceImage(file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Ukuran gambar referensi maksimal 2 MB.');
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      setSourceImageDataUrl(dataUrl);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Berkas gambar tidak dapat dibaca.');
    }
  }

  async function handleSelectSourcePdf(file: File) {
    const isPdfMime = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdfMime) {
      setErrorMsg('Format dokumen materi harus berupa file PDF (.pdf).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Ukuran file PDF maksimal 5 MB.');
      return;
    }

    if (demoMode) {
      setErrorMsg(
        'Mode Pratinjau: pembacaan dokumen PDF oleh AI aktif setelah Anda masuk ke ruang kerja guru.'
      );
      return;
    }

    setExtractingPdf(true);
    setErrorMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas PDF.'));
        reader.readAsDataURL(file);
      });

      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{
        totalPages?: number;
        text?: string;
        charCount?: number;
        error?: string;
      }>('/api/extract-pdf', token, { pdfDataUrl: dataUrl }, userAiKey);

      if (!ok) {
        throw new Error(res.error || 'Gagal membaca isi file PDF.');
      }

      setSourcePdfDataUrl(dataUrl);
      setSourcePdfName(file.name);
      setSourcePdfPages(Number(res.totalPages) || 0);
      setSourcePdfText(String(res.text || ''));
      setSuccessMsg(
        res.text
          ? `PDF "${file.name}" berhasil dibaca (${res.totalPages || 0} halaman).`
          : `PDF "${file.name}" dilampirkan (${res.totalPages || 0} halaman). Gunakan model Gemini untuk membaca PDF hasil scan.`
      );
    } catch (err) {
      setSourcePdfDataUrl(null);
      setSourcePdfName('');
      setSourcePdfPages(0);
      setSourcePdfText('');
      setErrorMsg(formatReadableError(err, 'Berkas PDF tidak dapat dibaca.'));
    } finally {
      setExtractingPdf(false);
    }
  }

  async function handleGenerate(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (generatorMode === 'chatgpt_web') {
      await handleParseChatGptResponse();
      return;
    }
    if (!aiConfig.enabled) {
      setErrorMsg('Fitur Generator AI sedang dinonaktifkan oleh Admin.');
      return;
    }
    if (!selectedSubjectName) {
      setErrorMsg('Mata pelajaran wajib dipilih terlebih dahulu.');
      return;
    }
    if (totalQuestionsRequested < 1) {
      setErrorMsg('Tentukan minimal 1 butir soal pada komposisi tipe soal.');
      return;
    }
    if (
      !topic.trim() &&
      !learningIndicator.trim() &&
      !stimulus.trim() &&
      !sourceImageDataUrl &&
      !sourcePdfDataUrl &&
      !sourcePdfText.trim()
    ) {
      setErrorMsg(
        'Isi Materi / Topik Pokok, Indikator, Stimulus, atau unggah Gambar / PDF Materi terlebih dahulu.'
      );
      return;
    }

    if (demoMode) {
      const demoGenerated = buildDemoGeneratedDrafts({
        subjectName: selectedSubjectName,
        materialTitle: topic.trim() || selectedSubjectName,
        educationLevel,
        fullLevelLabel,
        compositions: activeCompositions,
        stimulusText: stimulus,
        includeExplanation,
      });
      setDrafts(demoGenerated);
      setActiveDraftIndex(0);
      setGeneratingImageMap({});
      setImageErrorMap({});
      setGeneratingStimulusMap({});
      setStimulusErrorMap({});
      setEditingStimulusMap({});
      setReviewTab('drafts');
      setStatusFilter('all');
      setShowParams(false);
      setSuccessMsg(
        `Mode Pratinjau: ${demoGenerated.length} butir soal contoh (${selectedSubjectName} · ${fullLevelLabel}) berhasil disusun. Masuk ke akun guru untuk generasi penuh dengan Gemini / OpenAI.`
      );
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const startedAt = Date.now();
    const reqType = sourceImageDataUrl ? 'image_to_question' : 'generate_questions';

    try {
      const token = await getAuthTokenOrThrow();
      const { ok, data: res } = await postApiJson<{
        questions?: Array<Omit<GeneratedQuestionDraft, 'temp_id' | 'subject_name' | 'material_title'>>;
        provider?: 'gemini' | 'openai';
        model_used?: string;
        usage_estimate?: string;
        error?: string;
      }>(
        '/api/generate-questions',
        token,
        {
          subjectName: selectedSubjectName,
          level: fullLevelLabel,
          curriculum,
          topic: topic.trim(),
          indicator: learningIndicator.trim(),
          stimulus: stimulus.trim(),
          language,
          model: selectedModel,
          compositions: activeCompositions,
          includeExplanation,
          includeImages: includeImages && !sourceImageDataUrl && canGenerateIllustration,
          systemInstruction: aiConfig.system_instruction,
          existingQuestions: existingQuestionTextsForSubject(),
          sourceImageDataUrl: sourceImageDataUrl || undefined,
          imageInstruction: imageInstruction.trim() || undefined,
          sourcePdfDataUrl: sourcePdfDataUrl || undefined,
          sourcePdfText: sourcePdfText.trim() || undefined,
          pdfInstruction: pdfInstruction.trim() || undefined,
        },
        userAiKey
      );

      if (!ok || !Array.isArray(res.questions)) {
        throw new Error(res.error || 'Respons server AI tidak berisi daftar soal yang valid.');
      }

      const materialTitle =
        topic.trim() ||
        (sourcePdfName ? sourcePdfName.replace(/\.pdf$/i, '') : '') ||
        selectedSubjectName;
      const slotStimulusFlags: boolean[] = [];
      for (const comp of activeCompositions) {
        for (let i = 0; i < comp.count; i += 1) {
          slotStimulusFlags.push(Boolean(comp.with_stimulus));
        }
      }

      const normalizedDrafts: GeneratedQuestionDraft[] = res.questions.map((q, idx) => {
        const typeWithStimulus = Boolean(
          compositions.find((c) => c.type === q.type)?.with_stimulus
        );
        const withStimulus = slotStimulusFlags[idx] ?? typeWithStimulus;
        const explicitStimulus = String(q.stimulus_text || '').trim();
        const splitResult = explicitStimulus
          ? { stimulusText: explicitStimulus, questionText: q.question_text }
          : splitLeadingStimulusFromQuestionText(q.question_text, withStimulus);

        return {
          temp_id: `dft_${Date.now().toString(36)}_${idx}`,
          subject_name: selectedSubjectName,
          material_title: materialTitle,
          type: q.type,
          difficulty: q.difficulty,
          bloom_level: q.bloom_level,
          specific_indicator: q.specific_indicator,
          question_text: splitResult.questionText,
          options: Array.isArray(q.options) ? q.options : [],
          correct_answer: q.correct_answer,
          explanation: q.explanation,
          scoring_guideline: q.scoring_guideline,
          needs_image: Boolean(q.needs_image),
          image_prompt: q.image_prompt || '',
          image_data_url: null,
          with_stimulus: Boolean(withStimulus || splitResult.stimulusText),
          stimulus_text: splitResult.stimulusText,
          quality_warnings: Array.isArray(q.quality_warnings) ? q.quality_warnings : [],
          status: q.status || 'draft',
        };
      });

      await recordAiUsageLog({
        actorUid: session.uid,
        actorName: session.name,
        request_type: reqType,
        provider: res.provider || getProviderForModel(selectedModel),
        model: res.model_used || selectedModel,
        usage_estimate: res.usage_estimate || `${normalizedDrafts.length} soal (${selectedSubjectName})`,
        status: 'success',
      });

      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      setDrafts(normalizedDrafts);
      setActiveDraftIndex(0);
      setGeneratingImageMap({});
      setImageErrorMap({});
      setGeneratingStimulusMap({});
      setStimulusErrorMap({});
      setEditingStimulusMap({});
      setReviewTab('drafts');
      setStatusFilter('all');
      setShowParams(false);
      setSuccessMsg(
        `${normalizedDrafts.length} draf soal selesai disusun dalam ${elapsedSec} dtk (${res.model_used || selectedModel}). Periksa atau sunting lalu simpan ke Bank Soal.`
      );
      await refreshUsageLogs();

      if (includeImages && !sourceImageDataUrl && canGenerateIllustration) {
        triggerBatchIllustrations(normalizedDrafts);
      }
    } catch (err) {
      const msg = formatReadableError(err, 'Gagal membuat soal dengan AI.');
      await recordAiUsageLog({
        actorUid: session.uid,
        actorName: session.name,
        request_type: reqType,
        provider: getProviderForModel(selectedModel),
        model: selectedModel,
        usage_estimate: msg.slice(0, 120),
        status: 'error',
      });
      await refreshUsageLogs();
      setErrorMsg(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleExportWord(modeOverride?: WordExportMode) {
    if (drafts.length === 0 || exportingWord) return;
    setExportingWord(true);
    setErrorMsg(null);
    try {
      const exportMode: WordExportMode = modeOverride || reviewTab;
      const effectiveSchoolName =
        schoolProfile?.school_name?.trim() || institution.institution_name;
      const filename = await exportDraftsToDocx({
        institutionName: effectiveSchoolName,
        authorName: schoolProfile?.teacher_name?.trim() || session.name,
        schoolProfile,
        drafts,
        mode: exportMode,
        subjectLabel: selectedSubjectName || drafts[0]?.subject_name || 'Evaluasi',
        levelLabel: fullLevelLabel,
        topicLabel: topic.trim() || drafts[0]?.material_title || '-',
        indicatorLabel: learningIndicator.trim(),
        stimulusText: stimulus,
        includeAnswerKey: includeKeysInWord,
      });
      setSuccessMsg(`Berkas ${filename} (.docx) berhasil diunduh.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengekspor dokumen Word (.docx).'));
    } finally {
      setExportingWord(false);
    }
  }

  async function handleExportBankWord(bank: QuestionBankItem, mode: WordExportMode) {
    setExportingBankId(bank.bank_id);
    setErrorMsg(null);
    try {
      const bankDrafts = bankItemToDrafts(bank);
      const effectiveSchoolName =
        schoolProfile?.school_name?.trim() || institution.institution_name;
      const filename = await exportDraftsToDocx({
        institutionName: effectiveSchoolName,
        authorName: schoolProfile?.teacher_name?.trim() || bank.author_name || session.name,
        schoolProfile,
        drafts: bankDrafts,
        mode,
        subjectLabel: bank.subject_name,
        levelLabel: bank.level,
        topicLabel: bank.topic,
        stimulusText: bank.stimulus || '',
        includeAnswerKey: true,
      });
      setSuccessMsg(`Berkas ${filename} (.docx) berhasil diunduh.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengekspor Bank Soal ke Word.'));
    } finally {
      setExportingBankId(null);
    }
  }

  async function handleExportCbt(format: CbtExportFormat) {
    if (drafts.length === 0) return;
    setCbtMenuOpen(false);
    setErrorMsg(null);
    try {
      const effectiveSchoolName =
        schoolProfile?.school_name?.trim() || institution.institution_name;
      const schoolDefaults = deriveSchoolFormDefaults(fullLevelLabel, schoolProfile?.school_level);
      const subjectValue = selectedSubjectName || drafts[0]?.subject_name || 'Evaluasi';
      const subjectNames = deriveSchoolSubjectNames(subjectValue);
      const preparedDrafts =
        format === 'google_forms_script' || format === 'google_forms_school'
          ? await prepareDraftsForGoogleForms(drafts)
          : drafts;
      const baseParams: Omit<CbtExportParams, 'format'> = {
        institutionName: effectiveSchoolName,
        subjectLabel: subjectValue,
        levelLabel: fullLevelLabel,
        topicLabel: topic.trim() || drafts[0]?.material_title || '-',
        stimulusText: stimulus,
        academicYear: schoolProfile?.academic_year,
        semester: schoolProfile?.semester,
        schoolLevel: schoolDefaults.schoolLevel,
        schoolClassGrade: schoolDefaults.schoolClassGrade,
        rombelRange: schoolDefaults.rombelRange,
        schoolSubject: subjectNames.headerSubject,
        schoolSubjectShort: subjectNames.shortSubject,
        examDate: '',
        examDuration: '90',
        mergeStimulusIntoQuestion: true,
        shuffleSafeLayout: false,
        drafts: preparedDrafts,
      };
      const result = downloadCbtExport({
        format,
        ...baseParams,
      });
      if (format === 'google_forms_script' || format === 'google_forms_school') {
        setGoogleFormsModal({
          variant: format === 'google_forms_school' ? 'school' : 'standard',
          filename: result.filename,
          content: result.content,
          copied: false,
          params: baseParams,
        });
      }
      const skipNote =
        result.skippedCount > 0
          ? ` (${result.skippedCount} soal non-PG/BS dilewati karena format ${result.formatLabel})`
          : '';
      setSuccessMsg(
        `Ekspor ${result.formatLabel} (${result.exportedCount} soal) ke ${result.filename} berhasil diunduh.${skipNote}`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengekspor soal ke format CBT.'));
    }
  }

  async function handleExportBankCbt(bank: QuestionBankItem, format: CbtExportFormat) {
    setBankCbtMenuId(null);
    setErrorMsg(null);
    try {
      const bankDrafts = bankItemToDrafts(bank);
      const effectiveSchoolName =
        schoolProfile?.school_name?.trim() || institution.institution_name;
      const schoolDefaults = deriveSchoolFormDefaults(bank.level, schoolProfile?.school_level);
      const subjectNames = deriveSchoolSubjectNames(bank.subject_name);
      const preparedDrafts =
        format === 'google_forms_script' || format === 'google_forms_school'
          ? await prepareDraftsForGoogleForms(bankDrafts)
          : bankDrafts;
      const baseParams: Omit<CbtExportParams, 'format'> = {
        institutionName: effectiveSchoolName,
        subjectLabel: bank.subject_name,
        levelLabel: bank.level,
        topicLabel: bank.topic,
        stimulusText: bank.stimulus || '',
        academicYear: schoolProfile?.academic_year,
        semester: schoolProfile?.semester,
        schoolLevel: schoolDefaults.schoolLevel,
        schoolClassGrade: schoolDefaults.schoolClassGrade,
        rombelRange: schoolDefaults.rombelRange,
        schoolSubject: subjectNames.headerSubject,
        schoolSubjectShort: subjectNames.shortSubject,
        examDate: '',
        examDuration: '90',
        mergeStimulusIntoQuestion: true,
        shuffleSafeLayout: false,
        drafts: preparedDrafts,
      };
      const result = downloadCbtExport({
        format,
        ...baseParams,
      });
      if (format === 'google_forms_script' || format === 'google_forms_school') {
        setGoogleFormsModal({
          variant: format === 'google_forms_school' ? 'school' : 'standard',
          filename: result.filename,
          content: result.content,
          copied: false,
          params: baseParams,
        });
      }
      const skipNote =
        result.skippedCount > 0
          ? ` (${result.skippedCount} soal non-PG/BS dilewati)`
          : '';
      setSuccessMsg(
        `Ekspor ${result.formatLabel} (${result.exportedCount} soal) ke ${result.filename} berhasil diunduh.${skipNote}`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengekspor Bank Soal ke format CBT.'));
    }
  }

  function handleSwitchGoogleFormVariant(variant: 'standard' | 'school') {
    if (!googleFormsModal || googleFormsModal.variant === variant) return;
    const format: CbtExportFormat =
      variant === 'school' ? 'google_forms_school' : 'google_forms_script';
    const rebuilt = buildCbtExport({
      format,
      ...googleFormsModal.params,
    });
    setGoogleFormsModal({
      ...googleFormsModal,
      variant,
      filename: rebuilt.filename,
      content: rebuilt.content,
      copied: false,
    });
  }

  function handleUpdateGoogleSchoolMeta(patch: {
    schoolLevel?: string;
    schoolClassGrade?: string;
    rombelRange?: string;
    schoolSubject?: string;
    schoolSubjectShort?: string;
    examDate?: string;
    examDuration?: string;
    mergeStimulusIntoQuestion?: boolean;
    shuffleSafeLayout?: boolean;
  }) {
    if (!googleFormsModal) return;
    const nextParams = { ...googleFormsModal.params, ...patch };
    if (patch.schoolLevel && !patch.schoolClassGrade) {
      const allowed = GRADES_BY_SCHOOL_LEVEL[patch.schoolLevel] || ['7', '8', '9'];
      if (!allowed.includes(nextParams.schoolClassGrade || '')) {
        nextParams.schoolClassGrade = allowed[allowed.length - 1];
      }
    }
    const format: CbtExportFormat =
      googleFormsModal.variant === 'school' ? 'google_forms_school' : 'google_forms_script';
    const rebuilt = buildCbtExport({
      format,
      ...nextParams,
    });
    setGoogleFormsModal({
      ...googleFormsModal,
      params: nextParams,
      filename: rebuilt.filename,
      content: rebuilt.content,
      copied: false,
    });
  }

  function handleDownloadGoogleScript() {
    if (!googleFormsModal) return;
    const format: CbtExportFormat =
      googleFormsModal.variant === 'school' ? 'google_forms_school' : 'google_forms_script';
    downloadCbtExport({
      format,
      ...googleFormsModal.params,
    });
  }

  async function handleCopyGoogleScript() {
    if (!googleFormsModal) return;
    try {
      await navigator.clipboard.writeText(googleFormsModal.content);
      setGoogleFormsModal((prev) => (prev ? { ...prev, copied: true } : null));
    } catch {
      setErrorMsg('Gagal menyalin otomatis. Gunakan file .gs yang sudah terunduh.');
    }
  }

  function handleLoadBankToEditor(bank: QuestionBankItem) {
    const converted = bankItemToDrafts(bank);
    setSelectedSubjectName(bank.subject_name);
    setTopic(bank.topic);
    setStimulus(bank.stimulus || '');
    setDrafts(converted);
    setActiveDraftIndex(0);
    setReviewTab('drafts');
    setStatusFilter('all');
    setShowParams(false);
    setSubView('generator');
    onChangeViewTab('generator');
    setSuccessMsg(`Paket "${bank.topic}" dimuat ke Panel Tinjauan (${converted.length} butir soal).`);
  }

  function updateDraft(tempId: string, patch: Partial<GeneratedQuestionDraft>) {
    setDrafts((prev) => prev.map((d) => (d.temp_id === tempId ? { ...d, ...patch } : d)));
  }

  function removeDraft(tempId: string) {
    setDrafts((prev) => prev.filter((d) => d.temp_id !== tempId));
  }

  async function handleUploadDraftImage(tempId: string, file: File) {
    if (file.size > 1024 * 1024) {
      setErrorMsg('Ukuran gambar soal maksimal 1 MB.');
      return;
    }
    try {
      const rawDataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      const optimized = await compressImageDataUrlForExam(rawDataUrl);
      updateDraft(tempId, { image_data_url: optimized });
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal memuat gambar draf soal.'));
    }
  }

  function applyStimulusIfRequested(text: string): string {
    const cleanText = text.trim();
    const cleanStimulus = stimulus.trim();
    if (!attachStimulusOnSave || !cleanStimulus || cleanText.includes(cleanStimulus)) {
      return cleanText;
    }
    return `${cleanStimulus}\n\n${cleanText}`;
  }

  async function handleSaveSingleDraft(item: GeneratedQuestionDraft) {
    if (demoMode) {
      setSuccessMsg(
        `Mode Pratinjau: 1 butir soal (${COMPACT_TYPE_LABELS[item.type]}) siap disimpan permanen ke Bank Soal setelah Anda login.`
      );
      return;
    }
    setSavingDraftId(item.temp_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const subjectId = await ensureSubjectExists({
        subject_name: item.subject_name || selectedSubjectName,
        level: fullLevelLabel,
        existingSubjects: subjects,
        actorUid: session.uid,
      });

      await saveQuestionBank({
        subject_id: subjectId,
        subject_name: item.subject_name || selectedSubjectName,
        level: fullLevelLabel,
        topic: topic.trim() || item.material_title || item.subject_name,
        stimulus: stimulus.trim(),
        question_type: TYPE_LABELS[item.type] || 'Pilihan Ganda',
        difficulty: DIFFICULTY_LABELS[item.difficulty] as DifficultyOption,
        drafts: [
          {
            ...item,
            question_text: applyStimulusIfRequested(item.question_text),
            status: 'approved',
          },
        ],
        actorUid: session.uid,
        author_name: session.name,
      });

      removeDraft(item.temp_id);
      await onRefreshData();
      setSuccessMsg('1 butir soal disimpan ke Bank Soal Anda.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan draf soal.'));
    } finally {
      setSavingDraftId(null);
    }
  }

  async function handleSaveAllDrafts() {
    if (drafts.length === 0) return;
    if (demoMode) {
      setSuccessMsg(
        `Mode Pratinjau: ${drafts.length} butir soal siap disimpan permanen ke Bank Soal setelah Anda masuk ke akun guru.`
      );
      return;
    }
    setSavingBatch(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const subjectId = await ensureSubjectExists({
        subject_name: selectedSubjectName,
        level: fullLevelLabel,
        existingSubjects: subjects,
        actorUid: session.uid,
      });

      const prepared = drafts.map((d) => ({
        ...d,
        question_text: applyStimulusIfRequested(d.question_text),
        status: 'approved' as QuestionStatus,
      }));

      await saveQuestionBank({
        subject_id: subjectId,
        subject_name: selectedSubjectName,
        level: fullLevelLabel,
        topic: topic.trim() || prepared[0]?.material_title || selectedSubjectName,
        stimulus: stimulus.trim(),
        question_type: summarizeQuestionType(prepared),
        difficulty: summarizeDifficulty(prepared),
        drafts: prepared,
        actorUid: session.uid,
        author_name: session.name,
      });

      await onRefreshData();
      setSuccessMsg(`${prepared.length} butir soal berhasil disimpan ke Bank Soal.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan paket soal ke Bank Soal.'));
    } finally {
      setSavingBatch(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (demoMode) {
      setAiConfig(configDraft);
      setSelectedModel(configDraft.model);
      setSuccessMsg('Mode Pratinjau: perubahan pengaturan AI diterapkan sementara.');
      return;
    }
    setSavingConfig(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await saveAiConfig({
        model: configDraft.model,
        enabled: configDraft.enabled,
        system_instruction: configDraft.system_instruction,
        actorUid: session.uid,
      });
      setAiConfig(updated);
      setConfigDraft(updated);
      setSelectedModel(updated.model);
      setSuccessMsg('Pengaturan model AI aplikasi disimpan.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan pengaturan AI.'));
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleDeleteBank(bankId: string) {
    if (demoMode) {
      setConfirmDeleteBankId(null);
      setSuccessMsg('Mode Pratinjau: penghapusan Bank Soal bersifat simulasi di halaman depan.');
      return;
    }
    try {
      await deleteQuestionBank(bankId);
      setConfirmDeleteBankId(null);
      await onRefreshData();
      setSuccessMsg('Paket soal dihapus dari Bank Soal.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus paket soal.'));
    }
  }

  const filteredBanks = questionBanks.filter((b) => {
    const q = bankSearch.trim().toLowerCase();
    const matchesSearch =
      !q ||
      b.topic.toLowerCase().includes(q) ||
      b.subject_name.toLowerCase().includes(q) ||
      b.author_name.toLowerCase().includes(q);
    const matchesSub = bankSubjectFilter === 'all' || b.subject_name === bankSubjectFilter;
    const matchesDiff = bankDifficultyFilter === 'all' || b.difficulty === bankDifficultyFilter;
    return matchesSearch && matchesSub && matchesDiff;
  });

  const filteredDraftEntries = useMemo(
    () =>
      drafts
        .map((item, idx) => ({ item, idx }))
        .filter(({ item }) => statusFilter === 'all' || item.status === statusFilter),
    [drafts, statusFilter]
  );

  useEffect(() => {
    if (filteredDraftEntries.length === 0) {
      setActiveDraftIndex(0);
    } else if (activeDraftIndex >= filteredDraftEntries.length) {
      setActiveDraftIndex(filteredDraftEntries.length - 1);
    }
  }, [filteredDraftEntries.length, activeDraftIndex]);

  const safeActiveDraftPos =
    filteredDraftEntries.length > 0
      ? Math.min(activeDraftIndex, filteredDraftEntries.length - 1)
      : 0;
  const activeDraftEntry = filteredDraftEntries[safeActiveDraftPos] ?? null;

  const renderDraftItemEditor = (item: GeneratedQuestionDraft, idx: number) => {
    const safeWarnings = Array.isArray(item.quality_warnings) ? item.quality_warnings : [];
    const safeOptions = Array.isArray(item.options) ? item.options : [];
    const safeAnswer = String(item.correct_answer ?? '');
    const showStimulusBox =
      Boolean(editingStimulusMap[item.temp_id]) || Boolean(item.stimulus_text?.trim());
    const hasStimulusCapability =
      Boolean(item.with_stimulus) ||
      Boolean(item.stimulus_text?.trim()) ||
      Boolean(compositions.find((c) => c.type === item.type)?.with_stimulus);

    return (
      <>
        {/* Active Question Header Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-sm text-[#0037B0] font-semibold tabular-nums">
              #{idx + 1}
            </span>
            <span className="text-xs sm:text-sm font-medium text-[#434655] truncate">
              {item.subject_name}
              {item.material_title ? ` · ${item.material_title}` : ''} ·{' '}
              {TYPE_LABELS[item.type] || item.type}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Tingkat kesulitan butir"
              value={item.difficulty}
              onChange={(e) =>
                updateDraft(item.temp_id, {
                  difficulty: e.target.value as QuestionDifficulty,
                })
              }
              className="px-3 py-1.5 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] cursor-pointer"
            >
              {(Object.keys(DIFFICULTY_LABELS) as QuestionDifficulty[]).map((d) => (
                <option key={d} value={d}>
                  {DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>

            <select
              aria-label="Status persetujuan butir"
              value={item.status}
              onChange={(e) =>
                updateDraft(item.temp_id, {
                  status: e.target.value as QuestionStatus,
                })
              }
              className="px-3 py-1.5 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] cursor-pointer"
            >
              {(Object.keys(STATUS_LABELS) as QuestionStatus[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={savingDraftId === item.temp_id}
              onClick={() => void handleSaveSingleDraft(item)}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#2E3039] text-[#F0F0FB] text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingDraftId === item.temp_id ? 'Menyimpan...' : 'Simpan'}</span>
            </button>

            <button
              type="button"
              onClick={() => removeDraft(item.temp_id)}
              title="Buang draf ini"
              aria-label="Buang draf"
              className="p-1.5 text-[#434655] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/60 rounded-full cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {safeWarnings.length > 0 && (
          <div className="px-3.5 py-2.5 text-xs text-[#B45309] bg-[#F3F2FE] border border-[#B45309]/50 rounded-xl flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Perlu pemeriksaan guru: </span>
              <span>{safeWarnings.join(' · ')}</span>
            </div>
          </div>
        )}

        {/* Unified Stimulus & Illustration Block (ABOVE Pertanyaan) */}
        <div className="p-3.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#434655]">
              Stimulus &amp; Ilustrasi Soal (Opsional)
              {hasStimulusCapability && !item.stimulus_text?.trim()
                ? ' · Stimulus aktif untuk tipe ini'
                : ''}
            </span>

            <div className="flex flex-wrap items-center gap-2">
              {item.stimulus_text?.trim() && (
                <button
                  type="button"
                  onClick={() => updateDraft(item.temp_id, { stimulus_text: '' })}
                  className="text-xs font-medium text-[#BA1A1A] hover:underline cursor-pointer"
                >
                  Hapus Stimulus
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setEditingStimulusMap((prev) => ({
                    ...prev,
                    [item.temp_id]: !prev[item.temp_id],
                  }))
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#EA580C]" />
                <span>
                  {editingStimulusMap[item.temp_id]
                    ? 'Tutup Editor Stimulus'
                    : item.stimulus_text?.trim()
                      ? 'Edit Stimulus'
                      : 'Tambah Stimulus'}
                </span>
              </button>

              <button
                type="button"
                disabled={Boolean(generatingStimulusMap[item.temp_id])}
                onClick={() => void generateStimulusForDraft(item)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#EA580C]/60 text-[#A73A00] text-xs font-medium hover:bg-[#FAF8FF] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {generatingStimulusMap[item.temp_id] ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Menyusun...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Buat Stimulus AI</span>
                  </>
                )}
              </button>

              {item.image_data_url && (
                <button
                  type="button"
                  onClick={() => updateDraft(item.temp_id, { image_data_url: null })}
                  className="text-xs font-medium text-[#BA1A1A] hover:underline cursor-pointer"
                >
                  Hapus Gambar
                </button>
              )}

              {canGenerateIllustration && (
                <button
                  type="button"
                  disabled={Boolean(generatingImageMap[item.temp_id])}
                  onClick={() => void generateIllustrationForDraft(item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#0037B0] text-[#0037B0] text-xs font-medium hover:bg-[#EDEDF9] disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {generatingImageMap[item.temp_id] ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menggambar...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{item.image_data_url ? 'Ganti Gambar AI' : 'Buat Gambar AI'}</span>
                    </>
                  )}
                </button>
              )}

              {canGenerateIllustration && (
                <button
                  type="button"
                  onClick={() => {
                    if (editingImagePromptId === item.temp_id) {
                      setEditingImagePromptId(null);
                      return;
                    }
                    const existingStimulus = getExistingStimulusForDraft(item);
                    const currentPrompt = String(item.image_prompt ?? '').trim();
                    const questionTrimmed = String(item.question_text ?? '').trim();
                    if (
                      existingStimulus &&
                      (!currentPrompt || currentPrompt === questionTrimmed)
                    ) {
                      updateDraft(item.temp_id, { image_prompt: existingStimulus });
                    }
                    setEditingImagePromptId(item.temp_id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer"
                >
                  {editingImagePromptId === item.temp_id ? 'Tutup Prompt' : 'Atur Prompt'}
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{item.image_data_url ? 'Unggah Ganti' : 'Unggah Gambar'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadDraftImage(item.temp_id, f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* Expandable Stimulus Butir Editor / Preview */}
          {showStimulusBox && (
            <div className="space-y-2">
              {editingStimulusMap[item.temp_id] ? (
                <textarea
                  rows={Math.min(
                    8,
                    Math.max(3, String(item.stimulus_text ?? '').split('\n').length + 1)
                  )}
                  value={String(item.stimulus_text ?? '')}
                  maxLength={3000}
                  onChange={(e) =>
                    updateDraft(item.temp_id, {
                      stimulus_text: e.target.value,
                      with_stimulus: true,
                    })
                  }
                  placeholder="Ketik atau tempel stimulus wacana, kasus, atau data untuk butir soal ini secara manual — atau tulis ide singkat lalu klik Buat Stimulus AI..."
                  className={`${fieldClass} bg-white`}
                />
              ) : item.stimulus_text?.trim() ? (
                <div className="p-3 rounded-xl bg-white border border-[#C4C5D7] text-xs sm:text-sm text-[#1A1B23] leading-relaxed whitespace-pre-line">
                  {item.stimulus_text.trim()}
                </div>
              ) : null}
            </div>
          )}

          {stimulusErrorMap[item.temp_id] && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-[#B45309] text-xs text-[#B45309]">
              <span>{stimulusErrorMap[item.temp_id]}</span>
              <button
                type="button"
                onClick={() => void generateStimulusForDraft(item)}
                className="underline font-semibold cursor-pointer"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {/* Image Prompt Editor (Multi-line & Readable) */}
          {editingImagePromptId === item.temp_id && (
            <div className="p-3 rounded-xl bg-white border border-[#C4C5D7] flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`img-prompt-${item.temp_id}`}
                  className="text-xs font-semibold text-[#1A1B23]"
                >
                  Prompt Ilustrasi Gambar AI
                </label>
                {getExistingStimulusForDraft(item) && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(item.temp_id, {
                        image_prompt: getExistingStimulusForDraft(item),
                      })
                    }
                    className="text-xs font-medium text-[#0037B0] hover:underline cursor-pointer"
                  >
                    Ambil dari Stimulus
                  </button>
                )}
              </div>
              <textarea
                id={`img-prompt-${item.temp_id}`}
                rows={Math.min(
                  7,
                  Math.max(
                    3,
                    String(item.image_prompt ?? '').split('\n').length,
                    Math.ceil(String(item.image_prompt ?? '').length / 75)
                  )
                )}
                value={item.image_prompt || ''}
                onChange={(e) =>
                  updateDraft(item.temp_id, { image_prompt: e.target.value })
                }
                placeholder="Jelaskan adegan kartun atau diagram (misal: Perbandingan wanita berjalan di jalan berlumpur memakai sepatu hak tinggi vs sepatu kets)"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] text-sm text-[#1A1B23] leading-relaxed focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-colors resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 rounded-full bg-[#EDEDF9] border border-[#C4C5D7] p-0.5">
                  {(
                    [
                      { id: 'auto', label: 'Otomatis' },
                      { id: 'cartoon', label: 'Kartun Detail' },
                      { id: 'diagram', label: 'Diagram SVG' },
                    ] as const
                  ).map((opt) => {
                    const currentStyle = draftImageStyleMap[item.temp_id] ?? 'auto';
                    const isSelected = currentStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setDraftImageStyleMap((prev) => ({
                            ...prev,
                            [item.temp_id]: opt.id,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#0037B0] text-white'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center justify-end gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setEditingImagePromptId(null)}
                    className="px-3.5 py-1.5 text-xs font-medium text-[#434655] bg-[#EDEDF9] hover:bg-[#E2E2F3] rounded-full cursor-pointer"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(generatingImageMap[item.temp_id])}
                    onClick={() =>
                      void generateIllustrationForDraft(
                        item,
                        item.image_prompt,
                        draftImageStyleMap[item.temp_id] ?? 'auto'
                      )
                    }
                    style={{ backgroundColor: accentColor }}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white rounded-full hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Gambar Sekarang</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {generatingImageMap[item.temp_id] && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white border border-[#0037B0]/30 text-xs text-[#0037B0] max-w-md">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>AI sedang menggambar ilustrasi soal...</span>
            </div>
          )}

          {imageErrorMap[item.temp_id] && !generatingImageMap[item.temp_id] && (
            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-[#B45309] text-xs text-[#B45309]">
              <span>{imageErrorMap[item.temp_id]}</span>
              <button
                type="button"
                onClick={() => void generateIllustrationForDraft(item)}
                className="underline font-semibold cursor-pointer"
              >
                Coba lagi
              </button>
            </div>
          )}

          {imageNoticeMap[item.temp_id] && !generatingImageMap[item.temp_id] && (
            <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
              {imageNoticeMap[item.temp_id]}
            </div>
          )}

          {item.image_data_url && !generatingImageMap[item.temp_id] && (
            <img
              src={item.image_data_url}
              alt={`Ilustrasi soal ${idx + 1}`}
              className="max-h-64 rounded-xl border border-[#C4C5D7] object-contain bg-white"
            />
          )}
        </div>

        {/* Question Text Editor (BELOW Stimulus & Ilustrasi) */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={`q-stem-${item.temp_id}`}
            className="text-xs font-medium text-[#434655]"
          >
            Teks Pertanyaan
          </label>
          <textarea
            id={`q-stem-${item.temp_id}`}
            rows={Math.min(
              10,
              Math.max(3, String(item.question_text ?? '').split('\n').length + 1)
            )}
            value={String(item.question_text ?? '')}
            onChange={(e) =>
              updateDraft(item.temp_id, { question_text: e.target.value })
            }
            className="w-full px-4 py-3 rounded-xl bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] text-sm text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-colors"
          />
        </div>

        {/* Answer Options / Keys */}
        {(item.type === 'multiple_choice' || item.type === 'complex_multiple_choice') && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#434655]">
                {item.type === 'complex_multiple_choice'
                  ? 'Opsi & Centang Kunci Benar (Bisa > 1)'
                  : 'Opsi & Kunci Benar'}
              </span>
              {safeOptions.length < 5 && (
                <button
                  type="button"
                  onClick={() => {
                    const letters = ['A', 'B', 'C', 'D', 'E'];
                    const nextLabel =
                      letters[safeOptions.length] || String(safeOptions.length + 1);
                    updateDraft(item.temp_id, {
                      options: [
                        ...safeOptions,
                        { option_label: nextLabel, option_text: '' },
                      ],
                    });
                  }}
                  className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                >
                  + Tambah Opsi
                </button>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {safeOptions.map((opt, oIdx) => {
                const selectedSet = new Set(
                  safeAnswer
                    .split(/[,;|]/)
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean)
                );
                const isChecked =
                  item.type === 'complex_multiple_choice'
                    ? selectedSet.has(opt.option_label)
                    : safeAnswer === opt.option_label;

                return (
                  <div
                    key={`${opt.option_label}_${oIdx}`}
                    className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border transition-colors ${
                      isChecked
                        ? 'bg-white border-[#0037B0]'
                        : 'bg-[#F3F2FE] border-[#C4C5D7]'
                    }`}
                  >
                    {item.type === 'complex_multiple_choice' ? (
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          const nextSet = new Set(selectedSet);
                          if (e.target.checked) nextSet.add(opt.option_label);
                          else nextSet.delete(opt.option_label);
                          const ordered = safeOptions
                            .map((o) => o.option_label)
                            .filter((lbl) => nextSet.has(lbl));
                          updateDraft(item.temp_id, {
                            correct_answer: ordered.join(','),
                          });
                        }}
                        className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer shrink-0"
                      />
                    ) : (
                      <input
                        type="radio"
                        name={`draft_key_${item.temp_id}`}
                        checked={isChecked}
                        onChange={() =>
                          updateDraft(item.temp_id, {
                            correct_answer: opt.option_label,
                          })
                        }
                        className="w-4 h-4 accent-[#0037B0] cursor-pointer shrink-0"
                      />
                    )}

                    <span
                      className={`font-mono text-xs w-5 shrink-0 ${
                        isChecked ? 'text-[#0037B0] font-semibold' : 'text-[#434655]'
                      }`}
                    >
                      {opt.option_label}.
                    </span>

                    <input
                      type="text"
                      value={String(opt?.option_text ?? '')}
                      aria-label={`Opsi ${opt.option_label}`}
                      onChange={(e) => {
                        const nextOpts = [...safeOptions];
                        nextOpts[oIdx] = {
                          ...nextOpts[oIdx],
                          option_text: e.target.value,
                        };
                        updateDraft(item.temp_id, { options: nextOpts });
                      }}
                      className={`flex-1 bg-transparent border-0 p-0 text-sm focus:ring-0 focus:outline-none ${
                        isChecked ? 'text-[#0037B0] font-medium' : 'text-[#1A1B23]'
                      }`}
                    />

                    {isChecked && (
                      <span className="text-xs font-semibold text-[#15803D] shrink-0">
                        Kunci
                      </span>
                    )}

                    {safeOptions.length > 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          const letters = ['A', 'B', 'C', 'D', 'E'];
                          const remaining = safeOptions.filter((_, i) => i !== oIdx);
                          const reindexed = remaining.map((o, i) => ({
                            ...o,
                            option_label: letters[i] || String(i + 1),
                          }));
                          let nextCorrect = safeAnswer;
                          if (item.type === 'multiple_choice') {
                            const oldIdx = safeOptions.findIndex(
                              (o) => o.option_label === safeAnswer
                            );
                            if (oldIdx === oIdx) {
                              nextCorrect = reindexed[0]?.option_label || 'A';
                            } else if (oldIdx > oIdx) {
                              nextCorrect = reindexed[oldIdx - 1]?.option_label || 'A';
                            }
                          } else {
                            const keptLabels = remaining
                              .map((o, i) =>
                                selectedSet.has(o.option_label)
                                  ? reindexed[i].option_label
                                  : null
                              )
                              .filter(Boolean);
                            nextCorrect = keptLabels.join(',');
                          }
                          updateDraft(item.temp_id, {
                            options: reindexed,
                            correct_answer: nextCorrect,
                          });
                        }}
                        title="Hapus opsi"
                        aria-label={`Hapus opsi ${opt.option_label}`}
                        className="p-1 text-[#434655] hover:text-[#BA1A1A] rounded-full cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {item.type === 'true_false' && (
          <div className="flex items-center gap-3">
            <span className="text-xs font-medium text-[#434655]">Kunci:</span>
            {(['Benar', 'Salah'] as const).map((choice) => (
              <button
                key={choice}
                type="button"
                onClick={() => updateDraft(item.temp_id, { correct_answer: choice })}
                className={`px-4 py-1.5 text-xs font-semibold rounded-full border cursor-pointer transition-colors ${
                  item.correct_answer === choice
                    ? 'bg-[#0037B0] border-[#0037B0] text-white'
                    : 'bg-[#F3F2FE] border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]'
                }`}
              >
                {choice}
              </button>
            ))}
          </div>
        )}

        {item.type === 'matching' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#434655]">
                Pasangan Menjodohkan
              </span>
              {safeOptions.length < 8 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextOpts = [
                      ...safeOptions,
                      { option_label: '', option_text: '' },
                    ];
                    updateDraft(item.temp_id, {
                      options: nextOpts,
                      correct_answer: JSON.stringify(
                        nextOpts.map((x) => ({
                          left: x.option_label,
                          right: x.option_text,
                        }))
                      ),
                    });
                  }}
                  className="text-xs font-semibold text-[#0037B0] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah Pasangan
                </button>
              )}
            </div>
            {safeOptions.map((pair, pIdx) => (
              <div key={pIdx} className="flex items-center gap-2 text-xs">
                <input
                  type="text"
                  value={String(pair?.option_label ?? '')}
                  onChange={(e) => {
                    const nextOpts = [...safeOptions];
                    nextOpts[pIdx] = {
                      ...nextOpts[pIdx],
                      option_label: e.target.value,
                    };
                    updateDraft(item.temp_id, {
                      options: nextOpts,
                      correct_answer: JSON.stringify(
                        nextOpts.map((x) => ({
                          left: x.option_label,
                          right: x.option_text,
                        }))
                      ),
                    });
                  }}
                  className={fieldClass}
                />
                <span className="text-[#434655]">&rarr;</span>
                <input
                  type="text"
                  value={String(pair?.option_text ?? '')}
                  onChange={(e) => {
                    const nextOpts = [...safeOptions];
                    nextOpts[pIdx] = {
                      ...nextOpts[pIdx],
                      option_text: e.target.value,
                    };
                    updateDraft(item.temp_id, {
                      options: nextOpts,
                      correct_answer: JSON.stringify(
                        nextOpts.map((x) => ({
                          left: x.option_label,
                          right: x.option_text,
                        }))
                      ),
                    });
                  }}
                  className={fieldClass}
                />
                {safeOptions.length > 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextOpts = safeOptions.filter((_, i) => i !== pIdx);
                      updateDraft(item.temp_id, {
                        options: nextOpts,
                        correct_answer: JSON.stringify(
                          nextOpts.map((x) => ({
                            left: x.option_label,
                            right: x.option_text,
                          }))
                        ),
                      });
                    }}
                    title="Hapus pasangan"
                    aria-label="Hapus pasangan"
                    className="p-1.5 text-[#434655] hover:text-[#BA1A1A] rounded-full cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {(item.type === 'short_answer' || item.type === 'essay') && (
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-[#434655]">
              {item.type === 'essay' ? 'Rubrik / Kunci Esai' : 'Kunci Isian Singkat'}
            </label>
            <textarea
              rows={2}
              value={safeAnswer}
              onChange={(e) =>
                updateDraft(item.temp_id, { correct_answer: e.target.value })
              }
              className={fieldClass}
            />
          </div>
        )}

        {/* Compact Metadata Grid (Indikator, Bloom, Pedoman Skor, Pembahasan) */}
        <div className="p-4 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7 flex flex-col gap-1">
            <span className="text-xs font-medium text-[#434655]">
              Indikator Butir (Kisi-Kisi)
            </span>
            <input
              type="text"
              value={String(item.specific_indicator ?? '')}
              aria-label="Indikator butir"
              onChange={(e) =>
                updateDraft(item.temp_id, {
                  specific_indicator: e.target.value,
                })
              }
              className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#C4C5D7] text-sm text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex flex-col gap-1">
            <span className="text-xs font-medium text-[#434655]">Bloom</span>
            <input
              type="text"
              value={String(item.bloom_level ?? '')}
              aria-label="Level Bloom"
              placeholder="C3"
              onChange={(e) =>
                updateDraft(item.temp_id, { bloom_level: e.target.value })
              }
              className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#C4C5D7] font-mono text-xs text-[#0037B0] text-center focus:border-[#0037B0] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3 flex flex-col gap-1">
            <span className="text-xs font-medium text-[#434655]">Pedoman Skor</span>
            <input
              type="text"
              value={String(item.scoring_guideline ?? '')}
              aria-label="Pedoman penskoran"
              placeholder="Benar 1, Salah 0"
              onChange={(e) =>
                updateDraft(item.temp_id, {
                  scoring_guideline: e.target.value,
                })
              }
              className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#C4C5D7] text-sm text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-12 flex flex-col gap-1">
            <span className="text-xs font-medium text-[#434655]">Pembahasan</span>
            <textarea
              rows={2}
              value={String(item.explanation ?? '')}
              aria-label="Pembahasan"
              onChange={(e) =>
                updateDraft(item.temp_id, { explanation: e.target.value })
              }
              className="w-full px-3 py-1.5 rounded-lg bg-white border border-[#C4C5D7] text-sm text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
            />
          </div>
        </div>
      </>
    );
  };

  // Bank Soal View
  if (activeViewTab === 'bank') {
    const distinctBankSubjects = Array.from(new Set(questionBanks.map((b) => b.subject_name)));
    return (
      <div className="space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="px-4 py-3 text-sm text-[#BA1A1A] bg-white border border-[#BA1A1A] rounded-xl flex items-center justify-between gap-3"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[#BA1A1A] hover:opacity-75 cursor-pointer"
              aria-label="Tutup pesan kesalahan"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {successMsg && (
          <div className="px-4 py-3 text-sm text-[#1A1B23] bg-white border border-[#15803D] rounded-xl flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
              {successMsg}
            </span>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="text-[#434655] hover:text-[#1A1B23] cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="surface-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[#1A1B23]">Bank Soal Saya</h2>
            <p className="text-xs sm:text-sm text-[#434655] mt-0.5">
              Arsip paket soal milik {session.name}. Buka kembali ke editor, mulai Latihan Kelas,
              atau ekspor ke Word (.docx) dan aplikasi CBT.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChangeViewTab('generator')}
            style={{ backgroundColor: accentColor }}
            className="px-5 py-2.5 text-xs font-semibold text-white rounded-full hover:opacity-95 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Wand2 className="w-4 h-4" />
            Buat Soal Baru
          </button>
        </div>

        {/* Search & Filter */}
        <div className="surface-card rounded-2xl p-4 flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#434655] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
              placeholder="Cari topik materi atau mata pelajaran..."
              className="w-full pl-10 pr-3.5 py-2 text-sm text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] rounded-xl focus:bg-white focus:border-[#0037B0] focus:outline-none"
            />
          </div>
          <select
            value={bankSubjectFilter}
            onChange={(e) => setBankSubjectFilter(e.target.value)}
            className="px-3.5 py-2 text-sm text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] rounded-xl"
          >
            <option value="all">Semua Mata Pelajaran</option>
            {distinctBankSubjects.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select
            value={bankDifficultyFilter}
            onChange={(e) => setBankDifficultyFilter(e.target.value)}
            className="px-3.5 py-2 text-sm text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] rounded-xl"
          >
            <option value="all">Semua Level</option>
            <option value="Mudah">Mudah</option>
            <option value="Sedang">Sedang</option>
            <option value="Sulit">Sulit</option>
            <option value="HOTS">HOTS</option>
            <option value="Campuran">Campuran</option>
          </select>
        </div>

        <div className="surface-card rounded-2xl">
          {filteredBanks.length === 0 ? (
            <div className="p-12 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[#C4C5D7] mx-auto" />
              <p className="text-sm font-semibold text-[#1A1B23]">
                Belum ada paket soal yang sesuai
              </p>
              <p className="text-xs text-[#434655]">
                Buat soal di menu Generator Soal lalu klik Simpan Semua untuk menyimpannya di sini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#C4C5D7]/80">
              {filteredBanks.map((bank) => {
                const canDelete = isAdmin || bank.created_by === session.uid;
                const isExporting = exportingBankId === bank.bank_id;
                return (
                  <div
                    key={bank.bank_id}
                    className="p-4 sm:p-5 first:rounded-t-2xl last:rounded-b-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#F3F2FE]/50 transition-colors"
                  >
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-[#1A1B23] truncate">
                        {bank.topic}
                      </h3>
                      <p className="text-xs text-[#434655] mt-1 tabular-nums">
                        {bank.subject_name} · {bank.level} · {bank.question_type} · {bank.difficulty}{' '}
                        · {bank.question_count} soal · Oleh {bank.author_name}
                      </p>
                    </div>

                    <div className="w-full lg:w-auto min-w-0 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setPracticeSession({
                            title: bank.topic,
                            subjectLabel: bank.subject_name,
                            levelLabel: bank.level,
                            globalStimulus: bank.stimulus || '',
                            drafts: bankItemToDrafts(bank),
                          })
                        }
                        style={{ backgroundColor: accentColor }}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-95 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Presentation className="w-3.5 h-3.5" />
                        Latihan Kelas
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadBankToEditor(bank)}
                        className="px-3.5 py-1.5 text-xs font-semibold text-[#F0F0FB] bg-[#2E3039] hover:opacity-90 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Buka di Editor
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleExportBankWord(bank, 'drafts')}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Naskah .docx
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleExportBankWord(bank, 'kisikisi')}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        Kisi-Kisi
                      </button>
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() => void handleExportBankWord(bank, 'kartu')}
                        className="px-3.5 py-1.5 text-xs font-medium text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <IdCard className="w-3.5 h-3.5" />
                        Kartu Soal
                      </button>

                      <div className="relative">
                        <button
                          type="button"
                          onClick={() =>
                            setBankCbtMenuId((prev) =>
                              prev === bank.bank_id ? null : bank.bank_id
                            )
                          }
                          className="px-3.5 py-1.5 text-xs font-semibold text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>Ekspor CBT</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>

                        {bankCbtMenuId === bank.bank_id && (
                          <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-[min(18rem,calc(100vw-3rem))] surface-card rounded-2xl p-2 z-40">
                            <div className="px-3 py-1.5 text-[11px] font-semibold text-[#434655] border-b border-[#C4C5D7]/60 mb-1">
                              Pilih Format App CBT
                            </div>
                            {CBT_EXPORT_OPTIONS.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => handleExportBankCbt(bank, opt.id)}
                                className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F3F2FE] transition-colors flex flex-col gap-0.5 cursor-pointer"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-[#1A1B23]">
                                    {opt.label}
                                  </span>
                                  <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-[#EDEDF9] text-[#0037B0]">
                                    {opt.ext}
                                  </span>
                                </div>
                                <span className="text-[11px] text-[#434655] leading-snug">
                                  {opt.description}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      {canDelete &&
                        (confirmDeleteBankId === bank.bank_id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteBank(bank.bank_id)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#BA1A1A] hover:opacity-90 rounded-full cursor-pointer"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBankId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-[#434655] bg-[#EDEDF9] rounded-full cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBankId(bank.bank_id)}
                            className="p-1.5 text-[#434655] hover:text-[#BA1A1A] hover:bg-[#FFDAD6]/60 rounded-full cursor-pointer"
                            title="Hapus paket soal"
                            aria-label="Hapus paket soal"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {googleFormsModal && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gform-modal-title-bank"
            className="fixed inset-0 z-50 bg-[#1A1B23]/50 flex items-center justify-center p-4"
          >
            <div className="surface-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0037B0]">
                    <Code2 className="w-4 h-4" />
                    <span>Google Forms Apps Script</span>
                  </div>
                  <h3 id="gform-modal-title-bank" className="text-base font-bold text-[#1A1B23]">
                    Buat Kuis Google Form Otomatis
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setGoogleFormsModal(null)}
                  className="p-1.5 rounded-full hover:bg-[#F3F2FE] text-[#434655] cursor-pointer"
                  aria-label="Tutup panduan Google Forms"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSwitchGoogleFormVariant('standard')}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    googleFormsModal.variant === 'standard'
                      ? 'bg-[#F3F2FE] border-[#0037B0] text-[#0037B0]'
                      : 'bg-white border-[#C4C5D7] text-[#434655] hover:border-[#0037B0]'
                  }`}
                >
                  <div className="text-xs font-bold">Form Standar (Asli)</div>
                  <div className="text-[11px] opacity-85">Langsung soal &amp; kumpulkan email</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchGoogleFormVariant('school')}
                  className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    googleFormsModal.variant === 'school'
                      ? 'bg-[#F3F2FE] border-[#0037B0] text-[#0037B0]'
                      : 'bg-white border-[#C4C5D7] text-[#434655] hover:border-[#0037B0]'
                  }`}
                >
                  <div className="text-xs font-bold">Sesuai Contoh Sekolah</div>
                  <div className="text-[11px] opacity-85">ASAS, Petunjuk, Nama Kapital, Kelas, Selesai</div>
                </button>
              </div>

              {googleFormsModal.variant === 'school' && (
                <div className="p-3.5 rounded-xl bg-white border border-[#C4C5D7] space-y-2.5">
                  <div className="text-xs font-bold text-[#1A1B23]">
                    Isian Header &amp; Identitas Form Sekolah
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Mata Pelajaran (Header Panjang)
                      </label>
                      <input
                        type="text"
                        value={
                          googleFormsModal.params.schoolSubject ??
                          deriveSchoolSubjectNames(googleFormsModal.params.subjectLabel).headerSubject
                        }
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ schoolSubject: e.target.value })
                        }
                        placeholder="Contoh: ILMU PENGETAHUAN ALAM"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Field MAPEL (Singkat)
                      </label>
                      <input
                        type="text"
                        value={
                          googleFormsModal.params.schoolSubjectShort ??
                          deriveSchoolSubjectNames(googleFormsModal.params.subjectLabel).shortSubject
                        }
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ schoolSubjectShort: e.target.value })
                        }
                        placeholder="Contoh: IPA"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-semibold text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Jenjang
                      </label>
                      <select
                        value={googleFormsModal.params.schoolLevel || 'SMP / MTs'}
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ schoolLevel: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      >
                        {SCHOOL_LEVEL_CHOICES.map((lvl) => (
                          <option key={lvl} value={lvl}>
                            {lvl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Kelas
                      </label>
                      <select
                        value={googleFormsModal.params.schoolClassGrade || '9'}
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ schoolClassGrade: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      >
                        {(
                          GRADES_BY_SCHOOL_LEVEL[
                            googleFormsModal.params.schoolLevel || 'SMP / MTs'
                          ] || ['7', '8', '9']
                        ).map((g) => (
                          <option key={g} value={g}>
                            Kelas {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Rombel (mis. A-G)
                      </label>
                      <input
                        type="text"
                        value={googleFormsModal.params.rombelRange ?? 'A-G'}
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ rombelRange: e.target.value })
                        }
                        placeholder="A-G atau A,B,C"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-mono text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Hari, Tanggal
                      </label>
                      <input
                        type="text"
                        value={googleFormsModal.params.examDate ?? ''}
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ examDate: e.target.value })
                        }
                        placeholder="Contoh: Senin, 8 Desember 2026"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                        Waktu Pengerjaan (menit)
                      </label>
                      <input
                        type="text"
                        value={googleFormsModal.params.examDuration ?? '90'}
                        onChange={(e) =>
                          handleUpdateGoogleSchoolMeta({ examDuration: e.target.value })
                        }
                        placeholder="Contoh: 90"
                        className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-mono text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                      />
                    </div>
                  </div>

                  <p className="text-[11px] text-[#434655]">
                    Pilihan dropdown KELAS:{' '}
                    <span className="font-mono font-semibold text-[#0037B0]">
                      {buildSchoolClassChoices(
                        googleFormsModal.params.schoolClassGrade || '9',
                        googleFormsModal.params.rombelRange
                      ).join(', ')}
                    </span>
                  </p>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-white border border-[#C4C5D7] space-y-2">
                <div className="text-xs font-bold text-[#1A1B23]">
                  Pengaturan Stimulus &amp; Acak Soal
                </div>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={googleFormsModal.params.mergeStimulusIntoQuestion !== false}
                    onChange={(e) =>
                      handleUpdateGoogleSchoolMeta({
                        mergeStimulusIntoQuestion: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0]"
                  />
                  <span className="text-xs text-[#1A1B23] leading-snug">
                    <span className="font-semibold">
                      Gabungkan stimulus ke dalam kartu pertanyaan
                    </span>{' '}
                    <span className="text-[#434655] block text-[11px]">
                      Teks bacaan diletakkan tepat di atas pertanyaan dalam 1 kartu yang sama,
                      sehingga tidak terpisah saat urutan soal diacak di Google Forms.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(googleFormsModal.params.shuffleSafeLayout)}
                    onChange={(e) =>
                      handleUpdateGoogleSchoolMeta({
                        shuffleSafeLayout: e.target.checked,
                      })
                    }
                    className="mt-0.5 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0]"
                  />
                  <span className="text-xs text-[#1A1B23] leading-snug">
                    <span className="font-semibold">
                      Mode siap acak soal (tanpa nomor urut)
                    </span>{' '}
                    <span className="text-[#434655] block text-[11px]">
                      Hilangkan nomor soal (1, 2, 3...) agar urutan pertanyaan tetap rapi saat
                      fitur acak urutan soal di Google Forms diaktifkan.
                    </span>
                  </span>
                </label>
                {googleFormsModal.params.drafts.some((d) => Boolean(d.image_data_url)) && (
                  <p className="text-[11px] text-[#434655] bg-[#F3F2FE] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 leading-snug">
                    Gambar pada soal ikut diekspor otomatis tepat di atas pertanyaannya. Catatan:
                    di Google Apps Script gambar dibuat sebagai item gambar terpisah, sehingga jika
                    urutan pertanyaan diacak, posisinya bisa terpisah dari soalnya (acak opsi jawaban
                    tetap aman).
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-xs text-[#1A1B23] space-y-1.5 leading-relaxed">
                <p className="font-semibold">
                  Skrip aktif: <span className="font-mono">{googleFormsModal.filename}</span> (
                  {googleFormsModal.params.drafts.length} soal). Cara pakai:
                </p>
                <ol className="list-decimal pl-4 space-y-1 text-[#434655]">
                  <li>Buka <strong>script.google.com</strong> lalu klik <strong>Proyek Baru (New project)</strong>.</li>
                  <li>Klik <strong>Salin Kode Skrip</strong> di bawah dan tempel menggantikan kode bawaan.</li>
                  <li>Klik <strong>Simpan</strong> lalu klik <strong>Run (Jalankan)</strong> — tautan Kuis Google Form akan muncul di log.</li>
                </ol>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleDownloadGoogleScript}
                  className="px-4 py-2 text-xs font-semibold text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh .gs</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyGoogleScript()}
                  style={{ backgroundColor: accentColor }}
                  className="px-4 py-2 text-xs font-semibold text-white rounded-full inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {googleFormsModal.copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Kode Tersalin</span>
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      <span>Salin Kode Skrip</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setGoogleFormsModal(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#1A1B23] bg-[#EDEDF9] rounded-full cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        )}

        {practiceSession && (
          <ClassroomPracticeModal
            title={practiceSession.title}
            subjectLabel={practiceSession.subjectLabel}
            levelLabel={practiceSession.levelLabel}
            globalStimulus={practiceSession.globalStimulus}
            drafts={practiceSession.drafts}
            accentColor={accentColor}
            onClose={() => setPracticeSession(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-sm text-[#BA1A1A] bg-white border border-[#BA1A1A]/70 shadow-[0_6px_18px_-8px_rgba(186,26,26,0.22)] rounded-xl flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[#BA1A1A] hover:opacity-75 cursor-pointer shrink-0"
            aria-label="Tutup pesan kesalahan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 rounded-xl bg-white border border-[#15803D]/70 shadow-[0_6px_18px_-8px_rgba(21,128,61,0.22)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-[#1A1B23]">
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0" />
            <span>{successMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-[#434655] hover:text-[#1A1B23] cursor-pointer shrink-0"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {!loadingInit &&
        !(
          serverReady ||
          Boolean(userAiKey?.gemini_api_key?.trim()) ||
          Boolean(userAiKey?.openai_api_key?.trim())
        ) && (
          <div className="px-4 py-3 text-xs text-[#B45309] bg-white border border-[#B45309]/50 rounded-xl">
            Layanan AI otomatis pada server belum terhubung penuh. Isi API Key pribadi pada menu
            pengaturan atau pastikan variabel lingkungan <code>GEMINI_API_KEY</code> /{' '}
            <code>OPENAI_API_KEY</code> telah dikonfigurasi di server, atau gunakan mode{' '}
            <strong>ChatGPT</strong> pada panel parameter.
          </div>
        )}

      {subView === 'generator' && (
        <div className="flex flex-col gap-6">
          {/* TOP PANEL: Parameter & Komposisi 6 Model */}
          {(showParams || drafts.length === 0) && (
            <form
              onSubmit={handleGenerate}
              aria-label="Parameter Penyusunan Soal"
              className="w-full surface-card rounded-2xl p-4 sm:p-6 flex flex-col gap-5"
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#C4C5D7]">
                <div className="flex flex-col">
                  <h2 className="text-lg font-semibold text-[#1A1B23]">Parameter Soal</h2>
                  <p className="text-xs sm:text-sm text-[#434655]">
                    Atur materi &amp; komposisi dalam satu panel
                  </p>
                </div>

                <div className="w-full sm:w-auto min-w-0 flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-0.5 rounded-full bg-[#EDEDF9] border border-[#C4C5D7] gap-0.5">
                    <button
                      type="button"
                      onClick={() => setGeneratorMode('server')}
                      className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        generatorMode === 'server'
                          ? 'bg-[#0037B0] text-white'
                          : 'text-[#434655] hover:text-[#1A1B23]'
                      }`}
                    >
                      Otomatis
                    </button>
                    <button
                      type="button"
                      onClick={() => setGeneratorMode('chatgpt_web')}
                      className={`px-3.5 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        generatorMode === 'chatgpt_web'
                          ? 'bg-[#0037B0] text-white'
                          : 'text-[#434655] hover:text-[#1A1B23]'
                      }`}
                    >
                      ChatGPT
                    </button>
                  </div>

                  {drafts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowParams(false)}
                      className="px-3.5 py-1.5 text-xs font-medium text-[#434655] hover:text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] rounded-full whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tutup Parameter
                    </button>
                  )}
                </div>
              </div>

              {/* 1. Jenjang Pendidikan */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-medium text-[#434655]">1. Jenjang Pendidikan</span>
                <div className="grid grid-cols-4 gap-2">
                  {(['SD', 'SMP', 'SMA', 'SMK'] as const).map((lvl) => {
                    const selected = educationLevel === lvl;
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEducationLevel(lvl)}
                        className={`py-2 rounded-full text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                          selected
                            ? 'bg-[#0037B0] text-white shadow-[0_4px_12px_-3px_rgba(0,55,176,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]'
                            : 'border border-[#C4C5D7] bg-[#F3F2FE] text-[#1A1B23] shadow-[0_2px_4px_-2px_rgba(26,27,35,0.08)] hover:border-[#0037B0]'
                        }`}
                      >
                        {lvl}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Kelas / Fase & 3. Mata Pelajaran */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="kelas-select" className="text-xs font-medium text-[#434655]">
                    2. Kelas / Fase
                  </label>
                  <select
                    id="kelas-select"
                    value={gradePhase}
                    onChange={(e) => setGradePhase(e.target.value)}
                    className={fieldClass}
                  >
                    {GRADE_BY_LEVEL[educationLevel].map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="mapel-select" className="text-xs font-medium text-[#434655]">
                      3. Mata Pelajaran
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAddSubject((v) => !v)}
                      className="shrink-0 text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                    >
                      {showAddSubject ? 'Batal' : '+ Tambah'}
                    </button>
                  </div>
                  <select
                    id="mapel-select"
                    required
                    value={selectedSubjectName}
                    onChange={(e) => setSelectedSubjectName(e.target.value)}
                    className={fieldClass}
                  >
                    {availableSubjectNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {showAddSubject && (
                <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex items-center gap-2">
                  <input
                    type="text"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="Nama mata pelajaran baru..."
                    className={`${fieldClass} bg-white`}
                  />
                  <button
                    type="button"
                    disabled={savingSubject || !newSubjectName.trim()}
                    onClick={handleAddCustomSubject}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#0037B0] hover:bg-[#1D4ED8] rounded-full disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {savingSubject ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              )}

              {/* 4. Materi & 5. Indikator */}
              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="materi-input" className="text-xs font-medium text-[#434655]">
                    4. Materi / Topik Pokok
                  </label>
                  <input
                    id="materi-input"
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Contoh: Kalor, Ekosistem sawah, Pecahan campuran..."
                    className={fieldClass}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="indikator-input" className="text-xs font-medium text-[#434655]">
                      5. Indikator / Tujuan Pembelajaran
                    </label>
                    <button
                      type="button"
                      disabled={
                        draftingIndicator ||
                        (!topic.trim() && !learningIndicator.trim() && !sourcePdfText.trim())
                      }
                      onClick={handleDraftIndicator}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EDEDF9] text-[#0037B0] hover:bg-[#E8E7F3] disabled:opacity-45 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      {draftingIndicator ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Merumuskan...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Bantu Buat</span>
                        </>
                      )}
                    </button>
                  </div>
                  <textarea
                    id="indikator-input"
                    rows={2}
                    value={learningIndicator}
                    onChange={(e) => setLearningIndicator(e.target.value)}
                    placeholder="Peserta didik mampu menjelaskan atau menganalisis..."
                    className={fieldClass}
                  />
                </div>
              </div>

              {/* Opsi Tambahan: Stimulus Global, Gambar Referensi, Kurikulum, Bahasa & Model */}
              <div className="rounded-xl border border-[#C4C5D7] bg-[#F3F2FE]/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowAdvancedParams((v) => !v)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F3F2FE] transition-colors cursor-pointer"
                >
                  <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#434655]">
                    <span className="font-semibold text-[#1A1B23]">
                      {generatorMode === 'chatgpt_web'
                        ? 'Opsi Tambahan (Stimulus, Gambar & PDF):'
                        : 'Opsi Tambahan (Stimulus, Gambar, PDF & Kurikulum):'}
                    </span>
                    <span className="truncate">
                      {generatorMode === 'server'
                        ? `${curriculum} · ${language === 'en' ? 'Inggris' : 'Indonesia'} · ${getShortModelLabel(selectedModel)}`
                        : stimulus.trim() || sourceImageDataUrl || sourcePdfDataUrl
                          ? 'Aktif'
                          : 'Opsional'}
                      {stimulus.trim() ? ' · Stimulus terisi' : ''}
                      {sourceImageDataUrl ? ' · Gambar terlampir' : ''}
                      {sourcePdfName ? ` · PDF: ${sourcePdfName}` : ''}
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-[#0037B0] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                    {showAdvancedParams ? 'Tutup' : 'Atur'}
                    {showAdvancedParams ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {(showAdvancedParams ||
                  Boolean(stimulus.trim()) ||
                  Boolean(sourceImageDataUrl) ||
                  Boolean(sourcePdfDataUrl)) && (
                  <div className="px-4 pb-4 pt-3.5 border-t border-[#C4C5D7] bg-white space-y-4">
                    {/* Stimulus Global full width */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-[#1A1B23]">
                          Stimulus Global / Wacana Bersama (Opsional)
                        </label>
                        <div className="flex items-center gap-2.5">
                          {stimulus && (
                            <button
                              type="button"
                              onClick={() => setStimulus('')}
                              className="text-xs font-medium text-[#434655] hover:text-[#BA1A1A] cursor-pointer"
                            >
                              Bersihkan
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              draftingStimulus ||
                              (!topic.trim() &&
                                !learningIndicator.trim() &&
                                !stimulus.trim() &&
                                !sourcePdfText.trim())
                            }
                            onClick={handleDraftStimulus}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#EDEDF9] text-[#0037B0] hover:bg-[#E8E7F3] disabled:opacity-40 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {draftingStimulus ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Menyusun...</span>
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Bantu Buat Stimulus</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <textarea
                        rows={3}
                        value={stimulus}
                        maxLength={4000}
                        onChange={(e) => setStimulus(e.target.value)}
                        placeholder="Ketik/tempel teks bacaan, kasus, atau data tabel bersama untuk beberapa soal — atau tulis ide singkat lalu klik Bantu Buat Stimulus..."
                        className={fieldClass}
                      />
                    </div>

                    {/* Bahasa, Kurikulum & Model AI */}
                    {generatorMode === 'server' && (
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-[#434655] mb-1">
                            Bahasa
                          </label>
                          <select
                            value={language}
                            onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'id')}
                            className={fieldClass}
                          >
                            <option value="id">Indonesia</option>
                            <option value="en">Inggris</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#434655] mb-1">
                            Kurikulum
                          </label>
                          <select
                            value={curriculum}
                            onChange={(e) => setCurriculum(e.target.value)}
                            className={fieldClass}
                          >
                            <option value="Kurikulum Merdeka">Kurikulum Merdeka</option>
                            <option value="Kurikulum 2013">Kurikulum 2013</option>
                            <option value="Standar AKM">Standar AKM</option>
                            <option value="Cambridge / Internasional">Cambridge</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-[#434655] mb-1">
                            Model AI
                          </label>
                          <select
                            value={selectedModel}
                            onChange={(e) => setSelectedModel(e.target.value as AiModelId)}
                            className={fieldClass}
                          >
                            {availableModels.map((m) => (
                              <option key={m.id} value={m.id}>
                                {getModelSelectOptionLabel(m)}
                              </option>
                            ))}
                          </select>
                          {availableModels.find((m) => m.id === selectedModel)?.available === false && (
                            <p className="mt-1 text-[11px] text-[#B45309]">
                              Butuh{' '}
                              <code>
                                {getProviderForModel(selectedModel) === 'openai'
                                  ? 'OPENAI_API_KEY'
                                  : 'GEMINI_API_KEY'}
                              </code>{' '}
                              di Settings &gt; Secrets.
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Pembahasan, Gambar Referensi & Upload PDF Materi */}
                    <div className="pt-3 border-t border-[#C4C5D7]/80 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        {generatorMode === 'server' ? (
                          <label className="flex items-center gap-2 text-xs text-[#1A1B23] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={includeExplanation}
                              onChange={(e) => setIncludeExplanation(e.target.checked)}
                              className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer"
                            />
                            <span>Sertakan pembahasan otomatis di setiap butir</span>
                          </label>
                        ) : (
                          <span className="text-xs text-[#434655]">
                            Lampirkan gambar atau file PDF jika ingin menyertakan materi ke prompt ChatGPT
                          </span>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-[#434655]">
                            Lampiran Materi:
                          </span>
                          <input
                            ref={imageInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleSelectSourceImage(f);
                              e.target.value = '';
                            }}
                          />
                          {sourceImageDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setSourceImageDataUrl(null);
                                setImageInstruction('');
                              }}
                              className="text-xs text-[#BA1A1A] hover:underline cursor-pointer"
                            >
                              Hapus Gambar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => imageInputRef.current?.click()}
                            className="px-3 py-1.5 text-xs font-medium text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            {sourceImageDataUrl ? 'Ganti Gambar' : 'Unggah Gambar'}
                          </button>

                          <input
                            ref={pdfInputRef}
                            type="file"
                            accept="application/pdf,.pdf"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleSelectSourcePdf(f);
                              e.target.value = '';
                            }}
                          />
                          {sourcePdfDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setSourcePdfDataUrl(null);
                                setSourcePdfName('');
                                setSourcePdfText('');
                                setSourcePdfPages(0);
                                setPdfInstruction('');
                              }}
                              className="text-xs text-[#BA1A1A] hover:underline cursor-pointer"
                            >
                              Hapus PDF
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={extractingPdf}
                            onClick={() => pdfInputRef.current?.click()}
                            className="px-3 py-1.5 text-xs font-medium text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] disabled:opacity-50 rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {extractingPdf ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Membaca PDF...</span>
                              </>
                            ) : (
                              <>
                                <Upload className="w-3.5 h-3.5" />
                                <span>{sourcePdfDataUrl ? 'Ganti PDF' : 'Unggah PDF'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {sourceImageDataUrl && (
                        <div className="flex items-center gap-2.5">
                          <img
                            src={sourceImageDataUrl}
                            alt="Referensi soal dari gambar"
                            referrerPolicy="no-referrer"
                            className="h-14 w-20 rounded-lg border border-[#C4C5D7] object-contain bg-[#F3F2FE] shrink-0"
                          />
                          <input
                            type="text"
                            value={imageInstruction}
                            onChange={(e) => setImageInstruction(e.target.value)}
                            placeholder="Fokus pertanyaan dari gambar..."
                            className={fieldClass}
                          />
                        </div>
                      )}

                      {sourcePdfDataUrl && (
                        <div className="rounded-xl border border-[#C4C5D7] bg-[#F3F2FE]/60 p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-white border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center shrink-0">
                                <FileText className="w-3.5 h-3.5" />
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1A1B23] truncate">
                                  {sourcePdfName || 'Dokumen Materi.pdf'}
                                </div>
                                <div className="text-[11px] text-[#434655] tabular-nums">
                                  {sourcePdfPages} halaman ·{' '}
                                  {sourcePdfText.length > 0
                                    ? `${sourcePdfText.length.toLocaleString('id-ID')} karakter teks terbaca`
                                    : 'PDF hasil scan / tanpa lapisan teks'}
                                </div>
                              </div>
                            </div>
                          </div>

                          {sourcePdfText.length === 0 && (
                            <p className="text-[11px] text-[#B45309]">
                              Teks tidak terdeteksi langsung (kemungkinan PDF hasil scan). Pilih
                              model <strong>Gemini</strong> agar isi halaman tetap terbaca otomatis.
                            </p>
                          )}

                          <input
                            type="text"
                            value={pdfInstruction}
                            onChange={(e) => setPdfInstruction(e.target.value)}
                            placeholder="Fokus materi atau halaman tertentu dari PDF (opsional)..."
                            className={`${fieldClass} bg-white`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Unified Via chatgpt.com Workspace tepat di bawah Stimulus Global */}
              {generatorMode === 'chatgpt_web' && (
                <div className="rounded-xl border border-[#C4C5D7] bg-[#F3F2FE]/70 p-4 sm:p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-[#434655] mb-1">
                        Bahasa
                      </label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'id')}
                        className={`${fieldClass} bg-white`}
                      >
                        <option value="id">Indonesia</option>
                        <option value="en">Inggris</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#434655] mb-1">
                        Kurikulum
                      </label>
                      <select
                        value={curriculum}
                        onChange={(e) => setCurriculum(e.target.value)}
                        className={`${fieldClass} bg-white`}
                      >
                        <option value="Kurikulum Merdeka">Kurikulum Merdeka</option>
                        <option value="Kurikulum 2013">Kurikulum 2013</option>
                        <option value="Standar AKM">Standar AKM</option>
                        <option value="Cambridge / Internasional">Cambridge</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                    <div className="flex flex-col space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
                        <span className="text-xs font-semibold text-[#1A1B23]">
                          1. Salin Prompt ke chatgpt.com
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyChatGptPrompt()}
                            className="px-3 py-1 text-xs font-medium text-[#1A1B23] bg-white border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <ClipboardCopy className="w-3 h-3" />
                            {copiedPrompt ? 'Tersalin!' : 'Salin Prompt'}
                          </button>
                          <a
                            href="https://chatgpt.com"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1 text-xs font-semibold text-[#0037B0] bg-[#EDEDF9] hover:bg-[#E8E7F3] rounded-full inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            Buka chatgpt.com
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      </div>
                      <textarea
                        readOnly
                        rows={6}
                        value={chatGptPrompt}
                        className={`${fieldClass} bg-white font-mono text-[11px] leading-relaxed text-[#434655] flex-1 min-h-[156px]`}
                      />
                    </div>

                    <div className="flex flex-col space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
                        <label
                          htmlFor="chatgpt-json-input"
                          className="block text-xs font-semibold text-[#1A1B23]"
                        >
                          2. Tempel Hasil JSON dari chatgpt.com
                        </label>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handlePasteChatGptJson()}
                            className="px-3 py-1 text-xs font-medium text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <ClipboardPaste className="w-3 h-3" />
                            {pastedJson ? 'Tertempel!' : 'Tempel JSON'}
                          </button>
                          {chatGptRawJson.trim() && (
                            <button
                              type="button"
                              onClick={() => setChatGptRawJson('')}
                              className="text-xs font-medium text-[#434655] hover:text-[#BA1A1A] cursor-pointer"
                            >
                              Bersihkan
                            </button>
                          )}
                        </div>
                      </div>
                      <textarea
                        id="chatgpt-json-input"
                        ref={chatGptJsonTextareaRef}
                        rows={6}
                        value={chatGptRawJson}
                        onChange={(e) => setChatGptRawJson(normalizePastedChatGptText(e.target.value))}
                        placeholder='Klik tombol "Tempel JSON" di atas atau tempel blok JSON balasan dari chatgpt.com di sini ({ "questions": [...] })'
                        className={`${fieldClass} bg-white font-mono text-[11px] leading-relaxed flex-1 min-h-[156px]`}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* 6. Komposisi & Kesulitan 6 Model Soal (Compact Unified Grid) */}
              <div className="flex flex-col gap-2.5 pt-2 border-t border-[#C4C5D7]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#434655]">
                    6. Komposisi &amp; Kesulitan (6 Model)
                  </span>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-semibold tabular-nums ${
                      totalQuestionsRequested > 0
                        ? 'bg-[#EDEDF9] text-[#0037B0]'
                        : 'bg-[#FFDAD6] text-[#93000A]'
                    }`}
                  >
                    Total: {totalQuestionsRequested} Soal
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {compositions.map((comp) => {
                    const isActive = comp.count > 0;
                    const normalizedDifficulty: QuestionDifficulty =
                      comp.difficulty === 'sulit' ? 'hots' : comp.difficulty;

                    return (
                      <div
                        key={comp.type}
                        title={TYPE_DESCRIPTIONS[comp.type]}
                        className={`p-3.5 rounded-xl border bg-white flex flex-col gap-2.5 transition-all ${
                          isActive
                            ? 'border-[#0037B0]/55 shadow-[0_6px_16px_-6px_rgba(0,55,176,0.16),0_2px_4px_-2px_rgba(26,27,35,0.06)]'
                            : 'border-[#C4C5D7] shadow-[0_3px_10px_-5px_rgba(26,27,35,0.09)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1A1B23]">
                            {COMPACT_TYPE_LABELS[comp.type]}
                          </span>

                          <div className="inline-flex items-center rounded-full border border-[#C4C5D7] bg-[#F3F2FE] p-0.5 shrink-0">
                            <button
                              type="button"
                              disabled={comp.count === 0}
                              onClick={() => updateCompositionCount(comp.type, -1)}
                              aria-label={`Kurangi ${TYPE_LABELS[comp.type]}`}
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#1A1B23] hover:bg-[#EDEDF9] disabled:opacity-35 cursor-pointer transition-colors"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={comp.count}
                              onChange={(e) =>
                                setCompositionCountExact(comp.type, e.target.value)
                              }
                              aria-label={`Jumlah ${TYPE_LABELS[comp.type]}`}
                              className="w-9 text-center bg-transparent border-0 p-0 font-mono text-xs font-medium text-[#1A1B23] tabular-nums focus:ring-0 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />
                            <button
                              type="button"
                              disabled={totalQuestionsRequested >= 20 || comp.count >= 10}
                              onClick={() => updateCompositionCount(comp.type, 1)}
                              aria-label={`Tambah ${TYPE_LABELS[comp.type]}`}
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#1A1B23] hover:bg-[#EDEDF9] disabled:opacity-35 cursor-pointer transition-colors"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded-full bg-[#EDEDF9] p-0.5 gap-0.5">
                            {DIFFICULTY_TIERS.map((tier) => {
                              const picked = normalizedDifficulty === tier.value;
                              return (
                                <button
                                  key={tier.value}
                                  type="button"
                                  onClick={() =>
                                    updateCompositionDifficulty(comp.type, tier.value)
                                  }
                                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                                    picked
                                      ? tier.activeClass
                                      : 'text-[#434655] hover:text-[#1A1B23]'
                                  }`}
                                >
                                  {tier.label}
                                </button>
                              );
                            })}
                          </div>

                          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#434655] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(comp.with_stimulus)}
                              onChange={() => toggleCompositionStimulus(comp.type)}
                              className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer"
                            />
                            <span>Stimulus</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Auto Image Toggle & Generate CTA (konsisten di bawah Komposisi & Kesulitan Soal) */}
              {generatorMode === 'server' ? (
                <>
                  <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeImages}
                      disabled={!canGenerateIllustration}
                      onChange={(e) => setIncludeImages(e.target.checked)}
                      className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer shrink-0"
                    />
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold text-[#1A1B23]">
                        Sertakan Ilustrasi Gambar Otomatis
                      </span>
                      <span className="text-xs text-[#434655]">
                        AI menyiapkan diagram bila soal membutuhkannya
                      </span>
                    </div>
                  </label>

                  <button
                    type="submit"
                    disabled={
                      generating || !aiConfig.enabled || totalQuestionsRequested === 0
                    }
                    style={{ backgroundColor: accentColor }}
                    className="btn-3d-primary w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-white text-sm font-semibold disabled:opacity-50 text-center cursor-pointer"
                  >
                    {generating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Menyusun Paket Soal... ({generatingSeconds} dtk)</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4" />
                        <span>
                          Buat Paket Soal &amp; Kisi-Kisi
                          {totalQuestionsRequested > 0 ? ` (${totalQuestionsRequested} Soal)` : ''}
                        </span>
                      </>
                    )}
                  </button>
                </>
              ) : (
                <>
                  <div className="p-3.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="flex items-start gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeExplanation}
                        onChange={(e) => setIncludeExplanation(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer shrink-0"
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-semibold text-[#1A1B23]">
                          Sertakan pembahasan otomatis
                        </span>
                        <span className="text-xs text-[#434655]">
                          Prompt meminta pembahasan akurat di setiap butir soal
                        </span>
                      </div>
                    </label>

                    <label className="flex items-start gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeImages}
                        disabled={!canGenerateIllustration}
                        onChange={(e) => setIncludeImages(e.target.checked)}
                        className="w-4 h-4 mt-0.5 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer shrink-0"
                      />
                      <div className="flex flex-col">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1A1B23]">
                          <ImageIcon className="w-4 h-4 text-[#0037B0] shrink-0" />
                          Sertakan ilustrasi diagram otomatis
                        </span>
                        <span className="text-xs text-[#434655]">
                          AI menggambar diagram pendukung bila soal membutuhkannya
                        </span>
                      </div>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={parsingChatGpt || !aiConfig.enabled || !chatGptRawJson.trim()}
                    style={{ backgroundColor: accentColor }}
                    className="btn-3d-primary w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full text-white text-sm font-semibold disabled:opacity-50 text-center cursor-pointer"
                  >
                    {parsingChatGpt ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Memvalidasi Hasil chatgpt.com...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Proses Hasil ke Panel Tinjauan</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </form>
          )}

          {/* BOTTOM PANEL: Panel Tinjauan & Persetujuan Guru */}
          <section
            aria-label="Panel Tinjauan dan Persetujuan Guru"
            className="w-full surface-card rounded-2xl flex flex-col"
          >
            {/* Top Review Header & Export Actions */}
            <div className="px-4 sm:px-6 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] rounded-t-2xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col min-w-0">
                <h2 className="text-lg font-semibold text-[#1A1B23]">
                  Panel Tinjauan &amp; Persetujuan Guru
                </h2>
                <span className="text-xs sm:text-sm text-[#434655] tabular-nums truncate">
                  {drafts.length > 0
                    ? `${drafts.length} draf siap diperiksa · ${selectedSubjectName} · ${fullLevelLabel}`
                    : 'Belum ada draf aktif pada sesi ini'}
                </span>
              </div>

              {drafts.length > 0 && (
                <div className="w-full sm:w-auto min-w-0 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPracticeSession({
                        title: topic.trim() || drafts[0]?.material_title || 'Review Soal',
                        subjectLabel: selectedSubjectName || drafts[0]?.subject_name || 'Evaluasi',
                        levelLabel: fullLevelLabel,
                        globalStimulus: stimulus,
                        drafts,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#EDEDF9] border border-[#0037B0]/30 text-[#0037B0] text-xs font-semibold hover:bg-[#0037B0] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Presentation className="w-3.5 h-3.5" />
                    <span>Latihan Kelas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowParams((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>{showParams ? 'Tutup Parameter' : 'Ubah Parameter'}</span>
                  </button>
                  {generatorMode === 'server' && (
                    <button
                      type="button"
                      disabled={generating}
                      onClick={() => void handleGenerate()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                      <span>Buat Ulang</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={exportingWord}
                    onClick={() => void handleExportWord()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#C4C5D7] text-[#1A1B23] text-xs font-medium hover:border-[#0037B0] whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    {exportingWord ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {exportingWord
                        ? 'Menyiapkan Word...'
                        : reviewTab === 'kisikisi'
                          ? 'Ekspor Kisi-Kisi'
                          : reviewTab === 'kartu'
                            ? 'Ekspor Kartu Soal'
                            : 'Ekspor Word (.docx)'}
                    </span>
                  </button>

                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setCbtMenuOpen((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-[#C4C5D7] text-[#0037B0] text-xs font-semibold hover:border-[#0037B0] whitespace-nowrap cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Ekspor CBT</span>
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>

                    {cbtMenuOpen && (
                      <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-[min(20rem,calc(100vw-3rem))] surface-card rounded-2xl p-2 z-40">
                        <div className="px-3 py-1.5 text-[11px] font-semibold text-[#434655] border-b border-[#C4C5D7]/60 mb-1">
                          Ekspor ke Aplikasi CBT / LMS
                        </div>
                        {CBT_EXPORT_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleExportCbt(opt.id)}
                            className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#F3F2FE] transition-colors flex flex-col gap-0.5 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#1A1B23]">
                                {opt.label}
                              </span>
                              <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-[#EDEDF9] text-[#0037B0]">
                                {opt.ext}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#434655] leading-snug">
                              {opt.description}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={savingBatch}
                    onClick={() => void handleSaveAllDrafts()}
                    style={{ backgroundColor: accentColor }}
                    className="btn-3d-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-white text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingBatch ? 'Menyimpan...' : `Simpan Semua (${drafts.length})`}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Sub-toolbar: Output Tabs + Include Keys + Status Filter */}
            {drafts.length > 0 && (
              <div className="px-4 sm:px-6 py-3.5 border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Tampilan Hasil"
                  className="w-full sm:w-auto flex flex-wrap sm:inline-flex p-1 rounded-2xl sm:rounded-full bg-[#EDEDF9] border border-[#C4C5D7] gap-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'drafts'}
                    onClick={() => setReviewTab('drafts')}
                    className={`flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      reviewTab === 'drafts'
                        ? 'bg-white text-[#0037B0]'
                        : 'text-[#434655] hover:text-[#1A1B23]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Draf &amp; Edit Soal</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'kisikisi'}
                    onClick={() => setReviewTab('kisikisi')}
                    className={`flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      reviewTab === 'kisikisi'
                        ? 'bg-white text-[#0037B0]'
                        : 'text-[#434655] hover:text-[#1A1B23]'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Kisi-Kisi Soal</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={reviewTab === 'kartu'}
                    onClick={() => setReviewTab('kartu')}
                    className={`flex-1 sm:flex-initial justify-center inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      reviewTab === 'kartu'
                        ? 'bg-white text-[#0037B0]'
                        : 'text-[#434655] hover:text-[#1A1B23]'
                    }`}
                  >
                    <IdCard className="w-3.5 h-3.5 shrink-0" />
                    <span>Kartu Soal</span>
                  </button>
                </div>

                {reviewTab === 'drafts' && (
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-[#1A1B23] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeKeysInWord}
                        onChange={(e) => setIncludeKeysInWord(e.target.checked)}
                        className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer"
                      />
                      <span>Sertakan Kunci di Word</span>
                    </label>

                    <select
                      aria-label="Filter status draf"
                      value={statusFilter}
                      onChange={(e) => {
                        setStatusFilter(e.target.value as 'all' | QuestionStatus);
                        setActiveDraftIndex(0);
                      }}
                      className="px-3 py-1.5 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] tabular-nums cursor-pointer"
                    >
                      <option value="all">Semua ({drafts.length})</option>
                      <option value="draft">
                        Draf ({drafts.filter((d) => d.status === 'draft').length})
                      </option>
                      <option value="approved">
                        Disetujui ({drafts.filter((d) => d.status === 'approved').length})
                      </option>
                      <option value="needs_revision">
                        Perlu Revisi ({drafts.filter((d) => d.status === 'needs_revision').length})
                      </option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* Body States */}
            {generating ? (
              <div className="p-8 space-y-4">
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="animate-pulse space-y-2.5 pb-4 border-b border-[#C4C5D7]/60 last:border-b-0"
                  >
                    <div className="h-3 bg-[#EDEDF9] rounded w-1/4" />
                    <div className="h-4 bg-[#EDEDF9] rounded w-4/5" />
                    <div className="h-3 bg-[#EDEDF9] rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : drafts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Cpu className="w-8 h-8 text-[#C4C5D7] mx-auto" />
                <p className="text-sm font-semibold text-[#1A1B23]">
                  Siap menghasilkan draf soal terstruktur
                </p>
                <p className="text-xs text-[#434655] max-w-lg mx-auto leading-relaxed">
                  Lengkapi parameter di atas lalu klik <strong>Buat Paket Soal &amp; Kisi-Kisi</strong>.
                  Panel tinjauan terfokus akan terbuka otomatis lengkap dengan editor stimulus,
                  ilustrasi diagram, kisi-kisi, kartu soal, dan ekspor Microsoft Word.
                </p>
              </div>
            ) : reviewTab === 'kisikisi' ? (
              <div className="p-4 sm:p-6">
                <div className="overflow-x-auto border border-[#C4C5D7] rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-[#F3F2FE] border-b border-[#C4C5D7] text-xs font-medium text-[#434655]">
                        <th className="px-4 py-3 text-center w-14">No</th>
                        <th className="px-4 py-3">Materi</th>
                        <th className="px-4 py-3">Indikator Soal</th>
                        <th className="px-4 py-3 text-center">Level</th>
                        <th className="px-4 py-3">Model</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C4C5D7]/70 text-sm">
                      {drafts.map((item, idx) => (
                        <tr key={item.temp_id || `kk_${idx}`} className="bg-white hover:bg-[#FAF8FF]">
                          <td className="px-4 py-3 text-center font-mono text-xs tabular-nums text-[#1A1B23]">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold text-[#1A1B23]">
                            {item.material_title || topic.trim() || item.subject_name}
                          </td>
                          <td className="px-4 py-3 text-xs sm:text-sm text-[#434655] leading-relaxed">
                            {item.specific_indicator ||
                              String(item.question_text ?? '').slice(0, 120)}
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs text-[#0037B0] whitespace-nowrap">
                            {item.bloom_level || defaultBloomLevel(item.difficulty)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#434655] whitespace-nowrap">
                            {TYPE_LABELS[item.type] || item.type}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : reviewTab === 'kartu' ? (
              <div className="p-4 sm:p-6 flex flex-col gap-4">
                {stimulus.trim() && (
                  <div className="rounded-xl border border-[#C4C5D7] bg-[#F3F2FE] p-4 space-y-1.5 text-xs">
                    <div className="font-semibold text-[#1A1B23]">
                      Stimulus Global / Wacana Acuan
                    </div>
                    <p className="text-[#434655] leading-relaxed whitespace-pre-line">
                      {stimulus.trim()}
                    </p>
                  </div>
                )}

                {drafts.map((item, idx) => {
                  const safeOpts = Array.isArray(item.options) ? item.options : [];
                  return (
                    <div
                      key={item.temp_id || `kartu_${idx}`}
                      className="border border-[#C4C5D7] rounded-xl overflow-hidden bg-white text-sm"
                    >
                      <div className="px-4 py-3 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1A1B23]">
                          Kartu Soal Nomor {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="font-mono text-xs text-[#0037B0] tabular-nums">
                          {TYPE_LABELS[item.type] || item.type} ·{' '}
                          {item.bloom_level || defaultBloomLevel(item.difficulty)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 border-b border-[#C4C5D7] text-xs sm:text-sm">
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium text-[#434655]">Mata Pelajaran</span>
                          <span className="font-medium text-[#1A1B23]">
                            {item.subject_name} — {fullLevelLabel}
                          </span>
                          <span className="text-xs text-[#434655]">
                            Materi: {item.material_title || topic.trim() || '-'}
                          </span>
                        </div>
                        <div className="flex flex-col gap-1">
                          <span className="text-xs font-medium text-[#434655]">
                            Kunci, Kesulitan &amp; Indikator
                          </span>
                          <span className="font-medium text-[#15803D]">
                            Kunci: {String(item.correct_answer ?? '-')} ({DIFFICULTY_LABELS[item.difficulty]})
                          </span>
                          <span className="text-xs text-[#434655]">
                            {item.specific_indicator || '-'}
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex flex-col gap-2.5 text-sm">
                        {item.stimulus_text?.trim() && (
                          <div className="rounded-xl border border-[#C4C5D7] bg-[#F3F2FE] p-3 text-xs sm:text-sm text-[#1A1B23] leading-relaxed whitespace-pre-line">
                            <span className="block text-xs font-semibold text-[#434655] mb-1">
                              Stimulus Butir:
                            </span>
                            {item.stimulus_text.trim()}
                          </div>
                        )}
                        {item.image_data_url && (
                          <img
                            src={item.image_data_url}
                            alt={`Gambar soal ${idx + 1}`}
                            className="max-h-44 rounded-xl border border-[#C4C5D7] object-contain bg-white"
                          />
                        )}
                        <p className="text-[#1A1B23] leading-relaxed whitespace-pre-line">
                          {String(item.question_text ?? '')}
                        </p>
                        {safeOpts.length > 0 && (
                          <div className="space-y-1 pl-2 text-xs sm:text-sm text-[#434655]">
                            {item.type === 'matching'
                              ? safeOpts.map((o, oIdx) => (
                                  <div key={oIdx}>
                                    {o.option_label} &rarr; {o.option_text}
                                  </div>
                                ))
                              : safeOpts.map((o, oIdx) => (
                                  <div key={oIdx}>
                                    {o.option_label}. {o.option_text}
                                  </div>
                                ))}
                          </div>
                        )}
                        {(item.explanation || item.scoring_guideline) && (
                          <div className="pt-2.5 mt-1 border-t border-[#C4C5D7]/80 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#434655]">
                            {item.explanation && (
                              <div>
                                <span className="font-semibold text-[#1A1B23]">Pembahasan: </span>
                                <span>{item.explanation}</span>
                              </div>
                            )}
                            <div>
                              <span className="font-semibold text-[#1A1B23]">Pedoman Skor: </span>
                              <span>
                                {item.scoring_guideline || 'Skor 1 jika benar, 0 jika salah.'}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* TAB 1: Draf & Edit Soal (Focused Single-Question Navigator) */
              <div className="p-4 sm:p-6 flex flex-col gap-5">
                {/* Global Stimulus Editor if present */}
                {stimulus.trim() && (
                  <div className="p-4 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#1A1B23]">
                        Stimulus Global / Wacana Acuan
                      </span>
                      <span className="text-xs text-[#434655]">
                        Otomatis tercetak di awal dokumen saat Ekspor Word
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={stimulus}
                      maxLength={4000}
                      onChange={(e) => setStimulus(e.target.value)}
                      className={`${fieldClass} bg-white`}
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-[#1A1B23] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={attachStimulusOnSave}
                        onChange={(e) => setAttachStimulusOnSave(e.target.checked)}
                        className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer"
                      />
                      <span>
                        Sertakan teks stimulus ke awal pertanyaan saat disimpan ke Bank Soal
                      </span>
                    </label>
                  </div>
                )}

                {filteredDraftEntries.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#434655] bg-[#F3F2FE] rounded-xl border border-[#C4C5D7]">
                    Tidak ada butir soal dengan status yang dipilih. Ubah filter status untuk melihat butir lainnya.
                  </div>
                ) : (
                  (() => {
                    const activeWarnings = Array.isArray(activeDraftEntry?.item.quality_warnings)
                      ? activeDraftEntry.item.quality_warnings
                      : [];
                    const warningItemCount = filteredDraftEntries.filter(
                      ({ item }) =>
                        Array.isArray(item.quality_warnings) && item.quality_warnings.length > 0
                    ).length;

                    return (
                      <>
                        {/* View Mode Switcher & Question Number Navigator */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C4C5D7]">
                          <div className="flex flex-wrap items-center gap-3">
                            <div
                              role="group"
                              aria-label="Mode tampilan butir soal"
                              className="max-w-full flex flex-wrap sm:inline-flex p-0.5 rounded-2xl sm:rounded-full bg-[#EDEDF9] border border-[#C4C5D7] gap-0.5"
                            >
                              <button
                                type="button"
                                onClick={() => setDraftDisplayMode('single')}
                                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                                  draftDisplayMode === 'single'
                                    ? 'bg-white text-[#0037B0] shadow-[0_1px_3px_rgba(26,27,35,0.12)]'
                                    : 'text-[#434655] hover:text-[#1A1B23]'
                                }`}
                              >
                                Per Butir
                              </button>
                              <button
                                type="button"
                                onClick={() => setDraftDisplayMode('all')}
                                className={`px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap tabular-nums cursor-pointer transition-colors ${
                                  draftDisplayMode === 'all'
                                    ? 'bg-white text-[#0037B0] shadow-[0_1px_3px_rgba(26,27,35,0.12)]'
                                    : 'text-[#434655] hover:text-[#1A1B23]'
                                }`}
                              >
                                Tampilkan Semua ({filteredDraftEntries.length})
                              </button>
                            </div>

                            {draftDisplayMode === 'single' && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-xs font-medium text-[#434655] mr-1">
                                  Pilih Butir:
                                </span>
                                {filteredDraftEntries.map((entry, pos) => {
                                  const isCurrent = pos === safeActiveDraftPos;
                                  const hasItemWarning =
                                    Array.isArray(entry.item.quality_warnings) &&
                                    entry.item.quality_warnings.length > 0;
                                  return (
                                    <button
                                      key={entry.item.temp_id || `nav_${entry.idx}`}
                                      type="button"
                                      onClick={() => setActiveDraftIndex(pos)}
                                      className={`px-3 py-1 rounded-full font-mono text-xs tabular-nums transition-colors cursor-pointer ${
                                        isCurrent
                                          ? 'bg-[#0037B0] text-white font-semibold'
                                          : hasItemWarning
                                            ? 'bg-[#FFDAD6]/50 border border-[#BA1A1A]/50 text-[#93000A] hover:border-[#0037B0]'
                                            : 'bg-[#F3F2FE] border border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]'
                                      }`}
                                    >
                                      #{entry.idx + 1}
                                    </button>
                                  );
                                })}
                                {filteredDraftEntries.length > 1 && (
                                  <div className="inline-flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      disabled={safeActiveDraftPos === 0}
                                      onClick={() =>
                                        setActiveDraftIndex((p) => Math.max(0, p - 1))
                                      }
                                      aria-label="Butir sebelumnya"
                                      className="p-1 rounded-full border border-[#C4C5D7] bg-[#F3F2FE] text-[#1A1B23] hover:border-[#0037B0] disabled:opacity-35 cursor-pointer"
                                    >
                                      <ChevronLeft className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={
                                        safeActiveDraftPos >= filteredDraftEntries.length - 1
                                      }
                                      onClick={() =>
                                        setActiveDraftIndex((p) =>
                                          Math.min(filteredDraftEntries.length - 1, p + 1)
                                        )
                                      }
                                      aria-label="Butir berikutnya"
                                      className="p-1 rounded-full border border-[#C4C5D7] bg-[#F3F2FE] text-[#1A1B23] hover:border-[#0037B0] disabled:opacity-35 cursor-pointer"
                                    >
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>

                          {draftDisplayMode === 'single' ? (
                            activeWarnings.length === 0 ? (
                              <span className="text-xs font-medium text-[#15803D] inline-flex items-center gap-1">
                                <CheckCircle2 className="w-4 h-4" />
                                Lolos validasi &amp; cek kemiripan
                              </span>
                            ) : (
                              <span className="text-xs font-medium text-[#B45309] inline-flex items-center gap-1">
                                <AlertTriangle className="w-4 h-4" />
                                Perlu pemeriksaan ({activeWarnings.length})
                              </span>
                            )
                          ) : warningItemCount === 0 ? (
                            <span className="text-xs font-medium text-[#15803D] inline-flex items-center gap-1 tabular-nums">
                              <CheckCircle2 className="w-4 h-4" />
                              Semua {filteredDraftEntries.length} butir lolos validasi
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-[#B45309] inline-flex items-center gap-1 tabular-nums">
                              <AlertTriangle className="w-4 h-4" />
                              {warningItemCount} butir perlu pemeriksaan
                            </span>
                          )}
                        </div>

                        {draftDisplayMode === 'single' && activeDraftEntry ? (
                          <div className="flex flex-col gap-4">
                            {renderDraftItemEditor(activeDraftEntry.item, activeDraftEntry.idx)}
                          </div>
                        ) : (
                          <div className="flex flex-col divide-y divide-[#C4C5D7]">
                            {filteredDraftEntries.map(({ item, idx }) => (
                              <div
                                key={item.temp_id || `draft_all_${idx}`}
                                className="py-6 first:pt-0 last:pb-0 flex flex-col gap-4"
                              >
                                {renderDraftItemEditor(item, idx)}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    );
                  })()
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {subView === 'usage' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#1A1B23]">
                Riwayat Pemakaian AI
              </h3>
              <p className="text-xs text-[#434655] mt-0.5 tabular-nums">
                Total {usageSummary.total_calls} permintaan · {usageSummary.success_calls} berhasil
              </p>
            </div>
          </div>
          {usageLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#434655]">
              Belum ada riwayat pemanggilan Generator AI.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#C4C5D7] bg-[#F3F2FE] text-xs font-medium text-[#434655]">
                    <th className="py-3 px-6">Pengguna</th>
                    <th className="py-3 px-4">Jenis</th>
                    <th className="py-3 px-4">Model</th>
                    <th className="py-3 px-4">Ringkasan</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C4C5D7]/70 text-xs">
                  {usageLogs.map((log) => (
                    <tr key={log.usage_id} className="hover:bg-[#FAF8FF]">
                      <td className="py-3 px-6 font-medium text-[#1A1B23] whitespace-nowrap">
                        {log.actor_name}
                      </td>
                      <td className="py-3 px-4 text-[#434655] whitespace-nowrap">
                        {log.request_type === 'image_to_question'
                          ? 'Soal dari Gambar'
                          : log.request_type === 'chatgpt_web_import'
                            ? 'chatgpt.com (Salin-Tempel)'
                            : 'Generator Soal Teks'}
                      </td>
                      <td className="py-3 px-4 font-mono text-[#434655] whitespace-nowrap">
                        {log.model}
                      </td>
                      <td className="py-3 px-4 text-[#1A1B23]">{log.usage_estimate}</td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <span
                          className={
                            log.status === 'success'
                              ? 'text-[#15803D] font-semibold'
                              : 'text-[#BA1A1A] font-semibold'
                          }
                        >
                          {log.status === 'success' ? 'Berhasil' : 'Gagal'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subView === 'config' && (
        <div className="space-y-6">
          <UserApiKeyPanel
            session={session}
            accentColor={accentColor}
            userAiKey={userAiKey}
            onSaved={(updatedKey) => {
              setUserAiKey(updatedKey);
              onUserAiKeyChangeRef.current?.(updatedKey);
              void syncModelsWithKeys(updatedKey, aiConfig.model || 'gemini-3.1-flash-lite');
            }}
          />

          <form
            onSubmit={handleSaveConfig}
            className="surface-card rounded-2xl p-6 max-w-2xl space-y-5"
          >
            <div className="border-b border-[#C4C5D7] pb-4">
              <h3 className="text-base font-semibold text-[#1A1B23]">
                Pengaturan Model &amp; Pedoman AI
              </h3>
              <p className="text-xs text-[#434655] mt-0.5">
                Atur model Gemini default dan instruksi standar penyusunan soal untuk seluruh pengguna
                aplikasi.
              </p>
            </div>

            <label className="flex items-center gap-3 text-sm text-[#1A1B23] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={configDraft.enabled}
                onChange={(e) => setConfigDraft({ ...configDraft, enabled: e.target.checked })}
                className="w-4 h-4 rounded border-[#C4C5D7] accent-[#0037B0] cursor-pointer"
              />
              <span className="font-medium">
                Aktifkan fitur Generator Soal AI untuk pengguna terdaftar
              </span>
            </label>

            <div>
              <label className="block text-xs font-medium text-[#434655] mb-1.5">
                Model AI Bawaan (Gemini)
              </label>
              <select
                disabled={!isAdmin}
                value={configDraft.model}
                onChange={(e) =>
                  setConfigDraft({ ...configDraft, model: e.target.value as GeminiModelId })
                }
                className={fieldClass}
              >
                {availableModels
                  .filter((m) => m.provider === 'gemini')
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} — {m.description}
                    </option>
                  ))}
              </select>
              <p className="mt-1.5 text-[11px] text-[#434655]">
                Model OpenAI (<strong>GPT-4o Mini</strong> &amp; <strong>GPT-4o</strong>) juga dapat
                dipilih langsung di panel <em>Opsi Tambahan → Model AI</em> pada tab{' '}
                <strong>Buat Soal AI</strong> apabila <code>OPENAI_API_KEY</code> telah diisi di
                Secrets atau di API Key Pribadi.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#434655] mb-1.5">
                Pedoman Penyusunan Standar (Opsional)
              </label>
              <textarea
                disabled={!isAdmin}
                rows={3}
                value={configDraft.system_instruction}
                onChange={(e) =>
                  setConfigDraft({ ...configDraft, system_instruction: e.target.value })
                }
                placeholder="Contoh: Gunakan konteks Kurikulum Merdeka, gunakan bahasa Indonesia baku PUEBI, dan sertakan stimulus singkat."
                className={fieldClass}
              />
            </div>

            {isAdmin ? (
              <button
                type="submit"
                disabled={savingConfig}
                style={{ backgroundColor: accentColor }}
                className="px-5 py-2.5 text-xs font-semibold text-white rounded-full hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan AI'}
              </button>
            ) : (
              <p className="text-xs text-[#434655]">
                Hanya Admin yang dapat mengubah pengaturan model AI.
              </p>
            )}
          </form>
        </div>
      )}

      {googleFormsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gform-modal-title"
          className="fixed inset-0 z-50 bg-[#1A1B23]/50 flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0037B0]">
                  <Code2 className="w-4 h-4" />
                  <span>Google Forms Apps Script</span>
                </div>
                <h3 id="gform-modal-title" className="text-base font-bold text-[#1A1B23]">
                  Buat Kuis Google Form Otomatis
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGoogleFormsModal(null)}
                className="p-1.5 rounded-full hover:bg-[#F3F2FE] text-[#434655] cursor-pointer"
                aria-label="Tutup panduan Google Forms"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleSwitchGoogleFormVariant('standard')}
                className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  googleFormsModal.variant === 'standard'
                    ? 'bg-[#F3F2FE] border-[#0037B0] text-[#0037B0]'
                    : 'bg-white border-[#C4C5D7] text-[#434655] hover:border-[#0037B0]'
                }`}
              >
                <div className="text-xs font-bold">Form Standar (Asli)</div>
                <div className="text-[11px] opacity-85">Langsung soal &amp; kumpulkan email</div>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchGoogleFormVariant('school')}
                className={`px-3 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  googleFormsModal.variant === 'school'
                    ? 'bg-[#F3F2FE] border-[#0037B0] text-[#0037B0]'
                    : 'bg-white border-[#C4C5D7] text-[#434655] hover:border-[#0037B0]'
                }`}
              >
                <div className="text-xs font-bold">Sesuai Contoh Sekolah</div>
                <div className="text-[11px] opacity-85">ASAS, Petunjuk, Nama Kapital, Kelas, Selesai</div>
              </button>
            </div>

            {googleFormsModal.variant === 'school' && (
              <div className="p-3.5 rounded-xl bg-white border border-[#C4C5D7] space-y-2.5">
                <div className="text-xs font-bold text-[#1A1B23]">
                  Isian Header &amp; Identitas Form Sekolah
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Mata Pelajaran (Header Panjang)
                    </label>
                    <input
                      type="text"
                      value={
                        googleFormsModal.params.schoolSubject ??
                        deriveSchoolSubjectNames(googleFormsModal.params.subjectLabel).headerSubject
                      }
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ schoolSubject: e.target.value })
                      }
                      placeholder="Contoh: ILMU PENGETAHUAN ALAM"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Field MAPEL (Singkat)
                    </label>
                    <input
                      type="text"
                      value={
                        googleFormsModal.params.schoolSubjectShort ??
                        deriveSchoolSubjectNames(googleFormsModal.params.subjectLabel).shortSubject
                      }
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ schoolSubjectShort: e.target.value })
                      }
                      placeholder="Contoh: IPA"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-semibold text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Jenjang
                    </label>
                    <select
                      value={googleFormsModal.params.schoolLevel || 'SMP / MTs'}
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ schoolLevel: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    >
                      {SCHOOL_LEVEL_CHOICES.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Kelas
                    </label>
                    <select
                      value={googleFormsModal.params.schoolClassGrade || '9'}
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ schoolClassGrade: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    >
                      {(
                        GRADES_BY_SCHOOL_LEVEL[
                          googleFormsModal.params.schoolLevel || 'SMP / MTs'
                        ] || ['7', '8', '9']
                      ).map((g) => (
                        <option key={g} value={g}>
                          Kelas {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Rombel (mis. A-G)
                    </label>
                    <input
                      type="text"
                      value={googleFormsModal.params.rombelRange ?? 'A-G'}
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ rombelRange: e.target.value })
                      }
                      placeholder="A-G atau A,B,C"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-mono text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Hari, Tanggal
                    </label>
                    <input
                      type="text"
                      value={googleFormsModal.params.examDate ?? ''}
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ examDate: e.target.value })
                      }
                      placeholder="Contoh: Senin, 8 Desember 2026"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-medium text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#434655] mb-1">
                      Waktu Pengerjaan (menit)
                    </label>
                    <input
                      type="text"
                      value={googleFormsModal.params.examDuration ?? '90'}
                      onChange={(e) =>
                        handleUpdateGoogleSchoolMeta({ examDuration: e.target.value })
                      }
                      placeholder="Contoh: 90"
                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-mono text-[#1A1B23] focus:bg-white focus:border-[#0037B0] focus:outline-none"
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#434655]">
                  Pilihan dropdown KELAS:{' '}
                  <span className="font-mono font-semibold text-[#0037B0]">
                    {buildSchoolClassChoices(
                      googleFormsModal.params.schoolClassGrade || '9',
                      googleFormsModal.params.rombelRange
                    ).join(', ')}
                  </span>
                </p>
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-white border border-[#C4C5D7] space-y-2">
              <div className="text-xs font-bold text-[#1A1B23]">
                Pengaturan Stimulus &amp; Acak Soal
              </div>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={googleFormsModal.params.mergeStimulusIntoQuestion !== false}
                  onChange={(e) =>
                    handleUpdateGoogleSchoolMeta({
                      mergeStimulusIntoQuestion: e.target.checked,
                    })
                  }
                  className="mt-0.5 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0]"
                />
                <span className="text-xs text-[#1A1B23] leading-snug">
                  <span className="font-semibold">
                    Gabungkan stimulus ke dalam kartu pertanyaan
                  </span>{' '}
                  <span className="text-[#434655] block text-[11px]">
                    Teks bacaan diletakkan tepat di atas pertanyaan dalam 1 kartu yang sama,
                    sehingga tidak terpisah saat urutan soal diacak di Google Forms.
                  </span>
                </span>
              </label>
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(googleFormsModal.params.shuffleSafeLayout)}
                  onChange={(e) =>
                    handleUpdateGoogleSchoolMeta({
                      shuffleSafeLayout: e.target.checked,
                    })
                  }
                  className="mt-0.5 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0]"
                />
                <span className="text-xs text-[#1A1B23] leading-snug">
                  <span className="font-semibold">
                    Mode siap acak soal (tanpa nomor urut)
                  </span>{' '}
                  <span className="text-[#434655] block text-[11px]">
                    Hilangkan nomor soal (1, 2, 3...) agar urutan pertanyaan tetap rapi saat
                    fitur acak urutan soal di Google Forms diaktifkan.
                  </span>
                </span>
              </label>
              {googleFormsModal.params.drafts.some((d) => Boolean(d.image_data_url)) && (
                <p className="text-[11px] text-[#434655] bg-[#F3F2FE] border border-[#C4C5D7] rounded-lg px-2.5 py-1.5 leading-snug">
                  Gambar pada soal ikut diekspor otomatis tepat di atas pertanyaannya. Catatan:
                  di Google Apps Script gambar dibuat sebagai item gambar terpisah, sehingga jika
                  urutan pertanyaan diacak, posisinya bisa terpisah dari soalnya (acak opsi jawaban
                  tetap aman).
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-xs text-[#1A1B23] space-y-1.5 leading-relaxed">
              <p className="font-semibold">
                Skrip aktif: <span className="font-mono">{googleFormsModal.filename}</span> (
                {googleFormsModal.params.drafts.length} soal). Cara pakai:
              </p>
              <ol className="list-decimal pl-4 space-y-1 text-[#434655]">
                <li>
                  Buka <strong>script.google.com</strong> lalu klik <strong>Proyek Baru (New project)</strong>.
                </li>
                <li>
                  Klik <strong>Salin Kode Skrip</strong> di bawah dan tempel menggantikan kode bawaan.
                </li>
                <li>
                  Klik <strong>Simpan</strong> lalu klik <strong>Run (Jalankan)</strong> — tautan Kuis Google Form akan muncul di log.
                </li>
              </ol>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleDownloadGoogleScript}
                className="px-4 py-2 text-xs font-semibold text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh .gs</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyGoogleScript()}
                style={{ backgroundColor: accentColor }}
                className="px-4 py-2 text-xs font-semibold text-white rounded-full inline-flex items-center gap-1.5 cursor-pointer"
              >
                {googleFormsModal.copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Kode Tersalin</span>
                  </>
                ) : (
                  <>
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    <span>Salin Kode Skrip</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setGoogleFormsModal(null)}
                className="px-4 py-2 text-xs font-semibold text-[#1A1B23] bg-[#EDEDF9] rounded-full cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {practiceSession && (
        <ClassroomPracticeModal
          title={practiceSession.title}
          subjectLabel={practiceSession.subjectLabel}
          levelLabel={practiceSession.levelLabel}
          globalStimulus={practiceSession.globalStimulus}
          drafts={practiceSession.drafts}
          accentColor={accentColor}
          onClose={() => setPracticeSession(null)}
        />
      )}
    </div>
  );
}