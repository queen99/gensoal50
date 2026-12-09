import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
if (typeof window !== 'undefined') {
  void setPersistence(auth, indexedDBLocalPersistence).catch(() =>
    setPersistence(auth, browserLocalPersistence).catch(() => undefined)
  );
}
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export function formatReadableError(err: unknown, fallback: string): string {
  if (!err) return fallback;
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.startsWith('{') && raw.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string };
      const fsMsg = parsed.error || '';
      const fsLower = fsMsg.toLowerCase();
      if (fsLower.includes('permission')) {
        return 'Akses ditolak oleh aturan keamanan. Pastikan akun Anda aktif dan memiliki izin yang sesuai.';
      }
      if (fsLower.includes('quota exceeded') || fsLower.includes('resource-exhausted')) {
        return 'Kuota harian Firestore tercapai. Kuota akan diperbarui kembali besok.';
      }
      if (fsMsg) return fsMsg;
    } catch {
      // Ignore JSON parse fallback
    }
  }

  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Jendela masuk Google ditutup sebelum proses selesai.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Popup browser diblokir. Izinkan popup untuk melanjutkan masuk dengan Google.';
  }
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Akses ditolak. Pastikan akun Anda berstatus Aktif oleh Admin.';
  }

  let normalizedRaw = raw;
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string; status?: string; code?: number } | string;
        message?: string;
      };
      if (typeof parsed.error === 'string' && parsed.error) {
        normalizedRaw = parsed.error;
      } else if (parsed.error && typeof parsed.error === 'object') {
        normalizedRaw = [
          parsed.error.code ? String(parsed.error.code) : '',
          parsed.error.status || '',
          parsed.error.message || '',
        ]
          .filter(Boolean)
          .join(' ');
      } else if (parsed.message) {
        normalizedRaw = parsed.message;
      }
    } catch {
      // Ignore JSON parse fallback
    }
  }

  const lower = normalizedRaw.toLowerCase();
  if (
    normalizedRaw.startsWith('Server AI sedang sibuk') ||
    normalizedRaw.startsWith('Batas permintaan AI') ||
    normalizedRaw.startsWith('Kunci API AI') ||
    normalizedRaw.startsWith('Koneksi ke layanan AI')
  ) {
    return normalizedRaw;
  }
  if (
    lower.includes('firestore') &&
    (lower.includes('quota exceeded') || lower.includes('resource-exhausted'))
  ) {
    return 'Kuota harian Firestore tercapai. Kuota akan diperbarui kembali besok.';
  }
  if (
    lower.includes('high demand') ||
    lower.includes('unavailable') ||
    lower.includes('overloaded') ||
    lower.includes('service unavailable') ||
    lower.includes('try again later') ||
    /\b503\b/.test(lower)
  ) {
    return 'Server AI sedang sibuk karena banyak pengguna. Tunggu beberapa detik lalu coba lagi.';
  }
  if (
    lower.includes('quota exceeded') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    /\b429\b/.test(lower)
  ) {
    return 'Batas permintaan AI sementara penuh. Tunggu sebentar lalu coba lagi.';
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    /\b(502|504)\b/.test(lower)
  ) {
    return 'Koneksi ke server terputus atau terlalu lama. Silakan coba lagi.';
  }
  return normalizedRaw || fallback;
}
