import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AiUsageLog,
  AuthSession,
  GeminiModelId,
  DashboardResource,
  DashboardResourceCategory,
  DifficultyOption,
  GeneratedQuestion,
  GeneratedQuestionDraft,
  InstitutionAiConfig,
  InstitutionProfile,
  QuestionBankItem,
  QuestionCompositionItem,
  QuestionDifficulty,
  QuestionOptionItem,
  QuestionStatus,
  QuestionType,
  SchoolLevelOption,
  SchoolProfile,
  SemesterOption,
  SubjectItem,
  UserAccount,
  UserAiKey,
  UserPreference,
  UserRole,
  UserStatus,
} from '../types';

export const DEFAULT_INSTITUTION_ID = 'default-lembaga';
export const BOOTSTRAP_ADMIN_EMAIL = 'choirul80@gmail.com';

export const FALLBACK_INSTITUTION: InstitutionProfile = {
  institution_id: DEFAULT_INSTITUTION_ID,
  institution_name: 'KalamSoal Workspace',
  logo_initials: 'KS',
  accent_color: '#1E40AF',
  status: 'active',
  owner_uid: '',
};

export const DEFAULT_AI_CONFIG: InstitutionAiConfig = {
  institution_id: DEFAULT_INSTITUTION_ID,
  model: 'gemini-3.1-flash-lite',
  enabled: true,
  system_instruction: '',
  updated_by: '',
};

let registrationInProgress = false;

export function emailToDocId(email: string): string {
  const normalized = email.trim().toLowerCase();
  const slug = normalized.replace(/[^a-z0-9]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
  const id = `usr_${slug}`.slice(0, 120);
  return id.length >= 3 ? id : `usr_${Date.now()}`;
}

export function normalizeWhatsAppPhone(rawPhone: string): string {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function isValidWhatsAppPhone(rawPhone: string): boolean {
  const normalized = normalizeWhatsAppPhone(rawPhone);
  return /^\d{9,15}$/.test(normalized);
}

export function formatPhoneDisplay(rawPhone?: string): string {
  if (!rawPhone) return '';
  const normalized = normalizeWhatsAppPhone(rawPhone);
  if (!normalized) return rawPhone.trim();
  return `+${normalized}`;
}

export function buildWhatsAppInstructionMessage(params: {
  name: string;
  email: string;
  status: UserStatus;
  institutionName: string;
  appUrl: string;
}): string {
  const cleanAppUrl = params.appUrl.trim() || 'https://kalamsoal.app';
  if (params.status === 'active') {
    return [
      `Halo *${params.name}*,`,
      `Akun Anda di *${params.institutionName}* telah *disetujui dan diaktifkan* oleh Admin.`,
      '',
      'Berikut instruksi untuk mengaktifkan akses dan mulai menggunakan aplikasi:',
      `1. Buka tautan aplikasi: ${cleanAppUrl}`,
      '2. Klik tombol *"Masuk ke Akun"* lalu pilih *"Masuk dengan Google"*.',
      `3. Pilih akun Google dengan email terdaftar Anda: *${params.email}*`,
      '4. Setelah masuk, lengkapi profil sekolah di menu *Identitas Sekolah* sebelum menyusun soal.',
      '',
      'Jika mengalami kendala saat masuk, silakan balas pesan ini. Terima kasih.',
    ].join('\n');
  }
  return [
    `Halo *${params.name}*,`,
    `Pendaftaran akun Anda di *${params.institutionName}* (Email: *${params.email}*) telah kami terima dan saat ini berstatus *${
      params.status === 'pending' ? 'Menunggu Persetujuan Admin' : 'Belum Aktif / Ditangguhkan'
    }*.`,
    '',
    'Berikut instruksi untuk proses aktivasi akun Anda:',
    `1. Pastikan email *${params.email}* adalah akun Google aktif yang akan digunakan untuk masuk.`,
    '2. Balas pesan WhatsApp ini untuk konfirmasi aktivasi akun kepada Admin.',
    `3. Setelah Admin menyetujui & mengaktifkan akun Anda, buka ${cleanAppUrl} lalu klik *"Masuk dengan Google"* menggunakan email tersebut.`,
    '',
    'Terima kasih.',
  ].join('\n');
}

export function buildWhatsAppActivationUrl(params: {
  name: string;
  email: string;
  phone?: string;
  status: UserStatus;
  institutionName: string;
  appUrl: string;
}): string | null {
  const normalized = normalizeWhatsAppPhone(params.phone || '');
  if (!/^\d{9,15}$/.test(normalized)) {
    return null;
  }
  const message = buildWhatsAppInstructionMessage(params);
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function getActiveInstitution(): Promise<InstitutionProfile> {
  try {
    const snap = await getDoc(doc(db, 'institutions', DEFAULT_INSTITUTION_ID));
    if (!snap.exists()) {
      return FALLBACK_INSTITUTION;
    }
    const data = snap.data() as Partial<InstitutionProfile>;
    return {
      institution_id: data.institution_id || DEFAULT_INSTITUTION_ID,
      institution_name: data.institution_name || FALLBACK_INSTITUTION.institution_name,
      logo_initials: data.logo_initials || FALLBACK_INSTITUTION.logo_initials,
      accent_color: data.accent_color || FALLBACK_INSTITUTION.accent_color,
      status: data.status || 'active',
      owner_uid: data.owner_uid || '',
    };
  } catch {
    return FALLBACK_INSTITUTION;
  }
}

async function ensureBootstrapAdminSetup(
  uid: string,
  email: string,
  displayName: string
): Promise<{ userDoc: UserAccount; institution: InstitutionProfile }> {
  const cleanEmail = email.trim().toLowerCase();
  const userDocId = emailToDocId(cleanEmail);

  const instRef = doc(db, 'institutions', DEFAULT_INSTITUTION_ID);
  let instSnap;
  try {
    instSnap = await getDoc(instRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `institutions/${DEFAULT_INSTITUTION_ID}`);
  }

  let institution: InstitutionProfile = FALLBACK_INSTITUTION;
  if (!instSnap.exists()) {
    const instPayload: InstitutionProfile & { createdAt: unknown; updatedAt: unknown } = {
      institution_id: DEFAULT_INSTITUTION_ID,
      institution_name: 'KalamSoal Workspace',
      logo_initials: 'KS',
      accent_color: '#1E40AF',
      status: 'active',
      owner_uid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(instRef, instPayload);
      institution = { ...instPayload };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `institutions/${DEFAULT_INSTITUTION_ID}`);
    }
  } else {
    institution = instSnap.data() as InstitutionProfile;
  }

  const adminRef = doc(db, 'admins', uid);
  try {
    const adminSnap = await getDoc(adminRef);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        uid,
        user_doc_id: userDocId,
        email: cleanEmail,
        role: 'admin',
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
  }

  const userRef = doc(db, 'users', userDocId);
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${userDocId}`);
  }

  let userDoc: UserAccount;
  if (!userSnap.exists()) {
    const cleanDisplayName = (displayName || '').trim();
    const safeName =
      cleanDisplayName.length >= 2 ? cleanDisplayName.slice(0, 100) : 'Administrator Utama';
    userDoc = {
      user_id: userDocId,
      institution_id: DEFAULT_INSTITUTION_ID,
      name: safeName,
      email: cleanEmail,
      role: 'admin',
      status: 'active',
      claimed_uid: uid,
      owner_email: cleanEmail,
      created_by: uid,
    };
    try {
      await setDoc(userRef, {
        ...userDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${userDocId}`);
    }
  } else {
    userDoc = userSnap.data() as UserAccount;
    if (userDoc.claimed_uid !== uid) {
      try {
        await updateDoc(userRef, {
          claimed_uid: uid,
          updatedAt: serverTimestamp(),
        });
        userDoc = { ...userDoc, claimed_uid: uid };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${userDocId}`);
      }
    }
  }

  try {
    await setDoc(doc(db, 'member_sessions', uid), {
      uid,
      user_doc_id: userDocId,
      email: cleanEmail,
      role: 'admin',
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `member_sessions/${uid}`);
  }

  return { userDoc, institution };
}

async function resolveSignedInUser(
  uid: string,
  rawEmail: string,
  displayName: string
): Promise<{ session: AuthSession; institution: InstitutionProfile }> {
  const cleanEmail = rawEmail.trim().toLowerCase();

  if (cleanEmail === BOOTSTRAP_ADMIN_EMAIL) {
    const { userDoc, institution } = await ensureBootstrapAdminSetup(uid, cleanEmail, displayName);
    if (userDoc.status === 'suspended') {
      await signOut(auth);
      throw new Error('Akun Admin ini sedang ditangguhkan.');
    }
    return {
      session: {
        uid,
        userDocId: userDoc.user_id,
        name: userDoc.name,
        email: cleanEmail,
        role: 'admin',
        status: 'active',
        institutionId: institution.institution_id,
      },
      institution,
    };
  }

  let matchedUser: UserAccount | null = null;
  try {
    const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
    const snap = await getDocs(q);
    if (!snap.empty) {
      matchedUser = snap.docs[0].data() as UserAccount;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }

  if (!matchedUser) {
    await signOut(auth);
    throw new Error(
      'Email Google Anda belum terdaftar. Silakan ajukan pendaftaran di tab Daftar Baru atau hubungi Admin.'
    );
  }

  if (matchedUser.status === 'pending') {
    await signOut(auth);
    throw new Error(
      'Pendaftaran akun Anda masih menunggu persetujuan Admin. Anda dapat masuk setelah Admin mengaktifkan akun Anda.'
    );
  }

  if (matchedUser.status === 'suspended') {
    await signOut(auth);
    throw new Error(
      'Akses akun Anda sedang ditangguhkan oleh Admin. Hubungi Admin untuk mengaktifkan kembali.'
    );
  }

  if (matchedUser.claimed_uid !== uid) {
    try {
      await updateDoc(doc(db, 'users', matchedUser.user_id), {
        claimed_uid: uid,
        updatedAt: serverTimestamp(),
      });
      matchedUser = { ...matchedUser, claimed_uid: uid };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${matchedUser.user_id}`);
    }
  }

  try {
    await setDoc(doc(db, 'member_sessions', uid), {
      uid,
      user_doc_id: matchedUser.user_id,
      email: cleanEmail,
      role: matchedUser.role,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `member_sessions/${uid}`);
  }

  if (matchedUser.role === 'admin') {
    try {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          user_doc_id: matchedUser.user_id,
          email: cleanEmail,
          role: 'admin',
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${uid}`);
    }
  }

  const institution = await getActiveInstitution();
  return {
    session: {
      uid,
      userDocId: matchedUser.user_id,
      name: matchedUser.name,
      email: cleanEmail,
      role: matchedUser.role,
      status: matchedUser.status,
      institutionId: matchedUser.institution_id || institution.institution_id,
    },
    institution,
  };
}

export async function signInWithGoogle(): Promise<{
  session: AuthSession;
  institution: InstitutionProfile;
}> {
  const credential = await signInWithPopup(auth, googleProvider);
  const firebaseUser = credential.user;
  if (!firebaseUser.email || !firebaseUser.emailVerified) {
    await signOut(auth);
    throw new Error('Akun Google harus memiliki email terverifikasi.');
  }
  return resolveSignedInUser(
    firebaseUser.uid,
    firebaseUser.email,
    firebaseUser.displayName || firebaseUser.email.split('@')[0]
  );
}

export async function registerPendingUser(params: {
  name: string;
  email: string;
  phone: string;
}): Promise<UserAccount> {
  const cleanName = params.name.trim().slice(0, 100);
  const cleanEmail = params.email.trim().toLowerCase();
  const normalizedPhone = normalizeWhatsAppPhone(params.phone);

  if (cleanName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 180) {
    throw new Error('Format email Google tidak valid.');
  }
  if (!/^\d{9,15}$/.test(normalizedPhone)) {
    throw new Error('Nomor HP / WhatsApp harus valid (9–15 digit, misal 081234567890).');
  }

  registrationInProgress = true;
  try {
    const hintProvider = new GoogleAuthProvider();
    hintProvider.setCustomParameters({
      prompt: 'select_account',
      login_hint: cleanEmail,
    });
    const credential = await signInWithPopup(auth, hintProvider);
    const firebaseUser = credential.user;
    if (!firebaseUser.email || !firebaseUser.emailVerified) {
      throw new Error('Akun Google harus memiliki email terverifikasi.');
    }

    const verifiedEmail = firebaseUser.email.trim().toLowerCase();
    if (verifiedEmail !== cleanEmail) {
      throw new Error(
        `Email Google yang dipilih (${verifiedEmail}) berbeda dengan email yang Anda isikan (${cleanEmail}).`
      );
    }

    let existingUser: UserAccount | null = null;
    try {
      const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
      const snap = await getDocs(q);
      if (!snap.empty) {
        existingUser = snap.docs[0].data() as UserAccount;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'users');
    }

    if (existingUser) {
      if (existingUser.status === 'active') {
        throw new Error(
          'Email ini sudah terdaftar dan berstatus Aktif. Silakan masuk melalui tab Masuk.'
        );
      }
      if (existingUser.status === 'pending') {
        throw new Error(
          'Pendaftaran untuk email ini sudah terkirim dan masih menunggu persetujuan Admin.'
        );
      }
      throw new Error(
        'Email ini sudah terdaftar dengan status Ditangguhkan. Hubungi Admin untuk mengaktifkan kembali.'
      );
    }

    const userId = emailToDocId(cleanEmail);
    const newUser: UserAccount = {
      user_id: userId,
      institution_id: DEFAULT_INSTITUTION_ID,
      name: cleanName,
      email: cleanEmail,
      phone: normalizedPhone,
      role: 'teacher',
      status: 'pending',
      claimed_uid: firebaseUser.uid,
      owner_email: cleanEmail,
      created_by: firebaseUser.uid,
    };

    try {
      await setDoc(doc(db, 'users', userId), {
        ...newUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${userId}`);
    }

    return newUser;
  } finally {
    try {
      await signOut(auth);
    } finally {
      registrationInProgress = false;
    }
  }
}

export async function restoreSessionIfActive(): Promise<{
  session: AuthSession;
  institution: InstitutionProfile;
} | null> {
  if (registrationInProgress) {
    return null;
  }
  const current = auth.currentUser;
  if (!current || !current.email || !current.emailVerified) {
    return null;
  }
  const cleanEmail = current.email.trim().toLowerCase();
  return resolveSignedInUser(
    current.uid,
    cleanEmail,
    current.displayName || cleanEmail.split('@')[0]
  );
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export async function updateInstitutionProfile(payload: {
  institution_name: string;
  logo_initials: string;
  accent_color: string;
}): Promise<InstitutionProfile> {
  const instRef = doc(db, 'institutions', DEFAULT_INSTITUTION_ID);
  try {
    await updateDoc(instRef, {
      institution_name: payload.institution_name.trim(),
      logo_initials: payload.logo_initials.trim().toUpperCase().slice(0, 4),
      accent_color: payload.accent_color,
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `institutions/${DEFAULT_INSTITUTION_ID}`);
  }
  return getActiveInstitution();
}

export async function listUsers(): Promise<UserAccount[]> {
  try {
    const q = query(
      collection(db, 'users'),
      where('institution_id', '==', DEFAULT_INSTITUTION_ID)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as UserAccount);
    return rows.sort((a, b) => a.name.localeCompare(b.name, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function createOrActivateUser(params: {
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  status: UserStatus;
  actorUid: string;
  actorEmail: string;
}): Promise<UserAccount> {
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim().slice(0, 100);
  const rawPhone = (params.phone || '').trim();
  const normalizedPhone = rawPhone ? normalizeWhatsAppPhone(rawPhone) : '';

  if (cleanName.length < 2) {
    throw new Error('Nama lengkap minimal 2 karakter.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 180) {
    throw new Error('Format email Google tidak valid.');
  }
  if (rawPhone && !/^\d{9,15}$/.test(normalizedPhone)) {
    throw new Error('Nomor HP / WhatsApp harus berisi 9–15 digit angka.');
  }

  const userId = emailToDocId(cleanEmail);
  const userRef = doc(db, 'users', userId);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${userId}`);
  }

  if (existingSnap.exists()) {
    throw new Error('Email tersebut sudah terdaftar di daftar pengguna.');
  }

  const newUser: UserAccount = {
    user_id: userId,
    institution_id: DEFAULT_INSTITUTION_ID,
    name: cleanName,
    email: cleanEmail,
    ...(normalizedPhone ? { phone: normalizedPhone } : {}),
    role: params.role,
    status: params.status,
    claimed_uid: '',
    owner_email: params.actorEmail.trim().toLowerCase(),
    created_by: params.actorUid,
  };

  try {
    await setDoc(userRef, {
      ...newUser,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${userId}`);
  }

  return newUser;
}

export interface ParsedImportUserRow {
  lineNumber: number;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
}

export interface BulkImportParseResult {
  validRows: ParsedImportUserRow[];
  errors: Array<{ lineNumber: number; raw: string; reason: string }>;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  result.push(current.trim());
  return result;
}

function parseImportRole(raw: string | undefined, defaultRole: UserRole): UserRole {
  const lower = (raw || '').trim().toLowerCase();
  if (!lower) return defaultRole;
  if (lower === 'admin' || lower === 'administrator') return 'admin';
  if (lower === 'teacher' || lower === 'guru' || lower === 'pengguna' || lower === 'user') {
    return 'teacher';
  }
  return defaultRole;
}

function parseImportStatus(raw: string | undefined, defaultStatus: UserStatus): UserStatus {
  const lower = (raw || '').trim().toLowerCase();
  if (!lower) return defaultStatus;
  if (lower === 'active' || lower === 'aktif') return 'active';
  if (lower === 'pending' || lower === 'menunggu' || lower === 'waiting') return 'pending';
  if (lower === 'suspended' || lower === 'ditangguhkan' || lower === 'nonaktif') {
    return 'suspended';
  }
  return defaultStatus;
}

export function parseBulkUserImportText(params: {
  rawText: string;
  defaultRole: UserRole;
  defaultStatus: UserStatus;
}): BulkImportParseResult {
  const cleanedText = params.rawText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = cleanedText.split('\n');
  const validRows: ParsedImportUserRow[] = [];
  const errors: Array<{ lineNumber: number; raw: string; reason: string }> = [];
  const seenEmails = new Set<string>();

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx].trim();
    const lineNumber = idx + 1;
    if (!rawLine) continue;

    const delimiter = rawLine.includes('\t')
      ? '\t'
      : rawLine.includes(';')
        ? ';'
        : ',';
    const cols = splitDelimitedLine(rawLine, delimiter);

    const firstLower = (cols[0] || '').toLowerCase();
    const secondLower = (cols[1] || '').toLowerCase();
    if (
      (firstLower.includes('nama') || firstLower === 'name') &&
      (secondLower.includes('email') || secondLower.includes('surel'))
    ) {
      continue;
    }

    if (cols.length < 2) {
      errors.push({
        lineNumber,
        raw: rawLine,
        reason: 'Minimal harus berisi Nama Lengkap dan Email (pisahkan dengan koma atau titik koma).',
      });
      continue;
    }

    const name = cols[0].trim().slice(0, 100);
    const email = cols[1].trim().toLowerCase();
    const rawPhone = (cols[2] || '').trim();
    const phone = rawPhone ? normalizeWhatsAppPhone(rawPhone) : '';
    const role = parseImportRole(cols[3], params.defaultRole);
    const status = parseImportStatus(cols[4], params.defaultStatus);

    if (name.length < 2) {
      errors.push({
        lineNumber,
        raw: rawLine,
        reason: 'Nama lengkap minimal 2 karakter.',
      });
      continue;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 180) {
      errors.push({
        lineNumber,
        raw: rawLine,
        reason: `Email tidak valid (${cols[1] || '-'}).`,
      });
      continue;
    }

    if (rawPhone && !/^\d{9,15}$/.test(phone)) {
      errors.push({
        lineNumber,
        raw: rawLine,
        reason: `Nomor WA tidak valid (${rawPhone}). Gunakan 9–15 digit angka.`,
      });
      continue;
    }

    if (seenEmails.has(email)) {
      errors.push({
        lineNumber,
        raw: rawLine,
        reason: `Email duplikat dalam daftar impor (${email}).`,
      });
      continue;
    }
    seenEmails.add(email);

    validRows.push({
      lineNumber,
      name,
      email,
      phone,
      role,
      status,
    });
  }

  return { validRows, errors };
}

export async function importUsersBatch(params: {
  rows: ParsedImportUserRow[];
  existingEmails: Set<string>;
  actorUid: string;
  actorEmail: string;
}): Promise<{
  importedCount: number;
  skippedEmails: string[];
  failedRows: Array<{ email: string; reason: string }>;
}> {
  let importedCount = 0;
  const skippedEmails: string[] = [];
  const failedRows: Array<{ email: string; reason: string }> = [];

  for (const row of params.rows) {
    if (params.existingEmails.has(row.email)) {
      skippedEmails.push(row.email);
      continue;
    }
    try {
      await createOrActivateUser({
        name: row.name,
        email: row.email,
        phone: row.phone,
        role: row.role,
        status: row.status,
        actorUid: params.actorUid,
        actorEmail: params.actorEmail,
      });
      importedCount += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengguna.';
      if (msg.toLowerCase().includes('sudah terdaftar')) {
        skippedEmails.push(row.email);
      } else {
        failedRows.push({ email: row.email, reason: msg });
      }
    }
  }

  return { importedCount, skippedEmails, failedRows };
}

export async function updateUserPhone(params: {
  target: UserAccount;
  phone: string;
}): Promise<void> {
  const raw = params.phone.trim();
  const normalized = raw ? normalizeWhatsAppPhone(raw) : '';
  if (raw && !/^\d{9,15}$/.test(normalized)) {
    throw new Error('Nomor HP / WhatsApp harus berisi 9–15 digit angka.');
  }

  const userRef = doc(db, 'users', params.target.user_id);
  try {
    await updateDoc(userRef, {
      phone: normalized,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.target.user_id}`);
  }
}

export async function setUserStatus(params: {
  target: UserAccount;
  status: UserStatus;
  actorUid: string;
}): Promise<void> {
  if (params.target.email === BOOTSTRAP_ADMIN_EMAIL && params.status !== 'active') {
    throw new Error('Admin utama tidak dapat ditangguhkan.');
  }
  if (params.target.claimed_uid === params.actorUid && params.status !== 'active') {
    throw new Error('Anda tidak dapat menangguhkan akun Anda sendiri.');
  }

  const userRef = doc(db, 'users', params.target.user_id);
  try {
    await updateDoc(userRef, {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.target.user_id}`);
  }

  if (params.status !== 'active' && params.target.claimed_uid) {
    try {
      await deleteDoc(doc(db, 'member_sessions', params.target.claimed_uid));
    } catch {
      // Non-fatal if session document does not exist
    }
  }
}

export async function setUserRole(params: {
  target: UserAccount;
  role: UserRole;
  actorUid: string;
}): Promise<void> {
  if (params.target.email === BOOTSTRAP_ADMIN_EMAIL && params.role !== 'admin') {
    throw new Error('Peran Admin utama tidak dapat diturunkan.');
  }
  if (params.target.claimed_uid === params.actorUid && params.role !== 'admin') {
    throw new Error('Anda tidak dapat menurunkan peran akun Anda sendiri.');
  }

  const userRef = doc(db, 'users', params.target.user_id);
  try {
    await updateDoc(userRef, {
      role: params.role,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.target.user_id}`);
  }

  if (params.target.claimed_uid && params.role !== 'admin') {
    try {
      await deleteDoc(doc(db, 'admins', params.target.claimed_uid));
    } catch {
      // Non-fatal if admin doc does not exist
    }
  }
}

export async function removeUserAccount(params: {
  target: UserAccount;
  actorUid: string;
}): Promise<void> {
  if (params.target.email === BOOTSTRAP_ADMIN_EMAIL) {
    throw new Error('Admin utama tidak dapat dihapus.');
  }
  if (params.target.claimed_uid === params.actorUid) {
    throw new Error('Anda tidak dapat menghapus akun Anda sendiri.');
  }

  if (params.target.claimed_uid) {
    try {
      await deleteDoc(doc(db, 'member_sessions', params.target.claimed_uid));
    } catch {
      // Ignore missing session
    }
    try {
      await deleteDoc(doc(db, 'admins', params.target.claimed_uid));
    } catch {
      // Ignore missing admin record
    }
  }

  try {
    await deleteDoc(doc(db, 'users', params.target.user_id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${params.target.user_id}`);
  }
}

export async function listSubjects(): Promise<SubjectItem[]> {
  try {
    const q = query(
      collection(db, 'subjects'),
      where('institution_id', '==', DEFAULT_INSTITUTION_ID)
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as SubjectItem);
    return rows.sort((a, b) => a.subject_name.localeCompare(b.subject_name, 'id'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subjects');
  }
}

export async function createSubject(params: {
  subject_name: string;
  level: string;
  actorUid: string;
}): Promise<SubjectItem> {
  const subjectId = makeShortId('sub');
  const item: SubjectItem = {
    subject_id: subjectId,
    institution_id: DEFAULT_INSTITUTION_ID,
    subject_name: params.subject_name.trim(),
    level: params.level.trim(),
    created_by: params.actorUid,
  };

  try {
    await setDoc(doc(db, 'subjects', subjectId), {
      ...item,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `subjects/${subjectId}`);
  }

  return item;
}

export async function ensureSubjectExists(params: {
  subject_name: string;
  level: string;
  existingSubjects: SubjectItem[];
  actorUid: string;
}): Promise<string> {
  const cleanName = params.subject_name.trim();
  const matched = params.existingSubjects.find(
    (s) => s.subject_name.toLowerCase() === cleanName.toLowerCase()
  );
  if (matched) {
    return matched.subject_id;
  }
  const created = await createSubject({
    subject_name: cleanName,
    level: params.level.trim() || 'Umum',
    actorUid: params.actorUid,
  });
  return created.subject_id;
}

export async function deleteSubject(subjectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'subjects', subjectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `subjects/${subjectId}`);
  }
}

export async function listQuestionBanks(actorUid: string): Promise<QuestionBankItem[]> {
  try {
    const q = query(
      collection(db, 'question_banks'),
      where('created_by', '==', actorUid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as QuestionBankItem)
      .filter((item) => !item.institution_id || item.institution_id === DEFAULT_INSTITUTION_ID)
      .sort((a, b) => b.bank_id.localeCompare(a.bank_id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'question_banks');
  }
}

const MAX_BANK_IMAGE_CHARS = 120000;
const MAX_TOTAL_BANK_IMAGE_CHARS = 650000;

function compactQuestionForBank(
  q: GeneratedQuestionDraft,
  imageBudgetRemaining: { value: number }
): GeneratedQuestion {
  let compactImage: string | null = null;
  if (
    q.image_data_url &&
    q.image_data_url.length <= MAX_BANK_IMAGE_CHARS &&
    imageBudgetRemaining.value >= q.image_data_url.length
  ) {
    compactImage = q.image_data_url;
    imageBudgetRemaining.value -= q.image_data_url.length;
  }
  return {
    temp_id: q.temp_id,
    type: q.type,
    difficulty: q.difficulty,
    bloom_level: q.bloom_level,
    specific_indicator: q.specific_indicator,
    question_text: q.question_text,
    options: q.options,
    correct_answer: q.correct_answer,
    explanation: q.explanation,
    scoring_guideline: q.scoring_guideline,
    status: q.status,
    ...(q.stimulus_text?.trim() ? { stimulus_text: q.stimulus_text.trim().slice(0, 3000) } : {}),
    ...(compactImage ? { image_data_url: compactImage } : {}),
  };
}

export async function saveQuestionBank(params: {
  subject_id: string;
  subject_name: string;
  level: string;
  topic: string;
  stimulus?: string;
  question_type: string;
  difficulty: DifficultyOption;
  drafts: GeneratedQuestionDraft[];
  actorUid: string;
  author_name: string;
}): Promise<QuestionBankItem> {
  const bankId = makeShortId('bank');
  const boundedDrafts = params.drafts.slice(0, 30);
  const imageBudgetRemaining = { value: MAX_TOTAL_BANK_IMAGE_CHARS };
  const compactQuestions = boundedDrafts.map((d) =>
    compactQuestionForBank(d, imageBudgetRemaining)
  );
  const rawTopic = params.topic.trim();
  const safeTopic =
    rawTopic.length >= 2 ? rawTopic.slice(0, 200) : `${params.subject_name} (${params.level})`.slice(0, 200);
  const safeStimulus = (params.stimulus || '').trim().slice(0, 4500);
  const safeQuestionType = (params.question_type || 'Campuran').trim().slice(0, 60);

  const item: QuestionBankItem = {
    bank_id: bankId,
    institution_id: DEFAULT_INSTITUTION_ID,
    subject_id: params.subject_id,
    subject_name: params.subject_name.trim().slice(0, 100),
    level: params.level.trim().slice(0, 60),
    topic: safeTopic,
    stimulus: safeStimulus,
    question_type: safeQuestionType.length >= 2 ? safeQuestionType : 'Campuran',
    difficulty: params.difficulty,
    question_count: compactQuestions.length,
    questions: compactQuestions,
    created_by: params.actorUid,
    author_name: (params.author_name || 'Guru').trim().slice(0, 100),
  };

  try {
    await setDoc(doc(db, 'question_banks', bankId), {
      ...item,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `question_banks/${bankId}`);
  }

  return item;
}

export async function deleteQuestionBank(bankId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'question_banks', bankId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `question_banks/${bankId}`);
  }
}

export async function getOrCreateAiConfig(): Promise<InstitutionAiConfig> {
  try {
    const snap = await getDoc(doc(db, 'ai_configs', DEFAULT_INSTITUTION_ID));
    if (!snap.exists()) {
      return { ...DEFAULT_AI_CONFIG };
    }
    const data = snap.data() as Partial<InstitutionAiConfig>;
    const model: GeminiModelId =
      data.model === 'gemini-4-hydrogen' ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
    return {
      institution_id: DEFAULT_INSTITUTION_ID,
      model,
      enabled: data.enabled !== false,
      system_instruction: String(data.system_instruction || ''),
      updated_by: String(data.updated_by || ''),
      updatedAt: data.updatedAt,
    };
  } catch {
    return { ...DEFAULT_AI_CONFIG };
  }
}

export async function saveAiConfig(params: {
  model: GeminiModelId;
  enabled: boolean;
  system_instruction: string;
  actorUid: string;
}): Promise<InstitutionAiConfig> {
  const payload = {
    institution_id: DEFAULT_INSTITUTION_ID,
    model: params.model === 'gemini-4-hydrogen' ? ('gemini-4-hydrogen' as const) : ('gemini-3.1-flash-lite' as const),
    enabled: Boolean(params.enabled),
    system_instruction: params.system_instruction.trim().slice(0, 1200),
    updated_by: params.actorUid,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'ai_configs', DEFAULT_INSTITUTION_ID), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `ai_configs/${DEFAULT_INSTITUTION_ID}`);
  }

  return payload;
}

export async function listAiUsageLogs(): Promise<{
  logs: AiUsageLog[];
  summary: { total_calls: number; success_calls: number };
}> {
  try {
    const q = query(
      collection(db, 'ai_usage_logs'),
      where('institution_id', '==', DEFAULT_INSTITUTION_ID)
    );
    const snap = await getDocs(q);
    const logs = snap.docs
      .map((d) => d.data() as AiUsageLog)
      .sort((a, b) => b.usage_id.localeCompare(a.usage_id));
    const successCalls = logs.filter((l) => l.status === 'success').length;
    return {
      logs,
      summary: { total_calls: logs.length, success_calls: successCalls },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'ai_usage_logs');
  }
}

export async function recordAiUsageLog(params: {
  actorUid: string;
  actorName: string;
  request_type: 'generate_questions' | 'image_to_question' | 'chatgpt_web_import';
  provider: 'gemini' | 'openai';
  model: string;
  usage_estimate: string;
  status: 'success' | 'error';
}): Promise<void> {
  const usageId = makeShortId('use');
  try {
    await setDoc(doc(db, 'ai_usage_logs', usageId), {
      usage_id: usageId,
      institution_id: DEFAULT_INSTITUTION_ID,
      actor_uid: params.actorUid,
      actor_name: (params.actorName || 'Guru').trim().slice(0, 100),
      request_type: params.request_type,
      provider: params.provider,
      model: params.model.trim().slice(0, 64),
      usage_estimate: params.usage_estimate.trim().slice(0, 160) || '1 permintaan',
      status: params.status,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

interface SchoolKopExtras {
  parent_institution?: string;
  fax?: string;
  website?: string;
  logo_left_data_url?: string;
  logo_right_data_url?: string;
}

const SCHOOL_KOP_EXTRAS_PREFIX = 'ks_school_kop_extra_';

function readLocalSchoolKopExtras(uid: string): SchoolKopExtras {
  if (typeof window === 'undefined' || !uid) return {};
  try {
    const raw = window.localStorage.getItem(`${SCHOOL_KOP_EXTRAS_PREFIX}${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as SchoolKopExtras;
    return typeof parsed === 'object' && parsed ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalSchoolKopExtras(uid: string, extras: SchoolKopExtras) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${SCHOOL_KOP_EXTRAS_PREFIX}${uid}`, JSON.stringify(extras));
  } catch {
    // Ignore quota or private mode storage errors
  }
}

export async function getSchoolProfile(uid: string): Promise<SchoolProfile | null> {
  try {
    const snap = await getDoc(doc(db, 'school_profiles', uid));
    const localExtras = readLocalSchoolKopExtras(uid);
    if (!snap.exists()) {
      return null;
    }
    const remote = snap.data() as SchoolProfile;
    return {
      ...remote,
      parent_institution: remote.parent_institution ?? localExtras.parent_institution ?? '',
      fax: remote.fax ?? localExtras.fax ?? '',
      website: remote.website ?? localExtras.website ?? '',
      logo_left_data_url: remote.logo_left_data_url ?? localExtras.logo_left_data_url ?? '',
      logo_right_data_url: remote.logo_right_data_url ?? localExtras.logo_right_data_url ?? '',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `school_profiles/${uid}`);
  }
}

export async function saveSchoolProfile(params: {
  uid: string;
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
}): Promise<SchoolProfile> {
  const cleanName = params.school_name.trim().slice(0, 160);
  if (cleanName.length < 2) {
    throw new Error('Nama sekolah minimal 2 karakter.');
  }

  const ref = doc(db, 'school_profiles', params.uid);
  let existsDoc = false;
  try {
    const existingSnap = await getDoc(ref);
    existsDoc = existingSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `school_profiles/${params.uid}`);
  }

  const extrasPayload: SchoolKopExtras = {
    parent_institution: String(params.parent_institution || '').trim().slice(0, 200),
    fax: String(params.fax || '').trim().slice(0, 50),
    website: String(params.website || '').trim().slice(0, 160),
    logo_left_data_url: String(params.logo_left_data_url || '').slice(0, 250000),
    logo_right_data_url: String(params.logo_right_data_url || '').slice(0, 250000),
  };

  writeLocalSchoolKopExtras(params.uid, extrasPayload);

  const corePayload: Omit<SchoolProfile, 'createdAt' | 'updatedAt'> = {
    uid: params.uid,
    owner_uid: params.uid,
    school_name: cleanName,
    npsn: params.npsn.trim().slice(0, 30),
    school_level: params.school_level,
    address: params.address.trim().slice(0, 300),
    phone: params.phone.trim().slice(0, 50),
    email: params.email.trim().slice(0, 120),
    principal_name: params.principal_name.trim().slice(0, 120),
    principal_nip: params.principal_nip.trim().slice(0, 50),
    teacher_name: params.teacher_name.trim().slice(0, 120),
    teacher_nip: params.teacher_nip.trim().slice(0, 50),
    academic_year: params.academic_year.trim().slice(0, 30),
    semester: params.semester,
  };

  const fullPayload: Omit<SchoolProfile, 'createdAt' | 'updatedAt'> = {
    ...corePayload,
    ...extrasPayload,
  };

  const writeToFirestore = async (targetPayload: Omit<SchoolProfile, 'createdAt' | 'updatedAt'>) => {
    if (existsDoc) {
      const { uid: _u, owner_uid: _o, ...updateFields } = targetPayload;
      await updateDoc(ref, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...targetPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  };

  try {
    await writeToFirestore(fullPayload);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : '';
    const isPermissionError =
      code.includes('permission-denied') ||
      msg.toLowerCase().includes('missing or insufficient permissions');

    if (isPermissionError) {
      // Fallback gracefully if Firestore rules in Firebase Console still only whitelist core fields;
      // extended Kop Surat fields (logos, instansi induk, fax, website) remain saved in local storage.
      try {
        await writeToFirestore(corePayload);
        return fullPayload;
      } catch (coreErr) {
        handleFirestoreError(
          coreErr,
          existsDoc ? OperationType.UPDATE : OperationType.CREATE,
          `school_profiles/${params.uid}`
        );
      }
    }

    handleFirestoreError(
      err,
      existsDoc ? OperationType.UPDATE : OperationType.CREATE,
      `school_profiles/${params.uid}`
    );
  }

  return fullPayload;
}

export function classifyNumberOrWebUrl(raw: string): 'number' | 'url' | 'invalid' {
  const clean = raw.trim();
  if (!clean || clean.length > 500) return 'invalid';
  if (/^[0-9]+([.,][0-9]+)?$/.test(clean)) {
    return 'number';
  }
  if (/^https?:\/\/[^\s]+$/i.test(clean)) {
    try {
      const parsed = new URL(clean);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return 'url';
      }
    } catch {
      return 'invalid';
    }
  }
  return 'invalid';
}

export function maskSettingValue(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) {
    const match = clean.match(/^(https?:\/\/)(.*)$/i);
    if (!match) return '••••••••';
    const scheme = match[1];
    const rest = match[2];
    if (rest.length <= 6) {
      return `${scheme}${'•'.repeat(Math.max(4, rest.length))}`;
    }
    return `${scheme}${rest.slice(0, 4)}••••••${rest.slice(-4)}`;
  }
  if (clean.length <= 4) {
    return '•'.repeat(clean.length);
  }
  return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
}

export async function getUserPreference(uid: string): Promise<UserPreference | null> {
  try {
    const snap = await getDoc(doc(db, 'user_preferences', uid));
    if (!snap.exists()) {
      return null;
    }
    return snap.data() as UserPreference;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_preferences/${uid}`);
  }
}

export async function saveUserPreference(params: {
  uid: string;
  primary_value: string;
  secondary_value: string;
}): Promise<UserPreference> {
  const cleanPrimary = params.primary_value.trim().slice(0, 500);
  const cleanSecondary = params.secondary_value.trim().slice(0, 500);

  if (!cleanPrimary && !cleanSecondary) {
    throw new Error(
      'Isi minimal salah satu kolom pengaturan, atau klik Hapus Pengaturan untuk mengosongkan.'
    );
  }
  if (cleanPrimary && classifyNumberOrWebUrl(cleanPrimary) === 'invalid') {
    throw new Error(
      'Pengaturan 1 harus berupa angka atau alamat web valid yang diawali http:// atau https://'
    );
  }
  if (cleanSecondary && classifyNumberOrWebUrl(cleanSecondary) === 'invalid') {
    throw new Error(
      'Pengaturan 2 harus berupa angka atau alamat web valid yang diawali http:// atau https://'
    );
  }

  const ref = doc(db, 'user_preferences', params.uid);
  let existsDoc = false;
  try {
    const existingSnap = await getDoc(ref);
    existsDoc = existingSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_preferences/${params.uid}`);
  }

  const payload: Omit<UserPreference, 'createdAt' | 'updatedAt'> = {
    uid: params.uid,
    owner_uid: params.uid,
    primary_value: cleanPrimary,
    secondary_value: cleanSecondary,
  };

  try {
    if (existsDoc) {
      await updateDoc(ref, {
        primary_value: cleanPrimary,
        secondary_value: cleanSecondary,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsDoc ? OperationType.UPDATE : OperationType.CREATE,
      `user_preferences/${params.uid}`
    );
  }

  return payload;
}

export async function deleteUserPreference(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'user_preferences', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `user_preferences/${uid}`);
  }
}

// Fungsi tambahan

export function maskApiKey(raw: string): string {
  const clean = raw.trim();
  if (!clean) return '';
  if (clean.length <= 10) return '••••••••';
  return `${clean.slice(0, 6)}••••••••${clean.slice(-4)}`;
}

export async function getUserAiKey(uid: string): Promise<UserAiKey | null> {
  try {
    const ref = doc(db, 'user_ai_keys', uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    return snap.data() as UserAiKey;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_ai_keys/${uid}`);
  }
}

export async function saveUserAiKey(params: {
  uid: string;
  gemini_api_key: string;
  openai_api_key: string;
}): Promise<UserAiKey> {
  const gemini = params.gemini_api_key.trim();
  const openai = params.openai_api_key.trim();
  if (!gemini && !openai) {
    throw new Error('Isi minimal satu API key (Gemini atau OpenAI) sebelum menyimpan.');
  }
  if (/\s/.test(gemini) || /\s/.test(openai)) {
    throw new Error('API key tidak boleh mengandung spasi.');
  }
  if (gemini.length > 300 || openai.length > 300) {
    throw new Error('Panjang API key maksimal 300 karakter.');
  }

  const ref = doc(db, 'user_ai_keys', params.uid);
  let existsDoc = false;
  try {
    const existingSnap = await getDoc(ref);
    existsDoc = existingSnap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_ai_keys/${params.uid}`);
  }

  try {
    if (existsDoc) {
      await updateDoc(ref, {
        gemini_api_key: gemini,
        openai_api_key: openai,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: params.uid,
        owner_uid: params.uid,
        gemini_api_key: gemini,
        openai_api_key: openai,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(
      err,
      existsDoc ? OperationType.UPDATE : OperationType.CREATE,
      `user_ai_keys/${params.uid}`
    );
  }

  return {
    uid: params.uid,
    owner_uid: params.uid,
    gemini_api_key: gemini,
    openai_api_key: openai,
  };
}

export async function deleteUserAiKey(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'user_ai_keys', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `user_ai_keys/${uid}`);
  }
}

// akhir fungsi tambahan

export async function listDashboardResources(isAdminUser: boolean): Promise<DashboardResource[]> {
  try {
    const q = isAdminUser
      ? query(
          collection(db, 'dashboard_resources'),
          where('institution_id', '==', DEFAULT_INSTITUTION_ID)
        )
      : query(
          collection(db, 'dashboard_resources'),
          where('is_published', '==', true)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DashboardResource)
      .sort((a, b) => {
        if ((a.sort_order ?? 999) !== (b.sort_order ?? 999)) {
          return (a.sort_order ?? 999) - (b.sort_order ?? 999);
        }
        return b.resource_id.localeCompare(a.resource_id);
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'dashboard_resources');
  }
}

export async function createDashboardResource(params: {
  category: DashboardResourceCategory;
  title: string;
  description: string;
  url: string;
  badge_text: string;
  thumbnail_url: string;
  cta_label: string;
  is_published: boolean;
  sort_order: number;
  actorUid: string;
}): Promise<DashboardResource> {
  const cleanTitle = params.title.trim().slice(0, 140);
  const cleanUrl = params.url.trim().slice(0, 500);
  if (cleanTitle.length < 2) {
    throw new Error('Judul minimal 2 karakter.');
  }
  if (!/^https?:\/\/.+/i.test(cleanUrl)) {
    throw new Error('URL harus diawali http:// atau https://');
  }

  const resourceId = makeShortId('res');
  const safeOrder = Math.max(0, Math.min(9999, Math.round(Number(params.sort_order) || 0)));

  const item: DashboardResource = {
    resource_id: resourceId,
    institution_id: DEFAULT_INSTITUTION_ID,
    category: params.category,
    title: cleanTitle,
    description: params.description.trim().slice(0, 600),
    url: cleanUrl,
    badge_text: params.badge_text.trim().slice(0, 40),
    thumbnail_url: params.thumbnail_url.trim().slice(0, 500),
    cta_label: params.cta_label.trim().slice(0, 40),
    is_published: Boolean(params.is_published),
    sort_order: safeOrder,
    created_by: params.actorUid,
  };

  try {
    await setDoc(doc(db, 'dashboard_resources', resourceId), {
      ...item,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `dashboard_resources/${resourceId}`);
  }

  return item;
}

export async function updateDashboardResource(params: {
  resource_id: string;
  category: DashboardResourceCategory;
  title: string;
  description: string;
  url: string;
  badge_text: string;
  thumbnail_url: string;
  cta_label: string;
  is_published: boolean;
  sort_order: number;
}): Promise<void> {
  const cleanTitle = params.title.trim().slice(0, 140);
  const cleanUrl = params.url.trim().slice(0, 500);
  if (cleanTitle.length < 2) {
    throw new Error('Judul minimal 2 karakter.');
  }
  if (!/^https?:\/\/.+/i.test(cleanUrl)) {
    throw new Error('URL harus diawali http:// atau https://');
  }
  const safeOrder = Math.max(0, Math.min(9999, Math.round(Number(params.sort_order) || 0)));

  try {
    await updateDoc(doc(db, 'dashboard_resources', params.resource_id), {
      category: params.category,
      title: cleanTitle,
      description: params.description.trim().slice(0, 600),
      url: cleanUrl,
      badge_text: params.badge_text.trim().slice(0, 40),
      thumbnail_url: params.thumbnail_url.trim().slice(0, 500),
      cta_label: params.cta_label.trim().slice(0, 40),
      is_published: Boolean(params.is_published),
      sort_order: safeOrder,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `dashboard_resources/${params.resource_id}`);
  }
}

export async function deleteDashboardResource(resourceId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'dashboard_resources', resourceId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `dashboard_resources/${resourceId}`);
  }
}

const VALID_DRAFT_TYPES = new Set<QuestionType>([
  'multiple_choice',
  'complex_multiple_choice',
  'true_false',
  'matching',
  'short_answer',
  'essay',
]);

const VALID_DRAFT_DIFFICULTIES = new Set<QuestionDifficulty>(['mudah', 'sedang', 'sulit', 'hots']);

function decodeHtmlEntities(text: string): string {
  const hasLiteralJsonQuotes = /"\s*:\s*/.test(text);
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: hasLiteralJsonQuotes ? '\\"' : '"',
    apos: "'",
    nbsp: ' ',
    deg: '°',
    times: '×',
    divide: '÷',
    plusmn: '±',
    minus: '−',
    ndash: '–',
    mdash: '—',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
    hellip: '…',
    sup2: '²',
    sup3: '³',
    le: '≤',
    ge: '≥',
    ne: '≠',
    approx: '≈',
  };
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp|deg|times|divide|plusmn|minus|ndash|mdash|lsquo|rsquo|ldquo|rdquo|hellip|sup2|sup3|le|ge|ne|approx);/gi,
    (full, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower in named) return named[lower];
      if (lower.startsWith('#x')) {
        const code = Number.parseInt(lower.slice(2), 16);
        if (code === 34 && hasLiteralJsonQuotes) return '\\"';
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
      }
      if (lower.startsWith('#')) {
        const code = Number.parseInt(lower.slice(1), 10);
        if (code === 34 && hasLiteralJsonQuotes) return '\\"';
        return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : full;
      }
      return full;
    }
  );
}

export function cleanChatGptCopyArtifacts(rawText: string): string {
  let cleaned = rawText
    .replace(/\r\n?/g, '\n')
    .replace(/[\u200B-\u200D\u2060\uFEFF\uE000-\uF8FF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2028\u2029]/g, '\n');
  cleaned = decodeHtmlEntities(cleaned);
  // ChatGPT's message Copy button appends trailing "\" at end of lines (Markdown hard line breaks)
  cleaned = cleaned.replace(/\\\\|\\[ \t]*\n/g, (m) => (m === '\\\\' ? m : '\n'));
  // Unescape CommonMark ASCII punctuation escapes (except valid JSON escapes \", \\, \/)
  cleaned = cleaned.replace(
    /\\\\|\\([!#$%&'()*+,\-.:;<=>?@[\]^_`{|}~])/g,
    (m, ch: string | undefined) => (ch ? ch : m)
  );
  return cleaned;
}

function extractJsonBlock(rawText: string): string {
  const trimmed = rawText.trim();
  const fencedMatches = Array.from(trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi))
    .map((m) => m[1].trim())
    .filter((block) => /[\[{]/.test(block));
  if (fencedMatches.length > 0) {
    const withQuestions = fencedMatches.find((b) => /["']?questions["']?\s*:/.test(b));
    if (withQuestions) return withQuestions;
    return fencedMatches.sort((a, b) => b.length - a.length)[0];
  }
  return extractBalancedJsonBlock(trimmed);
}

function extractBalancedJsonBlock(trimmed: string): string {
  const firstBrace = trimmed.indexOf('{');
  const firstBracket = trimmed.indexOf('[');
  let start = -1;
  let openChar = '{';
  let closeChar = '}';

  if (firstBrace >= 0 && (firstBracket < 0 || firstBrace < firstBracket)) {
    start = firstBrace;
  } else if (firstBracket >= 0) {
    start = firstBracket;
    openChar = '[';
    closeChar = ']';
  }

  if (start < 0) return trimmed;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === openChar) {
      depth += 1;
    } else if (ch === closeChar) {
      depth -= 1;
      if (depth === 0) {
        return trimmed.slice(start, i + 1);
      }
    }
  }

  // Fallback to last brace/bracket if unbalanced
  const lastClose = trimmed.lastIndexOf(closeChar);
  return lastClose > start ? trimmed.slice(start, lastClose + 1) : trimmed.slice(start);
}

function repairMalformedJson(text: string): string {
  const VALID_JSON_ESCAPES = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't']);
  let out = '';
  let inString = false;
  const containerStack: Array<'{' | '['> = [];
  let expectingKey = false;

  const peekNextNonWs = (fromIdx: number): { ch: string; idx: number } => {
    let j = fromIdx;
    while (j < text.length && /\s/.test(text[j])) j += 1;
    return { ch: text[j] || '', idx: j };
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }
      // Strip JS/JSONC comments outside strings if ChatGPT added any
      if (ch === '/' && text[i + 1] === '/') {
        while (i < text.length && text[i] !== '\n') i += 1;
        out += '\n';
        continue;
      }
      if (ch === '/' && text[i + 1] === '*') {
        i += 2;
        while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
        i += 1;
        continue;
      }
      if (ch === '{') {
        containerStack.push('{');
        expectingKey = true;
        out += ch;
        continue;
      }
      if (ch === '[') {
        containerStack.push('[');
        expectingKey = false;
        out += ch;
        continue;
      }
      if (ch === '}' || ch === ']') {
        containerStack.pop();
        expectingKey = false;
        // Drop trailing comma right before closing bracket/brace
        out = out.replace(/,\s*$/, '');
        out += ch;
        continue;
      }
      if (ch === ':') {
        expectingKey = false;
        out += ch;
        continue;
      }
      if (ch === ',') {
        expectingKey = containerStack[containerStack.length - 1] === '{';
        out += ch;
        continue;
      }
      out += ch;
      continue;
    }

    // Inside JSON string
    if (ch === '\\') {
      const next = text[i + 1];
      if (next === undefined) {
        out += '\\\\';
        continue;
      }
      if (VALID_JSON_ESCAPES.has(next)) {
        out += `\\${next}`;
        i += 1;
        continue;
      }
      if (next === 'u' && /^[0-9a-fA-F]{4}/.test(text.slice(i + 2, i + 6))) {
        out += text.slice(i, i + 6);
        i += 5;
        continue;
      }
      if (next === '\n') {
        out += '\\n';
        i += 1;
        continue;
      }
      // Invalid escape (e.g. \c, \D, \s from LaTeX or uncleaned backslash) -> escape backslash
      out += `\\\\${next}`;
      i += 1;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      continue;
    }
    if (ch === '\r') {
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      continue;
    }
    if (ch.charCodeAt(0) < 0x20) {
      out += ' ';
      continue;
    }

    if (ch === '"') {
      const { ch: nextNonWs, idx: nextIdx } = peekNextNonWs(i + 1);
      const currentContainer = containerStack[containerStack.length - 1];
      let isClosingQuote = false;

      if (expectingKey) {
        isClosingQuote = nextNonWs === ':';
      } else if (nextNonWs === '') {
        isClosingQuote = true;
      } else if (nextNonWs === '}') {
        isClosingQuote = currentContainer === '{';
      } else if (nextNonWs === ']') {
        isClosingQuote = currentContainer === '[';
      } else if (nextNonWs === ',') {
        const afterComma = peekNextNonWs(nextIdx + 1);
        const sliceAfterComma = text.slice(afterComma.idx, afterComma.idx + 90);
        if (currentContainer === '{') {
          isClosingQuote =
            afterComma.ch === '}' || /^"[^"\n]{1,80}"\s*:/.test(sliceAfterComma);
        } else {
          isClosingQuote = /^(?:"|\{|\[|\]|-?\d|true\b|false\b|null\b)/.test(sliceAfterComma);
        }
      }

      if (isClosingQuote) {
        inString = false;
        out += '"';
      } else {
        out += '\\"';
      }
      continue;
    }

    out += ch;
  }

  return out.replace(/,\s*([}\]])/g, '$1');
}

function hasEvenPrecedingBackslashes(str: string, quoteIdx: number): boolean {
  let count = 0;
  for (let k = quoteIdx - 1; k >= 0 && str[k] === '\\'; k -= 1) {
    count += 1;
  }
  return count % 2 === 0;
}

function tryTargetedJsonRepair(initial: string): unknown | null {
  let current = initial;
  for (let iter = 0; iter < 200; iter += 1) {
    try {
      return JSON.parse(current);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const posMatch = msg.match(/at position (\d+)/i);
      if (!posMatch) return null;
      const pos = Number(posMatch[1]);
      if (!Number.isFinite(pos) || pos < 0 || pos > current.length) return null;

      let next = current;

      if (/bad escaped character|invalid escape/i.test(msg)) {
        const winStart = Math.max(0, pos - 3);
        const winEnd = Math.min(current.length, pos + 2);
        const windowStr = current.slice(winStart, winEnd);
        const localIdx = windowStr.search(/\\(?!["\\/bfnrtu])/);
        if (localIdx >= 0) {
          const idx = winStart + localIdx;
          next = `${current.slice(0, idx)}\\${current.slice(idx)}`;
        }
      } else if (/bad control character/i.test(msg)) {
        const ch = current[pos];
        const prev = pos > 0 ? current[pos - 1] : '';
        const targetIdx =
          ch && ch.charCodeAt(0) < 0x20
            ? pos
            : prev && prev.charCodeAt(0) < 0x20
              ? pos - 1
              : -1;
        if (targetIdx >= 0) {
          const bad = current[targetIdx];
          const repl = bad === '\n' ? '\\n' : bad === '\r' ? '' : bad === '\t' ? '\\t' : ' ';
          next = `${current.slice(0, targetIdx)}${repl}${current.slice(targetIdx + 1)}`;
        }
      } else if (/expected property name or '\}'/i.test(msg)) {
        // Case 1: trailing or double comma right before pos
        const beforePos = current.slice(Math.max(0, pos - 24), pos);
        const trailingCommaMatch = beforePos.match(/,\s*$/);
        if (trailingCommaMatch && (current[pos] === '}' || current[pos] === ',')) {
          const commaIdx = pos - trailingCommaMatch[0].length;
          next = `${current.slice(0, commaIdx)}${current.slice(commaIdx + 1)}`;
        } else {
          // Case 2: unquoted property key at pos (e.g. question_type: ...)
          const keyMatch = current.slice(pos).match(/^([a-zA-Z_][a-zA-Z0-9_]*)(\s*:)/);
          if (keyMatch) {
            next = `${current.slice(0, pos)}"${keyMatch[1]}"${current.slice(pos + keyMatch[1].length)}`;
          } else {
            // Case 3: an earlier unescaped " right before a comma closed a string prematurely
            const lookbackStart = Math.max(0, pos - 120);
            const lookback = current.slice(lookbackStart, pos);
            const quoteCommaMatch = lookback.match(/",\s*$/);
            if (quoteCommaMatch && quoteCommaMatch.index !== undefined) {
              const quoteIdx = lookbackStart + quoteCommaMatch.index;
              if (hasEvenPrecedingBackslashes(current, quoteIdx)) {
                next = `${current.slice(0, quoteIdx)}\\"${current.slice(quoteIdx + 1)}`;
              }
            }
          }
        }
      } else if (/expected ',' or '[\}\]]'/i.test(msg)) {
        // An unescaped " inside a string closed it right before pos (so pos points at text/symbol inside the string)
        const lookbackStart = Math.max(0, pos - 200);
        const lookback = current.slice(lookbackStart, pos);
        let escapeIdx = -1;
        for (let j = lookback.length - 1; j >= 0; j -= 1) {
          if (lookback[j] === '"' && hasEvenPrecedingBackslashes(current, lookbackStart + j)) {
            escapeIdx = lookbackStart + j;
            break;
          }
        }
        if (escapeIdx >= 0) {
          // Make sure this wasn't actually a missing comma between two valid fields
          const afterPos = current.slice(pos);
          if (/^"[^"\n]+"\s*:/.test(afterPos)) {
            next = `${current.slice(0, pos)},${current.slice(pos)}`;
          } else {
            next = `${current.slice(0, escapeIdx)}\\"${current.slice(escapeIdx + 1)}`;
          }
        }
      }

      if (next === current) return null;
      current = next;
    }
  }
  return null;
}

function formatJsonErrorSnippet(candidate: string, parseError: string): string {
  const posMatch = parseError.match(/at position (\d+)/i);
  if (!posMatch) return '';
  const pos = Number(posMatch[1]);
  if (!Number.isFinite(pos) || pos < 0 || pos > candidate.length) return '';
  const start = Math.max(0, pos - 40);
  const end = Math.min(candidate.length, pos + 40);
  const before = candidate.slice(start, pos).replace(/\s+/g, ' ');
  const after = candidate.slice(pos, end).replace(/\s+/g, ' ');
  return ` | Dekat: "...${before} >>> ${after}..."`;
}

function parseExternalJsonWithRecovery(rawText: string): unknown {
  const candidates: string[] = [];
  const rawFenced = extractJsonBlock(rawText);
  const rawBalanced = extractBalancedJsonBlock(rawText.trim());
  candidates.push(rawFenced, rawBalanced);

  const cleanedWhole = cleanChatGptCopyArtifacts(rawText);
  const cleanedFenced = extractJsonBlock(cleanedWhole);
  const cleanedBalanced = extractBalancedJsonBlock(cleanedWhole);

  for (const block of [rawFenced, rawBalanced, cleanedFenced, cleanedBalanced]) {
    if (!block) continue;
    candidates.push(block);
    candidates.push(block.replace(/,\s*([}\]])/g, '$1'));
    const smartQuoteFixed = block.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    candidates.push(smartQuoteFixed);
    candidates.push(smartQuoteFixed.replace(/,\s*([}\]])/g, '$1'));
    if (/\{\s*\\"\w+\\"\s*:/.test(block)) {
      const unescapedStructuralQuotes = block
        .replace(/\\\\\\"/g, '__ESCAPED_JSON_QUOTE__')
        .replace(/\\"/g, '"')
        .replace(/__ESCAPED_JSON_QUOTE__/g, '\\"');
      candidates.push(unescapedStructuralQuotes);
      candidates.push(repairMalformedJson(unescapedStructuralQuotes));
    }
    if (block.includes('\\\\"')) {
      const fixedDoubleEscapedQuotes = block.replace(/\\\\"/g, '\\"');
      candidates.push(fixedDoubleEscapedQuotes);
      candidates.push(repairMalformedJson(fixedDoubleEscapedQuotes));
    }
    candidates.push(repairMalformedJson(block));
    candidates.push(repairMalformedJson(smartQuoteFixed));
  }

  let firstParseError = '';
  let firstFailedCandidate = '';
  const seen = new Set<string>();
  const uniqueCandidates: string[] = [];
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    uniqueCandidates.push(candidate);
    try {
      return JSON.parse(candidate);
    } catch (err) {
      if (!firstParseError) {
        firstParseError = err instanceof Error ? err.message : '';
        firstFailedCandidate = candidate;
      }
    }
  }

  for (const candidate of uniqueCandidates.slice(0, 6)) {
    const repaired = tryTargetedJsonRepair(candidate);
    if (repaired !== null) {
      return repaired;
    }
  }

  const openBraces = (cleanedWhole.match(/\{/g) || []).length;
  const closeBraces = (cleanedWhole.match(/\}/g) || []).length;
  if (openBraces > closeBraces) {
    throw new Error(
      'Teks JSON terlihat terpotong (kurung kurawal "}" penutup belum lengkap). Pastikan seluruh balasan ChatGPT sudah selesai lalu salin hingga akhir.'
    );
  }

  const snippet = firstFailedCandidate
    ? formatJsonErrorSnippet(firstFailedCandidate, firstParseError)
    : '';
  throw new Error(
    `Format JSON tidak valid. Pastikan Anda menyalin seluruh blok JSON ({ "questions": [...] }) dari chatgpt.com.${
      firstParseError ? ` (${firstParseError}${snippet})` : ''
    }`
  );
}

export function splitLeadingStimulusFromQuestionText(
  rawText: string,
  withStimulus: boolean
): { stimulusText: string; questionText: string } {
  const clean = rawText.trim();
  if (!withStimulus || !clean) {
    return { stimulusText: '', questionText: clean };
  }
  const parts = clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const stem = parts[parts.length - 1];
    const lead = parts.slice(0, -1).join('\n\n');
    if (lead.length >= 20 && stem.length >= 10) {
      return { stimulusText: lead, questionText: stem };
    }
  }
  return { stimulusText: '', questionText: clean };
}

function getOptionCountForLevel(levelLabel?: string): 3 | 4 | 5 {
  const upper = String(levelLabel || '').toUpperCase();
  if (/\bSD\b/.test(upper)) return 3;
  if (/\b(?:SMA|SMK)\b/.test(upper)) return 5;
  if (/\bSMP\b/.test(upper)) return 4;
  return 4;
}

export function buildDraftsFromExternalJson(params: {
  rawJsonText: string;
  subjectName: string;
  materialTitle: string;
  levelLabel?: string;
  compositions: QuestionCompositionItem[];
  includeExplanation: boolean;
  existingQuestionTexts: string[];
}): GeneratedQuestionDraft[] {
  const parsed = parseExternalJsonWithRecovery(params.rawJsonText);
  const targetOptionCount = getOptionCountForLevel(params.levelLabel);
  const optionLetters = ['A', 'B', 'C', 'D', 'E'].slice(0, targetOptionCount);
  const maxOptionLetter = optionLetters[optionLetters.length - 1] || 'D';
  const allowedOptionLetters = new Set(optionLetters);

  const rawArray: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray((parsed as { questions?: unknown[] })?.questions)
      ? ((parsed as { questions: unknown[] }).questions)
      : [];

  if (rawArray.length === 0) {
    throw new Error('Daftar "questions" kosong atau tidak ditemukan pada JSON yang ditempel.');
  }

  const slotSequence: Array<{
    type: QuestionType;
    difficulty: QuestionDifficulty;
    with_stimulus: boolean;
  }> = [];
  for (const comp of params.compositions) {
    for (let i = 0; i < comp.count; i += 1) {
      slotSequence.push({
        type: comp.type,
        difficulty: comp.difficulty,
        with_stimulus: Boolean(comp.with_stimulus),
      });
    }
  }

  const letters = ['A', 'B', 'C', 'D', 'E'];

  return rawArray.slice(0, 20).map((rawItem, idx) => {
    const obj = (rawItem || {}) as Record<string, unknown>;
    const slot = slotSequence[idx] ||
      slotSequence[0] || {
        type: 'multiple_choice' as QuestionType,
        difficulty: 'sedang' as QuestionDifficulty,
        with_stimulus: false,
      };

    const rawType = String(obj.question_type || obj.type || slot.type);
    const qType: QuestionType = VALID_DRAFT_TYPES.has(rawType as QuestionType)
      ? (rawType as QuestionType)
      : slot.type;

    const rawDiff = String(obj.difficulty || slot.difficulty).toLowerCase();
    const difficulty: QuestionDifficulty = VALID_DRAFT_DIFFICULTIES.has(rawDiff as QuestionDifficulty)
      ? (rawDiff as QuestionDifficulty)
      : slot.difficulty;

    const explicitStimulus = String(obj.stimulus_text || obj.stimulus || '').trim();
    const rawQuestionText = String(obj.question_text || obj.pertanyaan || '').trim();
    const splitResult = explicitStimulus
      ? { stimulusText: explicitStimulus, questionText: rawQuestionText }
      : splitLeadingStimulusFromQuestionText(rawQuestionText, slot.with_stimulus);
    const stimulusText = splitResult.stimulusText;
    const questionText = splitResult.questionText;
    const bloomLevel = String(obj.bloom_level || 'C3').trim();
    const specificIndicator = String(obj.specific_indicator || '').trim();
    const explanation = params.includeExplanation ? String(obj.explanation || obj.pembahasan || '').trim() : '';
    const scoringGuideline =
      String(obj.scoring_guideline || '').trim() || 'Skor 1 jika benar, 0 jika salah.';

    const rawOpts = Array.isArray(obj.options) ? obj.options : [];
    let options: QuestionOptionItem[] = [];
    let correctAnswer = String(obj.correct_answer || obj.kunci_jawaban || '').trim();
    const warnings: string[] = [];

    if (qType === 'multiple_choice' || qType === 'complex_multiple_choice') {
      options = rawOpts.slice(0, targetOptionCount).map((opt, oIdx) => {
        if (typeof opt === 'string') {
          return {
            option_label: optionLetters[oIdx] || String(oIdx + 1),
            option_text: opt.replace(/^[A-Ea-e][.)]\s*/, '').trim(),
          };
        }
        const o = (opt || {}) as Record<string, unknown>;
        return {
          option_label: optionLetters[oIdx] || String(o.option_label || oIdx + 1).trim(),
          option_text: String(o.option_text || '').trim(),
        };
      });
      while (options.length < targetOptionCount) {
        options.push({ option_label: optionLetters[options.length], option_text: '' });
      }
      if (qType === 'multiple_choice') {
        const match = correctAnswer.toUpperCase().match(new RegExp(`[A-${maxOptionLetter}]`));
        correctAnswer = match ? match[0] : 'A';
      } else {
        const found = Array.from(
          new Set(
            correctAnswer
              .toUpperCase()
              .split(/[,;\s|]+/)
              .map((s) => s.replace(/[^A-E]/g, ''))
              .filter((ch) => allowedOptionLetters.has(ch))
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
      options = rawOpts.slice(0, 8).map((opt, oIdx) => {
        const o = (opt || {}) as Record<string, unknown>;
        return {
          option_label: String(o.option_label || o.left || `Premis ${oIdx + 1}`).trim(),
          option_text: String(o.option_text || o.right || '').trim(),
        };
      });
      if (options.length < 2) {
        warnings.push('Pasangan menjodohkan minimal 2 pasang.');
      }
      correctAnswer = JSON.stringify(
        options.map((o) => ({ left: o.option_label, right: o.option_text }))
      );
    }

    if (questionText.length < 10) {
      warnings.push('Teks pertanyaan terlalu singkat.');
    }
    if (!correctAnswer) {
      warnings.push('Kunci jawaban belum terisi.');
    }
    if (
      questionText &&
      params.existingQuestionTexts.some(
        (t) => t.trim().toLowerCase() === questionText.trim().toLowerCase()
      )
    ) {
      warnings.push('Pertanyaan identik ditemukan di Bank Soal.');
    }

    return {
      temp_id: makeShortId('dft'),
      subject_name: params.subjectName,
      material_title: params.materialTitle,
      type: qType,
      difficulty,
      bloom_level: bloomLevel,
      specific_indicator: specificIndicator,
      question_text: questionText,
      options,
      correct_answer: correctAnswer,
      explanation,
      scoring_guideline: scoringGuideline,
      needs_image: Boolean(obj.needs_image),
      image_prompt: String(obj.image_prompt || '').trim(),
      image_data_url: null,
      with_stimulus: Boolean(slot.with_stimulus || stimulusText),
      stimulus_text: stimulusText,
      quality_warnings: warnings,
      status: warnings.length > 0 ? ('needs_revision' as QuestionStatus) : ('draft' as QuestionStatus),
    };
  });
}

function legacyTypeToModern(rawType: string | undefined): QuestionType {
  const lower = (rawType || '').toLowerCase();
  if (lower.includes('kompleks')) return 'complex_multiple_choice';
  if (lower.includes('benar') || lower.includes('salah')) return 'true_false';
  if (lower.includes('jodoh')) return 'matching';
  if (lower.includes('isian')) return 'short_answer';
  if (lower.includes('esai') || lower.includes('uraian')) return 'essay';
  return 'multiple_choice';
}

function legacyDiffToModern(rawDiff: string | undefined): QuestionDifficulty {
  const lower = (rawDiff || '').toLowerCase();
  if (lower.includes('mudah')) return 'mudah';
  if (lower.includes('sulit')) return 'sulit';
  if (lower.includes('hots')) return 'hots';
  return 'sedang';
}

export function bankItemToDrafts(bank: QuestionBankItem): GeneratedQuestionDraft[] {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  return (bank.questions || []).map((q, idx) => {
    if (q.type && q.question_text !== undefined) {
      return {
        temp_id: q.temp_id || makeShortId('dft'),
        subject_id: bank.subject_id,
        subject_name: bank.subject_name,
        material_title: bank.topic,
        type: q.type,
        difficulty: q.difficulty || legacyDiffToModern(bank.difficulty),
        bloom_level: q.bloom_level || 'C3',
        specific_indicator: q.specific_indicator || '',
        question_text: q.question_text,
        options: Array.isArray(q.options) ? q.options : [],
        correct_answer: q.correct_answer || '',
        explanation: q.explanation || '',
        scoring_guideline: q.scoring_guideline || 'Skor 1 jika benar, 0 jika salah.',
        image_data_url: q.image_data_url || null,
        with_stimulus: Boolean(q.stimulus_text?.trim()),
        stimulus_text: q.stimulus_text || '',
        quality_warnings: [],
        status: q.status || 'approved',
      };
    }

    // Legacy shape conversion
    const modernType = legacyTypeToModern(q.tipe);
    const legacyOpts = Array.isArray(q.opsi) ? q.opsi : [];
    const options: QuestionOptionItem[] = legacyOpts.map((text, oIdx) => ({
      option_label: modernType === 'true_false' ? (oIdx === 0 ? 'Benar' : 'Salah') : letters[oIdx] || String(oIdx + 1),
      option_text: String(text).replace(/^[A-Ea-e][.)]\s*/, '').trim(),
    }));

    return {
      temp_id: makeShortId(`dft_${idx}`),
      subject_id: bank.subject_id,
      subject_name: bank.subject_name,
      material_title: bank.topic,
      type: modernType,
      difficulty: legacyDiffToModern(bank.difficulty),
      bloom_level: q.tingkat_kognitif || 'C3',
      specific_indicator: '',
      question_text: q.pertanyaan || '',
      options,
      correct_answer: q.kunci_jawaban || '',
      explanation: q.pembahasan || '',
      scoring_guideline: 'Skor 1 jika benar, 0 jika salah.',
      image_data_url: null,
      quality_warnings: [],
      status: 'approved',
    };
  });
}
