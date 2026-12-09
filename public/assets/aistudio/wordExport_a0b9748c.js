import { escapeHtml } from '../components/generator/QuestionResult'

function formatMultilineHtml(value = '') {
  return escapeHtml(String(value ?? '').trim()).replace(/\r\n|\r|\n/g, '<br>')
}

function renderSchoolHeader(profile) {
  if (!profile?.schoolName) return ''
  const metaParts = [
    `Tahun Ajaran ${escapeHtml(profile.academicYear || '2026/2027')}`,
    `Semester ${escapeHtml(profile.semester || 'Ganjil')}`,
    profile.teacherName ? `Penyusun: ${escapeHtml(profile.teacherName)}` : '',
  ].filter(Boolean)

  return `
    <table class="kop-table">
      <tr>
        <td style="text-align:center; padding-bottom:6pt;">
          <p style="margin:0 0 2pt 0; font-size:14pt; font-weight:bold; text-transform:uppercase; letter-spacing:0.4pt;">
            ${escapeHtml(profile.schoolName)}
          </p>
          <p style="margin:0 0 0.0001pt 0; font-size:9.5pt; color:#334155;">
            ${metaParts.join(' &bull; ')}
          </p>
        </td>
      </tr>
    </table>
  `
}

function renderQuestionOptions(question) {
  const options = Array.isArray(question.options) ? question.options.filter(Boolean) : []
  if (!options.length) {
    if (String(question.type || '').toLowerCase().includes('isian')) {
      return '<p style="margin:3pt 0 0.0001pt 0; color:#334155;">Jawaban: __________________________________________________</p>'
    }
    return `
      <table class="layout-table" style="margin:2pt 0 0 0;">
        <tr><td style="height:16pt; border-bottom:0.75pt dashed #94a3b8;">&nbsp;</td></tr>
        <tr><td style="height:16pt; border-bottom:0.75pt dashed #94a3b8;">&nbsp;</td></tr>
        <tr><td style="height:16pt; border-bottom:0.75pt dashed #94a3b8;">&nbsp;</td></tr>
      </table>
    `
  }

  const isComplex = String(question.type || '').toLowerCase().includes('kompleks')
  const isTrueFalse = String(question.type || '').toLowerCase().includes('benar')

  const rows = options
    .map((option) => {
      const trimmed = String(option).trim()
      if (isTrueFalse) {
        return `
          <tr>
            <td style="width:18pt; font-weight:bold; padding:0.5pt 0;"><p style="margin:0 0 0.0001pt 0; line-height:1.35;">&#9744;</p></td>
            <td style="padding:0.5pt 0;"><p style="margin:0 0 0.0001pt 0; line-height:1.35;">${formatMultilineHtml(trimmed)}</p></td>
          </tr>
        `
      }

      const match = trimmed.match(/^([A-Ea-e1-9]+[.)])\s*(.*)$/s)
      if (match) {
        const prefix = isComplex ? `&#9744; ${escapeHtml(match[1])}` : escapeHtml(match[1])
        const prefixWidth = isComplex ? '30pt' : '18pt'
        return `
          <tr>
            <td style="width:${prefixWidth}; padding:0.5pt 0; font-weight:normal;">
			  <p style="margin:0 0 0.0001pt 0; line-height:1.35; font-weight:normal;">${prefix}</p>
			</td>
			<td style="padding:0.5pt 0; font-weight:normal;">
			  <p style="margin:0 0 0.0001pt 0; line-height:1.35; font-weight:normal;">${formatMultilineHtml(match[2])}</p>
			</td>
          </tr>
        `
      }

      return `
        <tr>
          <td style="width:18pt; padding:0.5pt 0;"><p style="margin:0 0 0.0001pt 0; line-height:1.35;">${isComplex ? '&#9744;' : '&bull;'}</p></td>
          <td style="padding:0.5pt 0;"><p style="margin:0 0 0.0001pt 0; line-height:1.35;">${formatMultilineHtml(trimmed)}</p></td>
        </tr>
      `
    })
    .join('')

  return `<table class="layout-table" style="margin:0;">${rows}</table>`
}

function renderExamSheetBody({ questions, metadata, profile, showAnswerKey }) {
  const identityTable = `
    <table class="data-table" style="margin-bottom:12pt; background-color:#f8fafc;">
      <tr>
        <td style="width:55%;">
          <table class="layout-table">
            <tr><td style="width:92pt;"><p><b>Mata Pelajaran</b></p></td><td style="width:8pt;"><p>:</p></td><td><p>${escapeHtml(metadata.subject)}</p></td></tr>
            <tr><td><p><b>Jenjang / Kelas</b></p></td><td><p>:</p></td><td><p>${escapeHtml(metadata.level)} &ndash; ${escapeHtml(metadata.grade)}</p></td></tr>
            <tr><td><p><b>Materi Pokok</b></p></td><td><p>:</p></td><td><p>${escapeHtml(metadata.topic)}</p></td></tr>
            <tr><td><p><b>Jumlah Soal</b></p></td><td><p>:</p></td><td><p>${questions.length} Butir</p></td></tr>
          </table>
        </td>
        <td style="width:45%;">
          <table class="layout-table">
            <tr><td style="width:82pt;"><p><b>Nama Siswa</b></p></td><td style="width:8pt;"><p>:</p></td><td><p>......................................</p></td></tr>
            <tr><td><p><b>Kelas / No. Absen</b></p></td><td><p>:</p></td><td><p>......................................</p></td></tr>
            <tr><td><p><b>Hari / Tanggal</b></p></td><td><p>:</p></td><td><p>......................................</p></td></tr>
            <tr><td><p><b>Nilai</b></p></td><td><p>:</p></td><td><p>..................</p></td></tr>
          </table>
        </td>
      </tr>
    </table>
  `

  const questionItems = questions
    .map((q, index) => {
      const imageHtml = q.imageDataUrl
        ? `<p style="margin:3pt 0;"><img src="${q.imageDataUrl}" width="230" style="max-width:230pt; height:auto; border:0.75pt solid #cbd5e1;" /></p>`
        : ''

      return `
        <table class="layout-table" style="margin:0; page-break-inside:avoid;">
          <tr style="page-break-inside:avoid;">
            <td style="width:22pt; font-weight:bold; padding:0;"><p style="margin:0 0 2pt 0; line-height:1.4;">${index + 1}.</p></td>
            <td style="padding:0;">
              <p style="margin:0 0 2pt 0; line-height:1.4;">${formatMultilineHtml(q.question)}</p>
              ${imageHtml}
              ${renderQuestionOptions(q)}
            </td>
          </tr>
        </table>
      `
    })
    .join('<p style="margin:0 0 10pt 0; font-size:1pt; line-height:1pt;">&nbsp;</p>')

  const answerKeySection = showAnswerKey
    ? `
      <br clear="all" style="page-break-before:always;" />
      <h2 style="margin-top:0;">KUNCI JAWABAN &amp; PEMBAHASAN</h2>
      <p class="subtitle">${escapeHtml(metadata.sheetTitle)} &bull; ${escapeHtml(metadata.subject)} (${escapeHtml(metadata.level)} &ndash; ${escapeHtml(metadata.grade)})</p>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:7%; text-align:center;">No.</th>
            <th style="width:23%; text-align:left;">Kunci Jawaban</th>
            <th style="width:70%; text-align:left;">Pembahasan &amp; Pedoman Penskoran</th>
          </tr>
        </thead>
        <tbody>
          ${questions
            .map(
              (q, index) => `
            <tr style="page-break-inside:avoid; background-color:${index % 2 ? '#f8fafc' : '#ffffff'};">
              <td style="text-align:center; font-weight:bold;">${index + 1}</td>
              <td><b>${formatMultilineHtml(q.answer)}</b></td>
              <td>${formatMultilineHtml(q.explanation)}</td>
            </tr>
          `
            )
            .join('')}
        </tbody>
      </table>
    `
    : ''

  return `
    ${renderSchoolHeader(profile)}
    <h2>${escapeHtml(metadata.sheetTitle)}</h2>
    <p class="subtitle">${escapeHtml(metadata.subject)} &bull; ${escapeHtml(metadata.level)} &ndash; ${escapeHtml(metadata.grade)}</p>
    ${identityTable}
    ${questionItems}
    ${answerKeySection}
  `
}

function renderBlueprintBody({ questions, metadata, profile }) {
  const metaTable = `
    <table class="data-table" style="margin-bottom:12pt; background-color:#f8fafc;">
      <tr>
        <td style="width:50%;">
          <table class="layout-table">
            <tr><td style="width:105pt;"><p><b>Jenjang / Kelas</b></p></td><td style="width:8pt;"><p>:</p></td><td><p>${escapeHtml(metadata.level)} / ${escapeHtml(metadata.grade)}</p></td></tr>
            <tr><td><p><b>Mata Pelajaran</b></p></td><td><p>:</p></td><td><p>${escapeHtml(metadata.subject)}</p></td></tr>
            <tr><td><p><b>Materi Pokok</b></p></td><td><p>:</p></td><td><p>${escapeHtml(metadata.topic)}</p></td></tr>
          </table>
        </td>
        <td style="width:50%;">
          <table class="layout-table">
            <tr><td style="width:125pt;"><p><b>Tahun Ajaran / Semester</b></p></td><td style="width:8pt;"><p>:</p></td><td><p>${escapeHtml(profile.academicYear || '2026/2027')} / ${escapeHtml(profile.semester || 'Ganjil')}</p></td></tr>
            <tr><td><p><b>Penyusun</b></p></td><td><p>:</p></td><td><p>${escapeHtml(profile.teacherName || '-')}</p></td></tr>
            <tr><td><p><b>Jumlah Soal</b></p></td><td><p>:</p></td><td><p>${questions.length} Butir</p></td></tr>
          </table>
        </td>
      </tr>
    </table>
  `

  const rows = questions
    .map(
      (q, index) => `
      <tr style="page-break-inside:avoid; background-color:${index % 2 ? '#f8fafc' : '#ffffff'};">
        <td style="text-align:center;">${index + 1}</td>
        <td>${formatMultilineHtml(q.basicCompetency || metadata.indicator)}</td>
        <td>${escapeHtml(metadata.topic)}</td>
        <td>${formatMultilineHtml(q.questionIndicator || '-')}</td>
        <td style="text-align:center;">${escapeHtml(q.cognitiveLevel || q.difficulty)}</td>
        <td>${escapeHtml(q.type)}</td>
        <td style="text-align:center; font-weight:bold;">${index + 1}</td>
      </tr>
    `
    )
    .join('')

  const signature = profile.teacherName
    ? `
      <table class="layout-table" style="margin-top:18pt; page-break-inside:avoid;">
        <tr>
          <td style="width:65%;"></td>
          <td style="width:35%; text-align:left;">
            <p>Penyusun,</p>
            <p style="height:42pt;">&nbsp;</p>
            <p><b>${escapeHtml(profile.teacherName)}</b></p>
            ${profile.teacherNip ? `<p style="font-size:9.5pt; color:#334155;">NIP. ${escapeHtml(profile.teacherNip)}</p>` : ''}
          </td>
        </tr>
      </table>
    `
    : ''

  return `
    ${renderSchoolHeader(profile)}
    <h2>KISI-KISI PENULISAN SOAL</h2>
    <p class="subtitle">${escapeHtml(metadata.subject)} &bull; ${escapeHtml(metadata.level)} (${escapeHtml(metadata.grade)}) &bull; Materi: ${escapeHtml(metadata.topic)}</p>
    ${metaTable}
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:5%; text-align:center;">No</th>
          <th style="width:22%; text-align:left;">Capaian / Tujuan Pembelajaran</th>
          <th style="width:14%; text-align:left;">Materi</th>
          <th style="width:29%; text-align:left;">Indikator Soal</th>
          <th style="width:10%; text-align:center;">Level Kognitif</th>
          <th style="width:12%; text-align:left;">Bentuk Soal</th>
          <th style="width:8%; text-align:center;">No. Soal</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    ${signature}
  `
}

function renderCardsBody({ questions, metadata, profile }) {
  const cards = questions
    .map((q, index) => {
      const imageHtml = q.imageDataUrl
        ? `<p style="margin:3pt 0;"><img src="${q.imageDataUrl}" width="210" style="max-width:210pt; height:auto; border:0.75pt solid #cbd5e1;" /></p>`
        : ''

      return `
        <table class="data-table" style="margin-bottom:14pt; page-break-inside:avoid;">
          <thead>
            <tr>
              <th colspan="2" style="text-align:center; padding:6pt;">
                ${profile.schoolName ? `<p style="font-size:9.5pt; text-transform:uppercase;">${escapeHtml(profile.schoolName)}</p>` : ''}
                <p style="font-size:11pt;">KARTU SOAL NOMOR ${index + 1}</p>
                <p style="margin-top:1pt; font-size:9pt; font-weight:normal; color:#334155;">${escapeHtml(metadata.sheetTitle)} &bull; Tahun Ajaran ${escapeHtml(profile.academicYear || '2026/2027')} (${escapeHtml(profile.semester || 'Ganjil')})</p>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="width:50%;">
                <p><b>Jenjang / Kelas:</b> ${escapeHtml(metadata.level)} / ${escapeHtml(metadata.grade)}</p>
                <p><b>Mata Pelajaran:</b> ${escapeHtml(metadata.subject)}</p>
                <p><b>Materi Pokok:</b> ${escapeHtml(metadata.topic)}</p>
                ${profile.teacherName ? `<p><b>Penyusun:</b> ${escapeHtml(profile.teacherName)}${profile.teacherNip ? ` (NIP. ${escapeHtml(profile.teacherNip)})` : ''}</p>` : ''}
              </td>
              <td style="width:50%;">
                <p><b>Bentuk Soal:</b> ${escapeHtml(q.type)}</p>
                <p><b>Level Kognitif:</b> ${escapeHtml(q.cognitiveLevel || '-')} (${escapeHtml(q.difficulty)})</p>
                <p><b>Nomor Soal:</b> ${index + 1}</p>
              </td>
            </tr>
            <tr>
              <td style="width:50%;">
                <p style="margin-bottom:2pt;"><b>Capaian / Tujuan Pembelajaran:</b></p>
                <p>${formatMultilineHtml(q.basicCompetency || metadata.indicator)}</p>
              </td>
              <td style="width:50%;">
                <p style="margin-bottom:2pt;"><b>Indikator Soal:</b></p>
                <p>${formatMultilineHtml(q.questionIndicator || '-')}</p>
              </td>
            </tr>
            <tr>
              <td colspan="2">
                <p style="margin-bottom:2pt;"><b>Rumusan Butir Soal:</b></p>
                <p style="margin-bottom:2pt;">${formatMultilineHtml(q.question)}</p>
                ${imageHtml}
                ${Array.isArray(q.options) && q.options.length > 0 ? renderQuestionOptions(q) : ''}
              </td>
            </tr>
            <tr style="background-color:#f8fafc;">
              <td colspan="2">
                <p style="margin-bottom:2pt;"><b>Kunci Jawaban:</b> ${formatMultilineHtml(q.answer)}</p>
                <p><b>Pembahasan / Pedoman Penskoran:</b> ${formatMultilineHtml(q.explanation)}</p>
              </td>
            </tr>
          </tbody>
        </table>
      `
    })
    .join('')

  return `
    <h2>KUMPULAN KARTU SOAL</h2>
    <p class="subtitle">${escapeHtml(metadata.subject)} &bull; ${escapeHtml(metadata.level)} (${escapeHtml(metadata.grade)}) &bull; Materi: ${escapeHtml(metadata.topic)}</p>
    ${cards}
  `
}

export function buildWordDocument({ activeTab, questions, metadata, profile, showAnswerKey }) {
  const isLandscape = activeTab === 'kisikisi'
  const pageSizeCss = isLandscape
    ? 'size: 29.7cm 21.0cm; mso-page-orientation: landscape; margin: 1.5cm 1.8cm 1.5cm 1.8cm;'
    : 'size: 21.0cm 29.7cm; mso-page-orientation: portrait; margin: 1.8cm 2.0cm 1.8cm 2.0cm;'

  let body = ''
  if (activeTab === 'soal') {
    body = renderExamSheetBody({ questions, metadata, profile, showAnswerKey })
  } else if (activeTab === 'kisikisi') {
    body = renderBlueprintBody({ questions, metadata, profile })
  } else {
    body = renderCardsBody({ questions, metadata, profile })
  }

  const docTitle = `${activeTab}_${metadata.subject}`

  return `<!doctype html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(docTitle)}</title>
  <!--[if gte mso 9]>
  <xml>
    <w:WordDocument>
      <w:View>Print</w:View>
      <w:Zoom>100</w:Zoom>
      <w:DoNotOptimizeForBrowser/>
    </w:WordDocument>
  </xml>
  <![endif]-->
  <style>
    @page WordSection1 {
      ${pageSizeCss}
    }
    div.WordSection1 {
      page: WordSection1;
    }
    body {
      font-family: Calibri, Arial, sans-serif;
      font-size: 11pt;
      line-height: 1.4;
      color: #0f172a;
      margin: 0;
    }
    p, div, p.MsoNormal {
      margin: 0 0 0.0001pt 0;
      mso-margin-top-alt: 0pt;
      mso-margin-bottom-alt: 0pt;
    }
    h2 {
      text-align: center;
      font-size: 13pt;
      font-weight: bold;
      text-transform: uppercase;
      margin: 0 0 3pt 0;
      color: #0f172a;
    }
    p.subtitle {
      text-align: center;
      font-size: 10pt;
      color: #475569;
      margin: 0 0 12pt 0;
    }
    table.kop-table {
      border-collapse: collapse;
      width: 100%;
      border: none;
      border-bottom: 2.25pt solid #0f172a;
      margin-bottom: 12pt;
    }
    table.kop-table td {
      border: none;
    }
    table.data-table {
      border-collapse: collapse;
      width: 100%;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    table.data-table th,
    table.data-table td {
      border: 1pt solid #64748b;
      padding: 5pt 7pt;
      vertical-align: top;
      font-size: 10pt;
      line-height: 1.35;
    }
    table.data-table th {
      background-color: #e2e8f0;
      color: #0f172a;
      font-weight: bold;
    }
    table.layout-table {
      border-collapse: collapse;
      width: 100%;
      border: none;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    table.layout-table td {
      border: none;
      padding: 1pt 0;
      vertical-align: top;
      font-size: 10.5pt;
      line-height: 1.35;
    }
  </style>
</head>
<body>
  <div class="WordSection1">
    ${body}
  </div>
</body>
</html>`
}
