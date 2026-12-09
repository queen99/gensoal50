export type UserRole = 'admin' | 'teacher';
export type UserStatus = 'active' | 'pending' | 'suspended';

export type QuestionType =
  | 'multiple_choice'
  | 'complex_multiple_choice'
  | 'true_false'
  | 'matching'
  | 'short_answer'
  | 'essay';

export type QuestionDifficulty = 'mudah' | 'sedang' | 'sulit' | 'hots';
export type QuestionStatus = 'approved' | 'draft' | 'needs_revision';

export type QuestionTypeOption =
  | 'Pilihan Ganda'
  | 'Pilihan Ganda Kompleks'
  | 'Benar / Salah'
  | 'Menjodohkan'
  | 'Isian Singkat'
  | 'Esai'
  | 'Campuran';

export type DifficultyOption = 'Mudah' | 'Sedang' | 'Sulit' | 'HOTS' | 'Campuran';

export type AppRoute = 'landing' | 'login' | 'workspace';
export type LoginTab = 'user' | 'admin';

export interface InstitutionProfile {
  institution_id: string;
  institution_name: string;
  logo_initials: string;
  accent_color: string;
  status: 'active' | 'suspended';
  owner_uid: string;
}

export interface UserAccount {
  user_id: string;
  institution_id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  claimed_uid: string;
  owner_email: string;
  created_by: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuthSession {
  uid: string;
  userDocId: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  institutionId: string;
}

export interface SubjectItem {
  subject_id: string;
  institution_id: string;
  subject_name: string;
  level: string;
  created_by: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuestionOptionItem {
  option_label: string;
  option_text: string;
}

export interface QuestionCompositionItem {
  type: QuestionType;
  count: number;
  difficulty: QuestionDifficulty;
  with_stimulus?: boolean;
}

export interface GeneratedQuestionDraft {
  temp_id: string;
  subject_id?: string;
  subject_name: string;
  material_title: string;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  bloom_level: string;
  specific_indicator: string;
  question_text: string;
  options: QuestionOptionItem[];
  correct_answer: string;
  explanation: string;
  scoring_guideline: string;
  needs_image?: boolean;
  image_prompt?: string;
  image_data_url?: string | null;
  with_stimulus?: boolean;
  stimulus_text?: string;
  quality_warnings: string[];
  status: QuestionStatus;
}

// Legacy compatibility interface for previously saved bank items
export interface GeneratedQuestion {
  nomor?: number;
  tipe?: string;
  tingkat_kognitif?: string;
  pertanyaan?: string;
  opsi?: string[];
  kunci_jawaban?: string;
  pembahasan?: string;
  // Modern multi-type fields
  temp_id?: string;
  type?: QuestionType;
  difficulty?: QuestionDifficulty;
  bloom_level?: string;
  specific_indicator?: string;
  question_text?: string;
  options?: QuestionOptionItem[];
  correct_answer?: string;
  explanation?: string;
  scoring_guideline?: string;
  stimulus_text?: string;
  image_data_url?: string | null;
  status?: QuestionStatus;
}

export interface QuestionBankItem {
  bank_id: string;
  institution_id: string;
  subject_id: string;
  subject_name: string;
  level: string;
  topic: string;
  stimulus?: string;
  question_type: string;
  difficulty: DifficultyOption;
  question_count: number;
  questions: GeneratedQuestion[];
  created_by: string;
  author_name: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GeminiModelId = 'gemini-3.1-flash-lite' | 'gemini-4-hydrogen';
export type OpenAiModelId = 'gpt-4o-mini' | 'gpt-4o';
export type AiModelId = GeminiModelId | OpenAiModelId;

export interface AiModelOption {
  id: AiModelId;
  provider: 'gemini' | 'openai';
  label: string;
  description: string;
  available: boolean;
}

export interface InstitutionAiConfig {
  institution_id: string;
  model: GeminiModelId;
  enabled: boolean;
  system_instruction: string;
  updated_by: string;
  updatedAt?: unknown;
}

export interface AiUsageLog {
  usage_id: string;
  institution_id: string;
  actor_uid: string;
  actor_name: string;
  request_type: 'generate_questions' | 'image_to_question' | 'chatgpt_web_import';
  provider: 'gemini' | 'openai';
  model: string;
  usage_estimate: string;
  status: 'success' | 'error';
  createdAt?: unknown;
}

export type SchoolLevelOption = 'SD / MI' | 'SMP / MTs' | 'SMA / MA' | 'SMK' | 'Umum';
export type SemesterOption = 'Ganjil' | 'Genap';

export interface SchoolProfile {
  uid: string;
  owner_uid: string;
  parent_institution?: string;
  school_name: string;
  npsn: string;
  school_level: SchoolLevelOption;
  address: string;
  phone: string;
  fax?: string;
  website?: string;
  email: string;
  logo_left_data_url?: string;
  logo_right_data_url?: string;
  principal_name: string;
  principal_nip: string;
  teacher_name: string;
  teacher_nip: string;
  academic_year: string;
  semester: SemesterOption;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DashboardResourceCategory = 'product' | 'video' | 'freebie';

export interface DashboardResource {
  resource_id: string;
  institution_id: string;
  category: DashboardResourceCategory;
  title: string;
  description: string;
  url: string;
  badge_text: string;
  thumbnail_url: string;
  cta_label: string;
  is_published: boolean;
  sort_order: number;
  created_by: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPreference {
  uid: string;
  owner_uid: string;
  primary_value: string;
  secondary_value: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserAiKey {
  uid: string;
  owner_uid: string;
  gemini_api_key: string;
  openai_api_key: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

