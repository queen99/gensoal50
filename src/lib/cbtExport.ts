import type {
  GeneratedQuestionDraft,
  QuestionDifficulty,
  QuestionType,
} from '../types';

export type CbtExportFormat =
  | 'google_forms_script'
  | 'google_forms_school'
  | 'blackboard_txt'
  | 'moodle_gift'
  | 'moodle_xml'
  | 'aiken_txt'
  | 'cbt_csv';

export interface CbtFormatOption {
  id: CbtExportFormat;
  label: string;
  ext: string;
  badge: string;
  description: string;
}

export const CBT_EXPORT_OPTIONS: CbtFormatOption[] = [
  {
    id: 'google_forms_script',
    label: 'Google Forms — Form Standar (Asli)',
    ext: '.gs',
    badge: 'Standar',
    description: 'Buat kuis Google Form standar lengkap kunci jawaban & skor via script.google.com',
  },
  {
    id: 'google_forms_school',
    label: 'Google Forms — Contoh Sekolah (ASAS)',
    ext: '.gs',
    badge: 'Sesuai Contoh',
    description: 'Format sekolah: Petunjuk, Nama Kapital, Kelas, Mapel, soal 1 bagian & Selesai',
  },
  {
    id: 'blackboard_txt',
    label: 'Blackboard Learn',
    ext: '.txt',
    badge: 'Tab-Delimited',
    description: 'Format impor resmi Blackboard (MC, MA, TF, MAT, SR, ESS)',
  },
  {
    id: 'moodle_gift',
    label: 'Moodle GIFT',
    ext: '.txt',
    badge: 'LMS / CBT',
    description: 'Format standar Moodle, SPADA, e-Learning & konverter CBT',
  },
  {
    id: 'moodle_xml',
    label: 'Moodle XML',
    ext: '.xml',
    badge: 'Rich + Gambar',
    description: 'Mendukung semua 6 tipe soal, stimulus HTML, feedback & gambar',
  },
  {
    id: 'aiken_txt',
    label: 'Aiken Format',
    ext: '.txt',
    badge: 'PG & B/S',
    description: 'Format ringkas A–E & ANSWER untuk Pilihan Ganda dan Benar/Salah',
  },
  {
    id: 'cbt_csv',
    label: 'CSV Universal / Quizizz / Sheets',
    ext: '.csv',
    badge: 'Excel / Add-on',
    description: 'Kompatibel dengan Excel, Google Sheets, Form Builder & Quizizz',
  },
];

export interface CbtExportParams {
  format: CbtExportFormat;
  institutionName: string;
  subjectLabel: string;
  levelLabel: string;
  topicLabel: string;
  stimulusText?: string;
  academicYear?: string;
  semester?: string;
  schoolLevel?: string;
  schoolClassGrade?: string;
  rombelRange?: string;
  schoolSubject?: string;
  schoolSubjectShort?: string;
  examDate?: string;
  examDuration?: string;
  mergeStimulusIntoQuestion?: boolean;
  shuffleSafeLayout?: boolean;
  drafts: GeneratedQuestionDraft[];
}

export interface CbtExportResult {
  filename: string;
  content: string;
  mimeType: string;
  exportedCount: number;
  skippedCount: number;
  formatLabel: string;
}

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

function sanitizeFilename(raw: string): string {
  return (
    raw
      .replace(/[\\/:*?"<>|]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, 70) || 'KalamSoal_CBT'
  );
}

function collapseWhitespace(text: string): string {
  return String(text || '')
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\t+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function textToHtmlParagraphs(text: string): string {
  const clean = String(text || '').trim();
  if (!clean) return '';
  return clean
    .split(/\r\n|\r|\n/)
    .map((line) => `<p>${escapeHtml(line)}</p>`)
    .join('');
}

function parseCorrectLabels(draft: GeneratedQuestionDraft): Set<string> {
  const raw = String(draft.correct_answer || '').trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[,;|/]+/)
      .map((part) => part.trim().toUpperCase())
      .filter(Boolean)
  );
}

function isTrueAnswer(draft: GeneratedQuestionDraft): boolean {
  const raw = String(draft.correct_answer || '').trim().toLowerCase();
  return raw === 'benar' || raw === 'true' || raw === 'b' || raw === 't';
}

function parseMatchingPairs(draft: GeneratedQuestionDraft): Array<{ left: string; right: string }> {
  const raw = String(draft.correct_answer || '').trim();
  if (raw.startsWith('[')) {
    try {
      const parsed = JSON.parse(raw) as Array<{ left?: unknown; right?: unknown }>;
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .map((p, idx) => ({
            left: String(p.left || draft.options[idx]?.option_label || `Premis ${idx + 1}`).trim(),
            right: String(p.right || draft.options[idx]?.option_text || '').trim(),
          }))
          .filter((p) => p.left || p.right);
      }
    } catch {
      // Fallback to draft.options below
    }
  }
  return draft.options
    .map((o, idx) => ({
      left: String(o.option_label || `Premis ${idx + 1}`).trim(),
      right: String(o.option_text || '').trim(),
    }))
    .filter((p) => p.left || p.right);
}

function resolveItemStimulus(draft: GeneratedQuestionDraft, globalStimulus: string): string {
  const perItem = (draft.stimulus_text || '').trim();
  if (perItem) return perItem;
  return (globalStimulus || '').trim();
}

function combinePlainStem(draft: GeneratedQuestionDraft, globalStimulus: string, includeGlobalOnAll: boolean): string {
  const perItem = (draft.stimulus_text || '').trim();
  const stim = perItem || (includeGlobalOnAll ? (globalStimulus || '').trim() : '');
  const q = (draft.question_text || '').trim();
  if (stim && q) return `${stim}\n\n${q}`;
  return q || stim;
}

// ---------- 1. BLACKBOARD LEARN (.txt tab-separated) ----------
function generateBlackboardTxt(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const globalStimulus = (params.stimulusText || '').trim();
  const lines: string[] = [];

  params.drafts.forEach((draft) => {
    const rawStem = combinePlainStem(draft, globalStimulus, true);
    const stem = rawStem
      .split(/\r\n|\r|\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .join(' ');
    const safeStem = stem.replace(/\t+/g, ' ');

    if (draft.type === 'multiple_choice' || draft.type === 'complex_multiple_choice') {
      const code = draft.type === 'multiple_choice' ? 'MC' : 'MA';
      const correctSet = parseCorrectLabels(draft);
      const parts: string[] = [code, safeStem];
      const opts = draft.options.filter((o) => o.option_text.trim());
      opts.forEach((opt, idx) => {
        const label = (opt.option_label || String.fromCharCode(65 + idx)).trim().toUpperCase();
        const isCorrect =
          correctSet.has(label) ||
          correctSet.has(opt.option_text.trim().toUpperCase());
        parts.push(collapseWhitespace(opt.option_text));
        parts.push(isCorrect ? 'correct' : 'incorrect');
      });
      if (opts.length > 0) {
        lines.push(parts.join('\t'));
      }
      return;
    }

    if (draft.type === 'true_false') {
      lines.push(['TF', safeStem, isTrueAnswer(draft) ? 'true' : 'false'].join('\t'));
      return;
    }

    if (draft.type === 'matching') {
      const pairs = parseMatchingPairs(draft);
      if (pairs.length > 0) {
        const parts: string[] = ['MAT', safeStem];
        pairs.forEach((p) => {
          parts.push(collapseWhitespace(p.left));
          parts.push(collapseWhitespace(p.right));
        });
        lines.push(parts.join('\t'));
      }
      return;
    }

    if (draft.type === 'short_answer') {
      const ans = collapseWhitespace(draft.correct_answer || '');
      lines.push(['SR', safeStem, ans].join('\t'));
      return;
    }

    // essay
    const rubric = collapseWhitespace(draft.correct_answer || draft.scoring_guideline || '');
    lines.push(['ESS', safeStem, rubric].join('\t'));
  });

  return {
    content: lines.join('\n') + '\n',
    exportedCount: lines.length,
    skippedCount: Math.max(0, params.drafts.length - lines.length),
  };
}

// ---------- 2. MOODLE GIFT (.txt) ----------
function escapeGift(text: string): string {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/~/g, '\\~')
    .replace(/=/g, '\\=')
    .replace(/#/g, '\\#')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/:/g, '\\:');
}

const MOODLE_GIFT_WEIGHTS = [100, 50, 33.33333, 25, 20];
function closestGiftWeight(count: number, negative: boolean): string {
  if (count <= 1) return negative ? '-100' : '100';
  const idx = Math.min(count - 1, MOODLE_GIFT_WEIGHTS.length - 1);
  const val = MOODLE_GIFT_WEIGHTS[idx];
  return negative ? `-${val}` : `${val}`;
}

function generateMoodleGift(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const globalStimulus = (params.stimulusText || '').trim();
  const blocks: string[] = [
    `// KalamSoal — Ekspor Moodle GIFT`,
    `// Lembaga: ${collapseWhitespace(params.institutionName)}`,
    `// Mata Pelajaran: ${collapseWhitespace(params.subjectLabel)} (${collapseWhitespace(params.levelLabel)})`,
    `// Materi: ${collapseWhitespace(params.topicLabel)}`,
    '',
  ];

  params.drafts.forEach((draft, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const title = `Soal ${num} - ${TYPE_LABELS[draft.type]}`;
    const stem = combinePlainStem(draft, globalStimulus, true);
    const stemHtml = escapeGift(textToHtmlParagraphs(stem));
    const feedback = draft.explanation.trim()
      ? ` ####[html]${escapeGift(textToHtmlParagraphs(draft.explanation))}`
      : '';

    if (draft.type === 'multiple_choice') {
      const correctSet = parseCorrectLabels(draft);
      const opts = draft.options.filter((o) => o.option_text.trim());
      const optLines = opts.map((opt, oIdx) => {
        const label = (opt.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
        const isCorrect =
          correctSet.has(label) ||
          correctSet.has(opt.option_text.trim().toUpperCase());
        const prefix = isCorrect ? '=' : '~';
        return `  ${prefix}${escapeGift(collapseWhitespace(opt.option_text))}`;
      });
      blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {\n${optLines.join('\n')}${feedback}\n}\n`);
      return;
    }

    if (draft.type === 'complex_multiple_choice') {
      const correctSet = parseCorrectLabels(draft);
      const opts = draft.options.filter((o) => o.option_text.trim());
      const correctCount = opts.filter((o, oIdx) => {
        const label = (o.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
        return correctSet.has(label) || correctSet.has(o.option_text.trim().toUpperCase());
      }).length;
      const wrongCount = Math.max(1, opts.length - correctCount);
      const posWeight = closestGiftWeight(Math.max(1, correctCount), false);
      const negWeight = closestGiftWeight(wrongCount, true);

      const optLines = opts.map((opt, oIdx) => {
        const label = (opt.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
        const isCorrect =
          correctSet.has(label) ||
          correctSet.has(opt.option_text.trim().toUpperCase());
        const pct = isCorrect ? posWeight : negWeight;
        return `  ~%${pct}%${escapeGift(collapseWhitespace(opt.option_text))}`;
      });
      blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {\n${optLines.join('\n')}${feedback}\n}\n`);
      return;
    }

    if (draft.type === 'true_false') {
      const tfToken = isTrueAnswer(draft) ? 'TRUE' : 'FALSE';
      blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {${tfToken}${feedback}}\n`);
      return;
    }

    if (draft.type === 'matching') {
      const pairs = parseMatchingPairs(draft);
      const pairLines = pairs.map(
        (p) => `  =${escapeGift(collapseWhitespace(p.left))} -> ${escapeGift(collapseWhitespace(p.right))}`
      );
      blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {\n${pairLines.join('\n')}${feedback}\n}\n`);
      return;
    }

    if (draft.type === 'short_answer') {
      const ans = escapeGift(collapseWhitespace(draft.correct_answer || ''));
      blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {\n  =${ans}${feedback}\n}\n`);
      return;
    }

    // essay
    blocks.push(`::${escapeGift(title)}:: [html]${stemHtml} {${feedback}}\n`);
  });

  return {
    content: blocks.join('\n'),
    exportedCount: params.drafts.length,
    skippedCount: 0,
  };
}

// ---------- 3. MOODLE XML (.xml) ----------
function wrapCdata(html: string): string {
  return `<![CDATA[${html.replace(/]]>/g, ']]]]><![CDATA[>')}]]>`;
}

function generateMoodleXml(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const globalStimulus = (params.stimulusText || '').trim();
  const categoryName = `${params.subjectLabel} / ${params.topicLabel}`.trim();

  const itemsXml = params.drafts.map((draft, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    const stim = resolveItemStimulus(draft, globalStimulus);
    const imgHtml = draft.image_data_url
      ? `<p><img src="${draft.image_data_url}" alt="Ilustrasi soal ${num}" style="max-width:480px;" /></p>`
      : '';
    const stimHtml = stim ? `<div class="kalamsoal-stimulus">${textToHtmlParagraphs(stim)}</div>` : '';
    const qHtml = textToHtmlParagraphs(draft.question_text);
    const fullHtml = `${stimHtml}${imgHtml}${qHtml}`;
    const feedbackHtml = draft.explanation.trim()
      ? textToHtmlParagraphs(draft.explanation)
      : '';

    const commonHead = `
    <name><text>${escapeHtml(`Soal ${num} - ${TYPE_LABELS[draft.type]}`)}</text></name>
    <questiontext format="html">
      <text>${wrapCdata(fullHtml)}</text>
    </questiontext>
    <generalfeedback format="html">
      <text>${wrapCdata(feedbackHtml)}</text>
    </generalfeedback>
    <defaultgrade>${draft.type === 'essay' ? '5.0000000' : '1.0000000'}</defaultgrade>
    <penalty>0.0000000</penalty>
    <hidden>0</hidden>`;

    if (draft.type === 'multiple_choice' || draft.type === 'complex_multiple_choice') {
      const isSingle = draft.type === 'multiple_choice';
      const correctSet = parseCorrectLabels(draft);
      const opts = draft.options.filter((o) => o.option_text.trim());
      const correctCount = Math.max(
        1,
        opts.filter((o, oIdx) => {
          const label = (o.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
          return correctSet.has(label) || correctSet.has(o.option_text.trim().toUpperCase());
        }).length
      );
      const posFrac = isSingle ? '100' : (100 / correctCount).toFixed(5);
      const answersXml = opts
        .map((opt, oIdx) => {
          const label = (opt.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
          const isCorrect =
            correctSet.has(label) ||
            correctSet.has(opt.option_text.trim().toUpperCase());
          const frac = isCorrect ? posFrac : isSingle ? '0' : `-${posFrac}`;
          return `    <answer fraction="${frac}" format="html">
      <text>${wrapCdata(textToHtmlParagraphs(opt.option_text))}</text>
    </answer>`;
        })
        .join('\n');

      return `  <question type="multichoice">${commonHead}
    <single>${isSingle ? 'true' : 'false'}</single>
    <shuffleanswers>true</shuffleanswers>
    <answernumbering>ABCD</answernumbering>
${answersXml}
  </question>`;
    }

    if (draft.type === 'true_false') {
      const trueCorrect = isTrueAnswer(draft);
      return `  <question type="truefalse">${commonHead}
    <answer fraction="${trueCorrect ? '100' : '0'}" format="moodle_auto_format">
      <text>true</text>
    </answer>
    <answer fraction="${trueCorrect ? '0' : '100'}" format="moodle_auto_format">
      <text>false</text>
    </answer>
  </question>`;
    }

    if (draft.type === 'matching') {
      const pairs = parseMatchingPairs(draft);
      const subQuestions = pairs
        .map(
          (p) => `    <subquestion format="html">
      <text>${wrapCdata(textToHtmlParagraphs(p.left))}</text>
      <answer><text>${escapeHtml(p.right)}</text></answer>
    </subquestion>`
        )
        .join('\n');
      return `  <question type="matching">${commonHead}
    <shuffleanswers>true</shuffleanswers>
${subQuestions}
  </question>`;
    }

    if (draft.type === 'short_answer') {
      return `  <question type="shortanswer">${commonHead}
    <usecase>0</usecase>
    <answer fraction="100" format="moodle_auto_format">
      <text>${escapeHtml(collapseWhitespace(draft.correct_answer || ''))}</text>
    </answer>
  </question>`;
    }

    // essay
    const rubricHtml = textToHtmlParagraphs(draft.correct_answer || draft.scoring_guideline || '');
    return `  <question type="essay">${commonHead}
    <responseformat>editor</responseformat>
    <responserequired>1</responserequired>
    <responsefieldlines>10</responsefieldlines>
    <graderinfo format="html">
      <text>${wrapCdata(rubricHtml)}</text>
    </graderinfo>
  </question>`;
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<quiz>
  <question type="category">
    <category>
      <text>$course$/top/${escapeHtml(categoryName)}</text>
    </category>
  </question>
${itemsXml.join('\n')}
</quiz>
`;

  return {
    content: xml,
    exportedCount: params.drafts.length,
    skippedCount: 0,
  };
}

// ---------- 4. AIKEN FORMAT (.txt) ----------
function generateAikenTxt(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const globalStimulus = (params.stimulusText || '').trim();
  const blocks: string[] = [];
  let skippedCount = 0;

  params.drafts.forEach((draft) => {
    if (draft.type === 'multiple_choice') {
      const stem = collapseWhitespace(combinePlainStem(draft, globalStimulus, true));
      const opts = draft.options.filter((o) => o.option_text.trim()).slice(0, 5);
      if (opts.length < 2) {
        skippedCount += 1;
        return;
      }
      const correctSet = parseCorrectLabels(draft);
      let answerLetter = 'A';
      const optLines = opts.map((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const origLabel = (opt.option_label || letter).trim().toUpperCase();
        if (
          correctSet.has(origLabel) ||
          correctSet.has(letter) ||
          correctSet.has(opt.option_text.trim().toUpperCase())
        ) {
          answerLetter = letter;
        }
        return `${letter}. ${collapseWhitespace(opt.option_text)}`;
      });
      blocks.push([stem, ...optLines, `ANSWER: ${answerLetter}`].join('\n'));
      return;
    }

    if (draft.type === 'true_false') {
      const stem = collapseWhitespace(combinePlainStem(draft, globalStimulus, true));
      const answerLetter = isTrueAnswer(draft) ? 'A' : 'B';
      blocks.push([stem, 'A. Benar', 'B. Salah', `ANSWER: ${answerLetter}`].join('\n'));
      return;
    }

    skippedCount += 1;
  });

  return {
    content: blocks.join('\n\n') + (blocks.length > 0 ? '\n' : ''),
    exportedCount: blocks.length,
    skippedCount,
  };
}

// ---------- 5. UNIVERSAL CSV (.csv for Excel / Google Sheets / Form Builder / Quizizz) ----------
function csvCell(value: string): string {
  const text = String(value ?? '');
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function generateUniversalCsv(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const globalStimulus = (params.stimulusText || '').trim();
  const headers = [
    'No',
    'Tipe Soal',
    'Tingkat Kesulitan',
    'Level Kognitif',
    'Stimulus',
    'Pertanyaan',
    'Opsi A',
    'Opsi B',
    'Opsi C',
    'Opsi D',
    'Opsi E',
    'Kunci Jawaban',
    'Skor / Pedoman',
    'Pembahasan',
  ];

  const rows: string[][] = [headers];

  params.drafts.forEach((draft, idx) => {
    const stim = resolveItemStimulus(draft, globalStimulus);
    let optA = '';
    let optB = '';
    let optC = '';
    let optD = '';
    let optE = '';
    let answerDisplay = String(draft.correct_answer || '').trim();

    if (draft.type === 'multiple_choice' || draft.type === 'complex_multiple_choice') {
      optA = draft.options[0]?.option_text || '';
      optB = draft.options[1]?.option_text || '';
      optC = draft.options[2]?.option_text || '';
      optD = draft.options[3]?.option_text || '';
      optE = draft.options[4]?.option_text || '';
    } else if (draft.type === 'true_false') {
      optA = 'Benar';
      optB = 'Salah';
      answerDisplay = isTrueAnswer(draft) ? 'Benar' : 'Salah';
    } else if (draft.type === 'matching') {
      const pairs = parseMatchingPairs(draft);
      optA = pairs[0] ? `${pairs[0].left} -> ${pairs[0].right}` : '';
      optB = pairs[1] ? `${pairs[1].left} -> ${pairs[1].right}` : '';
      optC = pairs[2] ? `${pairs[2].left} -> ${pairs[2].right}` : '';
      optD = pairs[3] ? `${pairs[3].left} -> ${pairs[3].right}` : '';
      optE = pairs[4] ? `${pairs[4].left} -> ${pairs[4].right}` : '';
      answerDisplay = pairs.map((p) => `${p.left} -> ${p.right}`).join('; ');
    }

    rows.push([
      String(idx + 1),
      TYPE_LABELS[draft.type],
      DIFFICULTY_LABELS[draft.difficulty] || draft.difficulty,
      draft.bloom_level || 'C3',
      stim,
      draft.question_text || '',
      optA,
      optB,
      optC,
      optD,
      optE,
      answerDisplay,
      draft.scoring_guideline || (draft.type === 'essay' ? 'Skor maksimal 5' : 'Skor 1'),
      draft.explanation || '',
    ]);
  });

  const csvBody = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  return {
    content: `\uFEFF${csvBody}\r\n`,
    exportedCount: params.drafts.length,
    skippedCount: 0,
  };
}

// ---------- 6. GOOGLE FORMS APPS SCRIPT (.gs) ----------
function extractExportableGoogleImage(rawUrl?: string | null): string {
  const clean = String(rawUrl || '').trim();
  if (!clean) return '';
  if (/^data:image\/(?:png|jpeg|jpg|gif);base64,/i.test(clean)) return clean;
  if (/^https?:\/\//i.test(clean)) return clean;
  return '';
}

async function normalizeImageForGoogleForms(dataUrl: string): Promise<string | null> {
  const raw = String(dataUrl || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (typeof document === 'undefined') {
    return /^data:image\/(?:png|jpeg|jpg|gif);base64,/i.test(raw) ? raw : null;
  }
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('Timeout memuat gambar.')), 4000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Gagal memuat gambar soal.'));
      };
      el.src = raw;
    });
    const natW = Math.max(160, img.naturalWidth || img.width || 640);
    const natH = Math.max(100, img.naturalHeight || img.height || 360);
    const isSvg = /^data:image\/svg\+xml/i.test(raw);
    const maxW = 720;
    const maxH = 540;
    const scale = isSvg
      ? Math.min(2, maxW / natW, maxH / natH)
      : Math.min(1, maxW / natW, maxH / natH);
    const targetW = Math.max(160, Math.round(natW * scale));
    const targetH = Math.max(100, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const isPhoto = /^data:image\/(?:jpeg|jpg|webp)/i.test(raw);
    return isPhoto ? canvas.toDataURL('image/jpeg', 0.85) : canvas.toDataURL('image/png');
  } catch {
    return /^data:image\/(?:png|jpeg|jpg|gif);base64,/i.test(raw) ? raw : null;
  }
}

export async function prepareDraftsForGoogleForms(
  drafts: GeneratedQuestionDraft[]
): Promise<GeneratedQuestionDraft[]> {
  return Promise.all(
    drafts.map(async (draft) => {
      if (!draft.image_data_url) return draft;
      const normalized = await normalizeImageForGoogleForms(draft.image_data_url);
      return {
        ...draft,
        image_data_url: normalized,
      };
    })
  );
}

function generateGoogleFormsScript(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const formTitle = `${params.subjectLabel} — ${params.topicLabel}`.trim();
  const formDesc = `${params.institutionName} | Jenjang: ${params.levelLabel}`;
  const globalStimulus = (params.stimulusText || '').trim();

  const serializedQuestions = params.drafts.map((draft, idx) => {
    const stim = (draft.stimulus_text || '').trim();
    const pairs = draft.type === 'matching' ? parseMatchingPairs(draft) : [];
    const correctSet = parseCorrectLabels(draft);

    return {
      number: idx + 1,
      type: draft.type,
      stimulus: stim,
      imageDataUrl: extractExportableGoogleImage(draft.image_data_url),
      question: draft.question_text.trim(),
      options: draft.options.map((o, oIdx) => {
        const label = (o.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
        const isCorrect =
          correctSet.has(label) ||
          correctSet.has(o.option_text.trim().toUpperCase());
        return {
          label,
          text: o.option_text.trim(),
          isCorrect,
        };
      }),
      isTrue: draft.type === 'true_false' ? isTrueAnswer(draft) : false,
      pairs,
      correctAnswer: String(draft.correct_answer || '').trim(),
      explanation: String(draft.explanation || '').trim(),
      scoringGuideline: String(draft.scoring_guideline || '').trim(),
    };
  });

  const mergeStimulusIntoQuestion = params.mergeStimulusIntoQuestion !== false;
  const shuffleSafeLayout = Boolean(params.shuffleSafeLayout);

  const payloadJson = JSON.stringify(
    {
      title: formTitle,
      description: formDesc,
      globalStimulus,
      mergeStimulusIntoQuestion,
      shuffleSafeLayout,
      questions: serializedQuestions,
    },
    null,
    2
  );

  const script = `/**
 * KalamSoal — Generator Kuis Google Forms Otomatis
 * Cara pakai:
 * 1. Buka https://script.google.com lalu klik "New project" (Proyek baru).
 * 2. Hapus kode bawaan, tempel seluruh isi skrip ini, lalu klik Save (Ctrl+S).
 * 3. Pilih fungsi "buatKuisKalamSoal" dan klik Run (Jalankan), lalu berikan izin Google Forms.
 * 4. Tautan edit & tautan kuis Google Forms akan muncul di Execution Log bagian bawah.
 */
function bersihkanOpsiTeks_(txt) {
  return String(txt || '').replace(/[\\r\\n]+/g, ' ').replace(/\\s{2,}/g, ' ').trim();
}

function bangunPilihanUnik_(item, rawOptions) {
  var used = {};
  var choices = [];
  (rawOptions || []).forEach(function(o, idx) {
    var baseText = bersihkanOpsiTeks_(o.text);
    if (!baseText) return;
    var finalText = baseText;
    if (used[finalText]) {
      finalText = baseText + ' (' + (o.label || (idx + 1)) + ')';
    }
    if (used[finalText]) {
      finalText = baseText + ' [' + (idx + 1) + ']';
    }
    if (used[finalText]) return;
    used[finalText] = true;
    choices.push(item.createChoice(finalText, !!o.isCorrect));
  });
  return choices;
}

function aturJudulSoal_(item, titlePrefix, q, mergeStimulus, suffix) {
  var cleanSuffix = suffix || '';
  var baseTitle = titlePrefix + (q.question || 'Pertanyaan') + cleanSuffix;
  if (mergeStimulus && q.stimulus) {
    var combined = titlePrefix + q.stimulus + '\\n\\n' + (q.question || 'Pertanyaan') + cleanSuffix;
    try {
      item.setTitle(combined);
      return;
    } catch (titleErr) {
      item.setTitle(baseTitle);
      try {
        item.setHelpText(q.stimulus);
      } catch (helpErr) {}
      return;
    }
  }
  item.setTitle(baseTitle);
}

function aturFeedbackBenarSalah_(item, text) {
  var clean = String(text || '').trim();
  if (!clean) return;
  try {
    var fb = FormApp.createFeedback().setText(clean.slice(0, 1500)).build();
    item.setFeedbackForCorrect(fb);
    item.setFeedbackForIncorrect(fb);
  } catch (fbErr) {}
}

function aturFeedbackUmum_(item, text) {
  var clean = String(text || '').trim();
  if (!clean) return;
  try {
    var fb = FormApp.createFeedback().setText(clean.slice(0, 1500)).build();
    item.setGeneralFeedback(fb);
  } catch (fbErr) {}
}

function sisipkanGambarSoal_(form, q, hideNumber) {
  if (!q.imageDataUrl) return;
  try {
    var imgBlob = null;
    if (q.imageDataUrl.indexOf('data:image/') === 0) {
      var marker = ';base64,';
      var markerIdx = q.imageDataUrl.indexOf(marker);
      if (markerIdx > 0) {
        var mime = q.imageDataUrl.slice(5, markerIdx).toLowerCase();
        if (mime === 'image/jpg') mime = 'image/jpeg';
        var b64 = q.imageDataUrl.slice(markerIdx + marker.length);
        var ext = mime === 'image/jpeg' ? 'jpg' : (mime === 'image/gif' ? 'gif' : 'png');
        imgBlob = Utilities.newBlob(Utilities.base64Decode(b64), mime, 'gambar_soal_' + q.number + '.' + ext);
      }
    } else if (q.imageDataUrl.indexOf('http') === 0) {
      imgBlob = UrlFetchApp.fetch(q.imageDataUrl).getBlob();
    }
    if (imgBlob) {
      var imgItem = form.addImageItem();
      imgItem.setTitle(hideNumber ? 'Perhatikan gambar berikut:' : 'Gambar untuk Soal ' + q.number);
      imgItem.setImage(imgBlob);
      imgItem.setAlignment(FormApp.Alignment.CENTER);
    }
  } catch (imgErr) {
    Logger.log('Gagal menyisipkan gambar soal ' + q.number + ': ' + imgErr);
  }
}

function buatKuisKalamSoal() {
  var data = ${payloadJson};

  var form = FormApp.create(data.title);
  form.setIsQuiz(true);
  form.setDescription(data.description);
  form.setCollectEmail(true);

  if (data.globalStimulus) {
    if (data.shuffleSafeLayout) {
      form.addPageBreakItem()
        .setTitle('Daftar Soal')
        .setHelpText('Stimulus Bacaan Umum:\\n\\n' + data.globalStimulus);
    } else {
      form.addSectionHeaderItem()
        .setTitle('Stimulus Bacaan Umum')
        .setHelpText(data.globalStimulus);
    }
  }

  var berhasilCount = 0;
  var gagalList = [];

  data.questions.forEach(function(q) {
    try {
      var titlePrefix = data.shuffleSafeLayout ? '' : 'Soal ' + q.number + '. ';
      if (q.stimulus && !data.mergeStimulusIntoQuestion) {
        form.addSectionHeaderItem()
          .setTitle('Stimulus Soal ' + q.number)
          .setHelpText(q.stimulus);
      }
      sisipkanGambarSoal_(form, q, data.shuffleSafeLayout);

      if (q.type === 'multiple_choice') {
        var mc = form.addMultipleChoiceItem();
        aturJudulSoal_(mc, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        mc.setRequired(true);
        mc.setPoints(1);
        var choices = bangunPilihanUnik_(mc, q.options);
        if (choices.length > 0) mc.setChoices(choices);
        aturFeedbackBenarSalah_(mc, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'complex_multiple_choice') {
        var cb = form.addCheckboxItem();
        aturJudulSoal_(cb, titlePrefix, q, data.mergeStimulusIntoQuestion, ' (Pilih lebih dari satu jawaban)');
        cb.setRequired(true);
        cb.setPoints(1);
        var cbChoices = bangunPilihanUnik_(cb, q.options);
        if (cbChoices.length > 0) cb.setChoices(cbChoices);
        aturFeedbackBenarSalah_(cb, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'true_false') {
        var tf = form.addMultipleChoiceItem();
        aturJudulSoal_(tf, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        tf.setRequired(true);
        tf.setPoints(1);
        tf.setChoices([
          tf.createChoice('Benar', !!q.isTrue),
          tf.createChoice('Salah', !q.isTrue)
        ]);
        aturFeedbackBenarSalah_(tf, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'matching' && q.pairs && q.pairs.length > 0) {
        var usedRows = {};
        var rows = [];
        var uniqueCols = [];
        q.pairs.forEach(function(p, pIdx) {
          var leftTxt = bersihkanOpsiTeks_(p.left) || ('Premis ' + (pIdx + 1));
          if (usedRows[leftTxt]) leftTxt = leftTxt + ' (' + (pIdx + 1) + ')';
          if (!usedRows[leftTxt]) {
            usedRows[leftTxt] = true;
            rows.push(leftTxt);
          }
          var rightTxt = bersihkanOpsiTeks_(p.right);
          if (rightTxt && uniqueCols.indexOf(rightTxt) === -1) {
            uniqueCols.push(rightTxt);
          }
        });
        if (rows.length > 0 && uniqueCols.length > 0) {
          var grid = form.addGridItem();
          aturJudulSoal_(grid, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
          grid.setRequired(true);
          grid.setRows(rows);
          grid.setColumns(uniqueCols);
          grid.setHelpText(
            'Kunci pasangan: ' +
            q.pairs.map(function(p) { return p.left + ' -> ' + p.right; }).join(' | ')
          );
          berhasilCount++;
          return;
        }
      }

      if (q.type === 'short_answer') {
        var shortItem = form.addTextItem();
        aturJudulSoal_(shortItem, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        shortItem.setRequired(true);
        shortItem.setPoints(1);
        var shortNote = 'Kunci Jawaban: ' + (q.correctAnswer || '-');
        if (q.explanation) shortNote += ' | Pembahasan: ' + q.explanation;
        aturFeedbackUmum_(shortItem, shortNote);
        berhasilCount++;
        return;
      }

      // essay
      var essayItem = form.addParagraphTextItem();
      aturJudulSoal_(essayItem, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
      essayItem.setRequired(true);
      essayItem.setPoints(5);
      var essayNote = 'Pedoman / Rubrik: ' + (q.correctAnswer || q.scoringGuideline || '-');
      if (q.explanation) essayNote += ' | Pembahasan: ' + q.explanation;
      aturFeedbackUmum_(essayItem, essayNote);
      berhasilCount++;
    } catch (qErr) {
      gagalList.push('Soal ' + q.number + ': ' + qErr);
      Logger.log('Gagal membuat Soal ' + q.number + ': ' + qErr);
    }
  });

  Logger.log('Berhasil membuat ' + berhasilCount + ' dari ' + data.questions.length + ' soal.');
  if (gagalList.length > 0) {
    Logger.log('Catatan kendala: ' + gagalList.join(' ; '));
  }
  Logger.log('Edit Form URL: ' + form.getEditUrl());
  Logger.log('Published Quiz URL: ' + form.getPublishedUrl());
}
`;

  return {
    content: script,
    exportedCount: params.drafts.length,
    skippedCount: 0,
  };
}

// ---------- 7. GOOGLE FORMS APPS SCRIPT — SCHOOL ASAS TEMPLATE (.gs) ----------
function extractGradeDigits(levelLabel: string): string {
  const match = String(levelLabel || '').match(/\b(1[0-2]|[1-9])\b/);
  return match ? match[1] : '9';
}

export function buildSchoolClassChoices(grade: string, rombelRange?: string): string[] {
  const cleanGrade = String(grade || '9').trim() || '9';
  const raw = String(rombelRange || 'A-G').trim();
  const rangeMatch = raw.match(/^\s*([A-Za-z])\s*(?:-|–|—|\.\.|s\/d|sd|sampai)\s*([A-Za-z])\s*$/i);
  if (rangeMatch) {
    const startCode = rangeMatch[1].toUpperCase().charCodeAt(0);
    const endCode = rangeMatch[2].toUpperCase().charCodeAt(0);
    const lo = Math.min(startCode, endCode);
    const hi = Math.max(startCode, endCode);
    const list: string[] = [];
    for (let code = lo; code <= hi && list.length < 26; code += 1) {
      list.push(`${cleanGrade}${String.fromCharCode(code)}`);
    }
    if (list.length > 0) return list;
  }

  const parts = raw
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 0) {
    return parts.map((part) => {
      if (/^[A-Za-z]{1,2}$/.test(part)) {
        return `${cleanGrade}${part.toUpperCase()}`;
      }
      return part;
    });
  }

  return ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((letter) => `${cleanGrade}${letter}`);
}

export function deriveSchoolSubjectNames(rawSubject: string): {
  headerSubject: string;
  shortSubject: string;
} {
  const clean = collapseWhitespace(rawSubject || 'MATA PELAJARAN');
  const parenMatch = clean.match(/^(.*?)\s*\(([^()]{1,20})\)\s*$/);
  const fullWithoutParen = (parenMatch ? parenMatch[1] : clean.replace(/\s*\([^)]*\)\s*/g, ' '))
    .replace(/\s{2,}/g, ' ')
    .trim();
  const headerSubject = (fullWithoutParen || clean).toUpperCase();

  if (parenMatch && parenMatch[2].trim()) {
    return {
      headerSubject,
      shortSubject: parenMatch[2].trim().toUpperCase(),
    };
  }

  const upper = headerSubject;
  const knownShortMap: Array<[RegExp, string]> = [
    [/ILMU PENGETAHUAN ALAM/, 'IPA'],
    [/ILMU PENGETAHUAN SOSIAL/, 'IPS'],
    [/PENDIDIKAN PANCASILA DAN KEWARGANEGARAAN/, 'PPKN'],
    [/PENDIDIKAN PANCASILA/, 'PANCASILA'],
    [/PENDIDIKAN JASMANI/, 'PJOK'],
    [/PENDIDIKAN AGAMA ISLAM/, 'PAI'],
    [/PENDIDIKAN AGAMA/, 'AGAMA'],
    [/BAHASA INDONESIA/, 'B. INDONESIA'],
    [/BAHASA INGGRIS/, 'B. INGGRIS'],
    [/BAHASA DAERAH|BAHASA JAWA/, 'B. JAWA'],
    [/SENI BUDAYA DAN PRAKARYA/, 'SBdP'],
    [/SENI BUDAYA/, 'SBK'],
    [/MATEMATIKA/, 'MATEMATIKA'],
    [/INFORMATIKA/, 'INFORMATIKA'],
  ];

  for (const [pattern, shortLabel] of knownShortMap) {
    if (pattern.test(upper)) {
      return { headerSubject, shortSubject: shortLabel };
    }
  }

  return {
    headerSubject,
    shortSubject: headerSubject.length > 18 ? headerSubject.slice(0, 18).trim() : headerSubject,
  };
}

function generateGoogleFormsSchoolScript(params: CbtExportParams): {
  content: string;
  exportedCount: number;
  skippedCount: number;
} {
  const semesterNum = String(params.semester || '').toLowerCase().includes('genap') ? '2' : '1';
  const academicYear = (params.academicYear || '').trim() || '2026-2027';
  const gradeDigits = (params.schoolClassGrade || '').trim() || extractGradeDigits(params.levelLabel);
  const schoolLevel = (params.schoolLevel || '').trim();
  const classChoices = buildSchoolClassChoices(gradeDigits, params.rombelRange);
  const derivedSubject = deriveSchoolSubjectNames(params.subjectLabel || 'MATA PELAJARAN');
  const subjectHeaderUpper = collapseWhitespace(
    params.schoolSubject || derivedSubject.headerSubject
  ).toUpperCase();
  const subjectShortUpper = collapseWhitespace(
    params.schoolSubjectShort || derivedSubject.shortSubject
  ).toUpperCase();
  const levelDisplay = schoolLevel
    ? `${schoolLevel} · Kelas ${gradeDigits}`
    : collapseWhitespace(params.levelLabel || `Kelas ${gradeDigits}`);
  const examDateDisplay = collapseWhitespace(params.examDate || '');
  const examDurationRaw = collapseWhitespace(params.examDuration || '');
  const examDurationDisplay = examDurationRaw
    ? /menit/i.test(examDurationRaw)
      ? examDurationRaw
      : `${examDurationRaw} menit`
    : '     menit';
  const globalStimulus = (params.stimulusText || '').trim();

  const formTitle = `ASESMEN SUMATIF AKHIR SEMESTER ${semesterNum} TAHUN AJARAN ${academicYear}`;
  const formDesc = [
    `MATA PELAJARAN : ${subjectHeaderUpper}`,
    `KELAS                       : ${levelDisplay}`,
    `HARI, TANGGAL     : ${examDateDisplay}`,
    `WAKTU                     : ${examDurationDisplay}`,
  ].join('\n');

  const sectionPageTitle = `ASESMEN SUMATIF AKHIR SEMESTER ${semesterNum} ${
    schoolLevel ? `${schoolLevel.toUpperCase()} ` : ''
  }KELAS ${gradeDigits.toUpperCase()}`;

  const typeOrder: QuestionType[] = [
    'multiple_choice',
    'complex_multiple_choice',
    'true_false',
    'matching',
    'short_answer',
    'essay',
  ];

  const typeDescMap: Record<QuestionType, string> = {
    multiple_choice: 'Memilih 1 jawaban benar (PG)',
    complex_multiple_choice: 'Memilih lebih dari 1 jawaban benar (PG KOMPLEKS)',
    true_false: 'Memilih jawaban benar atau salah (B - S)',
    matching: 'Menjodohkan jawaban',
    short_answer: 'Menjawab isian singkat',
    essay: 'Menjawab uraian',
  };

  const orderedDrafts = params.drafts;

  const presentTypes = typeOrder.filter((t) => orderedDrafts.some((d) => d.type === t));
  const typeSummaryLines = presentTypes.map((t, idx) => {
    const suffix = idx === presentTypes.length - 1 ? '.' : ',';
    return `${typeDescMap[t]}${suffix}`;
  });

  const sectionHelpText = [
    'PETUNJUK MENGERJAKAN:',
    `A. JUMLAH SOAL SEBANYAK ${orderedDrafts.length} BUTIR, terdiri dari:`,
    ...typeSummaryLines,
    'B. BACA DAN CERMATI SETIAP BUTIR SOAL',
    'C. KERJAKAN SOAL DENGAN BAIK DAN JUJUR',
    'D. PERIKSA KEMBALI JAWABAN SEBELUM KLIK SELESAI DAN KIRIM',
  ].join('\n');

  const serializedQuestions = orderedDrafts.map((draft, idx) => {
    const stim = (draft.stimulus_text || '').trim();
    const pairs = draft.type === 'matching' ? parseMatchingPairs(draft) : [];
    const correctSet = parseCorrectLabels(draft);

    return {
      number: idx + 1,
      type: draft.type,
      stimulus: stim,
      imageDataUrl: extractExportableGoogleImage(draft.image_data_url),
      question: draft.question_text.trim(),
      options: draft.options.map((o, oIdx) => {
        const label = (o.option_label || String.fromCharCode(65 + oIdx)).trim().toUpperCase();
        const isCorrect =
          correctSet.has(label) ||
          correctSet.has(o.option_text.trim().toUpperCase());
        return {
          label,
          text: o.option_text.trim(),
          isCorrect,
        };
      }),
      isTrue: draft.type === 'true_false' ? isTrueAnswer(draft) : false,
      pairs,
      correctAnswer: String(draft.correct_answer || '').trim(),
      explanation: String(draft.explanation || '').trim(),
      scoringGuideline: String(draft.scoring_guideline || '').trim(),
    };
  });

  const mergeStimulusIntoQuestion = params.mergeStimulusIntoQuestion !== false;
  const shuffleSafeLayout = Boolean(params.shuffleSafeLayout);

  const payloadJson = JSON.stringify(
    {
      title: formTitle,
      description: formDesc,
      classChoices,
      subjectShortUpper,
      sectionPageTitle,
      sectionHelpText,
      globalStimulus,
      mergeStimulusIntoQuestion,
      shuffleSafeLayout,
      questions: serializedQuestions,
    },
    null,
    2
  );

  const script = `/**
 * KalamSoal — Generator Google Forms Sesuai Contoh Sekolah (ASAS)
 * Cara pakai:
 * 1. Buka https://script.google.com lalu klik "New project" (Proyek baru).
 * 2. Hapus kode bawaan, tempel seluruh isi skrip ini, lalu klik Save (Ctrl+S).
 * 3. Pilih fungsi "buatKuisSekolahKalamSoal" dan klik Run (Jalankan), lalu beri izin Google Forms.
 * 4. Tautan edit & tautan kuis Google Forms akan muncul di Execution Log bagian bawah.
 */
function bersihkanOpsiSekolah_(txt) {
  return String(txt || '').replace(/[\\r\\n]+/g, ' ').replace(/\\s{2,}/g, ' ').trim();
}

function bangunPilihanUnikSekolah_(item, rawOptions) {
  var used = {};
  var choices = [];
  (rawOptions || []).forEach(function(o, idx) {
    var baseText = bersihkanOpsiSekolah_(o.text);
    if (!baseText) return;
    var finalText = baseText;
    if (used[finalText]) {
      finalText = baseText + ' (' + (o.label || (idx + 1)) + ')';
    }
    if (used[finalText]) {
      finalText = baseText + ' [' + (idx + 1) + ']';
    }
    if (used[finalText]) return;
    used[finalText] = true;
    choices.push(item.createChoice(finalText, !!o.isCorrect));
  });
  return choices;
}

function aturJudulSoalSekolah_(item, titlePrefix, q, mergeStimulus, suffix) {
  var cleanSuffix = suffix || '';
  var baseTitle = titlePrefix + (q.question || 'Pertanyaan') + cleanSuffix;
  if (mergeStimulus && q.stimulus) {
    var combined = titlePrefix + q.stimulus + '\\n\\n' + (q.question || 'Pertanyaan') + cleanSuffix;
    try {
      item.setTitle(combined);
      return;
    } catch (titleErr) {
      item.setTitle(baseTitle);
      try {
        item.setHelpText(q.stimulus);
      } catch (helpErr) {}
      return;
    }
  }
  item.setTitle(baseTitle);
}

function aturFeedbackBenarSalahSekolah_(item, text) {
  var clean = String(text || '').trim();
  if (!clean) return;
  try {
    var fb = FormApp.createFeedback().setText(clean.slice(0, 1500)).build();
    item.setFeedbackForCorrect(fb);
    item.setFeedbackForIncorrect(fb);
  } catch (fbErr) {}
}

function aturFeedbackUmumSekolah_(item, text) {
  var clean = String(text || '').trim();
  if (!clean) return;
  try {
    var fb = FormApp.createFeedback().setText(clean.slice(0, 1500)).build();
    item.setGeneralFeedback(fb);
  } catch (fbErr) {}
}

function sisipkanGambarSoalSekolah_(form, q, hideNumber) {
  if (!q.imageDataUrl) return;
  try {
    var imgBlob = null;
    if (q.imageDataUrl.indexOf('data:image/') === 0) {
      var marker = ';base64,';
      var markerIdx = q.imageDataUrl.indexOf(marker);
      if (markerIdx > 0) {
        var mime = q.imageDataUrl.slice(5, markerIdx).toLowerCase();
        if (mime === 'image/jpg') mime = 'image/jpeg';
        var b64 = q.imageDataUrl.slice(markerIdx + marker.length);
        var ext = mime === 'image/jpeg' ? 'jpg' : (mime === 'image/gif' ? 'gif' : 'png');
        imgBlob = Utilities.newBlob(Utilities.base64Decode(b64), mime, 'gambar_soal_' + q.number + '.' + ext);
      }
    } else if (q.imageDataUrl.indexOf('http') === 0) {
      imgBlob = UrlFetchApp.fetch(q.imageDataUrl).getBlob();
    }
    if (imgBlob) {
      var imgItem = form.addImageItem();
      imgItem.setTitle(hideNumber ? 'Perhatikan gambar berikut:' : 'Gambar untuk Soal ' + q.number);
      imgItem.setImage(imgBlob);
      imgItem.setAlignment(FormApp.Alignment.CENTER);
    }
  } catch (imgErr) {
    Logger.log('Gagal menyisipkan gambar soal ' + q.number + ': ' + imgErr);
  }
}

function buatKuisSekolahKalamSoal() {
  var data = ${payloadJson};

  var form = FormApp.create(data.title);
  form.setIsQuiz(true);
  form.setDescription(data.description);
  form.setCollectEmail(false);

  // Bagian 1: Petunjuk & Identitas Siswa
  form.addSectionHeaderItem()
    .setTitle('PETUNJUK MENGERJAKAN')
    .setHelpText(
      'BERDOA TERLEBIH DAHULU SEBELUM MENGERJAKAN SOAL.\\n' +
      'ISIKAN IDENTITAS DIRI DENGAN BENAR.\\n' +
      'GUNAKAN WAKTU SEBAIK MUNGKIN SESUAI JADWAL.'
    );

  var namaItem = form.addTextItem();
  namaItem.setTitle('NAMA LENGKAP');
  namaItem.setHelpText('{Tulis dengan huruf kapital}');
  namaItem.setRequired(true);
  var namaValidation = FormApp.createTextValidation()
    .requireTextMatchesPattern("[A-Z\\\\s\\\\.\\\\,']{3,}")
    .setHelpText('Gunakan huruf kapital/besar')
    .build();
  namaItem.setValidation(namaValidation);

  var kelasItem = form.addListItem();
  kelasItem.setTitle('KELAS ');
  kelasItem.setRequired(true);
  kelasItem.setChoiceValues(data.classChoices);

  var mapelItem = form.addMultipleChoiceItem();
  mapelItem.setTitle('MAPEL');
  mapelItem.setRequired(true);
  mapelItem.setChoiceValues([data.subjectShortUpper]);

  // Bagian 2: Lembar Soal (seluruh pertanyaan dalam 1 bagian)
  var lembarSoalHelp = data.sectionHelpText;
  if (data.globalStimulus && data.shuffleSafeLayout) {
    lembarSoalHelp += '\\n\\nSTIMULUS BACAAN UMUM:\\n' + data.globalStimulus;
  }
  form.addPageBreakItem()
    .setTitle(data.sectionPageTitle)
    .setHelpText(lembarSoalHelp);

  if (data.globalStimulus && !data.shuffleSafeLayout) {
    form.addSectionHeaderItem()
      .setTitle('STIMULUS BACAAN UMUM')
      .setHelpText(data.globalStimulus);
  }

  var berhasilCount = 0;
  var gagalList = [];

  data.questions.forEach(function(q) {
    try {

      var titlePrefix = data.shuffleSafeLayout ? '' : q.number + '. ';
      if (q.stimulus && !data.mergeStimulusIntoQuestion) {
        form.addSectionHeaderItem()
          .setTitle('Bacaan / Stimulus Soal ' + q.number)
          .setHelpText(q.stimulus);
      }
      sisipkanGambarSoalSekolah_(form, q, data.shuffleSafeLayout);

      if (q.type === 'multiple_choice') {
        var mc = form.addMultipleChoiceItem();
        aturJudulSoalSekolah_(mc, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        mc.setRequired(true);
        mc.setPoints(1);
        var choices = bangunPilihanUnikSekolah_(mc, q.options);
        if (choices.length > 0) mc.setChoices(choices);
        aturFeedbackBenarSalahSekolah_(mc, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'complex_multiple_choice') {
        var cb = form.addCheckboxItem();
        aturJudulSoalSekolah_(cb, titlePrefix, q, data.mergeStimulusIntoQuestion, ' (Pilih lebih dari satu jawaban)');
        cb.setRequired(true);
        cb.setPoints(1);
        var cbChoices = bangunPilihanUnikSekolah_(cb, q.options);
        if (cbChoices.length > 0) cb.setChoices(cbChoices);
        aturFeedbackBenarSalahSekolah_(cb, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'true_false') {
        var tf = form.addMultipleChoiceItem();
        aturJudulSoalSekolah_(tf, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        tf.setRequired(true);
        tf.setPoints(1);
        tf.setChoices([
          tf.createChoice('Benar', !!q.isTrue),
          tf.createChoice('Salah', !q.isTrue)
        ]);
        aturFeedbackBenarSalahSekolah_(tf, q.explanation);
        berhasilCount++;
        return;
      }

      if (q.type === 'matching' && q.pairs && q.pairs.length > 0) {
        var usedRows = {};
        var rows = [];
        var uniqueCols = [];
        q.pairs.forEach(function(p, pIdx) {
          var leftTxt = bersihkanOpsiSekolah_(p.left) || ('Premis ' + (pIdx + 1));
          if (usedRows[leftTxt]) leftTxt = leftTxt + ' (' + (pIdx + 1) + ')';
          if (!usedRows[leftTxt]) {
            usedRows[leftTxt] = true;
            rows.push(leftTxt);
          }
          var rightTxt = bersihkanOpsiSekolah_(p.right);
          if (rightTxt && uniqueCols.indexOf(rightTxt) === -1) {
            uniqueCols.push(rightTxt);
          }
        });
        if (rows.length > 0 && uniqueCols.length > 0) {
          var grid = form.addGridItem();
          aturJudulSoalSekolah_(grid, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
          grid.setRequired(true);
          grid.setRows(rows);
          grid.setColumns(uniqueCols);
          grid.setHelpText(
            'Kunci pasangan: ' +
            q.pairs.map(function(p) { return p.left + ' -> ' + p.right; }).join(' | ')
          );
          berhasilCount++;
          return;
        }
      }

      if (q.type === 'short_answer') {
        var shortItem = form.addTextItem();
        aturJudulSoalSekolah_(shortItem, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
        shortItem.setRequired(false);
        shortItem.setPoints(1);
        var shortNote = 'Kunci Jawaban: ' + (q.correctAnswer || '-');
        if (q.explanation) shortNote += ' | Pembahasan: ' + q.explanation;
        aturFeedbackUmumSekolah_(shortItem, shortNote);
        berhasilCount++;
        return;
      }

      // essay
      var essayItem = form.addParagraphTextItem();
      aturJudulSoalSekolah_(essayItem, titlePrefix, q, data.mergeStimulusIntoQuestion, '');
      essayItem.setRequired(false);
      essayItem.setPoints(5);
      var essayNote = 'Pedoman / Rubrik: ' + (q.correctAnswer || q.scoringGuideline || '-');
      if (q.explanation) essayNote += ' | Pembahasan: ' + q.explanation;
      aturFeedbackUmumSekolah_(essayItem, essayNote);
      berhasilCount++;
    } catch (qErr) {
      gagalList.push('Soal ' + q.number + ': ' + qErr);
      Logger.log('Gagal membuat Soal ' + q.number + ': ' + qErr);
    }
  });

  // Bagian 3: Konfirmasi Akhir
  form.addPageBreakItem()
    .setTitle('ALHAMDULILLAH..KAMU SUDAH DI TAHAP AKHIR')
    .setHelpText(
      '1. Cek kembali jawabanmu,\\n' +
      '2. Akhiri dengan doa, semoga usahamu membuahkan hasil. Aamiin'
    );

  var finishItem = form.addMultipleChoiceItem();
  finishItem.setTitle('JIKA KAMU YAKIN DENGAN JAWABANMU, KLIK SELESAI!');
  finishItem.setRequired(true);
  finishItem.setChoiceValues(['SELESAI']);

  Logger.log('Berhasil membuat ' + berhasilCount + ' dari ' + data.questions.length + ' soal.');
  if (gagalList.length > 0) {
    Logger.log('Catatan kendala: ' + gagalList.join(' ; '));
  }
  Logger.log('Edit Form URL: ' + form.getEditUrl());
  Logger.log('Published Quiz URL: ' + form.getPublishedUrl());
}
`;

  return {
    content: script,
    exportedCount: orderedDrafts.length,
    skippedCount: 0,
  };
}

export function buildCbtExport(params: CbtExportParams): CbtExportResult {
  const baseName = sanitizeFilename(
    `${params.subjectLabel}_${params.topicLabel || 'Soal'}`
  );
  const meta = CBT_EXPORT_OPTIONS.find((o) => o.id === params.format)!;

  switch (params.format) {
    case 'google_forms_script': {
      const res = generateGoogleFormsScript(params);
      return {
        filename: `${baseName}_GoogleForms.gs`,
        content: res.content,
        mimeType: 'text/plain;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'google_forms_school': {
      const res = generateGoogleFormsSchoolScript(params);
      return {
        filename: `${baseName}_GoogleForms_Sekolah.gs`,
        content: res.content,
        mimeType: 'text/plain;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'blackboard_txt': {
      const res = generateBlackboardTxt(params);
      return {
        filename: `${baseName}_Blackboard.txt`,
        content: res.content,
        mimeType: 'text/plain;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'moodle_gift': {
      const res = generateMoodleGift(params);
      return {
        filename: `${baseName}_MoodleGIFT.txt`,
        content: res.content,
        mimeType: 'text/plain;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'moodle_xml': {
      const res = generateMoodleXml(params);
      return {
        filename: `${baseName}_Moodle.xml`,
        content: res.content,
        mimeType: 'application/xml;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'aiken_txt': {
      const res = generateAikenTxt(params);
      return {
        filename: `${baseName}_Aiken.txt`,
        content: res.content,
        mimeType: 'text/plain;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
    case 'cbt_csv': {
      const res = generateUniversalCsv(params);
      return {
        filename: `${baseName}_CBT.csv`,
        content: res.content,
        mimeType: 'text/csv;charset=utf-8',
        exportedCount: res.exportedCount,
        skippedCount: res.skippedCount,
        formatLabel: meta.label,
      };
    }
  }
}

export function downloadCbtExport(params: CbtExportParams): CbtExportResult {
  const result = buildCbtExport(params);
  if (result.exportedCount === 0) {
    throw new Error(
      `Tidak ada butir soal yang kompatibel untuk format ${result.formatLabel}.`
    );
  }
  const blob = new Blob([result.content], { type: result.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return result;
}
