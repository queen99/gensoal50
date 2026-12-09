import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from 'docx';
import type {
  GeneratedQuestionDraft,
  QuestionDifficulty,
  QuestionType,
  SchoolProfile,
} from '../types';

export type WordExportMode = 'drafts' | 'kisikisi' | 'kartu';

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

// A4 Portrait usable width = 11906 - 2*1134 = 9638 dxa
const PORTRAIT_USABLE_WIDTH = 9638;
const PORTRAIT_NUMBER_COL = 460;
const PORTRAIT_BODY_COL = PORTRAIT_USABLE_WIDTH - PORTRAIT_NUMBER_COL; // 9178 dxa

// A4 Landscape usable width = 16838 - 2*1020 = 14798 dxa
const LANDSCAPE_USABLE_WIDTH = 14798;

const NONE_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const;
const SLATE_EDGE = { style: BorderStyle.SINGLE, size: 6, color: '64748B' } as const;

const NO_BORDER = {
  top: NONE_BORDER,
  bottom: NONE_BORDER,
  left: NONE_BORDER,
  right: NONE_BORDER,
  insideHorizontal: NONE_BORDER,
  insideVertical: NONE_BORDER,
} as const;

const NO_CELL_BORDERS = {
  top: NONE_BORDER,
  bottom: NONE_BORDER,
  left: NONE_BORDER,
  right: NONE_BORDER,
} as const;

const SLATE_CELL_BORDERS = {
  top: SLATE_EDGE,
  bottom: SLATE_EDGE,
  left: SLATE_EDGE,
  right: SLATE_EDGE,
} as const;

const DASHED_LINE_BORDERS = {
  top: NONE_BORDER,
  left: NONE_BORDER,
  right: NONE_BORDER,
  bottom: { style: BorderStyle.DASHED, size: 6, color: '94A3B8' },
} as const;

function defaultBloomLevel(diff: QuestionDifficulty): string {
  if (diff === 'mudah') return 'C1–C2';
  if (diff === 'sedang') return 'C3';
  if (diff === 'sulit') return 'C4';
  return 'C4–C6';
}

function getAcademicPeriod(): { academicYear: string; semester: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 7) {
    return { academicYear: `${year}/${year + 1}`, semester: 'Ganjil' };
  }
  return { academicYear: `${year - 1}/${year}`, semester: 'Genap' };
}

function multilineRuns(
  text: string,
  opts?: { bold?: boolean; size?: number; color?: string }
): TextRun[] {
  const lines = String(text || '').split(/\r\n|\r|\n/);
  const runs: TextRun[] = [];
  lines.forEach((line, i) => {
    runs.push(
      new TextRun({
        text: line,
        bold: opts?.bold,
        size: opts?.size ?? 21,
        color: opts?.color ?? '0F172A',
        font: 'Calibri',
        break: i > 0 ? 1 : undefined,
      })
    );
  });
  return runs;
}

function multilineParagraphs(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    after?: number;
    lastAfter?: number;
    line?: number;
    keepNextLast?: boolean;
  }
): Paragraph[] {
  const rawParagraphs = String(text || '')
    .split(/\r\n|\r|\n/)
    .map((p) => p.trimEnd());
  const nonEmpty = rawParagraphs.filter((p) => p.length > 0);
  const items = nonEmpty.length > 0 ? nonEmpty : [''];
  const afterDefault = opts?.after ?? 75;
  const lastAfter = opts?.lastAfter ?? afterDefault;

  return items.map(
    (lineText, idx) =>
      new Paragraph({
        spacing: {
          after: idx === items.length - 1 ? lastAfter : afterDefault,
          line: opts?.line ?? 276,
        },
        keepNext: opts?.keepNextLast && idx === items.length - 1 ? true : undefined,
        children: [
          new TextRun({
            text: lineText,
            bold: opts?.bold,
            italics: opts?.italics,
            size: opts?.size ?? 21,
            color: opts?.color ?? '0F172A',
            font: 'Calibri',
          }),
        ],
      })
  );
}

function formatAnswerKeyForExport(q: GeneratedQuestionDraft): string {
  const raw = String(q.correct_answer ?? '').trim();

  if (q.type === 'matching') {
    let pairs: Array<{ left: string; right: string }> = [];
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          pairs = parsed
            .map((entry) => ({
              left: String(entry?.left ?? entry?.option_label ?? '').trim(),
              right: String(entry?.right ?? entry?.option_text ?? '').trim(),
            }))
            .filter((p) => p.left || p.right);
        }
      } catch {
        // fallback below
      }
    }
    if (pairs.length === 0 && Array.isArray(q.options) && q.options.length > 0) {
      pairs = q.options
        .map((o) => ({
          left: String(o.option_label ?? '').trim(),
          right: String(o.option_text ?? '').trim(),
        }))
        .filter((p) => p.left || p.right);
    }
    if (pairs.length > 0) {
      return pairs.map((p, idx) => `${idx + 1}. ${p.left} → ${p.right}`).join('\n');
    }
  }

  if (q.type === 'complex_multiple_choice') {
    const parts = raw
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join(', ');
  }

  return raw || '-';
}

async function dataUrlToPngBytes(
  dataUrl: string
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar untuk Word.'));
      el.src = dataUrl;
    });

    const natW = Math.max(160, img.naturalWidth || img.width || 640);
    const natH = Math.max(100, img.naturalHeight || img.height || 360);
    const maxW = 380;
    const maxH = 240;
    const scale = Math.min(1, maxW / natW, maxH / natH);
    const targetW = Math.round(natW * scale);
    const targetH = Math.round(natH * scale);

    const canvas = document.createElement('canvas');
    canvas.width = natW;
    canvas.height = natH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, natW, natH);
    ctx.drawImage(img, 0, 0, natW, natH);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return null;
    const buf = await pngBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), width: targetW, height: targetH };
  } catch {
    return null;
  }
}

async function logoDataUrlToPngBytes(
  dataUrl: string
): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat logo kop surat untuk Word.'));
      el.src = dataUrl;
    });

    const natW = Math.max(32, img.naturalWidth || img.width || 128);
    const natH = Math.max(32, img.naturalHeight || img.height || 128);
    const maxW = 74;
    const maxH = 74;
    const scale = Math.min(maxW / natW, maxH / natH);
    const targetW = Math.max(28, Math.round(natW * scale));
    const targetH = Math.max(28, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = natW;
    canvas.height = natH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, natW, natH);
    ctx.drawImage(img, 0, 0, natW, natH);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (!pngBlob) return null;
    const buf = await pngBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), width: targetW, height: targetH };
  } catch {
    return null;
  }
}

async function buildKopHeader(params: {
  institutionName: string;
  academicYear: string;
  semester: string;
  authorName?: string;
  schoolProfile?: SchoolProfile | null;
  usableWidth: number;
}): Promise<Array<Paragraph | Table>> {
  const sp = params.schoolProfile;
  const schoolTitle = sp?.school_name?.trim() || params.institutionName;
  const parentLines = (sp?.parent_institution || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const effectiveYear = sp?.academic_year?.trim() || params.academicYear;
  const effectiveSemester = sp?.semester || params.semester;
  const effectiveAuthor = sp?.teacher_name?.trim() || params.authorName || '';
  const authorWithNip =
    effectiveAuthor && sp?.teacher_nip?.trim()
      ? `${effectiveAuthor} (NIP. ${sp.teacher_nip.trim()})`
      : effectiveAuthor;

  const addressLine = sp?.address?.trim() || '';
  const phoneFaxLine = [
    sp?.phone?.trim() ? `Telepon. ${sp.phone.trim()}` : '',
    sp?.fax?.trim() ? `Faksimile. ${sp.fax.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const cleanWebsite = sp?.website?.trim() || '';
  const cleanEmail = sp?.email?.trim() || '';

  const [leftLogoPng, rightLogoPng] = await Promise.all([
    sp?.logo_left_data_url ? logoDataUrlToPngBytes(sp.logo_left_data_url) : Promise.resolve(null),
    sp?.logo_right_data_url ? logoDataUrlToPngBytes(sp.logo_right_data_url) : Promise.resolve(null),
  ]);

  const centerParagraphs: Paragraph[] = [
    ...parentLines.map(
      (line) =>
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 15 },
          children: [
            new TextRun({
              text: line.toUpperCase(),
              size: 22,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        })
    ),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: addressLine || phoneFaxLine || cleanWebsite || cleanEmail ? 20 : 0 },
      children: [
        new TextRun({
          text: schoolTitle.toUpperCase(),
          bold: true,
          size: parentLines.length > 0 ? 26 : 28,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  if (addressLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: phoneFaxLine || cleanWebsite || cleanEmail ? 15 : 0 },
        children: [
          new TextRun({
            text: addressLine,
            size: 19,
            color: '1E293B',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (phoneFaxLine) {
    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: cleanWebsite || cleanEmail ? 15 : 0 },
        children: [
          new TextRun({
            text: phoneFaxLine,
            size: 19,
            color: '1E293B',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (cleanWebsite || cleanEmail) {
    const contactRuns: TextRun[] = [];
    if (cleanWebsite) {
      contactRuns.push(
        new TextRun({
          text: `Laman : ${cleanWebsite}`,
          size: 19,
          color: '1E293B',
          font: 'Calibri',
        })
      );
    }
    if (cleanWebsite && cleanEmail) {
      contactRuns.push(
        new TextRun({
          text: ', ',
          size: 19,
          color: '1E293B',
          font: 'Calibri',
        })
      );
    }
    if (cleanEmail) {
      contactRuns.push(
        new TextRun({
          text: 'Pos-el : ',
          size: 19,
          color: '1E293B',
          font: 'Calibri',
        }),
        new TextRun({
          text: cleanEmail,
          size: 19,
          color: '0056D2',
          underline: { type: UnderlineType.SINGLE },
          font: 'Calibri',
        })
      );
    }

    centerParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: contactRuns,
      })
    );
  }

  const kopBottomRule = { style: BorderStyle.DOUBLE, size: 12, color: '0F172A' } as const;
  const kopCellBorders = {
    top: NONE_BORDER,
    left: NONE_BORDER,
    right: NONE_BORDER,
    bottom: kopBottomRule,
  };

  const hasAnyLogo = Boolean(leftLogoPng || rightLogoPng);
  const logoColWidth = params.usableWidth > 12000 ? 1560 : 1320;
  const centerColWidth = hasAnyLogo ? params.usableWidth - logoColWidth * 2 : params.usableWidth;

  const buildLogoParagraph = (logo: { bytes: Uint8Array; width: number; height: number } | null) =>
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: logo
        ? [
            new ImageRun({
              type: 'png',
              data: logo.bytes,
              transformation: {
                width: logo.width,
                height: logo.height,
              },
            }),
          ]
        : [],
    });

  const kopCells: TableCell[] = hasAnyLogo
    ? [
        new TableCell({
          width: { size: logoColWidth, type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: kopCellBorders,
          margins: { top: 20, bottom: 110, left: 40, right: 60 },
          children: [buildLogoParagraph(leftLogoPng)],
        }),
        new TableCell({
          width: { size: centerColWidth, type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: kopCellBorders,
          margins: { top: 20, bottom: 110, left: 80, right: 80 },
          children: centerParagraphs,
        }),
        new TableCell({
          width: { size: logoColWidth, type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: kopCellBorders,
          margins: { top: 20, bottom: 110, left: 60, right: 40 },
          children: [buildLogoParagraph(rightLogoPng)],
        }),
      ]
    : [
        new TableCell({
          width: { size: params.usableWidth, type: WidthType.DXA },
          verticalAlign: VerticalAlign.CENTER,
          borders: kopCellBorders,
          margins: { top: 20, bottom: 110, left: 40, right: 40 },
          children: centerParagraphs,
        }),
      ];

  const kopTable = new Table({
    width: { size: params.usableWidth, type: WidthType.DXA },
    columnWidths: hasAnyLogo ? [logoColWidth, centerColWidth, logoColWidth] : [params.usableWidth],
    borders: NO_BORDER,
    rows: [
      new TableRow({
        cantSplit: true,
        children: kopCells,
      }),
    ],
  });

  const metaParts = [
    `Tahun Ajaran ${effectiveYear}`,
    `Semester ${effectiveSemester}`,
    sp?.npsn?.trim() ? `NPSN: ${sp.npsn.trim()}` : '',
    authorWithNip ? `Penyusun: ${authorWithNip}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  return [
    kopTable,
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 160 },
      children: [
        new TextRun({
          text: metaParts,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
  ];
}

function buildAlignedMetadataBox(params: {
  totalWidth: number;
  columnWidths: [number, number, number, number, number, number];
  leftRows: Array<{ label: string; value: string }>;
  rightRows: Array<{ label: string; value?: string; dottedLine?: boolean }>;
}): Table {
  const rowCount = Math.max(params.leftRows.length, params.rightRows.length);
  const rows: TableRow[] = [];

  for (let r = 0; r < rowCount; r += 1) {
    const isFirst = r === 0;
    const isLast = r === rowCount - 1;
    const leftItem = params.leftRows[r] || { label: '', value: '' };
    const rightItem = params.rightRows[r] || { label: '', value: '' };

    const rowTop = isFirst ? SLATE_EDGE : NONE_BORDER;
    const rowBottom = isLast ? SLATE_EDGE : NONE_BORDER;
    const topPad = isFirst ? 90 : 30;
    const botPad = isLast ? 90 : 30;
    const shading = { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' } as const;

    rows.push(
      new TableRow({
        cantSplit: true,
        children: [
          // Left Label
          new TableCell({
            width: { size: params.columnWidths[0], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: SLATE_EDGE, right: NONE_BORDER },
            margins: { top: topPad, bottom: botPad, left: 120, right: 20 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: leftItem.label,
                    bold: true,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Left Colon
          new TableCell({
            width: { size: params.columnWidths[1], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: NONE_BORDER, right: NONE_BORDER },
            margins: { top: topPad, bottom: botPad, left: 0, right: 20 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: leftItem.label ? ':' : '',
                    bold: true,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Left Value
          new TableCell({
            width: { size: params.columnWidths[2], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: NONE_BORDER, right: SLATE_EDGE },
            margins: { top: topPad, bottom: botPad, left: 20, right: 110 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: leftItem.value,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Right Label
          new TableCell({
            width: { size: params.columnWidths[3], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: SLATE_EDGE, right: NONE_BORDER },
            margins: { top: topPad, bottom: botPad, left: 120, right: 20 },
            children: [
              new Paragraph({
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: rightItem.label,
                    bold: true,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Right Colon
          new TableCell({
            width: { size: params.columnWidths[4], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: NONE_BORDER, right: NONE_BORDER },
            margins: { top: topPad, bottom: botPad, left: 0, right: 20 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: rightItem.label ? ':' : '',
                    bold: true,
                    size: 19,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
          // Right Value (text or crisp full-width dotted line)
          new TableCell({
            width: { size: params.columnWidths[5], type: WidthType.DXA },
            shading,
            borders: { top: rowTop, bottom: rowBottom, left: NONE_BORDER, right: SLATE_EDGE },
            margins: { top: topPad, bottom: botPad, left: 20, right: 120 },
            children: [
              rightItem.dottedLine
                ? new Paragraph({
                    spacing: { after: 0 },
                    border: {
                      bottom: { style: BorderStyle.DOTTED, size: 6, color: '64748B', space: 1 },
                    },
                    children: [new TextRun({ text: ' ', size: 19, font: 'Calibri' })],
                  })
                : new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: rightItem.value || '',
                        size: 19,
                        color: '0F172A',
                        font: 'Calibri',
                      }),
                    ],
                  }),
            ],
          }),
        ],
      })
    );
  }

  return new Table({
    width: { size: params.totalWidth, type: WidthType.DXA },
    columnWidths: [...params.columnWidths],
    borders: NO_BORDER,
    rows,
  });
}

function buildOptionBlocks(
  q: GeneratedQuestionDraft,
  contentWidth: number = PORTRAIT_BODY_COL
): Array<Paragraph | Table> {
  if (q.type === 'multiple_choice') {
    const labelWidth = 380;
    const textWidth = Math.max(1000, contentWidth - labelWidth);

    const rows = q.options.map(
      (opt) =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: labelWidth, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 25, bottom: 25, left: 0, right: 20 },
              children: [
                new Paragraph({
                  spacing: { after: 0, line: 264 },
                  children: [
                    new TextRun({
                      text: `${opt.option_label}.`,
                      size: 21,
                      color: '0F172A',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: textWidth, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 25, bottom: 25, left: 0, right: 0 },
              children: [
                new Paragraph({
                  spacing: { after: 0, line: 264 },
                  children: multilineRuns(opt.option_text, { size: 21 }),
                }),
              ],
            }),
          ],
        })
    );
    return [
      new Table({
        width: { size: contentWidth, type: WidthType.DXA },
        columnWidths: [labelWidth, textWidth],
        borders: NO_BORDER,
        rows,
      }),
    ];
  }

  if (q.type === 'complex_multiple_choice') {
    const checkWidth = 360;
    const labelWidth = 360;
    const textWidth = Math.max(1000, contentWidth - checkWidth - labelWidth);

    const rows = q.options.map(
      (opt) =>
        new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: checkWidth, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 25, bottom: 25, left: 0, right: 40 },
              children: [
                new Paragraph({
                  spacing: { after: 0, line: 264 },
                  children: [
                    new TextRun({
                      text: '☐',
                      size: 21,
                      color: '0F172A',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: labelWidth, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 25, bottom: 25, left: 0, right: 20 },
              children: [
                new Paragraph({
                  spacing: { after: 0, line: 264 },
                  children: [
                    new TextRun({
                      text: `${opt.option_label}.`,
                      size: 21,
                      color: '0F172A',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: textWidth, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 25, bottom: 25, left: 0, right: 0 },
              children: [
                new Paragraph({
                  spacing: { after: 0, line: 264 },
                  children: multilineRuns(opt.option_text, { size: 21 }),
                }),
              ],
            }),
          ],
        })
    );
    return [
      new Table({
        width: { size: contentWidth, type: WidthType.DXA },
        columnWidths: [checkWidth, labelWidth, textWidth],
        borders: NO_BORDER,
        rows,
      }),
    ];
  }

  if (q.type === 'true_false') {
    return [
      new Paragraph({
        spacing: { before: 40, after: 40 },
        children: [
          new TextRun({
            text: '☐\u00A0\u00A0Benar          ☐\u00A0\u00A0Salah',
            size: 21,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
    ];
  }

  if (q.type === 'matching' && q.options.length > 0) {
    const halfWidth = Math.floor(contentWidth / 2);
    const otherHalf = contentWidth - halfWidth;
    const rightItems = [...q.options.map((o) => o.option_text)].reverse();
    const answerBlanks = q.options
      .map((_, i) => `${i + 1}. (......)`)
      .join('     ');

    return [
      new Table({
        width: { size: contentWidth, type: WidthType.DXA },
        columnWidths: [halfWidth, otherHalf],
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: halfWidth, type: WidthType.DXA },
                shading: { fill: 'E2E8F0', type: ShadingType.CLEAR, color: 'auto' },
                borders: SLATE_CELL_BORDERS,
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: 'Kolom A (Premis)',
                        bold: true,
                        size: 20,
                        color: '0F172A',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: otherHalf, type: WidthType.DXA },
                shading: { fill: 'E2E8F0', type: ShadingType.CLEAR, color: 'auto' },
                borders: SLATE_CELL_BORDERS,
                margins: { top: 60, bottom: 60, left: 100, right: 100 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: 'Kolom B (Pasangan)',
                        bold: true,
                        size: 20,
                        color: '0F172A',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
          ...q.options.map(
            (pair, pIdx) =>
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: halfWidth, type: WidthType.DXA },
                    borders: SLATE_CELL_BORDERS,
                    margins: { top: 55, bottom: 55, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        spacing: { after: 0 },
                        children: [
                          new TextRun({
                            text: `${pIdx + 1}. ${pair.option_label}`,
                            size: 20,
                            color: '0F172A',
                            font: 'Calibri',
                          }),
                        ],
                      }),
                    ],
                  }),
                  new TableCell({
                    width: { size: otherHalf, type: WidthType.DXA },
                    borders: SLATE_CELL_BORDERS,
                    margins: { top: 55, bottom: 55, left: 100, right: 100 },
                    children: [
                      new Paragraph({
                        spacing: { after: 0 },
                        children: [
                          new TextRun({
                            text: `${String.fromCharCode(65 + pIdx)}. ${rightItems[pIdx] || pair.option_text}`,
                            size: 20,
                            color: '0F172A',
                            font: 'Calibri',
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              })
          ),
        ],
      }),
      new Paragraph({
        spacing: { before: 80, after: 20 },
        children: [
          new TextRun({
            text: `Pasangan Jawaban:   ${answerBlanks}`,
            size: 19,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      }),
    ];
  }

  if (q.type === 'short_answer') {
    const labelCol = 1020;
    const lineCol = Math.max(1200, contentWidth - labelCol);
    return [
      new Table({
        width: { size: contentWidth, type: WidthType.DXA },
        columnWidths: [labelCol, lineCol],
        borders: NO_BORDER,
        rows: [
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: labelCol, type: WidthType.DXA },
                borders: NO_CELL_BORDERS,
                margins: { top: 80, bottom: 20, left: 0, right: 40 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [
                      new TextRun({
                        text: 'Jawaban:',
                        size: 20,
                        color: '334155',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: lineCol, type: WidthType.DXA },
                borders: {
                  top: NONE_BORDER,
                  left: NONE_BORDER,
                  right: NONE_BORDER,
                  bottom: { style: BorderStyle.DOTTED, size: 6, color: '64748B' },
                },
                margins: { top: 80, bottom: 20, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [new TextRun({ text: ' ', size: 20, font: 'Calibri' })],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ];
  }

  // Essay dashed lines
  return [
    new Table({
      width: { size: contentWidth, type: WidthType.DXA },
      columnWidths: [contentWidth],
      borders: NO_BORDER,
      rows: [0, 1, 2].map(
        () =>
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: contentWidth, type: WidthType.DXA },
                borders: DASHED_LINE_BORDERS,
                margins: { top: 200, bottom: 40, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    spacing: { after: 0 },
                    children: [new TextRun({ text: ' ', size: 18 })],
                  }),
                ],
              }),
            ],
          })
      ),
    }),
  ];
}

export interface ExportDraftsDocxOptions {
  institutionName: string;
  authorName?: string;
  schoolProfile?: SchoolProfile | null;
  drafts: GeneratedQuestionDraft[];
  mode: WordExportMode;
  subjectLabel: string;
  levelLabel: string;
  topicLabel: string;
  indicatorLabel?: string;
  stimulusText?: string;
  includeAnswerKey?: boolean;
}

export async function exportDraftsToDocx(options: ExportDraftsDocxOptions): Promise<string> {
  const {
    institutionName,
    authorName = '',
    schoolProfile = null,
    drafts,
    mode,
    subjectLabel,
    levelLabel,
    topicLabel,
    indicatorLabel = '',
    stimulusText = '',
    includeAnswerKey = true,
  } = options;

  const { academicYear: fallbackYear, semester: fallbackSemester } = getAcademicPeriod();
  const academicYear = schoolProfile?.academic_year?.trim() || fallbackYear;
  const semester = schoolProfile?.semester || fallbackSemester;
  const effectiveSchoolName = schoolProfile?.school_name?.trim() || institutionName;
  const effectiveAuthorName = schoolProfile?.teacher_name?.trim() || authorName;
  const children: Array<Paragraph | Table> = [];

  if (mode === 'kisikisi') {
    children.push(
      ...(await buildKopHeader({
        institutionName: effectiveSchoolName,
        academicYear,
        semester,
        authorName: effectiveAuthorName,
        schoolProfile,
        usableWidth: LANDSCAPE_USABLE_WIDTH,
      }))
    );

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: 'KISI-KISI PENULISAN SOAL',
            bold: true,
            size: 26,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: `${subjectLabel}  •  ${levelLabel}  •  Materi: ${topicLabel || '-'}`,
            size: 20,
            color: '475569',
            font: 'Calibri',
          }),
        ],
      })
    );

    children.push(
      buildAlignedMetadataBox({
        totalWidth: LANDSCAPE_USABLE_WIDTH,
        columnWidths: [1900, 180, 5319, 2400, 180, 4819], // Sum = 14798
        leftRows: [
          { label: 'Jenjang / Kelas', value: levelLabel },
          { label: 'Mata Pelajaran', value: subjectLabel },
          { label: 'Materi Pokok', value: topicLabel || '-' },
        ],
        rightRows: [
          { label: 'Tahun Ajaran / Semester', value: `${academicYear} / ${semester}` },
          { label: 'Penyusun', value: authorName || '-' },
          { label: 'Jumlah Soal', value: `${drafts.length} Butir` },
        ],
      }),
      new Paragraph({ spacing: { after: 160 }, children: [] })
    );

    const headerCells = [
      { title: 'No', width: 650, center: true },
      { title: 'Capaian / Tujuan Pembelajaran', width: 3250, center: false },
      { title: 'Materi', width: 2000, center: false },
      { title: 'Indikator Soal', width: 4548, center: false },
      { title: 'Level Kognitif', width: 1350, center: true },
      { title: 'Bentuk Soal', width: 2000, center: false },
      { title: 'No. Soal', width: 1000, center: true },
    ]; // Sum = 14798

    const headerRow = new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: headerCells.map(
        (col) =>
          new TableCell({
            width: { size: col.width, type: WidthType.DXA },
            verticalAlign: VerticalAlign.CENTER,
            shading: { fill: 'E2E8F0', type: ShadingType.CLEAR, color: 'auto' },
            borders: SLATE_CELL_BORDERS,
            margins: { top: 90, bottom: 90, left: 90, right: 90 },
            children: [
              new Paragraph({
                alignment: col.center ? AlignmentType.CENTER : AlignmentType.LEFT,
                spacing: { after: 0 },
                children: [
                  new TextRun({
                    text: col.title,
                    bold: true,
                    size: 20,
                    color: '0F172A',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          })
      ),
    });

    const dataRows = drafts.map((item, idx) => {
      const bgFill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
      const bloomStr = item.bloom_level || defaultBloomLevel(item.difficulty);
      const cellSpecs = [
        { text: String(idx + 1), center: true, bold: false },
        { text: indicatorLabel || item.specific_indicator || '-', center: false, bold: false },
        { text: item.material_title || topicLabel || item.subject_name, center: false, bold: false },
        {
          text: item.specific_indicator || item.question_text.slice(0, 120),
          center: false,
          bold: false,
        },
        { text: bloomStr, center: true, bold: false },
        { text: TYPE_LABELS[item.type] || item.type, center: false, bold: false },
        { text: String(idx + 1), center: true, bold: true },
      ];

      return new TableRow({
        cantSplit: true,
        children: cellSpecs.map(
          (cell, cIdx) =>
            new TableCell({
              width: { size: headerCells[cIdx].width, type: WidthType.DXA },
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
              borders: SLATE_CELL_BORDERS,
              margins: { top: 75, bottom: 75, left: 90, right: 90 },
              children: [
                new Paragraph({
                  alignment: cell.center ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { after: 0, line: 264 },
                  children: multilineRuns(cell.text, { size: 19, bold: cell.bold }),
                }),
              ],
            })
        ),
      });
    });

    children.push(
      new Table({
        width: { size: LANDSCAPE_USABLE_WIDTH, type: WidthType.DXA },
        columnWidths: headerCells.map((c) => c.width),
        rows: [headerRow, ...dataRows],
      })
    );

    if (authorName) {
      children.push(
        new Paragraph({ spacing: { before: 260 }, children: [] }),
        new Table({
          width: { size: LANDSCAPE_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [10298, 4500],
          borders: NO_BORDER,
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 10298, type: WidthType.DXA },
                  borders: NO_CELL_BORDERS,
                  children: [new Paragraph({ children: [] })],
                }),
                new TableCell({
                  width: { size: 4500, type: WidthType.DXA },
                  borders: NO_CELL_BORDERS,
                  children: [
                    new Paragraph({
                      spacing: { after: 520 },
                      children: [new TextRun({ text: 'Penyusun,', size: 21, font: 'Calibri' })],
                    }),
                    new Paragraph({
                      children: [
                        new TextRun({ text: authorName, bold: true, size: 21, font: 'Calibri' }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }
  } else if (mode === 'kartu') {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: 'KUMPULAN KARTU SOAL',
            bold: true,
            size: 26,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 },
        children: [
          new TextRun({
            text: `${subjectLabel}  •  ${levelLabel}  •  Materi: ${topicLabel || '-'}`,
            size: 20,
            color: '475569',
            font: 'Calibri',
          }),
        ],
      })
    );

    if (stimulusText.trim()) {
      children.push(
        new Table({
          width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [PORTRAIT_USABLE_WIDTH],
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
                  shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 90, bottom: 90, left: 130, right: 130 },
                  children: [
                    new Paragraph({
                      spacing: { after: 50 },
                      children: [
                        new TextRun({
                          text: 'Stimulus Global / Wacana Acuan:',
                          bold: true,
                          size: 20,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    ...multilineParagraphs(stimulusText.trim(), { size: 20, after: 60, lastAfter: 0 }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 160 }, children: [] })
      );
    }

    const halfCardWidth = Math.floor(PORTRAIT_USABLE_WIDTH / 2); // 4819
    const otherCardHalf = PORTRAIT_USABLE_WIDTH - halfCardWidth; // 4819
    const cardStemInnerWidth = PORTRAIT_USABLE_WIDTH - 240; // 9398 dxa

    for (let idx = 0; idx < drafts.length; idx += 1) {
      const item = drafts[idx];
      const imgData = item.image_data_url ? await dataUrlToPngBytes(item.image_data_url) : null;
      const formattedKey = formatAnswerKeyForExport(item);

      const stemChildren: Array<Paragraph | Table> = [];
      if (item.stimulus_text?.trim()) {
        stemChildren.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({ text: 'Stimulus:', bold: true, size: 20, font: 'Calibri' }),
            ],
          }),
          ...multilineParagraphs(item.stimulus_text.trim(), {
            size: 20,
            after: 60,
            lastAfter: 90,
          })
        );
      }

      if (imgData) {
        stemChildren.push(
          new Paragraph({
            spacing: { before: 20, after: 90 },
            children: [
              new ImageRun({
                data: imgData.bytes,
                transformation: { width: imgData.width, height: imgData.height },
                type: 'png',
              }),
            ],
          })
        );
      }

      stemChildren.push(
        new Paragraph({
          spacing: { after: 40 },
          children: [
            new TextRun({ text: 'Rumusan Butir Soal:', bold: true, size: 20, font: 'Calibri' }),
          ],
        }),
        ...multilineParagraphs(item.question_text, {
          size: 20,
          after: 60,
          lastAfter: item.options.length > 0 ? 70 : 0,
        })
      );

      if (item.options.length > 0) {
        stemChildren.push(...buildOptionBlocks(item, cardStemInnerWidth));
      }

      const explAndScoreRuns: TextRun[] = [];
      if (item.explanation?.trim()) {
        explAndScoreRuns.push(
          new TextRun({ text: 'Pembahasan: ', bold: true, size: 19, font: 'Calibri' }),
          ...multilineRuns(item.explanation.trim(), { size: 19 })
        );
      }
      if (item.scoring_guideline?.trim()) {
        explAndScoreRuns.push(
          new TextRun({
            text: 'Pedoman Penskoran: ',
            bold: true,
            size: 19,
            font: 'Calibri',
            break: explAndScoreRuns.length > 0 ? 1 : undefined,
          }),
          ...multilineRuns(item.scoring_guideline.trim(), { size: 19 })
        );
      }
      if (explAndScoreRuns.length === 0) {
        explAndScoreRuns.push(new TextRun({ text: '-', size: 19, font: 'Calibri' }));
      }

      children.push(
        new Table({
          width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [halfCardWidth, otherCardHalf],
          rows: [
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  columnSpan: 2,
                  width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
                  shading: { fill: 'E2E8F0', type: ShadingType.CLEAR, color: 'auto' },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 90, bottom: 90, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { after: 20 },
                      children: [
                        new TextRun({
                          text: effectiveSchoolName.toUpperCase(),
                          bold: true,
                          size: 19,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { after: 20 },
                      children: [
                        new TextRun({
                          text: `KARTU SOAL NOMOR ${idx + 1}`,
                          bold: true,
                          size: 22,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { after: 0 },
                      children: [
                        new TextRun({
                          text: `${subjectLabel}  •  Tahun Ajaran ${academicYear} (${semester})`,
                          size: 18,
                          color: '334155',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: halfCardWidth, type: WidthType.DXA },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 75, bottom: 75, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({ text: 'Jenjang / Kelas: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({ text: levelLabel, size: 19, font: 'Calibri' }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({ text: 'Mata Pelajaran: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({
                          text: item.subject_name || subjectLabel,
                          size: 19,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: authorName ? 30 : 0 },
                      children: [
                        new TextRun({ text: 'Materi Pokok: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({
                          text: item.material_title || topicLabel || '-',
                          size: 19,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    ...(authorName
                      ? [
                          new Paragraph({
                            spacing: { after: 0 },
                            children: [
                              new TextRun({ text: 'Penyusun: ', bold: true, size: 19, font: 'Calibri' }),
                              new TextRun({ text: authorName, size: 19, font: 'Calibri' }),
                            ],
                          }),
                        ]
                      : []),
                  ],
                }),
                new TableCell({
                  width: { size: otherCardHalf, type: WidthType.DXA },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 75, bottom: 75, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({ text: 'Bentuk Soal: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({
                          text: TYPE_LABELS[item.type] || item.type,
                          size: 19,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({ text: 'Level Kognitif: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({
                          text: `${item.bloom_level || defaultBloomLevel(item.difficulty)} (${
                            DIFFICULTY_LABELS[item.difficulty] || item.difficulty
                          })`,
                          size: 19,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 0 },
                      children: [
                        new TextRun({ text: 'Nomor Soal: ', bold: true, size: 19, font: 'Calibri' }),
                        new TextRun({ text: String(idx + 1), size: 19, font: 'Calibri' }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: halfCardWidth, type: WidthType.DXA },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 75, bottom: 75, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({
                          text: 'Capaian / Tujuan Pembelajaran:',
                          bold: true,
                          size: 19,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 0, line: 264 },
                      children: multilineRuns(indicatorLabel || item.specific_indicator || '-', {
                        size: 19,
                      }),
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: otherCardHalf, type: WidthType.DXA },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 75, bottom: 75, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 30 },
                      children: [
                        new TextRun({ text: 'Indikator Soal:', bold: true, size: 19, font: 'Calibri' }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 0, line: 264 },
                      children: multilineRuns(item.specific_indicator || '-', { size: 19 }),
                    }),
                  ],
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  columnSpan: 2,
                  width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 90, bottom: 90, left: 120, right: 120 },
                  children: stemChildren,
                }),
              ],
            }),
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  columnSpan: 2,
                  width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
                  shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 80, bottom: 80, left: 120, right: 120 },
                  children: [
                    new Paragraph({
                      spacing: { after: 40, line: 264 },
                      children: [
                        new TextRun({ text: 'Kunci Jawaban: ', bold: true, size: 19, font: 'Calibri' }),
                        ...multilineRuns(formattedKey, {
                          size: 19,
                          bold: formattedKey.length <= 36 && !formattedKey.includes('\n'),
                        }),
                      ],
                    }),
                    new Paragraph({
                      spacing: { after: 0, line: 264 },
                      children: explAndScoreRuns,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 220 }, children: [] })
      );
    }
  } else {
    // Naskah Soal mode
    children.push(
      ...(await buildKopHeader({
        institutionName: effectiveSchoolName,
        academicYear,
        semester,
        authorName: effectiveAuthorName,
        schoolProfile,
        usableWidth: PORTRAIT_USABLE_WIDTH,
      }))
    );

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: [
          new TextRun({
            text: `NASKAH SOAL ${subjectLabel.toUpperCase()}`,
            bold: true,
            size: 26,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 160 },
        children: [
          new TextRun({
            text: `${levelLabel}  •  Materi: ${topicLabel || '-'}`,
            size: 20,
            color: '475569',
            font: 'Calibri',
          }),
        ],
      })
    );

    // 6-column aligned Identity Box (colons align vertically in both Word & LibreOffice)
    children.push(
      buildAlignedMetadataBox({
        totalWidth: PORTRAIT_USABLE_WIDTH,
        columnWidths: [1620, 180, 3260, 1480, 180, 2918], // Sum = 9638
        leftRows: [
          { label: 'Mata Pelajaran', value: subjectLabel },
          { label: 'Jenjang / Kelas', value: levelLabel },
          { label: 'Materi Pokok', value: topicLabel || '-' },
          { label: 'Jumlah Soal', value: `${drafts.length} Butir` },
        ],
        rightRows: [
          { label: 'Nama Siswa', dottedLine: true },
          { label: 'Kelas / Absen', dottedLine: true },
          { label: 'Hari / Tanggal', dottedLine: true },
          { label: 'Nilai', dottedLine: true },
        ],
      }),
      new Paragraph({ spacing: { after: 160 }, children: [] })
    );

    if (stimulusText.trim()) {
      children.push(
        new Table({
          width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [PORTRAIT_USABLE_WIDTH],
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
                  shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
                  borders: SLATE_CELL_BORDERS,
                  margins: { top: 100, bottom: 100, left: 140, right: 140 },
                  children: [
                    new Paragraph({
                      spacing: { after: 50 },
                      children: [
                        new TextRun({
                          text: 'STIMULUS / WACANA ACUAN',
                          bold: true,
                          size: 20,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    ...multilineParagraphs(stimulusText.trim(), {
                      size: 21,
                      after: 60,
                      lastAfter: 0,
                      line: 276,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ spacing: { after: 160 }, children: [] })
      );
    }

    for (let idx = 0; idx < drafts.length; idx += 1) {
      const q = drafts[idx];
      const imgData = q.image_data_url ? await dataUrlToPngBytes(q.image_data_url) : null;

      // Build logical vertical blocks in exact reading order:
      // 1) Stimulus Butir (if present) -> 2) Image (if present) -> 3) Question Stem -> 4) Options
      const orderedBlocks: Array<Array<Paragraph | Table>> = [];

      if (q.stimulus_text?.trim()) {
        orderedBlocks.push(
          multilineParagraphs(q.stimulus_text.trim(), {
            size: 21,
            after: 70,
            lastAfter: 80,
            line: 276,
            keepNextLast: true,
          })
        );
      }

      if (imgData) {
        orderedBlocks.push([
          new Paragraph({
            spacing: { before: 20, after: 80 },
            keepNext: true,
            children: [
              new ImageRun({
                data: imgData.bytes,
                transformation: { width: imgData.width, height: imgData.height },
                type: 'png',
              }),
            ],
          }),
        ]);
      }

      orderedBlocks.push(
        multilineParagraphs(q.question_text, {
          size: 21,
          after: 70,
          lastAfter: 70,
          line: 276,
          keepNextLast: true,
        })
      );

      orderedBlocks.push(buildOptionBlocks(q, PORTRAIT_BODY_COL));

      const questionRows = orderedBlocks.map((blockContent, blockIdx) => {
        const isFirst = blockIdx === 0;
        const isLast = blockIdx === orderedBlocks.length - 1;
        return new TableRow({
          cantSplit: isFirst || blockIdx === orderedBlocks.length - 1 ? false : true,
          children: [
            new TableCell({
              width: { size: PORTRAIT_NUMBER_COL, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 0, bottom: isLast ? 0 : 10, left: 0, right: 30 },
              children: [
                isFirst
                  ? new Paragraph({
                      spacing: { after: 0, line: 276 },
                      keepNext: orderedBlocks.length > 1,
                      children: [
                        new TextRun({
                          text: `${idx + 1}.`,
                          bold: true,
                          size: 21,
                          color: '0F172A',
                          font: 'Calibri',
                        }),
                      ],
                    })
                  : new Paragraph({ spacing: { after: 0 }, children: [] }),
              ],
            }),
            new TableCell({
              width: { size: PORTRAIT_BODY_COL, type: WidthType.DXA },
              borders: NO_CELL_BORDERS,
              margins: { top: 0, bottom: isLast ? 0 : 10, left: 0, right: 0 },
              children: blockContent,
            }),
          ],
        });
      });

      children.push(
        new Table({
          width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [PORTRAIT_NUMBER_COL, PORTRAIT_BODY_COL],
          borders: NO_BORDER,
          rows: questionRows,
        }),
        new Paragraph({ spacing: { after: 150 }, children: [] })
      );
    }

    if (includeAnswerKey) {
      children.push(
        new Paragraph({ children: [new PageBreak()] }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 40 },
          children: [
            new TextRun({
              text: 'KUNCI JAWABAN & PEMBAHASAN',
              bold: true,
              size: 26,
              color: '0F172A',
              font: 'Calibri',
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 160 },
          children: [
            new TextRun({
              text: `${subjectLabel} (${levelLabel})  •  Materi: ${topicLabel || '-'}`,
              size: 20,
              color: '475569',
              font: 'Calibri',
            }),
          ],
        })
      );

      const keyColWidths = [640, 2500, 6498] as const; // Sum = 9638
      const keyHeader = new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: [
          { text: 'No.', width: keyColWidths[0], center: true },
          { text: 'Kunci Jawaban', width: keyColWidths[1], center: false },
          { text: 'Pembahasan & Pedoman Penskoran', width: keyColWidths[2], center: false },
        ].map(
          (col) =>
            new TableCell({
              width: { size: col.width, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              shading: { fill: 'E2E8F0', type: ShadingType.CLEAR, color: 'auto' },
              borders: SLATE_CELL_BORDERS,
              margins: { top: 90, bottom: 90, left: 95, right: 95 },
              children: [
                new Paragraph({
                  alignment: col.center ? AlignmentType.CENTER : AlignmentType.LEFT,
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: col.text,
                      bold: true,
                      size: 20,
                      color: '0F172A',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            })
        ),
      });

      const keyRows = drafts.map((q, idx) => {
        const bgFill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
        const formattedKey = formatAnswerKeyForExport(q);
        const keyParagraphs = multilineParagraphs(formattedKey, {
          size: 19,
          bold: formattedKey.length <= 36 && !formattedKey.includes('\n'),
          after: 40,
          lastAfter: 0,
          line: 264,
        });

        const explanationParagraphs: Paragraph[] = [];
        if (q.explanation?.trim()) {
          explanationParagraphs.push(
            ...multilineParagraphs(q.explanation.trim(), {
              size: 19,
              after: 45,
              lastAfter: q.scoring_guideline?.trim() ? 55 : 0,
              line: 264,
            })
          );
        }
        if (q.scoring_guideline?.trim()) {
          explanationParagraphs.push(
            new Paragraph({
              spacing: { after: 0, line: 264 },
              children: [
                new TextRun({
                  text: 'Pedoman Penskoran: ',
                  bold: true,
                  size: 19,
                  color: '0F172A',
                  font: 'Calibri',
                }),
                ...multilineRuns(q.scoring_guideline.trim(), { size: 19 }),
              ],
            })
          );
        }
        if (explanationParagraphs.length === 0) {
          explanationParagraphs.push(
            new Paragraph({
              spacing: { after: 0 },
              children: [new TextRun({ text: '-', size: 19, font: 'Calibri' })],
            })
          );
        }

        return new TableRow({
          cantSplit: true,
          children: [
            new TableCell({
              width: { size: keyColWidths[0], type: WidthType.DXA },
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
              borders: SLATE_CELL_BORDERS,
              margins: { top: 75, bottom: 75, left: 95, right: 95 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 0 },
                  children: [
                    new TextRun({
                      text: String(idx + 1),
                      bold: true,
                      size: 19,
                      color: '0F172A',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: keyColWidths[1], type: WidthType.DXA },
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
              borders: SLATE_CELL_BORDERS,
              margins: { top: 75, bottom: 75, left: 95, right: 95 },
              children: keyParagraphs,
            }),
            new TableCell({
              width: { size: keyColWidths[2], type: WidthType.DXA },
              shading: { fill: bgFill, type: ShadingType.CLEAR, color: 'auto' },
              borders: SLATE_CELL_BORDERS,
              margins: { top: 75, bottom: 75, left: 95, right: 95 },
              children: explanationParagraphs,
            }),
          ],
        });
      });

      children.push(
        new Table({
          width: { size: PORTRAIT_USABLE_WIDTH, type: WidthType.DXA },
          columnWidths: [...keyColWidths],
          rows: [keyHeader, ...keyRows],
        })
      );
    }
  }

  const isLandscape = mode === 'kisikisi';
  const usableWidth = isLandscape ? LANDSCAPE_USABLE_WIDTH : PORTRAIT_USABLE_WIDTH;
  const footerDocLabel =
    mode === 'drafts'
      ? `Naskah Soal ${subjectLabel}`
      : mode === 'kisikisi'
        ? `Kisi-Kisi ${subjectLabel}`
        : `Kartu Soal ${subjectLabel}`;

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              orientation: isLandscape ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
              width: 11906, // A4 21.0cm in twips
              height: 16838, // A4 29.7cm in twips
            },
            margin: isLandscape
              ? { top: 850, bottom: 850, left: 1020, right: 1020 }
              : { top: 1020, bottom: 1020, left: 1134, right: 1134 },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                tabStops: [{ type: TabStopType.RIGHT, position: usableWidth }],
                border: {
                  top: { color: 'CBD5E1', style: BorderStyle.SINGLE, size: 6, space: 4 },
                },
                children: [
                  new TextRun({
                    text: `${effectiveSchoolName}  •  ${footerDocLabel}`,
                    size: 17,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                  new TextRun({
                    children: [new Tab(), 'Halaman ', PageNumber.CURRENT, ' dari ', PageNumber.TOTAL_PAGES],
                    size: 17,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const modeSlug = mode === 'drafts' ? 'naskah_soal' : mode === 'kisikisi' ? 'kisi_kisi' : 'kartu_soal';
  const safeName = `${modeSlug}_${subjectLabel}_${topicLabel}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 52);
  const filename = `${safeName || modeSlug}.docx`;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}
