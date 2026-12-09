import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let firebaseApiKey = '';
try {
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
  ];
  const configPath = candidates.find((p) => fs.existsSync(p));
  if (configPath) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as { apiKey?: string };
    firebaseApiKey = parsed.apiKey || '';
  }
} catch {
  firebaseApiKey = '';
}

function getRequestAiKeys(req: express.Request): {
  geminiKey: string;
  openaiKey: string;
  hasUserGemini: boolean;
  hasUserOpenai: boolean;
} {
  const userGemini = String(req.headers['x-user-gemini-key'] || '').trim();
  const userOpenai = String(req.headers['x-user-openai-key'] || '').trim();
  const envGemini = (process.env.GEMINI_API_KEY || '').trim();
  const envOpenai = (process.env.OPENAI_API_KEY || '').trim();

  return {
    geminiKey: userGemini || envGemini,
    openaiKey: userOpenai || envOpenai,
    hasUserGemini: Boolean(userGemini),
    hasUserOpenai: Boolean(userOpenai),
  };
}

function getAiClient(apiKey?: string): GoogleGenAI {
  const resolvedKey = (apiKey || process.env.GEMINI_API_KEY || '').trim();
  return new GoogleGenAI({
    apiKey: resolvedKey,
  });
}

const ALLOWED_GEMINI_MODELS = new Set(['gemini-3.1-flash-lite', 'gemini-4-hydrogen']);
const ALLOWED_OPENAI_MODELS = new Set(['gpt-4o-mini', 'gpt-4o']);

const VALID_QUESTION_TYPES = new Set([
  'multiple_choice',
  'complex_multiple_choice',
  'true_false',
  'matching',
  'short_answer',
  'essay',
]);

const VALID_DIFFICULTIES = new Set(['mudah', 'sedang', 'sulit', 'hots']);

const TYPE_LABEL_MAP: Record<string, string> = {
  multiple_choice: 'Pilihan Ganda (1 jawaban benar A-D/E)',
  complex_multiple_choice: 'Pilihan Ganda Kompleks (>1 jawaban benar)',
  true_false: 'Benar-Salah',
  matching: 'Menjodohkan (Pasangan Kiri-Kanan)',
  short_answer: 'Isian Singkat',
  essay: 'Esai / Uraian',
};

interface VerifiedTokenUser {
  localId: string;
  email: string;
  emailVerified: boolean;
}

interface CompositionInput {
  type: string;
  count: number;
  difficulty: string;
  with_stimulus?: boolean;
}

interface RawOption {
  option_label?: string;
  option_text?: string;
}

interface RawQuestion {
  question_type?: string;
  difficulty?: string;
  bloom_level?: string;
  specific_indicator?: string;
  question_text?: string;
  options?: RawOption[];
  correct_answer?: string;
  explanation?: string;
  scoring_guideline?: string;
  needs_image?: boolean;
  image_prompt?: string;
}

function buildModelConfig(model: string) {
  if (model === 'gemini-4-hydrogen') {
    return {
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    };
  }
  return {
    thinkingConfig: {
      thinkingLevel: ThinkingLevel.MINIMAL,
    },
  };
}

function extractErrorMessageText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string; code?: number } | string;
        message?: string;
      };
      if (typeof parsed.error === 'string') return parsed.error;
      if (parsed.error && typeof parsed.error === 'object') {
        const parts = [
          parsed.error.code ? String(parsed.error.code) : '',
          parsed.error.status || '',
          parsed.error.message || '',
        ].filter(Boolean);
        if (parts.length > 0) return parts.join(' ');
      }
      if (parsed.message) return parsed.message;
    } catch {
      // Ignore JSON parse error and use raw string
    }
  }
  return raw;
}

function isGeminiQuotaError(err: unknown): boolean {
  const msg = extractErrorMessageText(err).toLowerCase();
  return (
    msg.includes('quota exceeded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    /\b429\b/.test(msg)
  );
}

function isGeminiBusyError(err: unknown): boolean {
  const msg = extractErrorMessageText(err).toLowerCase();
  if (msg.includes('not found') || /\b(400|401|403|404)\b/.test(msg)) {
    return false;
  }
  return (
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('service unavailable') ||
    msg.includes('temporarily') ||
    msg.includes('try again later') ||
    msg.includes('unavailable') ||
    /\b503\b/.test(msg)
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const msg = extractErrorMessageText(err).toLowerCase();
  return msg.includes('not found') || msg.includes('does not exist') || /\b404\b/.test(msg);
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateGeminiWithRetryAndFallback(params: {
  apiKey: string;
  primaryModel: string;
  contents: unknown;
  buildConfig: (model: string) => Record<string, unknown>;
}): Promise<{ text: string; modelUsed: string }> {
  const aiClient = getAiClient(params.apiKey);
  const alternateModel =
    params.primaryModel === 'gemini-4-hydrogen'
      ? 'gemini-3.1-flash-lite'
      : 'gemini-4-hydrogen';

  const attempts: Array<{ model: string; delayBeforeMs: number }> = [
    { model: params.primaryModel, delayBeforeMs: 0 },
    { model: params.primaryModel, delayBeforeMs: 1200 },
    { model: alternateModel, delayBeforeMs: 400 },
    { model: 'gemini-3.5-flash-lite', delayBeforeMs: 400 },
  ];

  let lastErr: unknown = null;
  for (let i = 0; i < attempts.length; i += 1) {
    const attempt = attempts[i];
    if (attempt.delayBeforeMs > 0) {
      await sleepMs(attempt.delayBeforeMs);
    }
    try {
      const response = await aiClient.models.generateContent({
        model: attempt.model,
        contents: params.contents as Parameters<typeof aiClient.models.generateContent>[0]['contents'],
        config: params.buildConfig(attempt.model),
      });
      return {
        text: response.text ?? '',
        modelUsed: attempt.model,
      };
    } catch (err) {
      lastErr = err;
      const canRetryOrFallback =
        isGeminiBusyError(err) || isGeminiQuotaError(err) || isModelNotFoundError(err);
      if (!canRetryOrFallback) {
        throw err;
      }
      console.warn(
        `[Gemini attempt ${i + 1}/${attempts.length} failed on ${attempt.model}]:`,
        extractErrorMessageText(err)
      );
      // Skip second retry on same primary model if model ID itself returned 404
      if (i === 0 && isModelNotFoundError(err)) {
        i = 1;
      }
    }
  }

  throw lastErr;
}

function sanitizeApiErrorDetail(raw: string): string {
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

function formatGeminiApiError(err: unknown, fallback: string): { status: number; error: string } {
  const rawMsg = extractErrorMessageText(err);
  const detail = sanitizeApiErrorDetail(rawMsg);
  const suffix = detail ? ` (Detail: ${detail})` : '';

  if (isGeminiBusyError(err)) {
    return {
      status: 503,
      error: `Server AI sedang sibuk karena banyak pengguna. Tunggu beberapa detik lalu coba lagi.${suffix}`,
    };
  }
  if (isGeminiQuotaError(err)) {
    return {
      status: 429,
      error: `Batas permintaan AI sementara penuh. Tunggu sebentar lalu coba lagi.${suffix}`,
    };
  }
  const lower = rawMsg.toLowerCase();
  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    /\b(502|504)\b/.test(lower)
  ) {
    return {
      status: 504,
      error: `Koneksi ke layanan AI terputus atau terlalu lama. Silakan coba lagi.${suffix}`,
    };
  }
  if (
    lower.includes('api key') ||
    lower.includes('incorrect api key') ||
    lower.includes('invalid_api_key') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated') ||
    /\b401\b/.test(lower)
  ) {
    return {
      status: 401,
      error: `Kunci API AI belum valid atau tidak memiliki izin akses.${suffix}`,
    };
  }
  console.error('[AI API unexpected error]:', rawMsg);
  return {
    status: 500,
    error: `${fallback}${suffix}`,
  };
}

async function callOpenAiChatCompletion(options: {
  model: string;
  systemInstruction?: string;
  prompt: string;
  imageDataUrl?: string;
  jsonMode?: boolean;
  apiKey?: string;
}): Promise<string> {
  const apiKey = (options.apiKey || process.env.OPENAI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('401 invalid_api_key OPENAI_API_KEY is not configured');
  }

  const messages: Array<{
    role: 'system' | 'user';
    content:
      | string
      | Array<
          | { type: 'text'; text: string }
          | { type: 'image_url'; image_url: { url: string } }
        >;
  }> = [];

  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }

  if (options.imageDataUrl) {
    messages.push({
      role: 'user',
      content: [
        { type: 'text', text: options.prompt },
        { type: 'image_url', image_url: { url: options.imageDataUrl } },
      ],
    });
  } else {
    messages.push({ role: 'user', content: options.prompt });
  }

  const body: Record<string, unknown> = {
    model: options.model,
    messages,
    temperature: 0.4,
  };

  if (options.jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) {
      await sleepMs(1200);
    }

    const resp = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });

    const rawRespText = await resp.text();
    if (!resp.ok) {
      let errMsg = `HTTP ${resp.status}`;
      try {
        const parsedErr = JSON.parse(rawRespText) as {
          error?: { message?: string; code?: string; type?: string };
        };
        const parts = [
          String(resp.status),
          parsedErr.error?.code || parsedErr.error?.type || '',
          parsedErr.error?.message || '',
        ].filter(Boolean);
        if (parts.length > 0) errMsg = parts.join(' ');
      } catch {
        // keep fallback errMsg
      }
      if (attempt === 0 && (resp.status === 503 || resp.status === 429)) {
        continue;
      }
      throw new Error(errMsg);
    }

    const parsed = JSON.parse(rawRespText) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    return (parsed.choices?.[0]?.message?.content || '').trim();
  }

  throw new Error('Gagal menghubungi layanan OpenAI.');
}

async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedTokenUser | null> {
  if (!firebaseApiKey || !idToken) return null;
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user.emailVerified) {
      return null;
    }
    return {
      localId: user.localId,
      email: user.email.toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

function parseImageDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType, data: match[2] };
}

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

function parsePdfDataUrl(
  dataUrl: string
): { mimeType: 'application/pdf'; data: string; bytes: Uint8Array } | null {
  const match = dataUrl.match(/^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) return null;
  const base64Data = match[1];
  const buf = Buffer.from(base64Data, 'base64');
  if (buf.length === 0 || buf.length > MAX_PDF_BYTES) {
    return null;
  }
  if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return null;
  }
  return {
    mimeType: 'application/pdf',
    data: base64Data,
    bytes: new Uint8Array(buf),
  };
}

async function extractPdfContent(
  bytes: Uint8Array
): Promise<{ totalPages: number; text: string }> {
  const { extractText } = await import('unpdf');
  const result = await extractText(bytes, { mergePages: true });
  const rawText = Array.isArray(result.text) ? result.text.join('\n\n') : String(result.text || '');
  const normalizedText = rawText
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 30000);
  return {
    totalPages: Number(result.totalPages) || 0,
    text: normalizedText,
  };
}

function sanitizeSvg(raw: string): string | null {
  const svgMatch = raw.match(/<svg[\s\S]*?<\/svg>/i);
  if (!svgMatch) return null;
  let svg = svgMatch[0];
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<(iframe|object|embed|link|meta)[^>]*>([\s\S]*?<\/\1>)?/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '');

  if (!/xmlns=/.test(svg)) {
    svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  }
  return svg;
}

function normalizeQuestionTextKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function jaccardSimilarity(a: string, b: string): number {
  const wordsA = new Set(normalizeQuestionTextKey(a).split(' ').filter((w) => w.length > 2));
  const wordsB = new Set(normalizeQuestionTextKey(b).split(' ').filter((w) => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let intersect = 0;
  wordsA.forEach((w) => {
    if (wordsB.has(w)) intersect += 1;
  });
  return intersect / (wordsA.size + wordsB.size - intersect);
}

function getOptionCountForLevel(level: string): 3 | 4 | 5 {
  const upper = String(level || '').toUpperCase();
  if (/\bSD\b/.test(upper)) return 3;
  if (/\b(?:SMA|SMK)\b/.test(upper)) return 5;
  if (/\bSMP\b/.test(upper)) return 4;
  return 4;
}

function sanitizeNormalizedQuestion(
  q: RawQuestion,
  fallbackType: string,
  fallbackDiff: string,
  includeExplanation: boolean,
  existingTexts: string[],
  seenDraftTexts: string[],
  targetOptionCount: 3 | 4 | 5 = 4
) {
  const qType = VALID_QUESTION_TYPES.has(String(q.question_type || ''))
    ? String(q.question_type)
    : fallbackType;
  const difficulty = VALID_DIFFICULTIES.has(String(q.difficulty || '').toLowerCase())
    ? String(q.difficulty).toLowerCase()
    : fallbackDiff;
  const questionText = String(q.question_text || '').trim();
  const bloomLevel = String(
    q.bloom_level || (difficulty === 'mudah' ? 'C2' : difficulty === 'sedang' ? 'C3' : 'C4')
  ).trim();
  const specificIndicator = String(q.specific_indicator || '').trim();
  const explanation = includeExplanation ? String(q.explanation || '').trim() : '';
  const scoringGuideline =
    String(q.scoring_guideline || '').trim() ||
    (qType === 'essay'
      ? 'Skor maksimal sesuai kelengkapan langkah penyelesaian.'
      : 'Skor 1 jika benar, 0 jika salah.');

  let options: Array<{ option_label: string; option_text: string }> = [];
  let correctAnswer = String(q.correct_answer || '').trim();
  const warnings: string[] = [];

  const letters = ['A', 'B', 'C', 'D', 'E'].slice(0, targetOptionCount);
  const maxOptionLetter = letters[letters.length - 1] || 'D';
  const allowedLetters = new Set(letters);
  const rawOptions = Array.isArray(q.options) ? q.options : [];

  if (qType === 'multiple_choice' || qType === 'complex_multiple_choice') {
    options = rawOptions.slice(0, targetOptionCount).map((opt, idx) => ({
      option_label: letters[idx] || String(idx + 1),
      option_text: String(opt?.option_text || opt?.option_label || '')
        .replace(/^[A-Ea-e][.)]\s*/, '')
        .trim(),
    }));
    while (options.length < targetOptionCount) {
      options.push({
        option_label: letters[options.length],
        option_text: '',
      });
    }
    if (qType === 'multiple_choice') {
      const letterRegex = new RegExp(`[A-${maxOptionLetter}]`);
      const firstLetter = correctAnswer.toUpperCase().match(letterRegex);
      correctAnswer = firstLetter ? firstLetter[0] : 'A';
    } else {
      const found = Array.from(
        new Set(
          correctAnswer
            .toUpperCase()
            .split(/[,;\s|]+/)
            .map((s) => s.replace(/[^A-E]/g, ''))
            .filter((ch) => allowedLetters.has(ch))
        )
      );
      correctAnswer = found.length > 0 ? found.join(',') : 'A,B';
    }
    if (options.some((o) => !o.option_text)) {
      warnings.push('Ada opsi jawaban yang masih kosong.');
    }
  } else if (qType === 'true_false') {
    options = [
      { option_label: 'Benar', option_text: 'Benar' },
      { option_label: 'Salah', option_text: 'Salah' },
    ];
    correctAnswer = /salah|false/i.test(correctAnswer) ? 'Salah' : 'Benar';
  } else if (qType === 'matching') {
    options = rawOptions.slice(0, 6).map((opt, idx) => ({
      option_label: String(opt?.option_label || `Premis ${idx + 1}`).trim(),
      option_text: String(opt?.option_text || '').trim(),
    }));
    if (options.length < 2) {
      warnings.push('Pasangan menjodohkan minimal 2 pasang.');
    }
    correctAnswer = JSON.stringify(
      options.map((o) => ({ left: o.option_label, right: o.option_text }))
    );
  } else {
    options = [];
    if (!correctAnswer) {
      warnings.push('Kunci/rubrik jawaban masih kosong.');
    }
  }

  if (questionText.length < 10) {
    warnings.push('Teks pertanyaan terlalu singkat.');
  }

  const isDuplicateExisting = existingTexts.some((t) => jaccardSimilarity(t, questionText) >= 0.72);
  const isDuplicateDraft = seenDraftTexts.some((t) => jaccardSimilarity(t, questionText) >= 0.72);
  if (isDuplicateExisting || isDuplicateDraft) {
    warnings.push('Pertanyaan mirip dengan soal lain, mohon periksa ulang.');
  }

  if (questionText) {
    seenDraftTexts.push(questionText);
  }

  return {
    type: qType,
    difficulty,
    bloom_level: bloomLevel,
    specific_indicator: specificIndicator,
    question_text: questionText,
    options,
    correct_answer: correctAnswer,
    explanation,
    scoring_guideline: scoringGuideline,
    needs_image: Boolean(q.needs_image),
    image_prompt: String(q.image_prompt || '').trim(),
    quality_warnings: warnings,
    status: warnings.length > 0 ? 'needs_revision' : 'draft',
  };
}

export function createApiApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (req, res) => {
    const { geminiKey, openaiKey } = getRequestAiKeys(req);
    const geminiReady = Boolean(geminiKey);
    const openaiReady = Boolean(openaiKey);
    res.json({
      ok: true,
      server_ready: geminiReady || openaiReady,
      gemini_ready: geminiReady,
      openai_ready: openaiReady,
    });
  });

  app.get('/api/ai/models', (req, res) => {
    const { geminiKey, openaiKey } = getRequestAiKeys(req);
    const geminiReady = Boolean(geminiKey);
    const openaiReady = Boolean(openaiKey);
    res.json({
      server_ready: geminiReady || openaiReady,
      gemini_ready: geminiReady,
      openai_ready: openaiReady,
      illustration_available: geminiReady || openaiReady,
      available_models: [
        {
          id: 'gemini-3.1-flash-lite',
          provider: 'gemini',
          label: 'Gemini 3.1 Flash Lite (Super Cepat · Disarankan)',
          description:
            'Mode instan tanpa jeda berpikir panjang (1–3 detik), ideal untuk komposisi banyak tipe soal.',
          available: geminiReady,
        },
        {
          id: 'gemini-4-hydrogen',
          provider: 'gemini',
          label: 'Gemini 4 Hydrogen (Analisis Mendalam)',
          description:
            'Cocok untuk soal HOTS kompleks atau pembacaan diagram gambar mendetail.',
          available: geminiReady,
        },
        {
          id: 'gpt-4o-mini',
          provider: 'openai',
          label: 'OpenAI GPT-4o Mini (Cepat & Ekonomis)',
          description:
            'Model OpenAI responsif dan hemat biaya untuk menyusun berbagai tipe soal terstruktur.',
          available: openaiReady,
        },
        {
          id: 'gpt-4o',
          provider: 'openai',
          label: 'OpenAI GPT-4o (Analisis & HOTS)',
          description:
            'Model unggulan OpenAI untuk soal HOTS, stimulus panjang, dan analisis gambar referensi.',
          available: openaiReady,
        },
      ],
    });
  });

  app.post('/api/extract-pdf', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !(await verifyFirebaseIdToken(token))) {
        res.status(401).json({ error: 'Sesi login valid diperlukan.' });
        return;
      }

      const body = req.body as Record<string, unknown>;
      const pdfDataUrl = typeof body.pdfDataUrl === 'string' ? body.pdfDataUrl.trim() : '';
      const parsedPdf = pdfDataUrl ? parsePdfDataUrl(pdfDataUrl) : null;
      if (!parsedPdf) {
        res.status(400).json({
          error: 'File harus berupa dokumen PDF yang valid dengan ukuran maksimal 5 MB.',
        });
        return;
      }

      const extracted = await extractPdfContent(parsedPdf.bytes);
      res.json({
        totalPages: extracted.totalPages,
        text: extracted.text,
        charCount: extracted.text.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal membaca isi file PDF.';
      console.error('PDF extraction error:', message);
      res.status(400).json({
        error:
          'File PDF tidak dapat diproses (pastikan PDF tidak terenkripsi password dan tidak rusak).',
      });
    }
  });

  app.post('/api/suggest-indicator', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !(await verifyFirebaseIdToken(token))) {
        res.status(401).json({ error: 'Sesi login valid diperlukan.' });
        return;
      }

      const { geminiKey, openaiKey } = getRequestAiKeys(req);
      const body = req.body as Record<string, unknown>;
      const subjectName = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
      const level = typeof body.level === 'string' ? body.level.trim() : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      const sourcePdfText =
        typeof body.sourcePdfText === 'string' ? body.sourcePdfText.trim().slice(0, 12000) : '';
      const curriculum =
        typeof body.curriculum === 'string' ? body.curriculum.trim().slice(0, 80) : 'Kurikulum Merdeka';
      const language = body.language === 'en' ? 'en' : 'id';
      const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';

      const useOpenAi =
        ALLOWED_OPENAI_MODELS.has(requestedModel) || (!geminiKey && Boolean(openaiKey));

      if (useOpenAi && !openaiKey) {
        res.status(503).json({
          error: 'Kunci API OpenAI belum dikonfigurasi di Settings > Secrets (OPENAI_API_KEY).',
        });
        return;
      }
      if (!useOpenAi && !geminiKey) {
        res.status(503).json({
          error:
            'Kunci API Gemini (GEMINI_API_KEY) atau OpenAI (OPENAI_API_KEY) belum dikonfigurasi di Settings > Secrets.',
        });
        return;
      }

      if (subjectName.length < 2 || (topic.length < 2 && sourcePdfText.length < 20)) {
        res.status(400).json({ error: 'Mata pelajaran dan topik atau materi PDF wajib diisi.' });
        return;
      }

      const prompt =
        language === 'en'
          ? `Write 2 concise, measurable Learning Objective / Question Indicators in English for:\n- Subject: ${subjectName}\n- Level: ${level}\n- Curriculum: ${curriculum}\n${topic ? `- Topic: ${topic}\n` : ''}${sourcePdfText ? `- Source PDF Excerpt:\n"""\n${sourcePdfText}\n"""\n` : ''}Start directly with "Students will be able to..." without markdown bullets.`
          : `Buatkan 2 kalimat singkat Indikator Pencapaian / Tujuan Pembelajaran yang terukur dalam bahasa Indonesia baku untuk:\n- Mata Pelajaran: ${subjectName}\n- Jenjang & Kelas: ${level}\n- Kurikulum: ${curriculum}\n${topic ? `- Materi Pokok: ${topic}\n` : ''}${sourcePdfText ? `- Kutipan Materi PDF:\n"""\n${sourcePdfText}\n"""\n` : ''}Mulai langsung dengan "Peserta didik mampu..." tanpa bullet markdown atau kata pengantar.`;

      let indicator = '';
      if (useOpenAi) {
        const openAiModel = ALLOWED_OPENAI_MODELS.has(requestedModel) ? requestedModel : 'gpt-4o-mini';
        indicator = await callOpenAiChatCompletion({
          model: openAiModel,
          prompt,
          apiKey: openaiKey,
        });
      } else {
        const result = await generateGeminiWithRetryAndFallback({
          apiKey: geminiKey,
          primaryModel: 'gemini-3.1-flash-lite',
          contents: prompt,
          buildConfig: (m) => buildModelConfig(m),
        });
        indicator = result.text.trim();
      }

      if (!indicator) {
        res.status(502).json({ error: 'Gagal membuat saran indikator.' });
        return;
      }

      res.json({ indicator });
    } catch (err) {
      const formatted = formatGeminiApiError(err, 'Gagal membuat saran indikator.');
      res.status(formatted.status).json({ error: formatted.error });
    }
  });

  app.post('/api/suggest-stimulus', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !(await verifyFirebaseIdToken(token))) {
        res.status(401).json({ error: 'Sesi login valid diperlukan.' });
        return;
      }

      const { geminiKey, openaiKey } = getRequestAiKeys(req);
      const body = req.body as Record<string, unknown>;
      const subjectName = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
      const level = typeof body.level === 'string' ? body.level.trim() : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      const stimulusHint = typeof body.stimulusHint === 'string' ? body.stimulusHint.trim() : '';
      const questionContext =
        typeof body.questionContext === 'string' ? body.questionContext.trim().slice(0, 1000) : '';
      const sourcePdfText =
        typeof body.sourcePdfText === 'string' ? body.sourcePdfText.trim().slice(0, 12000) : '';
      const language = body.language === 'en' ? 'en' : 'id';
      const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';

      const useOpenAi =
        ALLOWED_OPENAI_MODELS.has(requestedModel) || (!geminiKey && Boolean(openaiKey));

      if (useOpenAi && !openaiKey) {
        res.status(503).json({
          error: 'Kunci API OpenAI belum dikonfigurasi di Settings > Secrets (OPENAI_API_KEY).',
        });
        return;
      }
      if (!useOpenAi && !geminiKey) {
        res.status(503).json({
          error:
            'Kunci API Gemini (GEMINI_API_KEY) atau OpenAI (OPENAI_API_KEY) belum dikonfigurasi di Settings > Secrets.',
        });
        return;
      }

      if (
        subjectName.length < 2 ||
        (!topic && !stimulusHint && !questionContext && sourcePdfText.length < 20)
      ) {
        res.status(400).json({ error: 'Mata pelajaran dan topik/ide stimulus atau PDF wajib diisi.' });
        return;
      }

      const prompt =
        language === 'en'
          ? `Create a rich, realistic 1-2 paragraph exam stimulus (reading passage, real-world scenario, or structured data case) in English for:\n- Subject: ${subjectName}\n- Level: ${level}\n- Topic: ${topic || stimulusHint || 'General'}\n${stimulusHint ? `- Focus idea: ${stimulusHint}` : ''}\n${sourcePdfText ? `- Source PDF Material (base the stimulus on this material):\n"""\n${sourcePdfText}\n"""` : ''}\n${questionContext ? `- Question stem to support (provide context/data needed to analyze this question WITHOUT giving away the direct answer and WITHOUT repeating the question sentence):\n"""\n${questionContext}\n"""` : ''}\nProvide ONLY the stimulus text without question items or preamble.`
          : `Buatkan 1–2 paragraf stimulus soal kontekstual (berupa wacana singkat, studi kasus nyata, atau data ringkas) dalam bahasa Indonesia baku untuk:\n- Mata Pelajaran: ${subjectName}\n- Jenjang & Kelas: ${level}\n- Topik / Materi: ${topic || stimulusHint || 'Umum'}\n${stimulusHint ? `- Ide fokus stimulus: ${stimulusHint}` : ''}\n${sourcePdfText ? `- Materi PDF Sumber (jadikan dasar penyusunan stimulus):\n"""\n${sourcePdfText}\n"""` : ''}\n${questionContext ? `- Konteks butir soal yang perlu didukung (sediakan latar cerita, kasus, atau data yang relevan untuk soal berikut TANPA membocorkan jawaban langsung dan TANPA mengulang kalimat pertanyaan):\n"""\n${questionContext}\n"""` : ''}\nTuliskan LANGSUNG teks stimulusnya saja tanpa butir pertanyaan dan tanpa kata pengantar.`;

      let stimulusText = '';
      if (useOpenAi) {
        const openAiModel = ALLOWED_OPENAI_MODELS.has(requestedModel) ? requestedModel : 'gpt-4o-mini';
        stimulusText = await callOpenAiChatCompletion({
          model: openAiModel,
          prompt,
          apiKey: openaiKey,
        });
      } else {
        const result = await generateGeminiWithRetryAndFallback({
          apiKey: geminiKey,
          primaryModel: 'gemini-3.1-flash-lite',
          contents: prompt,
          buildConfig: (m) => buildModelConfig(m),
        });
        stimulusText = result.text.trim();
      }

      if (!stimulusText) {
        res.status(502).json({ error: 'Gagal membuat stimulus soal.' });
        return;
      }

      res.json({ stimulus: stimulusText.slice(0, 4000) });
    } catch (err) {
      const formatted = formatGeminiApiError(err, 'Gagal membuat stimulus soal.');
      res.status(formatted.status).json({ error: formatted.error });
    }
  });

type IllustrationStyle = 'auto' | 'cartoon' | 'diagram';

const GEMINI_IMAGE_MODELS = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image-preview'] as const;

function shouldUseDiagramSvg(
  promptDesc: string,
  questionText: string,
  subjectName: string,
  style: IllustrationStyle
): boolean {
  if (style === 'diagram') return true;
  if (style === 'cartoon') return false;

  const combined = `${promptDesc} ${questionText} ${subjectName}`.toLowerCase();
  const hasNarrativeOrScene =
    /\b(kartun|komik|animasi|cerita|adegan|tokoh|karakter|orang|anak|siswa|siswi|guru|ibu|ayah|wanita|pria|laki-laki|perempuan|sepatu|baju|pakaian|lumpur|tanah|rumah|halaman|pohon|hewan|binatang|kucing|anjing|burung|ikan|tumbuhan|bunga|suasana|wajah|ekspresi|berjalan|berlari|bermain|panel|gambar\s*1|gambar\s*2|cartoon|comic|story|character|scene)\b/i.test(
      combined
    );
  if (hasNarrativeOrScene) return false;

  const isExactDiagram =
    /\b(grafik|kurva|koordinat|kartesius|diagram\s+venn|diagram\s+batang|diagram\s+lingkaran|pie\s+chart|bar\s+chart|histogram|rangkaian\s+listrik|resistor|kapasitor|segitiga|trapesium|jajargenjang|belah\s+ketupat|lingkaran|kubus|balok|prisma|limas|tabung|kerucut|bola|sudut|vektor|garis\s+bilangan|sumbu\s*[xy]|katrol|tuas|bidang\s+miring|jangka\s+sorong|mikrometer|termometer)\b/i.test(
      combined
    );
  return isExactDiagram;
}

function buildCartoonRasterPrompt(params: {
  promptDesc: string;
  questionText: string;
  subjectName: string;
}): string {
  const { promptDesc, questionText, subjectName } = params;
  const combined = `${promptDesc} ${questionText}`.toLowerCase();
  const isComparison =
    /\b(gambar\s*1|gambar\s*2|panel\s*1|panel\s*2|sebelum|sesudah|perbandingan|bandingkan|dibandingkan|vs\.?|berbeda|dua\s+kondisi|dua\s+keadaan)\b/i.test(
      combined
    );

  return [
    'Create a clean, detailed, expressive 2D educational textbook cartoon illustration (modern clean anime/storybook line-art style with crisp dark outlines, soft cel-shading, warm natural colors, expressive faces, natural body proportions, and rich environment details like sky, grass, trees, houses, roads, puddles, or classroom props as relevant).',
    isComparison
      ? 'Compose the image as two neat side-by-side rounded white-framed panels (left and right) clearly contrasting the two conditions/scenarios described, keeping consistent character appearance across both panels.'
      : 'Compose a single clear, well-framed scene centered on a clean bright background ready for printing on exam paper.',
    'Keep the image clean and uncluttered: DO NOT add quiz question text, answer choices, formulas, spoilers, watermarks, or gibberish text labels.',
    subjectName ? `Subject context: ${subjectName}.` : '',
    promptDesc ? `Scene description: ${promptDesc}` : '',
    questionText ? `Question context (illustrate visually without revealing the answer): ${questionText}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

function isInvalidApiKeyError(err: unknown): boolean {
  const lower = extractErrorMessageText(err).toLowerCase();
  return (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('incorrect api key') ||
    lower.includes('invalid_api_key') ||
    lower.includes('unauthenticated') ||
    /\b401\b/.test(lower)
  );
}

async function generateGeminiRasterIllustration(params: {
  apiKey: string;
  prompt: string;
}): Promise<{ dataUrl: string; modelUsed: string }> {
  const aiClient = getAiClient(params.apiKey);
  let lastErr: unknown = null;

  for (const model of GEMINI_IMAGE_MODELS) {
    try {
      const response = await aiClient.models.generateContent({
        model,
        contents: params.prompt,
        config: {
          responseModalities: ['IMAGE'],
          imageConfig: {
            aspectRatio: '16:9',
          },
        },
      });
      const parts = response.candidates?.[0]?.content?.parts || [];
      for (const part of parts) {
        const inline = part.inlineData;
        if (inline?.data && inline?.mimeType && inline.mimeType.startsWith('image/')) {
          return {
            dataUrl: `data:${inline.mimeType};base64,${inline.data}`,
            modelUsed: model,
          };
        }
      }
      lastErr = new Error(`Model ${model} tidak mengembalikan data gambar.`);
    } catch (err) {
      if (isInvalidApiKeyError(err)) {
        throw err;
      }
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gagal menghasilkan gambar kartun Gemini.');
}

async function generateOpenAiRasterIllustration(params: {
  apiKey: string;
  prompt: string;
}): Promise<{ dataUrl: string; modelUsed: string }> {
  const attempts: Array<{
    model: string;
    body: Record<string, unknown>;
  }> = [
    {
      model: 'gpt-image-1',
      body: {
        model: 'gpt-image-1',
        prompt: params.prompt,
        n: 1,
        size: '1536x1024',
        quality: 'medium',
        output_format: 'jpeg',
      },
    },
    {
      model: 'dall-e-3',
      body: {
        model: 'dall-e-3',
        prompt: params.prompt,
        n: 1,
        size: '1792x1024',
        quality: 'standard',
        response_format: 'b64_json',
      },
    },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    try {
      const resp = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(attempt.body),
        signal: AbortSignal.timeout(90_000),
      });
      const rawText = await resp.text();
      if (!resp.ok) {
        if (resp.status === 401) {
          throw new Error('401 invalid_api_key OpenAI API key tidak valid.');
        }
        throw new Error(`HTTP ${resp.status}: ${rawText.slice(0, 300)}`);
      }
      const parsed = JSON.parse(rawText) as {
        data?: Array<{ b64_json?: string; url?: string }>;
      };
      const first = parsed.data?.[0];
      if (first?.b64_json) {
        const mime = attempt.model === 'gpt-image-1' ? 'image/jpeg' : 'image/png';
        return {
          dataUrl: `data:${mime};base64,${first.b64_json}`,
          modelUsed: attempt.model,
        };
      }
      lastErr = new Error(`Model ${attempt.model} tidak mengembalikan base64 gambar.`);
    } catch (err) {
      if (isInvalidApiKeyError(err)) {
        throw err;
      }
      lastErr = err;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gagal menghasilkan gambar kartun OpenAI.');
}

async function generateSvgDiagramFallback(params: {
  useOpenAi: boolean;
  requestedModel: string;
  geminiKey: string;
  openaiKey: string;
  subjectName: string;
  promptDesc: string;
  questionText: string;
}): Promise<{ dataUrl: string; modelUsed: string }> {
  const { useOpenAi, requestedModel, geminiKey, openaiKey, subjectName, promptDesc, questionText } =
    params;
  const svgPrompt = [
    'Anda adalah ilustrator buku paket pelajaran sekolah modern. Buat tepat SATU ilustrasi bersih bergaya gambar buku pelajaran dalam format SVG murni (tanpa markdown fence, tanpa komentar atau teks di luar tag <svg>).',
    'Spesifikasi visual:',
    '- Tag akar: <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">',
    '- Latar belakang <rect width="640" height="360" fill="#ffffff"/> agar siap cetak pada kertas ujian.',
    '- Buat objek tampak seperti bentuk aslinya secara sederhana namun langsung dikenali (gunakan <path> melengkung, <polygon>, <ellipse>, <linearGradient>, dan warna natural buku pelajaran). DILARANG menggambar objek nyata (mobil, sepeda, tumbuhan, hewan, alat lab, bangunan) hanya sebagai kotak persegi panjang polos!',
    '- Misalnya: jika mobil, gambar bentuk bodi mobil yang nyata lengkap dengan atap miring, kaca jendela, lampu depan/belakang, ban dengan velg, serta permukaan jalan; jika gaya/gerak fisika, tambahkan panah vektor tegas (<marker>) dengan label besaran yang ringkas.',
    '- JANGAN menuliskan judul topik atau rumus jawaban (seperti "F = m x a") di bagian atas gambar; tampilkan hanya label besaran/keterangan singkat yang diperlukan soal.',
    '- Pastikan posisi gambar terpusat dengan proporsi besar yang pas (margin ~32px), teks label jelas (14px–16px sans-serif bold #0F172A) dan tidak saling bertumpuk.',
    '- DILARANG keras menggunakan <script>, <foreignObject>, event handler (onload/onclick), atau tautan eksternal.',
    subjectName ? `Mata Pelajaran: ${subjectName}` : '',
    promptDesc ? `Deskripsi Ilustrasi yang Diminta: ${promptDesc}` : '',
    questionText
      ? `Konteks Butir Soal (pastikan besaran/angka konsisten dan jangan membocorkan jawaban): ${questionText}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  let usedModel = 'gemini-4-hydrogen';
  let rawSvgText = '';
  if (useOpenAi) {
    usedModel = ALLOWED_OPENAI_MODELS.has(requestedModel) ? requestedModel : 'gpt-4o-mini';
    rawSvgText = await callOpenAiChatCompletion({
      model: usedModel,
      prompt: svgPrompt,
      apiKey: openaiKey,
    });
  } else {
    const aiClient = getAiClient(geminiKey);
    let response;
    try {
      response = await aiClient.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: svgPrompt,
        config: buildModelConfig('gemini-4-hydrogen'),
      });
    } catch (primaryErr) {
      if (!isGeminiQuotaError(primaryErr) && !isGeminiBusyError(primaryErr)) {
        throw primaryErr;
      }
      usedModel = 'gemini-3.1-flash-lite';
      response = await aiClient.models.generateContent({
        model: 'gemini-3.1-flash-lite',
        contents: svgPrompt,
        config: buildModelConfig('gemini-3.1-flash-lite'),
      });
    }
    rawSvgText = response.text ?? '';
  }

  const cleanSvg = sanitizeSvg(rawSvgText);
  if (!cleanSvg) {
    throw new Error('Model gagal menghasilkan ilustrasi SVG yang valid.');
  }

  return {
    dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(cleanSvg)}`,
    modelUsed: usedModel,
  };
}

  app.post('/api/generate-illustration', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !(await verifyFirebaseIdToken(token))) {
        res.status(401).json({ error: 'Sesi login valid diperlukan.' });
        return;
      }

      const { geminiKey, openaiKey } = getRequestAiKeys(req);
      const body = req.body as Record<string, unknown>;
      const promptDesc = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 2000) : '';
      const questionText =
        typeof body.question_text === 'string' ? body.question_text.trim().slice(0, 1000) : '';
      const subjectName =
        typeof body.subject_name === 'string' ? body.subject_name.trim().slice(0, 100) : '';
      const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
      const rawStyle = typeof body.style === 'string' ? body.style.trim() : 'auto';
      const style: IllustrationStyle =
        rawStyle === 'cartoon' || rawStyle === 'diagram' ? rawStyle : 'auto';

      const useOpenAi =
        ALLOWED_OPENAI_MODELS.has(requestedModel) || (!geminiKey && Boolean(openaiKey));

      if (useOpenAi && !openaiKey) {
        res.status(503).json({
          error: 'Kunci API OpenAI belum dikonfigurasi di Settings > Secrets (OPENAI_API_KEY).',
        });
        return;
      }
      if (!useOpenAi && !geminiKey) {
        res.status(503).json({
          error:
            'Kunci API Gemini (GEMINI_API_KEY) atau OpenAI (OPENAI_API_KEY) belum dikonfigurasi di Settings > Secrets.',
        });
        return;
      }

      if (!promptDesc && !questionText) {
        res.status(400).json({ error: 'Deskripsi gambar atau teks soal wajib diisi.' });
        return;
      }

      const useDiagramSvg = shouldUseDiagramSvg(promptDesc, questionText, subjectName, style);

      if (!useDiagramSvg) {
        const cartoonPrompt = buildCartoonRasterPrompt({
          promptDesc,
          questionText,
          subjectName,
        });
        try {
          const rasterResult = useOpenAi
            ? await generateOpenAiRasterIllustration({
                apiKey: openaiKey,
                prompt: cartoonPrompt,
              })
            : await generateGeminiRasterIllustration({
                apiKey: geminiKey,
                prompt: cartoonPrompt,
              });

          res.json({
            image_data_url: rasterResult.dataUrl,
            model_used: rasterResult.modelUsed,
            mode_used: 'raster',
          });
          return;
        } catch (rasterErr) {
          if (isInvalidApiKeyError(rasterErr)) {
            throw rasterErr;
          }
          console.warn(
            'Raster illustration unavailable, falling back to SVG:',
            extractErrorMessageText(rasterErr)
          );
          const svgFallback = await generateSvgDiagramFallback({
            useOpenAi,
            requestedModel,
            geminiKey,
            openaiKey,
            subjectName,
            promptDesc,
            questionText,
          });
          res.json({
            image_data_url: svgFallback.dataUrl,
            model_used: svgFallback.modelUsed,
            mode_used: 'svg',
            fallback_note:
              'Model pembuat gambar detail sedang tidak tersedia pada kuota/API Key saat ini, sehingga sementara menggunakan diagram SVG.',
          });
          return;
        }
      }

      const svgResult = await generateSvgDiagramFallback({
        useOpenAi,
        requestedModel,
        geminiKey,
        openaiKey,
        subjectName,
        promptDesc,
        questionText,
      });

      res.json({
        image_data_url: svgResult.dataUrl,
        model_used: svgResult.modelUsed,
        mode_used: 'svg',
      });
    } catch (err) {
      const formatted = formatGeminiApiError(err, 'Gagal membuat ilustrasi diagram.');
      res.status(formatted.status).json({ error: formatted.error });
    }
  });

  app.post('/api/generate-questions', async (req, res) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ error: 'Sesi login diperlukan untuk membuat soal.' });
        return;
      }

      const verifiedUser = await verifyFirebaseIdToken(token);
      if (!verifiedUser) {
        res.status(401).json({ error: 'Token autentikasi tidak valid atau sudah kedaluwarsa.' });
        return;
      }

      const { geminiKey, openaiKey } = getRequestAiKeys(req);
      const body = req.body as Record<string, unknown>;
      const rawModel = typeof body.model === 'string' ? body.model.trim() : '';
      let provider: 'gemini' | 'openai' = 'gemini';
      let requestedModel = 'gemini-3.1-flash-lite';
      if (ALLOWED_OPENAI_MODELS.has(rawModel)) {
        provider = 'openai';
        requestedModel = rawModel;
      } else if (ALLOWED_GEMINI_MODELS.has(rawModel)) {
        provider = 'gemini';
        requestedModel = rawModel;
      } else if (!geminiKey && openaiKey) {
        provider = 'openai';
        requestedModel = 'gpt-4o-mini';
      }

      if (provider === 'openai' && !openaiKey) {
        res.status(503).json({
          error: 'Kunci API OpenAI belum dikonfigurasi di Settings > Secrets (OPENAI_API_KEY).',
        });
        return;
      }
      if (provider === 'gemini' && !geminiKey) {
        res.status(503).json({
          error: 'Kunci API Gemini belum dikonfigurasi di Settings > Secrets (GEMINI_API_KEY).',
        });
        return;
      }

      const subjectName = typeof body.subjectName === 'string' ? body.subjectName.trim() : '';
      const level = typeof body.level === 'string' ? body.level.trim() : '';
      const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
      const indicator =
        typeof body.indicator === 'string' ? body.indicator.trim().slice(0, 1200) : '';
      const stimulus = typeof body.stimulus === 'string' ? body.stimulus.trim().slice(0, 4000) : '';
      const curriculum =
        typeof body.curriculum === 'string' ? body.curriculum.trim().slice(0, 80) : 'Kurikulum Merdeka';
      const language = body.language === 'en' ? 'en' : 'id';
      const includeExplanation = body.includeExplanation !== false;
      const includeImages = Boolean(body.includeImages);
      const customSystemInstruction =
        typeof body.systemInstruction === 'string' ? body.systemInstruction.trim().slice(0, 1200) : '';
      const sourceImageDataUrl =
        typeof body.sourceImageDataUrl === 'string' ? body.sourceImageDataUrl.trim() : '';
      const imageInstruction =
        typeof body.imageInstruction === 'string' ? body.imageInstruction.trim().slice(0, 400) : '';
      const sourcePdfDataUrl =
        typeof body.sourcePdfDataUrl === 'string' ? body.sourcePdfDataUrl.trim() : '';
      const rawSourcePdfText =
        typeof body.sourcePdfText === 'string' ? body.sourcePdfText.trim().slice(0, 30000) : '';
      const pdfInstruction =
        typeof body.pdfInstruction === 'string' ? body.pdfInstruction.trim().slice(0, 400) : '';
      const existingQuestions = Array.isArray(body.existingQuestions)
        ? body.existingQuestions.filter((q): q is string => typeof q === 'string').slice(0, 50)
        : [];

      const rawCompositions = Array.isArray(body.compositions) ? body.compositions : [];
      const compositions: CompositionInput[] = rawCompositions
        .map((c) => {
          const item = c as Partial<CompositionInput>;
          const countNum = Math.max(0, Math.min(20, Math.round(Number(item.count || 0))));
          return {
            type: VALID_QUESTION_TYPES.has(String(item.type)) ? String(item.type) : 'multiple_choice',
            count: countNum,
            difficulty: VALID_DIFFICULTIES.has(String(item.difficulty))
              ? String(item.difficulty)
              : 'sedang',
            with_stimulus: Boolean(item.with_stimulus),
          };
        })
        .filter((c) => c.count > 0);

      const totalCount = compositions.reduce((sum, c) => sum + c.count, 0);

      if (subjectName.length < 2 || subjectName.length > 100) {
        res.status(400).json({ error: 'Nama mata pelajaran harus 2–100 karakter.' });
        return;
      }
      if (level.length < 2 || level.length > 60) {
        res.status(400).json({ error: 'Jenjang pendidikan harus 2–60 karakter.' });
        return;
      }
      if (totalCount < 1 || totalCount > 20) {
        res.status(400).json({ error: 'Total jumlah soal pada komposisi harus antara 1 sampai 20.' });
        return;
      }

      const parsedImage = sourceImageDataUrl ? parseImageDataUrl(sourceImageDataUrl) : null;
      if (sourceImageDataUrl && !parsedImage) {
        res.status(400).json({ error: 'Format gambar referensi harus PNG, JPEG, WEBP, atau GIF.' });
        return;
      }

      const parsedPdf = sourcePdfDataUrl ? parsePdfDataUrl(sourcePdfDataUrl) : null;
      if (sourcePdfDataUrl && !parsedPdf) {
        res.status(400).json({
          error: 'Format dokumen harus PDF yang valid dengan ukuran maksimal 5 MB.',
        });
        return;
      }

      let extractedPdfText = rawSourcePdfText;
      if (provider === 'openai' && parsedPdf && !extractedPdfText) {
        try {
          const extracted = await extractPdfContent(parsedPdf.bytes);
          extractedPdfText = extracted.text;
        } catch {
          res.status(400).json({
            error:
              'File PDF tidak dapat dibaca (pastikan PDF tidak terenkripsi password dan tidak rusak).',
          });
          return;
        }
      }

      if (provider === 'openai' && parsedPdf && !extractedPdfText) {
        res.status(400).json({
          error:
            'File PDF ini tidak memiliki teks yang dapat dibaca (kemungkinan berupa PDF hasil scan gambar). Gunakan model Gemini (3.1 Flash Lite / 4 Hydrogen) untuk membaca PDF scan, atau unggah halaman sebagai gambar.',
        });
        return;
      }

      if (!topic && !indicator && !stimulus && !parsedImage && !parsedPdf && !extractedPdfText) {
        res.status(400).json({
          error:
            'Isi Materi / Topik Pokok, Indikator, Stimulus, atau unggah Gambar / PDF Materi terlebih dahulu.',
        });
        return;
      }

      const hasContextualStimulusTypes = compositions.some((c) => c.with_stimulus);
      const targetOptionCount = getOptionCountForLevel(level);
      const maxOptionLetter = targetOptionCount === 3 ? 'C' : targetOptionCount === 5 ? 'E' : 'D';
      const optionLettersQuoted = ['A', 'B', 'C', 'D', 'E']
        .slice(0, targetOptionCount)
        .map((l) => `"${l}"`)
        .join(',');

      const compositionSummary = compositions
        .map(
          (c, i) =>
            `${i + 1}. question_type="${c.type}" (${TYPE_LABEL_MAP[c.type] || c.type}): tepat ${c.count} butir, tingkat kesulitan "${c.difficulty}", format stimulus: ${
              c.with_stimulus
                ? 'WAJIB DENGAN STIMULUS KONTEKSTUAL (awali question_text dengan wacana/studi kasus/data nyata 3–5 kalimat + "\\n\\n" + kalimat pertanyaan analitis)'
                : 'Pertanyaan langsung/ringkas tanpa wacana panjang'
            }`
        )
        .join('\n');

      const systemInstruction = [
        'Anda adalah pakar penyusun instrumen asesmen pendidikan profesional (CBT & AKM).',
        language === 'en'
          ? 'Write all question stems, options, answers, explanations, and scoring rubrics in clear, academic English.'
          : 'Gunakan bahasa Indonesia baku sesuai EYD/PUEBI, kecuali untuk mata pelajaran bahasa asing.',
        'Aturan ketat setiap question_type:',
        `- "multiple_choice": wajib TEPAT ${targetOptionCount} opsi (${optionLettersQuoted}), correct_answer HANYA 1 huruf ("A"-"${maxOptionLetter}").`,
        `- "complex_multiple_choice": wajib TEPAT ${targetOptionCount} opsi (${optionLettersQuoted}) dengan minimal 2 jawaban benar, correct_answer dipisah koma tanpa spasi misal "A,C".`,
        '- "true_false": wajib options=[{"option_label":"Benar","option_text":"Benar"},{"option_label":"Salah","option_text":"Salah"}], correct_answer="Benar" atau "Salah".',
        '- "matching": wajib 3-4 pasangan pada options dengan option_label=premis kiri dan option_text=pasangan kanan benar; correct_answer adalah JSON string [{"left":"...","right":"..."}].',
        '- "short_answer": options=[], correct_answer=jawaban singkat pasti.',
        '- "essay": options=[], correct_answer=kunci/poin jawaban lengkap.',
        hasContextualStimulusTypes
          ? [
              'Aturan WAJIB Stimulus Kontekstual (AKM & Situasi Nyata):',
              '- Untuk setiap tipe soal yang ditandai WAJIB DENGAN STIMULUS KONTEKSTUAL, DILARANG menghasilkan pertanyaan pendek 1–2 kalimat saja.',
              '- Format field "question_text" WAJIB memiliki 2 bagian yang dipisahkan baris kosong ("\\n\\n"):',
              '  1) Bagian Stimulus (3–5 kalimat informatif): wacana autentik, studi kasus kehidupan sehari-hari, fenomena alam/sosial, cuplikan teks, atau data pengamatan/angka nyata.',
              '  2) Bagian Pertanyaan: pokok soal analitis yang langsung merujuk dan memanfaatkan informasi pada stimulus tersebut.',
              '- Variasikan konteks stimulus antarbutir agar setiap soal terasa kaya dan kontekstual.',
            ].join('\n')
          : '',
        'Isi field bloom_level (C1..C6), specific_indicator (indikator spesifik butir soal untuk kisi-kisi), dan scoring_guideline (pedoman penskoran).',
        includeImages && !parsedImage
          ? 'Jika sebuah soal sangat terbantu dengan diagram/bangun/grafik/rangkaian, set needs_image=true dan isi image_prompt dengan deskripsi diagram singkat.'
          : 'Set needs_image=false dan image_prompt="".',
        customSystemInstruction ? `Pedoman tambahan lembaga: ${customSystemInstruction}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const promptText = [
        `Susun tepat ${totalCount} butir soal ujian dengan spesifikasi berikut:`,
        `- Mata Pelajaran: ${subjectName}`,
        `- Jenjang & Kelas: ${level}`,
        `- Kurikulum: ${curriculum}`,
        topic ? `- Materi / Topik Pokok: ${topic}` : '',
        indicator ? `- Indikator / Tujuan Pembelajaran: ${indicator}` : '',
        stimulus
          ? `- Stimulus / Wacana Acuan Bersama (jadikan dasar soal; untuk tipe yang ditandai WAJIB DENGAN STIMULUS KONTEKSTUAL, kembangkan konteksnya secara utuh di dalam question_text):\n"""\n${stimulus}\n"""`
          : '',
        parsedImage
          ? `- Gambar Referensi Terlampir: Analisis gambar terlampir secara teliti untuk menyusun soal.${
              imageInstruction ? ` Fokus khusus dari gambar: ${imageInstruction}` : ''
            }`
          : '',
        parsedPdf || extractedPdfText
          ? `- Dokumen Materi PDF Terlampir: Susun soal berdasarkan materi dalam dokumen PDF berikut.${
              pdfInstruction ? ` Fokus khusus dari PDF: ${pdfInstruction}` : ''
            }${
              provider === 'openai' || !parsedPdf
                ? `\n"""\n${extractedPdfText}\n"""`
                : ' (Lihat berkas PDF terlampir secara lengkap.)'
            }`
          : '',
        `\nKomposisi WAJIB TEPAT (total ${totalCount} soal, sesuai urutan):\n${compositionSummary}`,
        existingQuestions.length > 0
          ? `\nHindari mengulang atau meniru soal-soal yang sudah ada:\n${existingQuestions
              .slice(0, 12)
              .map((q) => `- ${q.slice(0, 120)}`)
              .join('\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      let rawOutputText = '{}';

      if (provider === 'openai') {
        const openAiJsonContract = [
          'KELUARAN WAJIB berupa satu objek JSON valid (tanpa markdown fence) dengan struktur persis:',
          '{',
          '  "questions": [',
          '    {',
          '      "question_type": "multiple_choice | complex_multiple_choice | true_false | matching | short_answer | essay",',
          '      "difficulty": "mudah | sedang | sulit | hots",',
          '      "bloom_level": "C1..C6",',
          '      "specific_indicator": "string",',
          '      "question_text": "string",',
          '      "options": [{ "option_label": "string", "option_text": "string" }],',
          '      "correct_answer": "string",',
          '      "explanation": "string",',
          '      "scoring_guideline": "string",',
          '      "needs_image": false,',
          '      "image_prompt": ""',
          '    }',
          '  ]',
          '}',
        ].join('\n');

        rawOutputText = await callOpenAiChatCompletion({
          model: requestedModel,
          systemInstruction: `${systemInstruction}\n\n${openAiJsonContract}`,
          prompt: promptText,
          imageDataUrl: parsedImage
            ? `data:${parsedImage.mimeType};base64,${parsedImage.data}`
            : undefined,
          jsonMode: true,
          apiKey: openaiKey,
        });
      } else {
        const geminiParts: Array<
          | { inlineData: { mimeType: string; data: string } }
          | { text: string }
        > = [];
        if (parsedImage) {
          geminiParts.push({
            inlineData: {
              mimeType: parsedImage.mimeType,
              data: parsedImage.data,
            },
          });
        }
        if (parsedPdf) {
          geminiParts.push({
            inlineData: {
              mimeType: parsedPdf.mimeType,
              data: parsedPdf.data,
            },
          });
        }
        geminiParts.push({ text: promptText });

        const contentsPayload =
          geminiParts.length > 1 ? { parts: geminiParts } : promptText;

        const result = await generateGeminiWithRetryAndFallback({
          apiKey: geminiKey,
          primaryModel: requestedModel,
          contents: contentsPayload,
          buildConfig: (modelId) => ({
            systemInstruction,
            ...buildModelConfig(modelId),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                questions: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question_type: { type: Type.STRING },
                      difficulty: { type: Type.STRING },
                      bloom_level: { type: Type.STRING },
                      specific_indicator: { type: Type.STRING },
                      question_text: { type: Type.STRING },
                      options: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            option_label: { type: Type.STRING },
                            option_text: { type: Type.STRING },
                          },
                          required: ['option_label', 'option_text'],
                        },
                      },
                      correct_answer: { type: Type.STRING },
                      explanation: { type: Type.STRING },
                      scoring_guideline: { type: Type.STRING },
                      needs_image: { type: Type.BOOLEAN },
                      image_prompt: { type: Type.STRING },
                    },
                    required: [
                      'question_type',
                      'difficulty',
                      'bloom_level',
                      'specific_indicator',
                      'question_text',
                      'options',
                      'correct_answer',
                      'explanation',
                      'scoring_guideline',
                      'needs_image',
                      'image_prompt',
                    ],
                  },
                },
              },
              required: ['questions'],
            },
          }),
        });
        requestedModel = result.modelUsed;
        rawOutputText = result.text || '{}';
      }

      const cleanedRawText = rawOutputText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      let parsed: { questions?: RawQuestion[] };
      try {
        parsed = JSON.parse(cleanedRawText) as { questions?: RawQuestion[] };
      } catch {
        res.status(502).json({
          error: 'Format keluaran model AI tidak berupa JSON valid. Silakan klik Buat Soal sekali lagi.',
        });
        return;
      }

      const rawList = Array.isArray(parsed.questions) ? parsed.questions.slice(0, 20) : [];

      if (rawList.length === 0) {
        res.status(502).json({ error: 'Model AI tidak menghasilkan butir soal. Silakan coba lagi.' });
        return;
      }

      const slotSequence: Array<{ type: string; difficulty: string }> = [];
      for (const comp of compositions) {
        for (let i = 0; i < comp.count; i += 1) {
          slotSequence.push({ type: comp.type, difficulty: comp.difficulty });
        }
      }

      const seenDraftTexts: string[] = [];
      const normalized = rawList.map((rawQ, idx) => {
        const slot =
          slotSequence[idx] || slotSequence[0] || { type: 'multiple_choice', difficulty: 'sedang' };
        return sanitizeNormalizedQuestion(
          rawQ,
          slot.type,
          slot.difficulty,
          includeExplanation,
          existingQuestions,
          seenDraftTexts,
          targetOptionCount
        );
      });

      res.json({
        questions: normalized,
        provider,
        model_used: requestedModel,
        usage_estimate: `${normalized.length} soal (${requestedModel})`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat soal.';
      console.error('AI question generation error:', message);
      const formatted = formatGeminiApiError(err, 'Terjadi kesalahan saat membuat soal.');
      res.status(formatted.status).json({ error: formatted.error });
    }
  });

  app.use('/api', (req, res, next) => {
    if (req.method === 'OPTIONS') {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use('/api', (req, res) => {
    console.warn(`[API 404] ${req.method} ${req.originalUrl}`);
    res.status(404).json({
      error: `Endpoint API tidak ditemukan (${req.method} ${req.originalUrl}).`,
    });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (req.path.startsWith('/api')) {
        const errObj = err as { status?: number; statusCode?: number; type?: string; message?: string };
        const status = errObj?.status || errObj?.statusCode || 500;
        const message =
          errObj?.type === 'entity.too.large' || status === 413
            ? 'Ukuran data atau gambar lampiran melebihi batas (maksimal 15 MB).'
            : errObj?.type === 'entity.parse.failed'
              ? 'Format permintaan JSON tidak valid.'
              : err instanceof Error
                ? err.message
                : 'Terjadi kesalahan pada server.';
        res.status(status).json({ error: message });
        return;
      }
      next(err);
    }
  );

  return app;
}

const app = createApiApp();
export default app;