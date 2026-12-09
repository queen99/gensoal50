import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  History,
  IdCard,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  Save,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatReadableError } from '../lib/firebase';
import {
  buildDraftsFromExternalJson,
  createQuestion,
  getOrCreateTenantAiConfig,
  getTenantMediaDataUrl,
  importQuestionsBatch,
  listQuestions,
  listTenantAiUsage,
  recordTenantAiUsage,
  saveTenantAiConfig,
  uploadTenantMedia,
} from '../lib/firestoreService';
import { exportDraftsToDocx } from '../lib/wordExport';
import type {
  AiModelOption,
  AiUsageLog,
  BrandingConfig,
  ClassRoom,
  GeneratedQuestionDraft,
  MaterialItem,
  QuestionCompositionItem,
  QuestionDifficulty,
  QuestionStatus,
  QuestionType,
  SubjectItem,
  TenantAiConfig,
} from '../types';
import { TenantMediaImage } from './TenantMediaImage';

interface AiQuestionGeneratorProps {
  tenantId: string;
  ownerUid: string;
  actorId: string;
  branding: BrandingConfig;
  isAdmin: boolean;
  subjects: SubjectItem[];
  materials: MaterialItem[];
  classes: ClassRoom[];
  onSavedToBank: () => Promise<void> | void;
}

type SubView = 'generator' | 'usage' | 'config';

const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'Pilihan Ganda Kompleks',
  true_false: 'Benar-Salah',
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

const STATUS_LABELS: Record<QuestionStatus, string> = {
  approved: 'Disetujui',
  draft: 'Draf',
  needs_revision: 'Perlu Revisi',
  archived: 'Diarsipkan',
};

const TYPE_DESCRIPTIONS: Record<QuestionType, string> = {
  multiple_choice: '1 jawaban benar (A–D/E)',
  complex_multiple_choice: 'Lebih dari 1 jawaban benar',
  true_false: 'Pernyataan Benar / Salah',
  matching: 'Pasangan kiri & kanan',
  short_answer: 'Jawaban singkat pasti',
  essay: 'Uraian & rubrik penilaian',
};

const DEFAULT_COMPOSITIONS: QuestionCompositionItem[] = [
  { type: 'multiple_choice', count: 3, difficulty: 'sedang' },
  { type: 'complex_multiple_choice', count: 0, difficulty: 'sedang' },
  { type: 'true_false', count: 0, difficulty: 'sedang' },
  { type: 'matching', count: 0, difficulty: 'sedang' },
  { type: 'short_answer', count: 0, difficulty: 'mudah' },
  { type: 'essay', count: 0, difficulty: 'sulit' },
];

type ReviewTab = 'drafts' | 'kisikisi' | 'kartu';

function defaultBloomLevel(diff: QuestionDifficulty): string {
  if (diff === 'mudah') return 'C1–C2';
  if (diff === 'sedang') return 'C3';
  if (diff === 'sulit') return 'C4';
  return 'C4–C6';
}

async function rasterizeImageToPng(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/svg+xml')) {
    return dataUrl;
  }
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Gagal merender diagram SVG menjadi gambar.'));
    el.src = dataUrl;
  });

  const width = Math.max(800, img.naturalWidth || img.width || 800);
  const height = Math.max(480, img.naturalHeight || img.height || 480);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung konversi gambar canvas.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/png');
}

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
];

const inputClass =
  'w-full px-3.5 py-2.5 text-sm bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl focus:border-blue-600 focus:ring-4 focus:ring-blue-600/10 transition-all';

export function AiQuestionGenerator({
  tenantId,
  ownerUid,
  actorId,
  branding,
  isAdmin,
  subjects,
  materials,
  classes,
  onSavedToBank,
}: AiQuestionGeneratorProps) {
  const [subView, setSubView] = useState<SubView>('generator');
  const [loadingInit, setLoadingInit] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [aiConfig, setAiConfig] = useState<TenantAiConfig>({
    provider: 'gemini',
    model: 'gemini-3.1-flash-lite',
    enabled: true,
    system_instruction: '',
    updated_at: null,
  });
  const [availableModels, setAvailableModels] = useState<AiModelOption[]>([]);
  const [serverReady, setServerReady] = useState(true);
  const [illustrationAvailable, setIllustrationAvailable] = useState(false);

  const [usageLogs, setUsageLogs] = useState<AiUsageLog[]>([]);
  const [usageSummary, setUsageSummary] = useState({ total_calls: 0, success_calls: 0 });

  // Generator form state
  const [generatorMode, setGeneratorMode] = useState<'server' | 'chatgpt_web'>('server');
  const [subjectId, setSubjectId] = useState(subjects[0]?.subject_id || '');
  const [materialId, setMaterialId] = useState('');
  const [classId, setClassId] = useState('');
  const [topic, setTopic] = useState('');
  const [stimulus, setStimulus] = useState('');
  const [attachStimulusOnSave, setAttachStimulusOnSave] = useState(false);
  const [draftingIndicator, setDraftingIndicator] = useState(false);
  const [draftingStimulus, setDraftingStimulus] = useState(false);
  const [compositions, setCompositions] = useState<QuestionCompositionItem[]>(DEFAULT_COMPOSITIONS);
  const [language, setLanguage] = useState<'id' | 'en'>('id');
  const [includeExplanation, setIncludeExplanation] = useState(true);
  const [includeImages, setIncludeImages] = useState(true);
  const [selectedModel, setSelectedModel] = useState('gemini-3.1-flash-lite');

  // Via chatgpt.com state
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [chatGptRawJson, setChatGptRawJson] = useState('');
  const [parsingChatGpt, setParsingChatGpt] = useState(false);

  // Vision / Soal dari Gambar
  const [sourceImageDataUrl, setSourceImageDataUrl] = useState<string | null>(null);
  const [sourceImageName, setSourceImageName] = useState('');
  const [imageInstruction, setImageInstruction] = useState('');
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Generation & Review state
  const [showParams, setShowParams] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'all' | QuestionStatus>('all');
  const [generating, setGenerating] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);
  const [generatingSeconds, setGeneratingSeconds] = useState(0);
  const [drafts, setDrafts] = useState<GeneratedQuestionDraft[]>([]);
  const [reviewTab, setReviewTab] = useState<ReviewTab>('drafts');
  const [savingDraftId, setSavingDraftId] = useState<string | null>(null);
  const [uploadingDraftId, setUploadingDraftId] = useState<string | null>(null);
  const [generatingImageMap, setGeneratingImageMap] = useState<Record<string, boolean>>({});
  const [imageErrorMap, setImageErrorMap] = useState<Record<string, string>>({});
  const [editingImagePromptId, setEditingImagePromptId] = useState<string | null>(null);
  const [savingBatch, setSavingBatch] = useState(false);

  // Config draft for admin
  const [configDraft, setConfigDraft] = useState<TenantAiConfig>(aiConfig);
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    if (subjects.length === 0) {
      if (subjectId) setSubjectId('');
      return;
    }
    if (!subjects.some((s) => s.subject_id === subjectId)) {
      setSubjectId(subjects[0].subject_id);
      setMaterialId('');
    }
  }, [subjects, subjectId]);

  async function loadAiWorkspace() {
    if (!tenantId) return;
    setLoadingInit(true);
    try {
      const [cfg, usageRes, modelRes] = await Promise.all([
        getOrCreateTenantAiConfig(tenantId, ownerUid),
        listTenantAiUsage(tenantId),
        apiRequest<{
          server_ready: boolean;
          available_models: AiModelOption[];
          illustration_available: boolean;
        }>('/api/tenant/ai/models').catch(() => null),
      ]);

      setAiConfig(cfg);
      setConfigDraft(cfg);
      setSelectedModel(cfg.model || 'gemini-3.1-flash-lite');

      setServerReady(modelRes ? Boolean(modelRes.server_ready) : true);
      setAvailableModels(
        modelRes && Array.isArray(modelRes.available_models) && modelRes.available_models.length > 0
          ? modelRes.available_models
          : FALLBACK_MODELS
      );
      setIllustrationAvailable(Boolean(modelRes?.illustration_available));
      setUsageLogs(usageRes.logs);
      setUsageSummary(usageRes.summary);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal memuat pengaturan AI.'));
    } finally {
      setLoadingInit(false);
    }
  }

  useEffect(() => {
    loadAiWorkspace();
  }, [tenantId]);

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
    if (!tenantId) return;
    try {
      const usageRes = await listTenantAiUsage(tenantId);
      setUsageLogs(usageRes.logs);
      setUsageSummary(usageRes.summary);
    } catch {
      // Non-blocking refresh
    }
  }

  const materialsForSubject = useMemo(() => {
    if (!subjectId) return [];
    return materials.filter((m) => m.subject_id === subjectId);
  }, [materials, subjectId]);

  const selectedSubject = useMemo(
    () => subjects.find((s) => s.subject_id === subjectId) ?? null,
    [subjects, subjectId]
  );

  const selectedMaterial = useMemo(
    () => materialsForSubject.find((m) => m.material_id === materialId) ?? null,
    [materialsForSubject, materialId]
  );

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

  function updateCompositionDifficulty(type: QuestionType, diff: QuestionDifficulty) {
    setCompositions((prev) =>
      prev.map((item) => (item.type === type ? { ...item, difficulty: diff } : item))
    );
  }

  async function handleDraftIndicator() {
    const baseTopic = topic.trim() || selectedMaterial?.title || '';
    if (!selectedSubject || !baseTopic) {
      setErrorMsg('Pilih mata pelajaran dan tulis singkat materi/topik terlebih dahulu untuk dibantu membuat indikator.');
      return;
    }
    setDraftingIndicator(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ indicator: string }>('/api/tenant/ai/draft-indicator', {
        method: 'POST',
        body: {
          subject_name: selectedSubject.subject_name,
          subject_level: selectedSubject.level,
          topic: baseTopic,
        },
      });
      if (res?.indicator) {
        setTopic(res.indicator);
        setSuccessMsg('Rumusan indikator tujuan pembelajaran berhasil disusun.');
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyusun indikator otomatis.'));
    } finally {
      setDraftingIndicator(false);
    }
  }

  async function handleDraftStimulus() {
    const baseTopic = topic.trim() || selectedMaterial?.title || '';
    const hint = stimulus.trim();
    if (!selectedSubject || (!baseTopic && !hint)) {
      setErrorMsg(
        'Pilih mata pelajaran dan isi materi/topik atau ide singkat stimulus terlebih dahulu.'
      );
      return;
    }
    setDraftingStimulus(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ stimulus: string }>('/api/tenant/ai/draft-stimulus', {
        method: 'POST',
        body: {
          subject_name: selectedSubject.subject_name,
          subject_level: selectedSubject.level,
          topic: baseTopic,
          stimulus_hint: hint,
          language,
        },
      });
      if (res?.stimulus) {
        setStimulus(res.stimulus);
        setSuccessMsg('Stimulus wacana berhasil disusun otomatis. Anda dapat mengeditnya kembali.');
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyusun stimulus otomatis.'));
    } finally {
      setDraftingStimulus(false);
    }
  }

  const chatGptPrompt = useMemo(() => {
    const typeGuides: Record<QuestionType, string> = {
      multiple_choice:
        'question_type="multiple_choice" (Pilihan Ganda): tepat 4 opsi ("A","B","C","D"). correct_answer HANYA 1 huruf ("A"-"D").',
      complex_multiple_choice:
        'question_type="complex_multiple_choice" (Pilihan Ganda Kompleks): 4-5 opsi ("A"-"E") dengan 2-3 opsi benar. correct_answer dipisah koma tanpa spasi, contoh: "A,C".',
      true_false:
        'question_type="true_false" (Benar-Salah): options=[{"option_label":"Benar","option_text":"Benar"},{"option_label":"Salah","option_text":"Salah"}], correct_answer="Benar" atau "Salah".',
      matching:
        'question_type="matching" (Menjodohkan): 3-4 pasangan. options[].option_label = premis kiri, options[].option_text = padanan kanan benar. correct_answer = JSON string [{"left":"...","right":"..."}].',
      short_answer:
        'question_type="short_answer" (Isian Singkat): options=[], correct_answer=jawaban ringkas pasti.',
      essay:
        'question_type="essay" (Esai/Uraian): options=[], correct_answer=poin rubrik penilaian.',
    };

    const compLines = activeCompositions.map(
      (c, idx) =>
        `${idx + 1}. question_type="${c.type}" (${TYPE_LABELS[c.type]}): ${c.count} soal, kesulitan ${
          c.difficulty === 'hots' ? 'HOTS (C4-C6)' : DIFFICULTY_LABELS[c.difficulty]
        }`
    );

    const activeRules = activeCompositions.map((c) => `- ${typeGuides[c.type]}`);

    const lines = [
      `Susun tepat ${totalQuestionsRequested} butir soal ${language === 'en' ? 'berbahasa Inggris' : 'berbahasa Indonesia baku'} untuk CBT.`,
      selectedSubject
        ? `Mata pelajaran: ${selectedSubject.subject_name} (${selectedSubject.level})`
        : '',
      selectedMaterial ? `Materi kurikulum: ${selectedMaterial.title}` : '',
      selectedMaterial?.learning_objective
        ? `Indikator tujuan pembelajaran: ${selectedMaterial.learning_objective}`
        : '',
      topic.trim() ? `Topik / fokus tambahan guru: ${topic.trim()}` : '',
      stimulus.trim()
        ? `Stimulus soal (WAJIB dijadikan acuan pertanyaan):\n"""\n${stimulus.trim()}\n"""`
        : '',
      sourceImageDataUrl
        ? `Catatan gambar: Saya juga melampirkan gambar/diagram pada chat ini. ${
            imageInstruction.trim()
              ? `Fokus analisis gambar: ${imageInstruction.trim()}.`
              : 'Buat soal berdasarkan gambar yang saya unggah.'
          }`
        : '',
      compLines.length > 0
        ? `Komposisi jumlah & tipe soal (WAJIB TEPAT):\n${compLines.join('\n')}`
        : '',
      activeRules.length > 0 ? `Aturan tiap tipe:\n${activeRules.join('\n')}` : '',
      includeExplanation
        ? 'Sertakan pembahasan singkat yang akurat pada field "explanation", "bloom_level" (misal C3), "specific_indicator", dan "scoring_guideline".'
        : 'Isi field "explanation" dengan "" dan sertakan "bloom_level", "specific_indicator", serta "scoring_guideline".',
      includeImages && !sourceImageDataUrl
        ? 'Evaluasi tiap soal: jika membutuhkan diagram, bangun geometri, grafik, rangkaian, siklus, atau ilustrasi visual, isi "needs_image": true dan "image_prompt" berisi deskripsi diagram yang detail.'
        : 'Isi "needs_image": false dan "image_prompt": "".',
      aiConfig.system_instruction
        ? `Pedoman lembaga: ${aiConfig.system_instruction}`
        : '',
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
      '        { "option_label": "A", "option_text": "..." },',
      '        { "option_label": "B", "option_text": "..." }',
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
    language,
    selectedSubject,
    selectedMaterial,
    topic,
    stimulus,
    sourceImageDataUrl,
    imageInstruction,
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

  async function handleParseChatGptResponse() {
    setParsingChatGpt(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (!selectedSubject) {
        throw new Error('Mata pelajaran wajib dipilih terlebih dahulu.');
      }
      if (totalQuestionsRequested === 0) {
        throw new Error('Tentukan minimal 1 soal pada salah satu tipe soal terlebih dahulu.');
      }

      let mediaId: string | null = null;
      if (sourceImageDataUrl) {
        const uploaded = await uploadTenantMedia({
          tenantId,
          ownerUid,
          actorId,
          dataUrl: sourceImageDataUrl,
          fileName: sourceImageName || 'referensi.png',
        });
        mediaId = uploaded.media_id;
      }

      const existing = await listQuestions(tenantId).catch(() => []);
      const existingTexts = existing
        .filter((q) => q.subject_id === selectedSubject.subject_id)
        .map((q) => q.question_text);

      const normalizedDrafts = buildDraftsFromExternalJson({
        rawJsonText: chatGptRawJson,
        subject: selectedSubject,
        material: selectedMaterial,
        classId: classId || null,
        mediaId,
        compositions: activeCompositions,
        includeExplanation,
        existingQuestionTexts: existingTexts,
      });

      await recordTenantAiUsage({
        tenantId,
        ownerUid,
        actorId,
        request_type: 'chatgpt_web_import',
        provider: 'openai',
        model: 'chatgpt-web',
        usage_estimate: `${normalizedDrafts.length} soal (chatgpt.com)`,
        status: 'success',
        auditDetails: `${normalizedDrafts.length} draf soal dari chatgpt.com dimuat (${selectedSubject.subject_name}).`,
      });

      setDrafts(normalizedDrafts);
      setGeneratingImageMap({});
      setImageErrorMap({});
      setReviewTab('drafts');
      setStatusFilter('all');
      setShowParams(false);
      setSuccessMsg(
        `${normalizedDrafts.length} draf soal dari chatgpt.com berhasil dimuat dan divalidasi. Periksa lalu simpan ke Bank Soal.`
      );
      await refreshUsageLogs();
      if (includeImages && !sourceImageDataUrl && illustrationAvailable) {
        triggerBatchIllustrations(normalizedDrafts);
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
      setSourceImageName(file.name);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Berkas gambar tidak dapat dibaca.');
    }
  }

  async function handleGenerate(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (generatorMode === 'chatgpt_web') {
      await handleParseChatGptResponse();
      return;
    }
    if (!aiConfig.enabled) {
      setErrorMsg('Fitur Generator AI sedang dinonaktifkan oleh Admin lembaga.');
      return;
    }
    if (!selectedSubject) {
      setErrorMsg('Mata pelajaran wajib dipilih terlebih dahulu.');
      return;
    }
    if (totalQuestionsRequested < 1) {
      setErrorMsg('Tentukan minimal 1 butir soal pada komposisi tipe soal.');
      return;
    }

    setGenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const startedAt = Date.now();
    const activeProvider: 'gemini' | 'openai' = selectedModel.startsWith('gpt-')
      ? 'openai'
      : 'gemini';
    const reqType = sourceImageDataUrl ? 'image_to_question' : 'generate_questions';

    try {
      let mediaId: string | null = null;
      let imageForServer: string | undefined;

      if (sourceImageDataUrl) {
        const uploaded = await uploadTenantMedia({
          tenantId,
          ownerUid,
          actorId,
          dataUrl: sourceImageDataUrl,
          fileName: sourceImageName || 'referensi.png',
        });
        mediaId = uploaded.media_id;
        imageForServer = uploaded.compressed_data_url;
      }

      const existing = await listQuestions(tenantId).catch(() => []);
      const existingStems = existing
        .filter((q) => q.subject_id === selectedSubject.subject_id)
        .map((q) => q.question_text);

      const res = await apiRequest<{
        generated: GeneratedQuestionDraft[];
        model_used: string;
        provider?: 'gemini' | 'openai';
        usage_estimate?: string;
        usage_id: string;
      }>('/api/tenant/ai/generate-questions', {
        method: 'POST',
        body: {
          subject_id: selectedSubject.subject_id,
          subject_name: selectedSubject.subject_name,
          subject_level: selectedSubject.level,
          material_id: materialId || null,
          material_title: selectedMaterial?.title || null,
          learning_objective: selectedMaterial?.learning_objective || '',
          class_id: classId || null,
          media_id: mediaId,
          topic,
          stimulus: stimulus.trim() || undefined,
          compositions: activeCompositions,
          include_explanation: includeExplanation,
          include_images: includeImages && !imageForServer && illustrationAvailable,
          language,
          model: selectedModel,
          system_instruction: aiConfig.system_instruction,
          existing_questions: existingStems,
          source_image_data_url: imageForServer,
          image_instruction: imageInstruction || undefined,
        },
      });

      if (!Array.isArray(res?.generated)) {
        throw new Error('Respons server AI tidak berisi daftar soal yang valid.');
      }

      await recordTenantAiUsage({
        tenantId,
        ownerUid,
        actorId,
        request_type: reqType,
        provider: res.provider || activeProvider,
        model: res.model_used || selectedModel,
        usage_estimate: res.usage_estimate || `${res.generated.length} soal`,
        status: 'success',
        auditDetails: `${res.generated.length} draf soal dihasilkan via ${res.model_used || selectedModel} (${selectedSubject.subject_name}).`,
      });

      const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
      setDrafts(res.generated);
      setGeneratingImageMap({});
      setImageErrorMap({});
      setReviewTab('drafts');
      setStatusFilter('all');
      setShowParams(false);
      setSuccessMsg(
        `${res.generated.length} draf soal selesai disusun dalam ${elapsedSec} dtk (${res.model_used || selectedModel}). Periksa lalu simpan ke Bank Soal.`
      );
      await refreshUsageLogs();
      if (includeImages && !imageForServer && illustrationAvailable) {
        triggerBatchIllustrations(res.generated);
      }
    } catch (err) {
      const msg = formatReadableError(err, 'Gagal membuat soal dengan AI.');
      await recordTenantAiUsage({
        tenantId,
        ownerUid,
        actorId,
        request_type: reqType,
        provider: activeProvider,
        model: selectedModel,
        usage_estimate: msg.slice(0, 110),
        status: 'error',
      }).catch(() => {});
      await refreshUsageLogs();
      setErrorMsg(msg);
    } finally {
      setGenerating(false);
    }
  }

  async function handleExportWord() {
    if (drafts.length === 0 || exportingWord) return;
    setExportingWord(true);
    setErrorMsg(null);
    try {
      const subjectLabel = selectedSubject?.subject_name || drafts[0]?.subject_name || 'Evaluasi';
      const levelLabel = selectedSubject?.level || 'CBT';
      const topicLabel = selectedMaterial?.title || topic.trim() || '-';

      const filename = await exportDraftsToDocx({
        drafts,
        mode: reviewTab,
        subjectLabel,
        levelLabel,
        topicLabel,
        stimulusText: stimulus,
        getMediaDataUrl: (mId) => getTenantMediaDataUrl(tenantId, mId),
        typeLabels: TYPE_LABELS,
        defaultBloomLevel,
      });

      setSuccessMsg(`Berkas ${filename} (.docx) berhasil diunduh beserta gambar.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengekspor dokumen Word (.docx).'));
    } finally {
      setExportingWord(false);
    }
  }

  function updateDraft(tempId: string, patch: Partial<GeneratedQuestionDraft>) {
    setDrafts((prev) => prev.map((d) => (d.temp_id === tempId ? { ...d, ...patch } : d)));
  }

  function removeDraft(tempId: string) {
    setDrafts((prev) => prev.filter((d) => d.temp_id !== tempId));
  }

  async function generateIllustrationForDraft(
    item: GeneratedQuestionDraft,
    overridePrompt?: string
  ) {
    const promptToUse = (
      overridePrompt ??
      (item.image_prompt || item.suggested_visual_note || item.question_text)
    ).trim();
    if (!promptToUse) {
      setErrorMsg('Tuliskan deskripsi gambar terlebih dahulu agar AI dapat menggambar ilustrasi.');
      return;
    }

    setGeneratingImageMap((prev) => ({ ...prev, [item.temp_id]: true }));
    setImageErrorMap((prev) => {
      const next = { ...prev };
      delete next[item.temp_id];
      return next;
    });

    try {
      const res = await apiRequest<{
        image_data_url: string;
        model_used?: string;
      }>('/api/tenant/ai/generate-illustration', {
        method: 'POST',
        body: {
          prompt: promptToUse,
          question_text: item.question_text,
          subject_name: item.subject_name,
        },
      });

      if (!res?.image_data_url) {
        throw new Error('AI tidak mengembalikan gambar ilustrasi.');
      }

      const pngDataUrl = await rasterizeImageToPng(res.image_data_url);
      const uploaded = await uploadTenantMedia({
        tenantId,
        ownerUid,
        actorId,
        dataUrl: pngDataUrl,
        fileName: `ilustrasi_${item.temp_id}.png`,
      });

      updateDraft(item.temp_id, {
        media_id: uploaded.media_id,
        needs_image: true,
        image_prompt: promptToUse,
      });
    } catch (err) {
      const msg = formatReadableError(err, 'Ilustrasi AI gagal dibuat.');
      setImageErrorMap((prev) => ({ ...prev, [item.temp_id]: msg }));
    } finally {
      setGeneratingImageMap((prev) => ({ ...prev, [item.temp_id]: false }));
    }
  }

  function triggerBatchIllustrations(items: GeneratedQuestionDraft[]) {
    const targets = items.filter(
      (q) => q.needs_image && q.image_prompt && !q.media_id
    );
    if (targets.length === 0) return;
    targets.forEach((item) => {
      void generateIllustrationForDraft(item);
    });
  }

  async function handleUploadDraftImage(tempId: string, file: File) {
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg('Ukuran gambar soal maksimal 2 MB.');
      return;
    }
    setUploadingDraftId(tempId);
    setErrorMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.readAsDataURL(file);
      });
      const uploaded = await uploadTenantMedia({
        tenantId,
        ownerUid,
        actorId,
        dataUrl,
        fileName: file.name,
      });
      updateDraft(tempId, { media_id: uploaded.media_id });
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengunggah gambar draf soal.'));
    } finally {
      setUploadingDraftId(null);
    }
  }

  function formatQuestionForBankSave(questionText: string): string {
    const cleanText = String(questionText ?? '').trim();
    const cleanStimulus = stimulus.trim();
    if (!attachStimulusOnSave || !cleanStimulus) {
      return cleanText;
    }
    if (cleanText.includes(cleanStimulus)) {
      return cleanText;
    }
    return `${cleanStimulus}\n\n${cleanText}`;
  }

  async function handleSaveSingleDraft(item: GeneratedQuestionDraft) {
    setSavingDraftId(item.temp_id);
    setErrorMsg(null);
    try {
      await createQuestion({
        tenantId,
        ownerUid,
        actorId,
        subjects,
        materials,
        classes,
        payload: {
          subject_id: item.subject_id,
          material_id: item.material_id,
          class_id: item.class_id,
          media_id: item.media_id,
          type: item.type,
          question_text: formatQuestionForBankSave(item.question_text),
          options: item.options,
          correct_answer: item.correct_answer,
          explanation: item.explanation,
          difficulty: item.difficulty,
          status: item.status,
        },
      });
      removeDraft(item.temp_id);
      setSuccessMsg('Soal disimpan ke Bank Soal lembaga.');
      await onSavedToBank();
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan draf soal.'));
    } finally {
      setSavingDraftId(null);
    }
  }

  async function handleSaveAllDrafts() {
    if (drafts.length === 0) return;
    setSavingBatch(true);
    setErrorMsg(null);
    try {
      const res = await importQuestionsBatch({
        tenantId,
        ownerUid,
        actorId,
        subjects,
        materials,
        classes,
        items: drafts.map((d) => ({
          subject_id: d.subject_id,
          material_id: d.material_id,
          class_id: d.class_id,
          media_id: d.media_id,
          type: d.type,
          question_text: formatQuestionForBankSave(d.question_text),
          options: d.options,
          correct_answer: d.correct_answer,
          explanation: d.explanation,
          difficulty: d.difficulty,
          status: d.status,
        })),
      });
      if (res.imported_count > 0) {
        setSuccessMsg(`${res.imported_count} soal berhasil disimpan ke Bank Soal.`);
        if (res.skipped_count === 0) {
          setDrafts([]);
        }
        await onSavedToBank();
      }
      if (res.row_errors.length > 0) {
        setErrorMsg(
          res.row_errors.map((e) => `Soal ${e.row}: ${e.error}`).join(' | ')
        );
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan seluruh draf.'));
    } finally {
      setSavingBatch(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const updated = await saveTenantAiConfig({
        tenantId,
        ownerUid,
        actorId,
        draft: configDraft,
      });
      setAiConfig(updated);
      setConfigDraft(updated);
      setSelectedModel(updated.model);
      setSuccessMsg('Pengaturan model AI lembaga disimpan.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan pengaturan AI.'));
    } finally {
      setSavingConfig(false);
    }
  }

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer"
            aria-label="Tutup pesan kesalahan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div className="px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header & Sub-Navigation */}
      <div className="surface-card rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Generator Soal AI &amp; Soal dari Gambar
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Model aktif:{' '}
            <span className="font-mono font-medium text-slate-700">{aiConfig.model}</span> · Status:{' '}
            <span className={aiConfig.enabled ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {aiConfig.enabled ? 'Aktif' : 'Dinonaktifkan admin'}
            </span>{' '}
            ·{' '}
            <span className="tabular-nums">{usageSummary.success_calls}</span> generasi berhasil
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start md:self-auto">
          <button
            type="button"
            onClick={() => setSubView('generator')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'generator'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Wand2 className="w-3.5 h-3.5" />
            Buat Soal AI
          </button>
          <button
            type="button"
            onClick={() => setSubView('usage')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'usage'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Riwayat
          </button>
          <button
            type="button"
            onClick={() => setSubView('config')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subView === 'config'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Pengaturan Model
          </button>
        </div>
      </div>

      {!loadingInit && !serverReady && (
        <div className="px-4 py-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
          Layanan Gemini pada server belum terhubung penuh. Pastikan variabel lingkungan{' '}
          <code>GEMINI_API_KEY</code> telah dikonfigurasi di Settings &gt; Secrets agar proses
          pembuatan soal dapat berjalan.
        </div>
      )}

      {subView === 'generator' && (
        <div className="space-y-6">
          {/* Collapsible 2-Column Parameter Panel */}
          {(showParams || drafts.length === 0) && (
            <form
              onSubmit={handleGenerate}
              className="surface-card rounded-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Parameter Penyusunan Soal</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Atur konteks materi di kiri dan komposisi jumlah soal di kanan, lalu buat draf untuk ditinjau
                  </p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setGeneratorMode('server')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        generatorMode === 'server'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Otomatis (Server AI)
                    </button>
                    <button
                      type="button"
                      onClick={() => setGeneratorMode('chatgpt_web')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        generatorMode === 'chatgpt_web'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Via chatgpt.com
                    </button>
                  </div>

                  {drafts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowParams(false)}
                      className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tutup Parameter
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
                {/* Left Column: Curriculum Context, Model & Image */}
                <div className="xl:col-span-6 p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Mata Pelajaran
                      </label>
                      <select
                        required
                        value={subjectId}
                        onChange={(e) => {
                          setSubjectId(e.target.value);
                          setMaterialId('');
                        }}
                        className={inputClass}
                      >
                        {subjects.length === 0 && <option value="">Belum ada mapel</option>}
                        {subjects.map((s) => (
                          <option key={s.subject_id} value={s.subject_id}>
                            {s.subject_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Materi (Opsional)
                      </label>
                      <select
                        value={materialId}
                        onChange={(e) => setMaterialId(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Tulis topik bebas</option>
                        {materialsForSubject.map((m) => (
                          <option key={m.material_id} value={m.material_id}>
                            {m.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {selectedMaterial && (
                    <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 text-xs space-y-1">
                      <p className="font-medium text-slate-700">
                        Indikator materi &ldquo;{selectedMaterial.title}&rdquo; otomatis dipakai AI:
                      </p>
                      <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                        {selectedMaterial.learning_objective ||
                          'Materi dipilih tanpa rincian indikator khusus.'}
                      </p>
                    </div>
                  )}

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        {selectedMaterial
                          ? 'Catatan / Fokus Tambahan (Opsional)'
                          : 'Topik / Indikator Kompetensi'}
                      </label>
                      <button
                        type="button"
                        disabled={draftingIndicator || !subjectId || (!topic.trim() && !selectedMaterial)}
                        onClick={handleDraftIndicator}
                        className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {draftingIndicator ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Merumuskan...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3 h-3" />
                            Bantu Buat Indikator
                          </>
                        )}
                      </button>
                    </div>
                    <textarea
                      rows={2}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      placeholder={
                        selectedMaterial
                          ? 'Opsional: fokuskan misalnya ke soal hitungan Q = m · c · ΔT atau studi kasus...'
                          : 'Misal: Penerapan Hukum Newton II pada bidang miring (atau ketik singkat lalu klik Bantu Buat Indikator)'
                      }
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-xs font-medium text-slate-700">
                        Stimulus Soal / Wacana / Data Kasus (Opsional)
                      </label>
                      <div className="flex items-center gap-3">
                        {stimulus && (
                          <button
                            type="button"
                            onClick={() => setStimulus('')}
                            className="text-[11px] font-medium text-slate-500 hover:text-red-600 cursor-pointer"
                          >
                            Bersihkan
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={
                            draftingStimulus ||
                            !subjectId ||
                            (!topic.trim() && !selectedMaterial && !stimulus.trim())
                          }
                          onClick={handleDraftStimulus}
                          className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-40 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {draftingStimulus ? (
                            <>
                              <Loader2 className="w-3 h-3 animate-spin" />
                              Menyusun...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3 h-3" />
                              Bantu Buat Stimulus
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
                      placeholder="Ketik/tempel teks bacaan, kasus, atau data tabel secara manual — atau tulis ide singkat lalu klik Bantu Buat Stimulus..."
                      className={inputClass}
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Bisa diisi manual maupun dibuatkan otomatis oleh AI (maks. 4.000 karakter). Seluruh soal akan mengacu pada stimulus ini.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Bahasa
                      </label>
                      <select
                        value={language}
                        onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'id')}
                        className={inputClass}
                      >
                        <option value="id">Indonesia</option>
                        <option value="en">Inggris</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Kelas
                      </label>
                      <select
                        value={classId}
                        onChange={(e) => setClassId(e.target.value)}
                        className={inputClass}
                      >
                        <option value="">Umum</option>
                        {classes.map((c) => (
                          <option key={c.class_id} value={c.class_id}>
                            {c.class_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {generatorMode === 'server' && (
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1.5">
                          Model AI
                        </label>
                        <select
                          value={selectedModel}
                          onChange={(e) => setSelectedModel(e.target.value)}
                          className={inputClass}
                        >
                          {availableModels.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.label}
                              {m.provider === 'openai' && m.available === false
                                ? ' (Butuh OPENAI_API_KEY)'
                                : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-col gap-3">
                    <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeExplanation}
                        onChange={(e) => setIncludeExplanation(e.target.checked)}
                        className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
                      />
                      <span>Sertakan pembahasan otomatis untuk setiap butir soal</span>
                    </label>

                    <label className="p-3 rounded-xl bg-blue-50/70 border border-blue-100 flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={includeImages}
                        disabled={!illustrationAvailable}
                        onChange={(e) => setIncludeImages(e.target.checked)}
                        className="w-4 h-4 mt-0.5 accent-blue-700 rounded cursor-pointer shrink-0"
                      />
                      <div className="space-y-0.5">
                        <span className="block text-xs font-semibold text-slate-900">
                          Sertakan Ilustrasi Diagram Gambar Otomatis
                        </span>
                        <span className="block text-[11px] text-slate-600 leading-relaxed">
                          AI otomatis menggambar diagram vektor (bangun ruang, grafik, rangkaian, atau siklus) bila soal membutuhkannya, dan Anda juga bisa membuat/mengganti gambar tiap soal.
                        </span>
                      </div>
                    </label>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">
                          Soal dari Gambar Referensi (Opsional)
                        </span>
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleSelectSourceImage(f);
                            e.target.value = '';
                          }}
                        />
                        <div className="flex items-center gap-2">
                          {sourceImageDataUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setSourceImageDataUrl(null);
                                setSourceImageName('');
                                setImageInstruction('');
                              }}
                              className="text-xs text-red-600 hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => imageInputRef.current?.click()}
                            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            {sourceImageDataUrl ? 'Ganti Gambar' : 'Unggah Diagram / Foto'}
                          </button>
                        </div>
                      </div>

                      {sourceImageDataUrl && (
                        <div className="flex flex-col sm:flex-row items-start gap-3">
                          <img
                            src={sourceImageDataUrl}
                            alt="Referensi soal dari gambar"
                            referrerPolicy="no-referrer"
                            className="h-24 w-32 rounded-xl border border-slate-200 object-contain bg-slate-50 shrink-0"
                          />
                          <input
                            type="text"
                            value={imageInstruction}
                            onChange={(e) => setImageInstruction(e.target.value)}
                            placeholder="Fokus pertanyaan dari gambar (misal: hitung percepatan pada diagram)"
                            className={inputClass}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right Column: Composition Matrix & Submit */}
                <div className="xl:col-span-6 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800">
                        Komposisi &amp; Kesulitan per Tipe Soal
                      </span>
                      <span
                        className={`text-xs font-semibold font-mono tabular-nums ${
                          totalQuestionsRequested > 0 ? 'text-blue-700' : 'text-red-600'
                        }`}
                      >
                        Total: {totalQuestionsRequested} / 20 Soal
                      </span>
                    </div>

                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                      {compositions.map((comp) => {
                        const isActive = comp.count > 0;
                        return (
                          <div
                            key={comp.type}
                            className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 transition-colors ${
                              isActive ? 'bg-blue-50/35' : 'bg-white'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div
                                className={`text-xs font-semibold truncate ${
                                  isActive ? 'text-slate-900' : 'text-slate-700'
                                }`}
                              >
                                {TYPE_LABELS[comp.type]}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {TYPE_DESCRIPTIONS[comp.type]}
                              </div>
                            </div>

                            {isActive && (
                              <div className="flex items-center gap-1 shrink-0">
                                {(Object.keys(DIFFICULTY_LABELS) as QuestionDifficulty[]).map((lvl) => {
                                  const picked = comp.difficulty === lvl;
                                  return (
                                    <button
                                      key={lvl}
                                      type="button"
                                      onClick={() => updateCompositionDifficulty(comp.type, lvl)}
                                      className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                        picked
                                          ? 'bg-slate-900 text-white border-slate-900'
                                          : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                      }`}
                                    >
                                      {DIFFICULTY_LABELS[lvl]}
                                    </button>
                                  );
                                })}
                              </div>
                            )}

                            <div className="flex items-center gap-1 shrink-0 bg-white rounded-lg border border-slate-200 p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCompositionCount(comp.type, -1)}
                                disabled={comp.count === 0}
                                aria-label={`Kurangi jumlah ${TYPE_LABELS[comp.type]}`}
                                className="w-6 h-6 rounded-md flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span
                                className={`w-6 text-center text-xs font-bold font-mono tabular-nums ${
                                  isActive ? 'text-blue-700' : 'text-slate-400'
                                }`}
                              >
                                {comp.count}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCompositionCount(comp.type, 1)}
                                disabled={totalQuestionsRequested >= 20 || comp.count >= 10}
                                aria-label={`Tambah jumlah ${TYPE_LABELS[comp.type]}`}
                                className="w-6 h-6 rounded-md flex items-center justify-center text-blue-700 hover:bg-blue-50 disabled:opacity-30 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {generatorMode === 'server' ? (
                    <div className="space-y-2 pt-2">
                      <button
                        type="submit"
                        disabled={
                          generating ||
                          !aiConfig.enabled ||
                          subjects.length === 0 ||
                          totalQuestionsRequested === 0
                        }
                        style={{ backgroundColor: branding.accent_color }}
                        className="w-full py-3 px-5 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-opacity"
                      >
                        {generating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Menyusun Soal dengan AI... ({generatingSeconds} dtk)
                          </>
                        ) : (
                          <>
                            <Wand2 className="w-4 h-4" />
                            Buat {totalQuestionsRequested} Draf Soal
                          </>
                        )}
                      </button>
                      {selectedModel !== 'gemini-3.1-flash-lite' && (
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Ingin hasil lebih cepat (1–3 detik)?</span>
                          <button
                            type="button"
                            onClick={() => setSelectedModel('gemini-3.1-flash-lite')}
                            className="font-medium text-blue-700 hover:underline cursor-pointer"
                          >
                            Beralih ke Gemini 3.1 Flash Lite
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            1. Salin Prompt ke chatgpt.com
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={handleCopyChatGptPrompt}
                              className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <ClipboardCopy className="w-3 h-3" />
                              {copiedPrompt ? 'Tersalin!' : 'Salin Prompt'}
                            </button>
                            <a
                              href="https://chatgpt.com"
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              Buka chatgpt.com
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </div>
                        <textarea
                          readOnly
                          rows={4}
                          value={chatGptPrompt}
                          className={`${inputClass} font-mono text-[11px] leading-relaxed text-slate-600`}
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-semibold text-slate-800">
                          2. Tempel Hasil JSON dari chatgpt.com
                        </label>
                        <textarea
                          rows={3}
                          value={chatGptRawJson}
                          onChange={(e) => setChatGptRawJson(e.target.value)}
                          placeholder='Tempel blok JSON balasan dari chatgpt.com di sini ({ "questions": [...] })'
                          className={`${inputClass} font-mono text-[11px]`}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={
                          parsingChatGpt ||
                          !aiConfig.enabled ||
                          subjects.length === 0 ||
                          !chatGptRawJson.trim()
                        }
                        style={{ backgroundColor: branding.accent_color }}
                        className="w-full py-2.5 px-4 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer transition-opacity"
                      >
                        {parsingChatGpt ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Memvalidasi Hasil chatgpt.com...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-4 h-4" />
                            Proses Hasil ke Panel Tinjauan
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </form>
          )}

          {/* Full-Width Teacher Review Workbench */}
          <div className="surface-card rounded-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col gap-3.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900">
                    Panel Tinjauan &amp; Persetujuan Guru
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums truncate">
                    {drafts.length > 0
                      ? `${drafts.length} draf siap diperiksa${selectedSubject ? ` · ${selectedSubject.subject_name}` : ''}${selectedMaterial ? ` · ${selectedMaterial.title}` : ''}`
                      : 'Belum ada draf aktif pada sesi ini'}
                  </p>
                </div>

                {drafts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowParams((v) => !v)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      {showParams ? 'Sembunyikan Parameter' : 'Ubah Parameter'}
                    </button>
                    <button
                      type="button"
                      disabled={exportingWord}
                      onClick={handleExportWord}
                      className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {exportingWord ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      {exportingWord ? 'Menyiapkan Word...' : 'Ekspor Word'}
                    </button>
                    {generatorMode === 'server' && (
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => handleGenerate()}
                        className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
                        Buat Ulang
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingBatch}
                      onClick={handleSaveAllDrafts}
                      style={{ backgroundColor: branding.accent_color }}
                      className="px-4 py-2 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingBatch ? 'Menyimpan...' : `Simpan Semua (${drafts.length})`}
                    </button>
                  </div>
                )}
              </div>

              {drafts.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setReviewTab('drafts')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        reviewTab === 'drafts'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Draf &amp; Edit Soal
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewTab('kisikisi')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        reviewTab === 'kisikisi'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5" />
                      Kisi-Kisi Soal
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewTab('kartu')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        reviewTab === 'kartu'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <IdCard className="w-3.5 h-3.5" />
                      Kartu Soal
                    </button>
                  </div>

                  {reviewTab === 'drafts' && (
                    <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                      {(
                        [
                          { id: 'all', label: `Semua (${drafts.length})` },
                          {
                            id: 'needs_revision',
                            label: `Perlu Revisi (${drafts.filter((d) => d.status === 'needs_revision').length})`,
                          },
                          {
                            id: 'draft',
                            label: `Draf (${drafts.filter((d) => d.status === 'draft').length})`,
                          },
                          {
                            id: 'approved',
                            label: `Disetujui (${drafts.filter((d) => d.status === 'approved').length})`,
                          },
                        ] as const
                      ).map((flt) => (
                        <button
                          key={flt.id}
                          type="button"
                          onClick={() => setStatusFilter(flt.id)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                            statusFilter === flt.id
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {flt.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {generating ? (
              <div className="p-8 space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="animate-pulse space-y-2.5 pb-4 border-b border-slate-100 last:border-b-0">
                    <div className="h-3 bg-slate-100 rounded w-1/4" />
                    <div className="h-4 bg-slate-100 rounded w-4/5" />
                    <div className="h-3 bg-slate-100 rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : drafts.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Cpu className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">
                  Siap menghasilkan draf soal terstruktur
                </p>
                <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
                  Lengkapi parameter di atas lalu klik <strong>Buat Draf Soal</strong>. Panel tinjauan 1 kolom akan terbuka otomatis lengkap dengan generator ilustrasi gambar, kisi-kisi, dan kartu soal.
                </p>
              </div>
            ) : reviewTab === 'kisikisi' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4 text-center w-12">No</th>
                      <th className="py-3 px-4">Materi</th>
                      <th className="py-3 px-4">Indikator Soal</th>
                      <th className="py-3 px-3 text-center">Level</th>
                      <th className="py-3 px-4">Bentuk Soal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drafts.map((item, idx) => (
                      <tr key={item.temp_id || `kk_${idx}`} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 text-center font-mono tabular-nums font-semibold text-slate-700">
                          {idx + 1}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-800">
                          {item.material_title || topic.trim() || item.subject_name}
                        </td>
                        <td className="py-3 px-4 text-slate-600 leading-relaxed">
                          {item.specific_indicator || String(item.question_text ?? '').slice(0, 100)}
                        </td>
                        <td className="py-3 px-3 text-center font-mono font-semibold text-blue-700 whitespace-nowrap">
                          {item.bloom_level || defaultBloomLevel(item.difficulty)}
                        </td>
                        <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                          {TYPE_LABELS[item.type] || item.type}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : reviewTab === 'kartu' ? (
              <div className="p-6 space-y-5">
                {stimulus.trim() && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-1.5 text-xs">
                    <div className="font-bold text-slate-900 uppercase tracking-wide text-[11px]">
                      Stimulus / Wacana Acuan
                    </div>
                    <p className="text-slate-700 leading-relaxed whitespace-pre-line">
                      {stimulus.trim()}
                    </p>
                  </div>
                )}
                {drafts.map((item, idx) => {
                  const safeOpts = Array.isArray(item.options) ? item.options : [];
                  return (
                    <div
                      key={item.temp_id || `kartu_${idx}`}
                      className="rounded-xl border border-slate-300 overflow-hidden text-xs text-slate-800 flex flex-col justify-between"
                    >
                      <div>
                        <div className="bg-slate-50 border-b border-slate-300 px-4 py-2.5 flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            KARTU SOAL NO. {idx + 1}
                          </span>
                          <span className="text-slate-600 font-mono tabular-nums">
                            {TYPE_LABELS[item.type] || item.type} ·{' '}
                            {item.bloom_level || defaultBloomLevel(item.difficulty)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 border-b border-slate-200 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                          <div className="p-3 space-y-1">
                            <div>
                              <span className="text-slate-500">Mata Pelajaran:</span>{' '}
                              <span className="font-semibold">{item.subject_name}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Materi:</span>{' '}
                              <span className="font-medium">
                                {item.material_title || topic.trim() || '-'}
                              </span>
                            </div>
                          </div>
                          <div className="p-3 space-y-1">
                            <div>
                              <span className="text-slate-500">Kesulitan:</span>{' '}
                              <span className="font-medium">{DIFFICULTY_LABELS[item.difficulty]}</span>
                            </div>
                            <div>
                              <span className="text-slate-500">Indikator:</span>{' '}
                              <span>{item.specific_indicator || '-'}</span>
                            </div>
                          </div>
                        </div>
                        <div className="p-4 border-b border-slate-200 space-y-2">
                          <p className="font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                            {String(item.question_text ?? '')}
                          </p>
                          {item.media_id && (
                            <TenantMediaImage
                              tenantId={tenantId}
                              mediaId={item.media_id}
                              alt={`Gambar soal ${idx + 1}`}
                              className="max-h-40 rounded-lg border border-slate-200 object-contain bg-slate-50"
                            />
                          )}
                          {safeOpts.length > 0 && (
                            <div className="space-y-1 pl-2 text-slate-700">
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
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-emerald-50/40">
                        <div className="sm:col-span-7 p-3 space-y-1">
                          <p className="font-semibold text-emerald-900">
                            Kunci: {String(item.correct_answer ?? '')}
                          </p>
                          {item.explanation && (
                            <p className="text-slate-600 leading-relaxed">
                              <span className="font-semibold text-slate-700">Pembahasan:</span>{' '}
                              {item.explanation}
                            </p>
                          )}
                        </div>
                        <div className="sm:col-span-5 p-3">
                          <p className="font-semibold text-slate-800">Pedoman Penskoran</p>
                          <p className="text-slate-600 mt-0.5 leading-relaxed">
                            {item.scoring_guideline || 'Skor 1 jika benar, 0 jika salah.'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {stimulus.trim() && (
                  <div className="p-6 bg-slate-50/60 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        Stimulus / Wacana Acuan
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Otomatis tercetak di awal dokumen saat Ekspor Word
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={stimulus}
                      maxLength={4000}
                      onChange={(e) => setStimulus(e.target.value)}
                      className={inputClass}
                    />
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={attachStimulusOnSave}
                        onChange={(e) => setAttachStimulusOnSave(e.target.checked)}
                        className="w-3.5 h-3.5 accent-blue-700 rounded cursor-pointer"
                      />
                      <span>
                        Sertakan teks stimulus ke awal pertanyaan saat disimpan ke Bank Soal
                      </span>
                    </label>
                  </div>
                )}
                {drafts
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => statusFilter === 'all' || item.status === statusFilter)
                  .map(({ item, idx }) => {
                    const safeWarnings = Array.isArray(item.quality_warnings)
                      ? item.quality_warnings
                      : [];
                    const safeOptions = Array.isArray(item.options) ? item.options : [];
                    const safeAnswer = String(item.correct_answer ?? '');
                    return (
                      <div key={item.temp_id || `draft_${idx}`} className="p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <div className="text-xs text-slate-500">
                              <span className="font-mono font-bold text-slate-900 mr-1.5 tabular-nums">
                                #{idx + 1}
                              </span>
                              <span>{item.subject_name}</span>
                              {item.material_title && ` · ${item.material_title}`} ·{' '}
                              <span>{TYPE_LABELS[item.type] || item.type}</span>
                            </div>
                            {safeWarnings.length === 0 && (
                              <span className="text-xs text-emerald-700 inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Lolos validasi &amp; cek kemiripan
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label="Tingkat kesulitan soal"
                              value={item.difficulty}
                              onChange={(e) =>
                                updateDraft(item.temp_id, {
                                  difficulty: e.target.value as QuestionDifficulty,
                                })
                              }
                              className="px-2.5 py-1.5 text-xs bg-slate-100 rounded-lg text-slate-700 font-medium cursor-pointer"
                            >
                              {(Object.keys(DIFFICULTY_LABELS) as QuestionDifficulty[]).map((d) => (
                                <option key={d} value={d}>
                                  {DIFFICULTY_LABELS[d]}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label="Status persetujuan soal"
                              value={item.status}
                              onChange={(e) =>
                                updateDraft(item.temp_id, {
                                  status: e.target.value as QuestionStatus,
                                })
                              }
                              className="px-2.5 py-1.5 text-xs bg-slate-100 rounded-lg text-slate-800 font-medium cursor-pointer"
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
                              onClick={() => handleSaveSingleDraft(item)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              <Save className="w-3.5 h-3.5" />
                              {savingDraftId === item.temp_id ? 'Menyimpan...' : 'Simpan'}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeDraft(item.temp_id)}
                              title="Buang draf ini"
                              aria-label="Buang draf"
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {safeWarnings.length > 0 && (
                          <div className="px-3.5 py-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-semibold">Perlu pemeriksaan guru: </span>
                              <span>{safeWarnings.join(' · ')}</span>
                            </div>
                          </div>
                        )}

                        <div className="space-y-4">
                          {/* Question Stem */}
                          <div>
                            <label className="block text-[11px] font-medium text-slate-500 mb-1">
                              Teks Pertanyaan
                            </label>
                            <textarea
                              rows={3}
                              value={String(item.question_text ?? '')}
                              onChange={(e) =>
                                updateDraft(item.temp_id, { question_text: e.target.value })
                              }
                              className={inputClass}
                            />
                          </div>

                          {/* Question Image & AI Illustration Generator */}
                          <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-slate-700">
                                Gambar &amp; Ilustrasi Soal (Opsional)
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {item.media_id && (
                                  <button
                                    type="button"
                                    onClick={() => updateDraft(item.temp_id, { media_id: null })}
                                    className="text-xs text-red-600 hover:underline cursor-pointer"
                                  >
                                    Hapus Gambar
                                  </button>
                                )}
                                {illustrationAvailable && (
                                  <button
                                    type="button"
                                    disabled={Boolean(generatingImageMap[item.temp_id])}
                                    onClick={() => generateIllustrationForDraft(item)}
                                    className="px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                                  >
                                    {generatingImageMap[item.temp_id] ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        Menggambar...
                                      </>
                                    ) : (
                                      <>
                                        <Sparkles className="w-3.5 h-3.5" />
                                        {item.media_id ? 'Ganti Gambar AI' : 'Buat Gambar AI'}
                                      </>
                                    )}
                                  </button>
                                )}
                                {illustrationAvailable && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingImagePromptId((prev) =>
                                        prev === item.temp_id ? null : item.temp_id
                                      )
                                    }
                                    className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    {editingImagePromptId === item.temp_id ? 'Tutup Prompt' : 'Atur Prompt Gambar'}
                                  </button>
                                )}
                                <label className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer">
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  {uploadingDraftId === item.temp_id
                                    ? 'Mengunggah...'
                                    : item.media_id
                                      ? 'Unggah Ganti'
                                      : 'Unggah Gambar'}
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    className="hidden"
                                    disabled={uploadingDraftId === item.temp_id}
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleUploadDraftImage(item.temp_id, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                            </div>

                            {editingImagePromptId === item.temp_id && (
                              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                                <input
                                  type="text"
                                  value={item.image_prompt || ''}
                                  onChange={(e) =>
                                    updateDraft(item.temp_id, { image_prompt: e.target.value })
                                  }
                                  placeholder="Jelaskan diagram/ilustrasi yang diinginkan (misal: Segitiga siku-siku ABC dengan alas 8 cm dan tinggi 6 cm)"
                                  className={inputClass}
                                />
                                <button
                                  type="button"
                                  disabled={Boolean(generatingImageMap[item.temp_id])}
                                  onClick={() => generateIllustrationForDraft(item, item.image_prompt)}
                                  style={{ backgroundColor: branding.accent_color }}
                                  className="px-3.5 py-2 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Gambar Sekarang
                                </button>
                              </div>
                            )}

                            {generatingImageMap[item.temp_id] && (
                              <div className="flex items-center gap-2.5 p-3 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-blue-700 max-w-md">
                                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                                <span>AI sedang menggambar ilustrasi diagram soal...</span>
                              </div>
                            )}

                            {imageErrorMap[item.temp_id] && !generatingImageMap[item.temp_id] && (
                              <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                                <span>{imageErrorMap[item.temp_id]}</span>
                                <button
                                  type="button"
                                  onClick={() => generateIllustrationForDraft(item)}
                                  className="underline font-semibold hover:text-amber-950 cursor-pointer"
                                >
                                  Coba lagi
                                </button>
                              </div>
                            )}

                            {item.media_id && !generatingImageMap[item.temp_id] && (
                              <TenantMediaImage
                                tenantId={tenantId}
                                mediaId={item.media_id}
                                alt={`Ilustrasi soal ${idx + 1}`}
                                className="max-h-64 rounded-xl border border-slate-200 object-contain bg-white"
                              />
                            )}

                            {item.suggested_visual_note && !item.image_prompt && (
                              <p className="text-[11px] text-slate-500">
                                Saran visual guru: {item.suggested_visual_note}
                              </p>
                            )}
                          </div>

                          {/* Options, Answer Key & Explanation */}
                          <div className="space-y-3">
                            {(item.type === 'multiple_choice' ||
                              item.type === 'complex_multiple_choice') && (
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <label className="block text-[11px] font-medium text-slate-500">
                                    {item.type === 'complex_multiple_choice'
                                      ? 'Opsi & Centang Kunci Benar (Bisa > 1)'
                                      : 'Opsi & Kunci Benar'}
                                  </label>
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
                                      className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                      Tambah Opsi
                                    </button>
                                  )}
                                </div>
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
                                    <div key={`${opt.option_label}_${oIdx}`} className="flex items-center gap-2">
                                      {item.type === 'complex_multiple_choice' ? (
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={(e) => {
                                            const nextSet = new Set(selectedSet);
                                            if (e.target.checked) {
                                              nextSet.add(opt.option_label);
                                            } else {
                                              nextSet.delete(opt.option_label);
                                            }
                                            const ordered = safeOptions
                                              .map((o) => o.option_label)
                                              .filter((lbl) => nextSet.has(lbl));
                                            updateDraft(item.temp_id, {
                                              correct_answer: ordered.join(','),
                                            });
                                          }}
                                          className="w-4 h-4 accent-blue-700 rounded cursor-pointer shrink-0"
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
                                          className="w-4 h-4 accent-blue-700 cursor-pointer shrink-0"
                                        />
                                      )}
                                      <span className="text-xs font-mono font-bold text-slate-700 w-5">
                                        {opt.option_label}.
                                      </span>
                                      <input
                                        type="text"
                                        value={String(opt?.option_text ?? '')}
                                        onChange={(e) => {
                                          const nextOpts = [...safeOptions];
                                          nextOpts[oIdx] = {
                                            ...nextOpts[oIdx],
                                            option_text: e.target.value,
                                          };
                                          updateDraft(item.temp_id, { options: nextOpts });
                                        }}
                                        className={inputClass}
                                      />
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
                                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {item.type === 'true_false' && (
                              <div className="flex items-center gap-3">
                                <span className="text-xs text-slate-600">Kunci:</span>
                                {(['Benar', 'Salah'] as const).map((choice) => (
                                  <button
                                    key={choice}
                                    type="button"
                                    onClick={() =>
                                      updateDraft(item.temp_id, { correct_answer: choice })
                                    }
                                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                                      item.correct_answer === choice
                                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                        : 'bg-white border-slate-200 text-slate-600'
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
                                  <span className="block text-[11px] font-medium text-slate-500">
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
                                      className="text-xs font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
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
                                      className={inputClass}
                                    />
                                    <span className="text-slate-400">&rarr;</span>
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
                                      className={inputClass}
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
                                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}

                            {(item.type === 'short_answer' || item.type === 'essay') && (
                              <div>
                                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                  {item.type === 'essay' ? 'Rubrik / Kunci Esai' : 'Kunci Isian Singkat'}
                                </label>
                                <textarea
                                  rows={2}
                                  value={safeAnswer}
                                  onChange={(e) =>
                                    updateDraft(item.temp_id, { correct_answer: e.target.value })
                                  }
                                  className={inputClass}
                                />
                              </div>
                            )}

                            <div>
                              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                                Pembahasan
                              </label>
                              <textarea
                                rows={2}
                                value={String(item.explanation ?? '')}
                                onChange={(e) =>
                                  updateDraft(item.temp_id, { explanation: e.target.value })
                                }
                                className={inputClass}
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {subView === 'usage' && (
        <div className="surface-card rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Riwayat Pemakaian AI Lembaga</h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Total {usageSummary.total_calls} permintaan · {usageSummary.success_calls} berhasil
              </p>
            </div>
          </div>
          {usageLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              Belum ada riwayat pemanggilan Generator AI di lembaga ini.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
                    <th className="py-3 px-6">Waktu</th>
                    <th className="py-3 px-4">Jenis</th>
                    <th className="py-3 px-4">Model</th>
                    <th className="py-3 px-4">Ringkasan</th>
                    <th className="py-3 px-6 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {usageLogs.map((log) => (
                    <tr key={log.usage_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-6 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {new Date(log.created_at).toLocaleString('id-ID')}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                        {log.request_type === 'image_to_question'
                          ? 'Soal dari Gambar'
                          : log.request_type === 'chatgpt_web_import'
                            ? 'chatgpt.com (Salin-Tempel)'
                            : 'Generator Soal Teks'}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {log.model}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.usage_estimate}</td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        <span
                          className={
                            log.status === 'success'
                              ? 'text-emerald-700 font-semibold'
                              : 'text-red-600 font-semibold'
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
        <form
          onSubmit={handleSaveConfig}
          className="surface-card rounded-2xl p-6 max-w-2xl space-y-5"
        >
          <div className="border-b border-slate-200 pb-4">
            <h3 className="text-base font-bold text-slate-900">
              Pengaturan Model &amp; Pedoman AI Lembaga
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Atur model Gemini default dan instruksi standar penyusunan soal untuk seluruh guru di
              lembaga ini.
            </p>
          </div>

          <label className="flex items-center gap-3 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={configDraft.enabled}
              onChange={(e) => setConfigDraft({ ...configDraft, enabled: e.target.checked })}
              className="w-4 h-4 accent-blue-700 rounded cursor-pointer"
            />
            <span className="font-medium">
              Aktifkan fitur Generator Soal AI untuk guru &amp; operator lembaga
            </span>
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Model AI Bawaan Lembaga
            </label>
            <select
              disabled={!isAdmin}
              value={configDraft.model}
              onChange={(e) => setConfigDraft({ ...configDraft, model: e.target.value })}
              className={inputClass}
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} — {m.description}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Pedoman Khusus Lembaga (Opsional)
            </label>
            <textarea
              disabled={!isAdmin}
              rows={3}
              value={configDraft.system_instruction}
              onChange={(e) =>
                setConfigDraft({ ...configDraft, system_instruction: e.target.value })
              }
              placeholder="Contoh: Gunakan konteks Kurikulum Merdeka, gunakan bahasa Indonesia baku PUEBI, dan sertakan stimulus singkat."
              className={inputClass}
            />
          </div>

          {isAdmin ? (
            <button
              type="submit"
              disabled={savingConfig}
              style={{ backgroundColor: branding.accent_color }}
              className="px-5 py-2.5 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 cursor-pointer"
            >
              {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan AI'}
            </button>
          ) : (
            <p className="text-xs text-slate-500">
              Hanya Admin Pembeli lembaga yang dapat mengubah pengaturan model AI.
            </p>
          )}
        </form>
      )}
    </div>
  );
}
