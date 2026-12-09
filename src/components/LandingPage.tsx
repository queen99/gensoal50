import { useMemo, useState } from 'react';
import {
  BookOpen,
  Building2,
  CheckCircle2,
  Code2,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Gift,
  Image as ImageIcon,
  KeyRound,
  LayoutGrid,
  LogIn,
  MessageCircle,
  Minus,
  Package,
  PlayCircle,
  Plus,
  Presentation,
  Settings,
  Smartphone,
  Sparkles,
  Table2,
  Users,
  Wand2,
  Zap,
} from 'lucide-react';
import {
  buildCbtExport,
  CBT_EXPORT_OPTIONS,
  downloadCbtExport,
  type CbtExportFormat,
} from '../lib/cbtExport';
import { exportDraftsToDocx, type WordExportMode } from '../lib/wordExport';
import type {
  AuthSession,
  GeneratedQuestionDraft,
  InstitutionProfile,
  SchoolProfile,
  SubjectItem,
  UserAccount,
  UserAiKey,
} from '../types';
import { AdminUserPanel } from './AdminUserPanel';
import { AiQuestionGenerator } from './AiQuestionGenerator';
import { ClassroomPracticeModal } from './ClassroomPracticeModal';
import { SchoolProfilePanel } from './SchoolProfilePanel';
import { UserSettingsPanel } from './UserSettingsPanel';

interface LandingPageProps {
  institution: InstitutionProfile;
  isAuthenticated: boolean;
  onNavigateLogin: () => void;
  onEnterWorkspace: () => void;
}

type PreviewTab = 'soal' | 'kisi' | 'kartu';
type EngineMode = 'gemini' | 'chatgpt';
type DifficultyTier = 'mudah' | 'sedang' | 'sulit';
type EcosystemTab = 'generator' | 'school' | 'settings' | 'dashboard';
type ExportPreviewChoice = 'word' | CbtExportFormat;

const ADMIN_WA_DISPLAY = '0812-2025-9960';
const ADMIN_WA_HREF =
  'https://wa.me/6281220259960?text=Halo%20Admin%20KalamSoal%2C%20saya%20ingin%20bertanya%20mengenai%20aplikasi%20KalamSoal.';

const DEMO_SUBJECTS: SubjectItem[] = [
  {
    subject_id: 'demo_sub_bio',
    institution_id: 'kalamsoal-demo',
    subject_name: 'Biologi',
    level: 'SMA · Kelas 10 (Fase E)',
    created_by: 'demo-admin-uid',
  },
  {
    subject_id: 'demo_sub_ipa',
    institution_id: 'kalamsoal-demo',
    subject_name: 'Ilmu Pengetahuan Alam (IPA)',
    level: 'SMP · Kelas 8 (Fase D)',
    created_by: 'demo-admin-uid',
  },
  {
    subject_id: 'demo_sub_mat',
    institution_id: 'kalamsoal-demo',
    subject_name: 'Matematika',
    level: 'SMP · Kelas 7 (Fase D)',
    created_by: 'demo-admin-uid',
  },
];

interface ModelCompositionRow {
  id: string;
  title: string;
  subtitle: string;
  enabled: boolean;
  count: number;
  difficulty: DifficultyTier;
}

const INITIAL_MODEL_ROWS: ModelCompositionRow[] = [
  {
    id: 'pg',
    title: 'Pilihan Ganda',
    subtitle: 'Otomatis sesuai jenjang: SD (A–C), SMP (A–D), SMA/SMK (A–E)',
    enabled: true,
    count: 10,
    difficulty: 'sedang',
  },
  {
    id: 'pgk',
    title: 'Pilihan Ganda Kompleks',
    subtitle: 'Lebih dari satu jawaban benar (format AKM)',
    enabled: true,
    count: 5,
    difficulty: 'sulit',
  },
  {
    id: 'bs',
    title: 'Benar / Salah',
    subtitle: 'Evaluasi kebenaran pernyataan secara terukur',
    enabled: true,
    count: 4,
    difficulty: 'mudah',
  },
  {
    id: 'matching',
    title: 'Menjodohkan',
    subtitle: 'Pasangan premis dan padanan dengan pengecoh',
    enabled: true,
    count: 2,
    difficulty: 'sedang',
  },
  {
    id: 'short',
    title: 'Isian Singkat',
    subtitle: 'Jawaban pasti kata kunci, angka, atau istilah',
    enabled: true,
    count: 2,
    difficulty: 'mudah',
  },
  {
    id: 'essay',
    title: 'Uraian / Esai',
    subtitle: 'Analisis terbuka lengkap dengan rubrik skor',
    enabled: true,
    count: 2,
    difficulty: 'sulit',
  },
];

const DEMO_SESSION: AuthSession = {
  uid: 'demo-admin-uid',
  userDocId: 'demo_admin',
  name: 'Siti Rahmawati, S.Pd.',
  email: 'guru.pratinjau@sekolah.sch.id',
  role: 'admin',
  status: 'active',
  institutionId: 'kalamsoal-demo',
};

const INITIAL_DEMO_SCHOOL: SchoolProfile = {
  uid: 'demo-admin-uid',
  owner_uid: 'demo-admin-uid',
  parent_institution: 'PEMERINTAH KOTA NUSANTARA',
  school_name: 'SMP Negeri 1 Nusantara',
  npsn: '20109999',
  school_level: 'SMP / MTs',
  address: 'Jalan Pendidikan No. 12 Kota Nusantara 60188',
  phone: '(021) 555-0199',
  fax: '(021) 555-0198',
  website: 'smpn1nusantara.sch.id',
  email: 'info@smpn1nusantara.sch.id',
  principal_name: 'Drs. Ahmad Suryanto, M.Pd.',
  principal_nip: '19720415 199802 1 002',
  teacher_name: 'Siti Rahmawati, S.Pd.',
  teacher_nip: '19890812 201503 2 004',
  academic_year: '2025/2026',
  semester: 'Genap',
};

const INITIAL_DEMO_USERS: UserAccount[] = [
  {
    user_id: 'demo_user_1',
    institution_id: 'kalamsoal-demo',
    name: 'Ahmad Fauzi, S.Pd.',
    email: 'ahmad.fauzi@gmail.com',
    phone: '085712345678',
    role: 'teacher',
    status: 'pending',
    claimed_uid: '',
    owner_email: 'ahmad.fauzi@gmail.com',
    created_by: 'self_registration',
  },
  {
    user_id: 'demo_user_2',
    institution_id: 'kalamsoal-demo',
    name: 'Dewi Lestari, M.Pd.',
    email: 'dewi.lestari@gmail.com',
    phone: '081298765432',
    role: 'teacher',
    status: 'active',
    claimed_uid: 'demo_claimed_2',
    owner_email: 'dewi.lestari@gmail.com',
    created_by: 'demo-admin-uid',
  },
  {
    user_id: 'demo_user_3',
    institution_id: 'kalamsoal-demo',
    name: 'Budi Santoso, S.Kom.',
    email: 'budi.santoso@gmail.com',
    phone: '081345678901',
    role: 'teacher',
    status: 'active',
    claimed_uid: 'demo_claimed_3',
    owner_email: 'budi.santoso@gmail.com',
    created_by: 'demo-admin-uid',
  },
];

const INITIAL_DEMO_AI_KEY: UserAiKey = {
  uid: 'demo-admin-uid',
  owner_uid: 'demo-admin-uid',
  gemini_api_key: 'AIzaSyPratinjauDemoKeyContoh123456',
  openai_api_key: '',
};

function MangroveDiagramSvg() {
  return (
    <svg
      viewBox="0 0 320 180"
      className="w-full h-36 rounded-lg border border-[#C4C5D7] bg-[#F3F2FE]"
      role="img"
      aria-label="Ilustrasi penampang ekosistem mangrove pesisir"
    >
      <rect x="0" y="0" width="320" height="96" fill="#EEF2FF" />
      <circle cx="268" cy="34" r="14" fill="#FDBA74" opacity="0.85" />
      <rect x="0" y="96" width="320" height="84" fill="#DBEAFE" />
      <path
        d="M0 102 Q 40 96, 80 102 T 160 102 T 240 102 T 320 102"
        fill="none"
        stroke="#60A5FA"
        strokeWidth="2"
      />
      <path d="M0 148 Q 95 138, 190 152 T 320 144 L320 180 L0 180 Z" fill="#C7B299" />

      <ellipse cx="88" cy="48" rx="46" ry="26" fill="#15803D" opacity="0.9" />
      <ellipse cx="64" cy="56" rx="28" ry="18" fill="#16A34A" opacity="0.85" />
      <ellipse cx="112" cy="56" rx="26" ry="18" fill="#22C55E" opacity="0.85" />
      <path d="M84 64 L84 102" stroke="#78350F" strokeWidth="7" strokeLinecap="round" />
      <path d="M84 86 Q 64 114, 52 150" fill="none" stroke="#78350F" strokeWidth="3.2" />
      <path d="M84 88 Q 74 118, 68 152" fill="none" stroke="#78350F" strokeWidth="3" />
      <path d="M84 88 Q 96 118, 102 152" fill="none" stroke="#78350F" strokeWidth="3" />
      <path d="M84 84 Q 108 112, 120 150" fill="none" stroke="#78350F" strokeWidth="3.2" />

      <ellipse cx="182" cy="64" rx="30" ry="18" fill="#16A34A" opacity="0.9" />
      <path d="M182 74 L182 106" stroke="#78350F" strokeWidth="5" strokeLinecap="round" />
      <path d="M182 94 Q 166 120, 158 152" fill="none" stroke="#78350F" strokeWidth="2.5" />
      <path d="M182 94 Q 198 120, 206 150" fill="none" stroke="#78350F" strokeWidth="2.5" />

      <ellipse cx="132" cy="124" rx="9" ry="4" fill="#0037B0" />
      <polygon points="122,124 116,120 116,128" fill="#0037B0" />
      <ellipse cx="222" cy="128" rx="10" ry="4.5" fill="#1D4ED8" />
      <polygon points="233,128 240,124 240,132" fill="#1D4ED8" />

      <rect x="10" y="10" width="114" height="20" rx="6" fill="#FFFFFF" stroke="#C4C5D7" />
      <text x="20" y="24" fontSize="9.5" fontWeight="600" fill="#1A1B23">
        Zona Akar Tunjang
      </text>
      <rect x="196" y="154" width="114" height="20" rx="6" fill="#FFFFFF" stroke="#C4C5D7" />
      <text x="207" y="168" fontSize="9.5" fontWeight="600" fill="#0037B0">
        Area Asuhan Ikan
      </text>
    </svg>
  );
}

const COMPACT_TYPE_LABELS: Record<GeneratedQuestionDraft['type'], string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'PG Kompleks',
  true_false: 'Benar / Salah',
  matching: 'Menjodohkan',
  short_answer: 'Isian Singkat',
  essay: 'Uraian / Esai',
};

export function LandingPage({
  institution,
  isAuthenticated,
  onNavigateLogin,
  onEnterWorkspace,
}: LandingPageProps) {
  const [demoInstitution, setDemoInstitution] = useState<InstitutionProfile>(institution);
  const [activeTab, setActiveTab] = useState<PreviewTab>('soal');
  const [engineMode, setEngineMode] = useState<EngineMode>('gemini');
  const [isEditingPreview, setIsEditingPreview] = useState(false);
  const [showStimulusPreview, setShowStimulusPreview] = useState(true);
  const [previewStimulus, setPreviewStimulus] = useState(
    'Perhatikan penampang ekosistem mangrove di pesisir pantai. Akar tunjang bakau menjadi tempat berlindung kepiting bakau dan ikan kecil dari gelombang pasang, sekaligus menyerap nutrien berlebih dari daratan.'
  );
  const [previewQuestion, setPreviewQuestion] = useState(
    'Berdasarkan stimulus di atas, apabila hutan mangrove di kawasan pesisir tersebut dikonversi seluruhnya menjadi tambak terbuka, dampak ekologis jangka pendek yang paling mungkin terjadi pada populasi ikan karang muda adalah...'
  );

  const [modelRows, setModelRows] = useState<ModelCompositionRow[]>(INITIAL_MODEL_ROWS);
  const [exportChoice, setExportChoice] = useState<ExportPreviewChoice>('google_forms_school');
  const [wordPreviewMode, setWordPreviewMode] = useState<WordExportMode>('drafts');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [exportingWord, setExportingWord] = useState(false);

  const [ecosystemTab, setEcosystemTab] = useState<EcosystemTab>('generator');
  const [demoSchoolProfile, setDemoSchoolProfile] = useState<SchoolProfile>(INITIAL_DEMO_SCHOOL);
  const [demoUsers, setDemoUsers] = useState<UserAccount[]>(INITIAL_DEMO_USERS);
  const [demoUserAiKey, setDemoUserAiKey] = useState<UserAiKey | null>(INITIAL_DEMO_AI_KEY);
  const [showClassroomModal, setShowClassroomModal] = useState(false);

  // Real GeneratedQuestionDraft[] package shared across Hero, Word Export, 7 CBT Exporters, and ClassroomPracticeModal
  const demoDrafts: GeneratedQuestionDraft[] = useMemo(
    () => [
      {
        temp_id: 'demo-q1',
        subject_name: 'Biologi',
        material_title: 'Ekosistem Mangrove Pesisir',
        type: 'multiple_choice',
        difficulty: 'hots',
        bloom_level: 'C4',
        specific_indicator:
          'Disajikan stimulus ekosistem mangrove, peserta didik dapat menganalisis dampak konversi lahan terhadap populasi ikan muda.',
        question_text: previewQuestion,
        options: [
          {
            option_label: 'A',
            option_text:
              'Meningkatnya keanekaragaman spesies akibat perluasan area cahaya matahari',
          },
          {
            option_label: 'B',
            option_text:
              'Menurunnya tingkat kelulushidupan karena hilangnya area asuhan alami',
          },
          {
            option_label: 'C',
            option_text:
              'Stabilnya rantai makanan karena kepiting bakau berpindah ke laut dalam',
          },
          {
            option_label: 'D',
            option_text:
              'Meningkatnya populasi ikan predator besar secara permanen di pesisir',
          },
        ],
        correct_answer: 'B',
        explanation:
          'Akar tunjang bakau berfungsi sebagai nursery ground (area asuhan). Hilangnya area ini menyebabkan ikan muda rentan terhadap predator dan arus.',
        scoring_guideline: 'Skor 10 jika memilih B, skor 0 jika jawaban lain.',
        with_stimulus: true,
        stimulus_text: previewStimulus,
        quality_warnings: [],
        status: 'approved',
      },
      {
        temp_id: 'demo-q2',
        subject_name: 'Biologi',
        material_title: 'Ekosistem Mangrove Pesisir',
        type: 'complex_multiple_choice',
        difficulty: 'hots',
        bloom_level: 'C4',
        specific_indicator:
          'Peserta didik dapat menentukan dua dampak langsung degradasi hutan bakau terhadap lingkungan pesisir.',
        question_text:
          'Pilih dua dampak ekologis yang langsung muncul apabila vegetasi mangrove di muara sungai ditebang habis.',
        options: [
          {
            option_label: 'A',
            option_text: 'Laju abrasi garis pantai meningkat akibat hilangnya peredam ombak',
          },
          {
            option_label: 'B',
            option_text: 'Habitat asuhan kepiting bakau dan benih ikan pesisir rusak',
          },
          {
            option_label: 'C',
            option_text: 'Kadar oksigen terlarut di zona palung laut dalam naik drastis',
          },
          {
            option_label: 'D',
            option_text: 'Erosi daratan menjadi berkurang karena air mengalir lebih cepat',
          },
        ],
        correct_answer: 'A, B',
        explanation:
          'Akar mangrove menahan energi gelombang sekaligus menjadi habitat asuhan biota pesisir.',
        scoring_guideline: 'Skor 15 jika kedua jawaban benar dipilih tepat.',
        with_stimulus: false,
        quality_warnings: [],
        status: 'approved',
      },
      {
        temp_id: 'demo-q3',
        subject_name: 'Biologi',
        material_title: 'Adaptasi Tumbuhan Bakau',
        type: 'true_false',
        difficulty: 'mudah',
        bloom_level: 'C2',
        specific_indicator:
          'Peserta didik dapat menilai fungsi struktur akar napas pada tumbuhan mangrove.',
        question_text:
          'Akar napas (pneumatofora) pada mangrove tumbuh mencuat ke atas permukaan lumpur untuk membantu pertukaran gas di habitat tergenang.',
        options: [
          { option_label: 'Benar', option_text: 'Benar' },
          { option_label: 'Salah', option_text: 'Salah' },
        ],
        correct_answer: 'Benar',
        explanation:
          'Tanah berlumpur pesisir miskin oksigen terlarut sehingga mangrove mengandalkan akar napas.',
        scoring_guideline: 'Skor 10 jika memilih Benar.',
        with_stimulus: false,
        quality_warnings: [],
        status: 'approved',
      },
      {
        temp_id: 'demo-q4',
        subject_name: 'Biologi',
        material_title: 'Zonasi & Biota Mangrove',
        type: 'matching',
        difficulty: 'sedang',
        bloom_level: 'C3',
        specific_indicator:
          'Peserta didik dapat menjodohkan komponen ekosistem mangrove dengan perannya.',
        question_text:
          'Pasangkan struktur atau organisme pesisir di sebelah kiri dengan peran ekologisnya di sebelah kanan.',
        options: [
          { option_label: 'Akar tunjang', option_text: 'Penahan ombak & area asuhan ikan' },
          { option_label: 'Detritus serasah daun', option_text: 'Sumber energi awal rantai makanan' },
          { option_label: 'Kepiting bakau', option_text: 'Pengurai & pengaduk sedimen lumpur' },
        ],
        correct_answer: JSON.stringify([
          { left: 'Akar tunjang', right: 'Penahan ombak & area asuhan ikan' },
          { left: 'Detritus serasah daun', right: 'Sumber energi awal rantai makanan' },
          { left: 'Kepiting bakau', right: 'Pengurai & pengaduk sedimen lumpur' },
        ]),
        explanation:
          'Setiap komponen memiliki relung ekologis berbeda yang saling menopang produktivitas pesisir.',
        scoring_guideline: 'Skor 5 untuk setiap pasangan benar (maksimal 15).',
        with_stimulus: false,
        quality_warnings: [],
        status: 'approved',
      },
      {
        temp_id: 'demo-q5',
        subject_name: 'Biologi',
        material_title: 'Adaptasi Tumbuhan Bakau',
        type: 'short_answer',
        difficulty: 'mudah',
        bloom_level: 'C1',
        specific_indicator:
          'Peserta didik dapat menyebutkan istilah area asuhan biota muda di kawasan mangrove.',
        question_text:
          'Istilah ekologi untuk kawasan akar bakau yang berfungsi sebagai tempat membesarkan larva dan ikan muda disebut ... ground.',
        options: [],
        correct_answer: 'nursery',
        explanation: 'Nursery ground berarti daerah pengasuhan atau pembesaran anakan biota perairan.',
        scoring_guideline: 'Skor 10 jika menjawab nursery.',
        with_stimulus: false,
        quality_warnings: [],
        status: 'approved',
      },
      {
        temp_id: 'demo-q6',
        subject_name: 'Biologi',
        material_title: 'Konservasi Pesisir',
        type: 'essay',
        difficulty: 'hots',
        bloom_level: 'C5',
        specific_indicator:
          'Peserta didik dapat merumuskan solusi rehabilitasi kawasan pesisir berbasis keseimbangan ekologi-ekonomi.',
        question_text:
          'Jelaskan dua langkah strategis agar aktivitas budidaya tambak masyarakat pesisir tetap berjalan tanpa merusak sabuk hijau mangrove!',
        options: [],
        correct_answer:
          'Menerapkan sistem silvofishery (wanamina) dan mempertahankan zona sempadan pantai selebar minimal 100 meter dengan penanaman bakau.',
        explanation:
          'Silvofishery memadukan kolam budidaya ramah lingkungan di sela tegakan bakau sehingga ekonomi warga dan ekosistem tetap terjaga.',
        scoring_guideline: 'Skor 20 untuk dua solusi logis + alasan ekologis yang tepat.',
        with_stimulus: false,
        quality_warnings: [],
        status: 'approved',
      },
    ],
    [previewQuestion, previewStimulus]
  );

  // Real buildCbtExport output computed live from app engine (src/lib/cbtExport.ts)
  const liveCbtExport = useMemo(() => {
    if (exportChoice === 'word') return null;
    return buildCbtExport({
      format: exportChoice,
      institutionName: demoSchoolProfile.school_name || demoInstitution.institution_name,
      subjectLabel: 'Biologi',
      levelLabel: 'Kelas 10 (Fase E)',
      topicLabel: 'Ekosistem Mangrove Pesisir',
      stimulusText: previewStimulus,
      academicYear: demoSchoolProfile.academic_year,
      semester: demoSchoolProfile.semester,
      schoolLevel: demoSchoolProfile.school_level,
      schoolClassGrade: '10',
      rombelRange: '1-6',
      schoolSubject: 'Biologi',
      schoolSubjectShort: 'BIO',
      mergeStimulusIntoQuestion: true,
      drafts: demoDrafts,
    });
  }, [demoDrafts, demoInstitution.institution_name, demoSchoolProfile, exportChoice, previewStimulus]);

  const totalQuestions = useMemo(
    () =>
      modelRows.reduce(
        (sum, row) => (row.enabled ? sum + Math.max(0, row.count) : sum),
        0
      ),
    [modelRows]
  );

  const accentColor =
    demoInstitution.accent_color && demoInstitution.accent_color !== '#1E40AF'
      ? demoInstitution.accent_color
      : '#0037B0';

  function handlePrimaryAction() {
    if (isAuthenticated) {
      onEnterWorkspace();
    } else {
      onNavigateLogin();
    }
  }

  function toggleModelRow(id: string) {
    setModelRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, enabled: !row.enabled } : row))
    );
  }

  function updateModelCount(id: string, nextCount: number) {
    const clamped = Math.max(0, Math.min(50, Number.isFinite(nextCount) ? nextCount : 0));
    setModelRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, count: clamped } : row))
    );
  }

  function updateModelDifficulty(id: string, difficulty: DifficultyTier) {
    setModelRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, difficulty } : row))
    );
  }

  async function handleDownloadDemoWord(mode: WordExportMode) {
    setExportingWord(true);
    setExportFeedback(null);
    try {
      const filename = await exportDraftsToDocx({
        institutionName: demoSchoolProfile.school_name || demoInstitution.institution_name,
        authorName: demoSchoolProfile.teacher_name || DEMO_SESSION.name,
        schoolProfile: demoSchoolProfile,
        drafts: demoDrafts,
        mode,
        subjectLabel: 'Biologi',
        levelLabel: 'Kelas 10 (Fase E)',
        topicLabel: 'Ekosistem Mangrove Pesisir',
        indicatorLabel: 'Menganalisis fungsi ekologis serta konservasi kawasan mangrove pesisir.',
        stimulusText: previewStimulus,
        includeAnswerKey: true,
      });
      setExportFeedback(
        `File Word contoh (${filename}) berhasil dibuat langsung dari mesin ekspor app.`
      );
    } catch {
      setExportFeedback('Gagal membuat file Word pratinjau.');
    } finally {
      setExportingWord(false);
    }
  }

  function handleDownloadDemoCbt() {
    if (exportChoice === 'word') return;
    setExportFeedback(null);
    try {
      const res = downloadCbtExport({
        format: exportChoice,
        institutionName: demoSchoolProfile.school_name || demoInstitution.institution_name,
        subjectLabel: 'Biologi',
        levelLabel: 'Kelas 10 (Fase E)',
        topicLabel: 'Ekosistem Mangrove Pesisir',
        stimulusText: previewStimulus,
        academicYear: demoSchoolProfile.academic_year,
        semester: demoSchoolProfile.semester,
        schoolLevel: demoSchoolProfile.school_level,
        schoolClassGrade: '10',
        rombelRange: '1-6',
        schoolSubject: 'Biologi',
        schoolSubjectShort: 'BIO',
        mergeStimulusIntoQuestion: true,
        drafts: demoDrafts,
      });
      setExportFeedback(
        `Berhasil mengunduh ${res.filename} (${res.exportedCount} soal) dari eksportir CBT asli.`
      );
    } catch {
      setExportFeedback('Format ini tidak memiliki butir kompatibel untuk diunduh.');
    }
  }

  const currentHeroWordMode: WordExportMode =
    activeTab === 'kisi' ? 'kisikisi' : activeTab === 'kartu' ? 'kartu' : 'drafts';

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#1A1B23] flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 bg-[#FAF8FF]/95 backdrop-blur-xs border-b border-[#C4C5D7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 sm:gap-6">
          <a
            href="#beranda"
            className="inline-flex items-center gap-2.5 text-[#1A1B23] whitespace-nowrap shrink-0"
          >
            <span
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-white shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <BookOpen className="w-4 h-4" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight text-[#1A1B23]">
              KalamSoal
            </span>
          </a>

          <nav
            aria-label="Navigasi utama"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold text-[#434655]"
          >
            <a
              href="#pratinjau"
              className="hover:text-[#0037B0] transition-colors whitespace-nowrap shrink-0"
            >
              Pratinjau Soal
            </a>
            <a
              href="#model-soal"
              className="hover:text-[#0037B0] transition-colors whitespace-nowrap shrink-0"
            >
              6 Model Soal
            </a>
            <a
              href="#galeri-fitur"
              className="hover:text-[#0037B0] transition-colors whitespace-nowrap shrink-0"
            >
              Galeri Fitur
            </a>
            <a
              href="#ekspor-kelas"
              className="hover:text-[#0037B0] transition-colors whitespace-nowrap shrink-0"
            >
              Ekspor &amp; Kelas
            </a>
            <a
              href="#sekolah-admin"
              className="hover:text-[#0037B0] transition-colors whitespace-nowrap shrink-0"
            >
              Komponen App
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePrimaryAction}
              style={{ backgroundColor: accentColor }}
              className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-white text-xs sm:text-sm font-semibold btn-3d-primary whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{isAuthenticated ? 'Buka Ruang Kerja' : 'Masuk / Daftar'}</span>
            </button>
          </div>
        </div>
      </header>

      <main id="beranda" className="flex-1">
        {/* 1. Hero & Interactive Live App Workbench */}
        <section id="pratinjau" className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-5 flex flex-col gap-5 sm:gap-6 pt-1 sm:pt-2 min-w-0">
              <span
                role="status"
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#E8E7F3] text-[#1A1B23] text-xs font-semibold w-fit max-w-full"
              >
                <span className="inline-block w-2 h-2 rounded-full bg-[#EA580C] shrink-0" aria-hidden="true" />
                <span className="truncate">Gemini AI, ChatGPT Web &amp; Gambar Ilustrasi</span>
              </span>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] lg:leading-[1.14] font-bold tracking-tight text-[#1A1B23] text-balance">
                Susun Soal, Kisi-Kisi, Kartu Soal, hingga CBT dalam Satu Meja Kerja
              </h1>

              <p className="text-sm sm:text-base text-[#434655] leading-relaxed max-w-prose">
                Seluruh pratinjau di halaman ini terhubung langsung ke mesin aplikasi KalamSoal—coba
                susun &amp; sunting butir soal, unduh contoh Word (<code>.docx</code>) atau Google
                Forms ASAS, jalankan Mode Latihan Kelas, hingga atur Kop Identitas Sekolah.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full text-white text-sm font-semibold btn-3d-primary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Zap className="w-4 h-4" />
                  <span>{isAuthenticated ? 'Buka Generator Soal' : 'Masuk ke Ruang Kerja'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowClassroomModal(true)}
                  className="inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-2.5 sm:py-3 rounded-full bg-white text-[#1A1B23] border border-[#C4C5D7] hover:bg-[#F3F2FE] text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Presentation className="w-4 h-4 text-[#0037B0]" />
                  <span>Coba Latihan Kelas</span>
                </button>

                <a
                  href={ADMIN_WA_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 sm:py-3 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Tertarik? Chat Kami!</span>
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-4 pt-5 border-t border-[#C4C5D7]">
                <div className="flex items-start gap-2.5">
                  <Edit3 className="w-4 h-4 text-[#0037B0] mt-0.5 shrink-0" />
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-[#1A1B23]">Editor &amp; Gambar AI</span>
                    <span className="text-xs text-[#434655] mt-0.5">
                      Sunting stimulus, butir soal, kunci &amp; ilustrasi langsung
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Download className="w-4 h-4 text-[#EA580C] mt-0.5 shrink-0" />
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-[#1A1B23]">Word &amp; 7 Format CBT</span>
                    <span className="text-xs text-[#434655] mt-0.5">
                      Kop naskah .docx, Google Forms ASAS, Moodle &amp; CSV
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Presentation className="w-4 h-4 text-[#0037B0] mt-0.5 shrink-0" />
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-[#1A1B23]">Latihan Kelas</span>
                    <span className="text-xs text-[#434655] mt-0.5">
                      Modal proyektor asli dengan timer soal &amp; pembahasan
                    </span>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Users className="w-4 h-4 text-[#15803D] mt-0.5 shrink-0" />
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-[#1A1B23]">Daftar, BYOK &amp; WA</span>
                    <span className="text-xs text-[#434655] mt-0.5">
                      API Key pribadi aman, PWA &amp; aktivasi admin via WA
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Interactive Live Workbench */}
            <div className="lg:col-span-7 min-w-0">
              <div className="surface-card rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-5 py-3 sm:py-3.5 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#434655]">Mesin AI:</span>
                    <div className="inline-flex p-0.5 rounded-full bg-[#EDEDF9] border border-[#C4C5D7]">
                      <button
                        type="button"
                        onClick={() => setEngineMode('gemini')}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          engineMode === 'gemini'
                            ? 'bg-[#0037B0] text-white'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        Gemini AI
                      </button>
                      <button
                        type="button"
                        onClick={() => setEngineMode('chatgpt')}
                        className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          engineMode === 'chatgpt'
                            ? 'bg-[#0037B0] text-white'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        ChatGPT Web
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-[#15803D]">
                      {engineMode === 'gemini' ? 'Otomatis · Flash Lite' : 'Salin Prompt & Impor JSON'}
                    </span>
                    <button
                      type="button"
                      disabled={exportingWord}
                      onClick={() => handleDownloadDemoWord(currentHeroWordMode)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#0037B0] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingWord ? 'Membuat...' : 'Unduh .docx'}</span>
                    </button>
                  </div>
                </div>

                <div className="p-4 sm:p-5 flex flex-col gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div
                      role="tablist"
                      aria-label="Pratinjau Hasil Generasi"
                      className="inline-flex flex-wrap p-1 rounded-2xl sm:rounded-full bg-[#EDEDF9] border border-[#C4C5D7] gap-1 max-w-full"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'soal'}
                        onClick={() => setActiveTab('soal')}
                        className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          activeTab === 'soal'
                            ? 'bg-white text-[#0037B0] shadow-xs'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Soal ({demoDrafts.length})</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'kisi'}
                        onClick={() => setActiveTab('kisi')}
                        className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          activeTab === 'kisi'
                            ? 'bg-white text-[#0037B0] shadow-xs'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        <Table2 className="w-3.5 h-3.5" />
                        <span>Kisi-Kisi</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={activeTab === 'kartu'}
                        onClick={() => setActiveTab('kartu')}
                        className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          activeTab === 'kartu'
                            ? 'bg-white text-[#0037B0] shadow-xs'
                            : 'text-[#434655] hover:text-[#1A1B23]'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Kartu Soal</span>
                      </button>
                    </div>

                    <span className="font-mono text-xs text-[#434655] tabular-nums">
                      {demoSchoolProfile.school_name} · Biologi Fase E
                    </span>
                  </div>

                  {activeTab === 'soal' && (
                    <div className="flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setIsEditingPreview((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              isEditingPreview
                                ? 'bg-[#0037B0] text-white border-[#0037B0]'
                                : 'bg-white text-[#1A1B23] border-[#C4C5D7] hover:border-[#0037B0]'
                            }`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{isEditingPreview ? 'Selesai Edit' : 'Edit Soal #1'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowStimulusPreview((v) => !v)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              showStimulusPreview
                                ? 'bg-white text-[#1A1B23] border-[#0037B0]'
                                : 'bg-white text-[#434655] border-[#C4C5D7] hover:border-[#0037B0]'
                            }`}
                          >
                            <ImageIcon className="w-3.5 h-3.5 text-[#EA580C]" />
                            <span>
                              {showStimulusPreview ? 'Sembunyikan Stimulus' : 'Tampilkan Stimulus'}
                            </span>
                          </button>
                        </div>

                        <span
                          className={`text-xs font-semibold px-2 ${
                            isEditingPreview ? 'text-[#0037B0]' : 'text-[#434655]'
                          }`}
                        >
                          {isEditingPreview ? 'Perubahan tersinkron ke Ekspor' : 'Terhubung ke Ekspor'}
                        </span>
                      </div>

                      {showStimulusPreview && (
                        <div className="p-3.5 sm:p-4 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex flex-col gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-semibold text-[#0037B0]">
                              Stimulus Bacaan &amp; Ilustrasi
                            </span>
                            <span className="text-[#434655]">Dapat diedit atau buat gambar AI</span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                            <div className="sm:col-span-5">
                              <MangroveDiagramSvg />
                            </div>
                            <div className="sm:col-span-7">
                              {isEditingPreview ? (
                                <textarea
                                  rows={4}
                                  value={previewStimulus}
                                  onChange={(e) => setPreviewStimulus(e.target.value)}
                                  aria-label="Sunting stimulus contoh"
                                  className="w-full p-2.5 rounded-lg bg-white border border-[#0037B0] text-xs leading-relaxed text-[#1A1B23] focus:outline-none"
                                />
                              ) : (
                                <p className="text-xs sm:text-sm text-[#1A1B23] leading-relaxed">
                                  {previewStimulus}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-col gap-3">
                        <div className="flex items-start gap-2.5">
                          <span className="font-mono text-xs text-[#0037B0] font-semibold pt-1 tabular-nums">
                            01.
                          </span>
                          {isEditingPreview ? (
                            <textarea
                              rows={3}
                              value={previewQuestion}
                              onChange={(e) => setPreviewQuestion(e.target.value)}
                              aria-label="Sunting pertanyaan contoh"
                              className="w-full p-2.5 rounded-lg bg-white border border-[#0037B0] text-sm font-medium leading-relaxed text-[#1A1B23] focus:outline-none"
                            />
                          ) : (
                            <p className="text-sm text-[#1A1B23] font-medium leading-relaxed">
                              {demoDrafts[0].question_text}
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 pl-4 sm:pl-7">
                          {demoDrafts[0].options.slice(0, 3).map((opt) => {
                            const isKey = opt.option_label === demoDrafts[0].correct_answer;
                            return (
                              <div
                                key={opt.option_label}
                                className={`px-3.5 py-2 rounded-lg border text-xs sm:text-sm flex items-center justify-between gap-2 ${
                                  isKey
                                    ? 'bg-white border-[#0037B0] text-[#0037B0] font-semibold'
                                    : 'bg-[#F3F2FE] border-[#C4C5D7] text-[#1A1B23]'
                                }`}
                              >
                                <span>
                                  {opt.option_label}. {opt.option_text}
                                </span>
                                {isKey && (
                                  <span className="text-xs font-bold text-[#15803D] shrink-0">
                                    Kunci
                                  </span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'kisi' && (
                    <div className="overflow-x-auto border border-[#C4C5D7] rounded-xl">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-[#F3F2FE] border-b border-[#C4C5D7]">
                            <th className="px-3.5 py-2.5 text-xs font-semibold text-[#434655]">No</th>
                            <th className="px-3.5 py-2.5 text-xs font-semibold text-[#434655]">
                              Indikator Soal
                            </th>
                            <th className="px-3.5 py-2.5 text-xs font-semibold text-[#434655]">
                              Level
                            </th>
                            <th className="px-3.5 py-2.5 text-xs font-semibold text-[#434655]">
                              Model
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#C4C5D7]/70 bg-white">
                          {demoDrafts.slice(0, 4).map((item, idx) => (
                            <tr key={item.temp_id}>
                              <td className="px-3.5 py-2.5 font-mono text-xs text-[#1A1B23] tabular-nums">
                                {idx + 1}
                              </td>
                              <td className="px-3.5 py-2.5 text-xs text-[#1A1B23]">
                                {item.specific_indicator}
                              </td>
                              <td className="px-3.5 py-2.5 font-mono text-xs text-[#0037B0] font-semibold whitespace-nowrap">
                                {item.bloom_level}
                              </td>
                              <td className="px-3.5 py-2.5 text-xs font-medium text-[#434655] whitespace-nowrap">
                                {COMPACT_TYPE_LABELS[item.type]}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {activeTab === 'kartu' && (
                    <div className="border border-[#C4C5D7] rounded-xl overflow-hidden bg-white">
                      <div className="px-4 py-2.5 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#1A1B23]">Kartu Soal Nomor 01</span>
                        <span className="font-mono text-xs text-[#0037B0] font-semibold">
                          Level: {demoDrafts[0].bloom_level} · {COMPACT_TYPE_LABELS[demoDrafts[0].type]}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 p-4 border-b border-[#C4C5D7]/70">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[11px] font-semibold text-[#434655]">
                            Mata Pelajaran
                          </span>
                          <span className="text-xs sm:text-sm text-[#1A1B23] font-semibold">
                            {demoDrafts[0].subject_name} — {demoDrafts[0].material_title}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[11px] font-semibold text-[#434655]">
                            Kunci &amp; Pedoman Skor
                          </span>
                          <span className="text-xs sm:text-sm text-[#15803D] font-semibold">
                            {demoDrafts[0].correct_answer} ({demoDrafts[0].scoring_guideline})
                          </span>
                        </div>
                      </div>
                      <div className="p-4 flex flex-col gap-1.5">
                        <span className="text-[11px] font-semibold text-[#434655]">
                          Rumusan Butir Soal
                        </span>
                        <p className="text-xs sm:text-sm text-[#1A1B23] leading-relaxed">
                          {demoDrafts[0].question_text}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. 6 Model Soal dalam Satu Komposisi */}
        <section id="model-soal" className="bg-[#F3F2FE] border-y border-[#C4C5D7] py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1B23] text-balance">
                  01. Atur 6 Model Soal dalam Satu Komposisi
                </h2>
                <p className="text-sm sm:text-base text-[#434655] leading-relaxed">
                  Aktifkan bentuk soal yang diperlukan, tentukan jumlah butir, dan pilih level
                  kognitifnya secara terpadu sebelum generasi dimulai. Opsi pilihan ganda otomatis
                  menyesuaikan jenjang (SD: A–C, SMP: A–D, SMA/SMK: A–E).
                </p>
              </div>
              <div className="text-sm font-semibold text-[#0037B0] tabular-nums whitespace-nowrap">
                Total Komposisi: <span className="text-lg font-bold">{totalQuestions}</span> Soal
              </div>
            </div>

            <div className="surface-card rounded-2xl overflow-hidden">
              <div className="hidden md:grid md:grid-cols-12 gap-4 px-6 py-3.5 bg-[#EDEDF9] border-b border-[#C4C5D7]">
                <div className="col-span-5 text-xs font-semibold text-[#434655]">
                  Jenis &amp; Model Soal
                </div>
                <div className="col-span-3 text-xs font-semibold text-[#434655]">Jumlah Soal</div>
                <div className="col-span-4 text-xs font-semibold text-[#434655]">
                  Tingkat Kesulitan
                </div>
              </div>

              <div className="divide-y divide-[#C4C5D7]/70">
                {modelRows.map((row) => (
                  <div
                    key={row.id}
                    className={`grid grid-cols-1 md:grid-cols-12 gap-4 items-center px-4 sm:px-6 py-4 bg-white transition-opacity ${
                      row.enabled ? 'opacity-100' : 'opacity-50'
                    }`}
                  >
                    <div className="md:col-span-5 flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={row.enabled}
                        onChange={() => toggleModelRow(row.id)}
                        aria-label={`Aktifkan ${row.title}`}
                        className="w-4 h-4 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0] cursor-pointer shrink-0"
                      />
                      <div className="flex flex-col min-w-0">
                        <span className="text-sm font-semibold text-[#1A1B23]">{row.title}</span>
                        <span className="text-xs text-[#434655]">{row.subtitle}</span>
                      </div>
                    </div>

                    <div className="md:col-span-3 flex items-center gap-2">
                      <span className="md:hidden text-xs font-semibold text-[#434655]">
                        Jumlah:
                      </span>
                      <div className="inline-flex items-center rounded-full border border-[#C4C5D7] bg-[#F3F2FE] p-0.5">
                        <button
                          type="button"
                          onClick={() => updateModelCount(row.id, row.count - 1)}
                          aria-label={`Kurangi ${row.title}`}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#1A1B23] hover:bg-[#EDEDF9] transition-colors cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={row.count}
                          onChange={(e) => updateModelCount(row.id, parseInt(e.target.value, 10))}
                          aria-label={`Jumlah soal ${row.title}`}
                          className="w-10 text-center bg-transparent border-0 p-0 font-mono text-xs text-[#1A1B23] tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateModelCount(row.id, row.count + 1)}
                          aria-label={`Tambah ${row.title}`}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[#1A1B23] hover:bg-[#EDEDF9] transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-4 flex items-center gap-2">
                      <span className="md:hidden text-xs font-semibold text-[#434655]">
                        Kesulitan:
                      </span>
                      <select
                        value={row.difficulty}
                        onChange={(e) =>
                          updateModelDifficulty(row.id, e.target.value as DifficultyTier)
                        }
                        aria-label={`Tingkat kesulitan ${row.title}`}
                        className="w-full md:w-52 px-3.5 py-2 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-semibold text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
                      >
                        <option value="mudah">Mudah (LOTS C1–C2)</option>
                        <option value="sedang">Sedang (MOTS C3)</option>
                        <option value="sulit">Sulit (HOTS C4–C6)</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-4 sm:px-6 py-4 bg-[#F3F2FE] border-t border-[#C4C5D7] flex flex-wrap items-center justify-between gap-4">
                <p className="text-xs sm:text-sm text-[#434655]">
                  Komposisi ini otomatis memetakan bobot skor pada{' '}
                  <span className="font-semibold text-[#1A1B23]">Kisi-Kisi</span>,{' '}
                  <span className="font-semibold text-[#1A1B23]">Kartu Soal</span>, dan{' '}
                  <span className="font-semibold text-[#1A1B23]">Ekspor CBT</span>.
                </p>
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-full text-white text-sm font-semibold btn-3d-primary whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>Generate Paket Soal</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Galeri Semua Fitur & Ilustrasi Aplikasi */}
        <section id="galeri-fitur" className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-2">
          <div className="flex flex-col gap-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1B23] text-balance">
                  02. Gambaran Lengkap Fitur &amp; Ilustrasi Aplikasi
                </h2>
                <p className="text-sm sm:text-base text-[#434655] leading-relaxed">
                  Dari penyusunan soal bergambar AI, presentasi kelas ber-timer, cetak naskah
                  Word berkop sekolah, ekspor 7 format CBT, hingga aplikasi PWA untuk guru.
                </p>
              </div>
              <button
                type="button"
                onClick={handlePrimaryAction}
                style={{ backgroundColor: accentColor }}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full text-white text-xs sm:text-sm font-semibold btn-3d-primary whitespace-nowrap shrink-0 w-fit cursor-pointer"
              >
                <Zap className="w-4 h-4" />
                <span>{isAuthenticated ? 'Buka Meja Kerja' : 'Mulai Gunakan Sekarang'}</span>
              </button>
            </div>

            {/* Featured Studio Workflow Banner */}
            <div className="surface-card rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-5 relative min-h-[220px] sm:min-h-[260px] bg-[#E8E7F3]">
                <img
                  src="/images/hero-exam-studio.jpg"
                  alt="Guru menyusun soal evaluasi dan kisi-kisi di ruang kerja KalamSoal"
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="lg:col-span-7 p-5 sm:p-7 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-xs font-semibold text-[#0037B0] w-fit">
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Meja Kerja Guru Modern</span>
                  </div>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1A1B23]">
                    Susun Naskah, Atur Stimulus &amp; Arsipkan dalam Bank Soal Pribadi
                  </h3>
                  <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                    Pilih jenjang otomatis (<strong>SD: opsi A–C</strong>,{' '}
                    <strong>SMP: opsi A–D</strong>, <strong>SMA/SMK: opsi A–E</strong>), tentukan
                    kelas/fase, mata pelajaran, topik/KD, dan tinjau setiap butir sebelum dicetak
                    atau dibagikan ke siswa.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-[#C4C5D7]">
                  <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 flex items-center gap-2.5">
                    <FolderOpen className="w-4 h-4 text-[#0037B0] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1A1B23] truncate">Bank Soal</div>
                      <div className="text-[11px] text-[#434655] truncate">Simpan &amp; edit ulang</div>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 flex items-center gap-2.5">
                    <Building2 className="w-4 h-4 text-[#0037B0] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1A1B23] truncate">Identitas Sekolah</div>
                      <div className="text-[11px] text-[#434655] truncate">Kop Word otomatis</div>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 flex items-center gap-2.5">
                    <KeyRound className="w-4 h-4 text-[#15803D] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#1A1B23] truncate">BYOK API Key</div>
                      <div className="text-[11px] text-[#434655] truncate">Privat tiap akun</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Illustrated Feature Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Feature 1: AI Soal + Stimulus + Gambar AI */}
              <article className="surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[#E8E7F3] overflow-hidden border-b border-[#C4C5D7]">
                  <img
                    src="/images/feature-ai-stimulus.jpg"
                    alt="Generator soal AI dengan stimulus bacaan dan ilustrasi diagram kartun edukatif"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-[11px] font-semibold text-[#0037B0]">
                        <ImageIcon className="w-3.5 h-3.5 text-[#EA580C]" />
                        Stimulus &amp; Gambar Kartun AI
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F2FE] text-[11px] font-mono text-[#1A1B23]">
                        SD (A–C) · SMP (A–D) · SMA (A–E)
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1A1B23]">
                      Generator Soal AI + Stimulus Bacaan &amp; Ilustrasi Gambar
                    </h3>
                    <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                      Hasilkan soal langsung melalui <strong>Gemini AI</strong> atau gunakan mode{' '}
                      <strong>ChatGPT Web</strong> (salin prompt terstruktur &amp; tempel JSON
                      dengan perbaikan otomatis). Tersedia pembuat <strong>Stimulus AI</strong> dan{' '}
                      <strong>Gambar Kartun / Diagram AI</strong> per butir soal.
                    </p>
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-[#C4C5D7] text-xs text-[#1A1B23]">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>Edit redaksi &amp; prompt gambar AI</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>Dukungan gambar soal &amp; upload</span>
                    </li>
                  </ul>
                </div>
              </article>

              {/* Feature 2: Mode Latihan Kelas Interaktif */}
              <article className="surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[#E8E7F3] overflow-hidden border-b border-[#C4C5D7]">
                  <img
                    src="/images/feature-classroom-mode.jpg"
                    alt="Mode Latihan Kelas interaktif di layar proyektor sekolah lengkap dengan timer per soal"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-[11px] font-semibold text-[#0037B0]">
                        <Presentation className="w-3.5 h-3.5" />
                        Presentasi Proyektor Kelas
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F2FE] text-[11px] font-mono text-[#1A1B23]">
                        Timer Otomatis
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1A1B23]">
                      Mode Latihan Kelas Interaktif dengan Timer Hitung Mundur
                    </h3>
                    <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                      Tampilkan soal langsung di smartboard atau proyektor LCD untuk kuis kelas.
                      Mendukung navigasi ke-6 tipe soal, timer pindah soal (15–120 detik atau
                      kustom), serta buka-tutup stimulus, kunci, dan pembahasan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#C4C5D7]">
                    <span className="text-xs text-[#1A1B23] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      Siap dicoba langsung di bagian 03
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowClassroomModal(true)}
                      className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                    >
                      Buka Modal Latihan →
                    </button>
                  </div>
                </div>
              </article>

              {/* Feature 3: Ekspor Word (.docx) + Kop Sekolah + Kisi-Kisi + Kartu Soal */}
              <article className="surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[#E8E7F3] overflow-hidden border-b border-[#C4C5D7]">
                  <img
                    src="/images/feature-word-export.jpg"
                    alt="Naskah soal ujian, kisi-kisi, dan kartu soal hasil ekspor dokumen Word siap cetak"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-[11px] font-semibold text-[#0037B0]">
                        <Download className="w-3.5 h-3.5 text-[#EA580C]" />
                        Ekspor Microsoft Word (.docx)
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F2FE] text-[11px] font-mono text-[#1A1B23]">
                        Naskah · Kisi-Kisi · Kartu
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1A1B23]">
                      Cetak Naskah Word Kop Sekolah, Kisi-Kisi &amp; Kartu Soal Rapi
                    </h3>
                    <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                      Unduh naskah siap edit di Microsoft Word berisi soal, gambar ilustrasi
                      tertanam, Kisi-Kisi lanskap, Kartu Soal per nomor, serta kunci jawaban dan
                      pedoman penskoran dengan tanda tangan Kepala Sekolah &amp; Guru.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#C4C5D7]">
                    <span className="text-xs text-[#1A1B23] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      Kop otomatis dari Identitas Sekolah
                    </span>
                    <button
                      type="button"
                      disabled={exportingWord}
                      onClick={() => handleDownloadDemoWord('drafts')}
                      className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer disabled:opacity-50"
                    >
                      Unduh Contoh .docx →
                    </button>
                  </div>
                </div>
              </article>

              {/* Feature 4: Ekspor CBT, Google Form Otomatis, Bank Soal & PWA */}
              <article className="surface-card rounded-2xl overflow-hidden flex flex-col">
                <div className="aspect-[16/10] bg-[#E8E7F3] overflow-hidden border-b border-[#C4C5D7]">
                  <img
                    src="/images/feature-cbt-pwa.jpg"
                    alt="Tampilan aplikasi KalamSoal di ponsel dan laptop untuk ekspor CBT dan akses PWA"
                    loading="lazy"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-[11px] font-semibold text-[#0037B0]">
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        7 Format CBT &amp; Google Forms
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F3F2FE] text-[11px] font-mono text-[#1A1B23]">
                        PWA + Sesi Login
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-[#1A1B23]">
                      Ekspor Google Form Otomatis, Moodle/CBT &amp; Aplikasi PWA HP
                    </h3>
                    <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                      Konversi ke skrip <strong>Google Forms</strong> (Standar &amp; Sekolah ASAS),{' '}
                      <strong>Blackboard</strong>, <strong>Moodle GIFT &amp; XML</strong>,{' '}
                      <strong>Aiken</strong>, serta <strong>CSV Quizizz/Sheets</strong>. Pengguna
                      terdaftar yang telah mengatur API Key memperoleh pop-up instal{' '}
                      <strong>PWA</strong> dengan sesi masuk tersimpan otomatis.
                    </p>
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-3 border-t border-[#C4C5D7] text-xs text-[#1A1B23]">
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>Tampilan responsif pas di layar HP</span>
                    </li>
                    <li className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                      <span>Sesi login ditanam ke workspace</span>
                    </li>
                  </ul>
                </div>
              </article>
            </div>

            {/* Companion Features Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center">
                  <PlayCircle className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-[#1A1B23]">Video Panduan YouTube</h4>
                <p className="text-xs text-[#434655] leading-relaxed">
                  Pemutar video tutorial langsung di Dashboard untuk memahami setiap fitur.
                </p>
              </div>

              <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-[#EA580C] inline-flex items-center justify-center">
                  <Gift className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-[#1A1B23]">Freebee &amp; Katalog Produk</h4>
                <p className="text-xs text-[#434655] leading-relaxed">
                  Akses bonus perangkat ajar serta materi rekomendasi yang dikelola Admin.
                </p>
              </div>

              <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-[#15803D] inline-flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-[#1A1B23]">BYOK API Key Aman</h4>
                <p className="text-xs text-[#434655] leading-relaxed">
                  API Key Gemini &amp; OpenAI disimpan privat per akun, tidak dapat dilihat orang
                  lain maupun Admin.
                </p>
              </div>

              <div className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h4 className="text-sm font-bold text-[#1A1B23]">PWA Khusus API Key Aktif</h4>
                <p className="text-xs text-[#434655] leading-relaxed">
                  Pop-up instal aplikasi muncul khusus bagi pengguna terdaftar setelah menyimpan API
                  Key pribadi.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Pratinjau Ekspor Asli (wordExport.ts & cbtExport.ts) + Modal Latihan Kelas Asli */}
        <section id="ekspor-kelas" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="flex flex-col gap-2 max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1B23] text-balance">
              03. Output Ekspor Asli &amp; Mode Latihan Kelas Interaktif
            </h2>
            <p className="text-sm sm:text-base text-[#434655] leading-relaxed">
              Kode dan dokumen di bawah ini dihasilkan langsung oleh modul{' '}
              <strong>wordExport</strong> dan <strong>cbtExport</strong> aplikasi. Anda dapat
              mengunduh contoh hasilnya atau langsung membuka <strong>Mode Latihan Kelas</strong>.
            </p>
          </div>

          {exportFeedback && (
            <div className="mb-6 px-4 py-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl">
              {exportFeedback}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
            {/* Left: Live Real Exporter Output */}
            <article className="lg:col-span-7 min-w-0 surface-card rounded-2xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 sm:px-5 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Code2 className="w-4 h-4 text-[#0037B0] shrink-0" />
                    <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                      Eksportir Word &amp; 7 Format CBT (Output Nyata)
                    </h3>
                  </div>
                  <span className="text-xs font-mono text-[#434655] tabular-nums">
                    {demoDrafts.length} butir contoh aktif
                  </span>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExportChoice('word')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                        exportChoice === 'word'
                          ? 'bg-[#0037B0] text-white border-[#0037B0]'
                          : 'bg-[#F3F2FE] text-[#434655] border-[#C4C5D7] hover:text-[#1A1B23]'
                      }`}
                    >
                      Word (.docx)
                    </button>
                    {CBT_EXPORT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setExportChoice(opt.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          exportChoice === opt.id
                            ? 'bg-[#0037B0] text-white border-[#0037B0]'
                            : 'bg-[#F3F2FE] text-[#434655] border-[#C4C5D7] hover:text-[#1A1B23]'
                        }`}
                      >
                        {opt.label.replace('Google Forms — ', 'GForms: ')}
                      </button>
                    ))}
                  </div>

                  {exportChoice === 'word' ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex flex-wrap p-1 rounded-xl bg-[#EDEDF9] border border-[#C4C5D7] gap-1 max-w-full">
                          {(
                            [
                              { id: 'drafts', label: 'Naskah Soal' },
                              { id: 'kisikisi', label: 'Kisi-Kisi Lanskap' },
                              { id: 'kartu', label: 'Kartu Soal' },
                            ] as const
                          ).map((m) => (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => setWordPreviewMode(m.id)}
                              className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                                wordPreviewMode === m.id
                                  ? 'bg-white text-[#0037B0] shadow-xs'
                                  : 'text-[#434655] hover:text-[#1A1B23]'
                              }`}
                            >
                              {m.label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          disabled={exportingWord}
                          onClick={() => handleDownloadDemoWord(wordPreviewMode)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#0037B0] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{exportingWord ? 'Membuat...' : 'Unduh Contoh .docx'}</span>
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#C4C5D7] bg-white p-3.5 sm:p-4 space-y-2.5">
                        <div className="grid grid-cols-[40px_minmax(0,1fr)_40px] sm:grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-2 sm:gap-3 pb-2.5 border-b-[3px] border-double border-[#0F172A]">
                          <div className="flex items-center justify-center">
                            {demoSchoolProfile.logo_left_data_url ? (
                              <img
                                src={demoSchoolProfile.logo_left_data_url}
                                alt="Logo instansi kiri"
                                className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
                              />
                            ) : (
                              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded border border-dashed border-[#C4C5D7] bg-[#FAF8FF] text-[8px] text-[#747686] flex items-center justify-center text-center leading-tight px-0.5">
                                Logo Kiri
                              </div>
                            )}
                          </div>

                          <div className="text-center min-w-0 leading-snug">
                            {(demoSchoolProfile.parent_institution || '')
                              .split('\n')
                              .map((l) => l.trim())
                              .filter(Boolean)
                              .map((line, idx) => (
                                <div
                                  key={`${line}-${idx}`}
                                  className="text-[10px] sm:text-xs font-medium tracking-wide text-[#0F172A] uppercase break-words"
                                >
                                  {line}
                                </div>
                              ))}
                            <div className="text-xs sm:text-sm font-bold tracking-wide text-[#0F172A] uppercase break-words">
                              {demoSchoolProfile.school_name}
                            </div>
                            {demoSchoolProfile.address && (
                              <div className="text-[10px] sm:text-[11px] text-[#1E293B] break-words">
                                {demoSchoolProfile.address}
                              </div>
                            )}
                            {(demoSchoolProfile.phone || demoSchoolProfile.fax) && (
                              <div className="text-[10px] sm:text-[11px] text-[#1E293B] break-words">
                                {[
                                  demoSchoolProfile.phone
                                    ? `Telepon. ${demoSchoolProfile.phone}`
                                    : '',
                                  demoSchoolProfile.fax
                                    ? `Faksimile. ${demoSchoolProfile.fax}`
                                    : '',
                                ]
                                  .filter(Boolean)
                                  .join(' ')}
                              </div>
                            )}
                            {(demoSchoolProfile.website || demoSchoolProfile.email) && (
                              <div className="text-[10px] sm:text-[11px] text-[#1E293B] break-words">
                                {demoSchoolProfile.website
                                  ? `Laman : ${demoSchoolProfile.website}`
                                  : ''}
                                {demoSchoolProfile.website && demoSchoolProfile.email ? ', ' : ''}
                                {demoSchoolProfile.email ? (
                                  <>
                                    Pos-el :{' '}
                                    <span className="text-[#0056D2] underline break-all">
                                      {demoSchoolProfile.email}
                                    </span>
                                  </>
                                ) : null}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-center">
                            {demoSchoolProfile.logo_right_data_url ? (
                              <img
                                src={demoSchoolProfile.logo_right_data_url}
                                alt="Logo sekolah kanan"
                                className="w-10 h-10 sm:w-12 sm:h-12 object-contain"
                              />
                            ) : (
                              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded border border-dashed border-[#C4C5D7] bg-[#FAF8FF] text-[8px] text-[#747686] flex items-center justify-center text-center leading-tight px-0.5">
                                Logo Kanan
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="text-center text-[10px] sm:text-[11px] text-[#475569]">
                          Tahun Ajaran {demoSchoolProfile.academic_year} · Semester{' '}
                          {demoSchoolProfile.semester} · NPSN: {demoSchoolProfile.npsn}
                        </div>
                        <div className="text-xs text-[#434655] space-y-1.5 leading-relaxed">
                          <p>
                            Mode aktif:{' '}
                            <strong className="text-[#1A1B23]">
                              {wordPreviewMode === 'drafts'
                                ? 'Naskah Soal (A4 Portrait) + Halaman Kunci Terpisah'
                                : wordPreviewMode === 'kisikisi'
                                  ? 'Tabel Kisi-Kisi Penulisan Soal (A4 Lanskap)'
                                  : 'Kartu Soal Per Butir + Lembar Pengesahan'}
                            </strong>
                          </p>
                          <p>
                            Kop Naskah resmi 3 kolom (logo kiri, teks instansi &amp; kontak, logo
                            kanan) otomatis mengikuti data yang Anda atur pada tab{' '}
                            <strong>Identitas Sekolah</strong> di bawah.
                          </p>
                        </div>
                      </div>
                    </div>
                  ) : liveCbtExport ? (
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="text-[#434655] tabular-nums min-w-0">
                          Berkas:{' '}
                          <strong className="font-mono text-[#1A1B23] break-all">
                            {liveCbtExport.filename}
                          </strong>{' '}
                          ·{' '}
                          <strong className="text-[#15803D]">
                            {liveCbtExport.exportedCount} soal
                          </strong>{' '}
                          terekspor
                          {liveCbtExport.skippedCount > 0
                            ? ` (${liveCbtExport.skippedCount} tipe non-kompatibel dilewati)`
                            : ''}
                        </div>
                        <button
                          type="button"
                          onClick={handleDownloadDemoCbt}
                          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-[#0037B0] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Unduh {liveCbtExport.filename.split('.').pop()?.toUpperCase()}</span>
                        </button>
                      </div>

                      <pre className="p-3.5 rounded-xl bg-[#1A1B23] text-[#F3F2FE] font-mono text-[11px] leading-relaxed overflow-x-auto max-h-64 overflow-y-auto">
                        {liveCbtExport.content.slice(0, 1400)}
                        {liveCbtExport.content.length > 1400
                          ? '\n\n/* ... output lengkap tersedia saat Anda klik Unduh ... */'
                          : ''}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="px-4 sm:px-5 py-3.5 bg-[#FAF8FF] border-t border-[#C4C5D7] text-xs text-[#434655]">
                Seluruh file dihasilkan secara nyata dari 6 tipe soal contoh di sisi klien browser.
              </div>
            </article>

            {/* Right: Real ClassroomPracticeModal Launcher & Package Overview */}
            <article className="lg:col-span-5 min-w-0 surface-card rounded-2xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="px-4 sm:px-5 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Presentation className="w-4 h-4 text-[#EA580C] shrink-0" />
                    <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                      Mode Presentasi &amp; Latihan Kelas Asli
                    </h3>
                  </div>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                    Klik tombol di bawah untuk membuka <strong>ClassroomPracticeModal</strong> asli
                    yang digunakan guru di layar proyektor—lengkap dengan timer hitung mundur,
                    stimulus, kunci jawaban interaktif, dan seluruh 6 tipe soal.
                  </p>

                  <div className="divide-y divide-[#C4C5D7]/70 border border-[#C4C5D7] rounded-xl overflow-hidden bg-white">
                    {demoDrafts.map((q, idx) => (
                      <button
                        key={q.temp_id}
                        type="button"
                        onClick={() => setShowClassroomModal(true)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-[#F3F2FE] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#1A1B23] truncate">
                            {String(idx + 1).padStart(2, '0')}. {q.question_text}
                          </div>
                          <div className="text-[11px] text-[#434655]">
                            {COMPACT_TYPE_LABELS[q.type]} · {q.bloom_level}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-[#0037B0] whitespace-nowrap shrink-0">
                          Buka →
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="px-4 sm:px-5 py-4 bg-[#FAF8FF] border-t border-[#C4C5D7]">
                <button
                  type="button"
                  onClick={() => setShowClassroomModal(true)}
                  style={{ backgroundColor: accentColor }}
                  className="w-full justify-center inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-white text-xs sm:text-sm font-semibold btn-3d-primary hover:opacity-95 cursor-pointer"
                >
                  <Presentation className="w-4 h-4" />
                  <span>Buka Mode Latihan Kelas Penuh (6 Soal)</span>
                </button>
              </div>
            </article>
          </div>
        </section>

        {/* 5. Pratinjau Komponen Asli Ruang Kerja (Live Mounted Components in Demo Mode) */}
        <section id="sekolah-admin" className="bg-[#F3F2FE] border-y border-[#C4C5D7] py-12 sm:py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2 max-w-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1B23] text-balance">
                  04. Pratinjau Komponen Asli Ruang Kerja
                </h2>
                <p className="text-sm sm:text-base text-[#434655] leading-relaxed">
                  Komponen di bawah ini adalah antarmuka asli yang berjalan di dalam ruang kerja
                  KalamSoal. Silakan coba langsung tanpa perlu login.
                </p>
              </div>
              <span className="text-xs font-semibold text-[#0037B0] whitespace-nowrap">
                Mode Pratinjau Interaktif
              </span>
            </div>

            <div className="surface-card rounded-2xl overflow-hidden bg-[#FAF8FF]">
              <div className="px-4 sm:px-6 py-3 bg-white border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-3">
                <div
                  role="tablist"
                  aria-label="Pilih Modul Ruang Kerja Asli"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {(
                    [
                      { id: 'generator', label: 'Generator Soal AI', icon: Wand2 },
                      { id: 'school', label: 'Identitas Sekolah', icon: Building2 },
                      { id: 'settings', label: 'API Key BYOK & Branding', icon: Settings },
                      { id: 'dashboard', label: 'Dashboard & Bank Soal', icon: LayoutGrid },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = ecosystemTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setEcosystemTab(tab.id)}
                        style={active ? { backgroundColor: accentColor } : undefined}
                        className={`inline-flex items-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? 'text-white'
                            : 'text-[#434655] bg-[#F3F2FE] hover:text-[#1A1B23]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                <span className="text-xs text-[#434655] break-all">
                  Akun pratinjau: <strong>{DEMO_SESSION.email}</strong>
                </span>
              </div>

              <div className="p-4 sm:p-6">
                {ecosystemTab === 'generator' && (
                  <AiQuestionGenerator
                    session={DEMO_SESSION}
                    institution={demoInstitution}
                    schoolProfile={demoSchoolProfile}
                    subjects={DEMO_SUBJECTS}
                    questionBanks={[]}
                    activeViewTab="generator"
                    subView="generator"
                    initialUserAiKey={demoUserAiKey}
                    onChangeViewTab={() => {}}
                    onRefreshData={async () => {}}
                    demoMode={true}
                    initialDemoSubject="Biologi"
                    initialDemoTopic="Ekosistem Mangrove Pesisir"
                    initialDemoStimulus={previewStimulus}
                    initialDemoDrafts={demoDrafts}
                  />
                )}

                {ecosystemTab === 'school' && (
                  <SchoolProfilePanel
                    session={DEMO_SESSION}
                    accentColor={accentColor}
                    schoolProfile={demoSchoolProfile}
                    onSaved={(saved) => setDemoSchoolProfile(saved)}
                    demoMode={true}
                  />
                )}

                {ecosystemTab === 'settings' && (
                  <div className="space-y-6">
                    <UserSettingsPanel
                      session={DEMO_SESSION}
                      accentColor={accentColor}
                      userAiKey={demoUserAiKey}
                      onSaved={(next) => setDemoUserAiKey(next)}
                      demoMode={true}
                    />
                    <AdminUserPanel
                      session={DEMO_SESSION}
                      institution={demoInstitution}
                      users={demoUsers}
                      mode="settings"
                      onRefreshData={async () => {}}
                      onInstitutionUpdated={(next) => setDemoInstitution(next)}
                      demoMode={true}
                      onDemoUsersChange={(next) => setDemoUsers(next)}
                    />
                  </div>
                )}

                {ecosystemTab === 'dashboard' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                      <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655]">
                            Paket Soal Tersimpan
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 tabular-nums">
                            12
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1">Arsip Bank Soal</div>
                        </div>
                        <FolderOpen className="w-5 h-5 text-[#0037B0] shrink-0" />
                      </div>
                      <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655]">
                            Total Butir Soal
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 tabular-nums">
                            240
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1">Siap ekspor .docx</div>
                        </div>
                        <Wand2 className="w-5 h-5 text-[#EA580C] shrink-0" />
                      </div>
                      <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655]">
                            Pengguna Terdaftar
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold text-[#15803D] mt-1.5 tabular-nums">
                            {demoUsers.length}
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1 tabular-nums">
                            {demoUsers.filter((u) => u.status === 'pending').length} menunggu
                          </div>
                        </div>
                        <Users className="w-5 h-5 text-[#15803D] shrink-0" />
                      </div>
                      <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655]">
                            Identitas Sekolah
                          </div>
                          <div className="text-lg font-bold text-[#15803D] mt-1.5 truncate">
                            Lengkap
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1 truncate">
                            {demoSchoolProfile.school_name}
                          </div>
                        </div>
                        <Building2 className="w-5 h-5 text-[#15803D] shrink-0" />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      <div className="lg:col-span-7 surface-card rounded-2xl overflow-hidden">
                        <div className="px-4 sm:px-5 py-3.5 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[#1A1B23]">
                            Paket Soal Terbaru di Bank Soal
                          </h3>
                          <span className="text-xs text-[#434655]">Terhubung ke aksi nyata</span>
                        </div>
                        <div className="divide-y divide-[#C4C5D7]/70 bg-white">
                          <div className="px-4 sm:px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#1A1B23]">
                                Ekosistem Mangrove Pesisir (6 Model Soal)
                              </div>
                              <div className="text-xs text-[#434655] mt-0.5 tabular-nums">
                                Biologi · Kelas 10 (Fase E) · Campuran · {demoDrafts.length} soal
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setShowClassroomModal(true)}
                                className="px-3 py-1.5 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#0037B0] cursor-pointer whitespace-nowrap"
                              >
                                Presentasi Kelas
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDownloadDemoWord('drafts')}
                                className="px-3 py-1.5 rounded-full bg-[#0037B0] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                              >
                                Unduh .docx
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-5 surface-card rounded-2xl overflow-hidden">
                        <div className="px-4 sm:px-5 py-3.5 bg-[#F3F2FE] border-b border-[#C4C5D7]">
                          <h3 className="text-sm font-semibold text-[#1A1B23]">
                            Video Panduan, Freebee &amp; Produk
                          </h3>
                        </div>
                        <div className="divide-y divide-[#C4C5D7]/70 bg-white text-xs">
                          <div className="p-4 flex items-start gap-3">
                            <PlayCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-semibold text-[#1A1B23]">Video Panduan YouTube</div>
                              <p className="text-[#434655] mt-0.5">
                                Pemutar video inline langsung di halaman Dashboard guru.
                              </p>
                            </div>
                          </div>
                          <div className="p-4 flex items-start gap-3">
                            <Gift className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                            <div>
                              <div className="font-semibold text-[#1A1B23]">Freebee &amp; Bonus</div>
                              <p className="text-[#434655] mt-0.5">
                                Kumpulan template &amp; bonus materi ajar yang dikelola admin.
                              </p>
                            </div>
                          </div>
                          <div className="p-4 flex items-start gap-3">
                            <Package className="w-4 h-4 text-[#0037B0] shrink-0 mt-0.5" />
                            <div>
                              <div className="font-semibold text-[#1A1B23]">Produk &amp; Rekomendasi</div>
                              <p className="text-[#434655] mt-0.5">
                                Katalog perangkat ajar sekolah yang dipublikasikan admin.
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 6. Call to Action Konsultasi & Tanya Admin via WhatsApp */}
        <section id="tanya-admin" className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16">
          <div className="surface-card rounded-3xl bg-white p-6 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 sm:gap-8">
            <div className="space-y-3 max-w-2xl">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 w-fit">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                <span>Layanan Konsultasi &amp; Bantuan Admin</span>
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1A1B23] text-balance">
                Ada Pertanyaan? Tanya Langsung ke Admin via WhatsApp
              </h2>
              <p className="text-sm sm:text-base text-[#434655] leading-relaxed">
                Ingin bertanya cara pendaftaran guru, aktivasi akun, pengaturan API Key pribadi
                (Gemini / OpenAI), kop surat sekolah, atau kebutuhan instansi Anda? Hubungi Admin
                KalamSoal di nomor WhatsApp{' '}
                <a
                  href={ADMIN_WA_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono font-bold text-emerald-700 hover:underline whitespace-nowrap"
                >
                  {ADMIN_WA_DISPLAY}
                </a>
                .
              </p>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-stretch sm:items-center gap-3 shrink-0">
              <a
                href={ADMIN_WA_HREF}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Konsultasi Sekarang</span>
              </a>
              <button
                type="button"
                onClick={handlePrimaryAction}
                style={{ backgroundColor: accentColor }}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full text-white text-sm font-semibold btn-3d-primary whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{isAuthenticated ? 'Buka Ruang Kerja' : 'Masuk / Daftar'}</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-[#C4C5D7]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <span
              className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-white shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <BookOpen className="w-3.5 h-3.5" />
            </span>
            <span className="font-display text-base font-bold text-[#1A1B23]">KalamSoal</span>
            <span className="text-xs text-[#434655]">· {demoInstitution.institution_name}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3 sm:gap-5 text-xs text-[#434655] text-center sm:text-right">
            <span>Generator Soal AI, Kisi-Kisi, Kartu Soal, Ekspor Word/CBT, &amp; Mode Latihan Kelas.</span>
            <a
              href={ADMIN_WA_HREF}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Konsultasi via WhatsApp</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp CTA */}
      <a
        href={ADMIN_WA_HREF}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Tertarik? Chat Kami via WhatsApp"
        className="fixed bottom-4 right-4 z-40 print:hidden inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-lg transition-transform hover:scale-[1.02]"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span>Tertarik? Chat Kami!</span>
      </a>

      {/* Real ClassroomPracticeModal mounted directly from src/components/ClassroomPracticeModal.tsx */}
      {showClassroomModal && (
        <ClassroomPracticeModal
          title="Ekosistem Mangrove Pesisir (Pratinjau 6 Tipe Soal)"
          subjectLabel="Biologi"
          levelLabel="Kelas 10 (Fase E)"
          globalStimulus={previewStimulus}
          drafts={demoDrafts}
          accentColor={accentColor}
          onClose={() => setShowClassroomModal(false)}
        />
      )}
    </div>
  );
}
