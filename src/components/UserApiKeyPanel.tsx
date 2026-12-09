import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Trash2,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  deleteUserAiKey,
  maskApiKey,
  saveUserAiKey,
} from '../lib/firestoreService';
import type { AuthSession, UserAiKey } from '../types';

interface UserApiKeyPanelProps {
  session: AuthSession;
  accentColor: string;
  userAiKey: UserAiKey | null;
  onSaved: (next: UserAiKey | null) => void;
}

const inputClass =
  'w-full pl-3.5 pr-11 py-2.5 text-xs sm:text-sm bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-all';

export function UserApiKeyPanel({
  session,
  accentColor,
  userAiKey,
  onSaved,
}: UserApiKeyPanelProps) {
  const [geminiKey, setGeminiKey] = useState(userAiKey?.gemini_api_key || '');
  const [openaiKey, setOpenaiKey] = useState(userAiKey?.openai_api_key || '');
  const [revealGemini, setRevealGemini] = useState(false);
  const [revealOpenai, setRevealOpenai] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setGeminiKey(userAiKey?.gemini_api_key || '');
    setOpenaiKey(userAiKey?.openai_api_key || '');
    setRevealGemini(false);
    setRevealOpenai(false);
  }, [userAiKey]);

  const isConfigured = Boolean(
    userAiKey?.gemini_api_key?.trim() || userAiKey?.openai_api_key?.trim()
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const saved = await saveUserAiKey({
        uid: session.uid,
        gemini_api_key: geminiKey,
        openai_api_key: openaiKey,
      });
      onSaved(saved);
      setRevealGemini(false);
      setRevealOpenai(false);
      setConfirmDelete(false);
      setSuccessMsg('API Key pribadi berhasil disimpan ke akun Anda.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan API Key.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteKey() {
    setDeleting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (isConfigured) {
        await deleteUserAiKey(session.uid);
      }
      setGeminiKey('');
      setOpenaiKey('');
      setRevealGemini(false);
      setRevealOpenai(false);
      setConfirmDelete(false);
      onSaved(null);
      setSuccessMsg('API Key pribadi berhasil dihapus.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus API Key.'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-xs text-[#BA1A1A] bg-[#FFDAD6]/50 border border-[#BA1A1A]/30 rounded-xl flex items-center justify-between gap-3"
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
        <div className="px-4 py-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="surface-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-[#C4C5D7]/80 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center shrink-0 mt-0.5">
              <KeyRound className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                API Key AI Pribadi (BYOK)
              </h2>
              <p className="text-xs text-[#434655] mt-0.5 leading-relaxed">
                Gunakan API key Anda sendiri agar kuota dan penagihan terpisah per pengguna.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0">
            {isConfigured ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#15803D]" />
                <span className="text-[#15803D]">Sudah Diatur</span>
              </>
            ) : (
              <>
                <Clock className="w-4 h-4 text-[#B45309]" />
                <span className="text-[#B45309]">Belum Diatur</span>
              </>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Gemini API Key */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="byok-gemini-key"
                className="text-xs sm:text-sm font-semibold text-[#1A1B23]"
              >
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0037B0] hover:underline whitespace-nowrap"
              >
                <span>Ambil di AI Studio</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            <div className="relative">
              <input
                id="byok-gemini-key"
                type={revealGemini ? 'text' : 'password'}
                autoComplete="off"
                maxLength={300}
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
                placeholder="AIza..."
                className={`${inputClass} font-mono`}
              />
              <button
                type="button"
                onClick={() => setRevealGemini((v) => !v)}
                title={revealGemini ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                aria-label={
                  revealGemini ? 'Sembunyikan Gemini API Key' : 'Tampilkan Gemini API Key'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#434655] hover:text-[#0037B0] hover:bg-white cursor-pointer"
              >
                {revealGemini ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {geminiKey.trim() && !revealGemini && (
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#434655]">
                <Lock className="w-3 h-3 text-[#434655]" />
                <span>Tersamar: {maskApiKey(geminiKey)}</span>
              </p>
            )}
          </div>

          {/* OpenAI API Key (Opsional) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="byok-openai-key"
                className="text-xs sm:text-sm font-semibold text-[#1A1B23]"
              >
                OpenAI API Key (Opsional)
              </label>
              <span className="text-[11px] text-[#434655]">Untuk model GPT</span>
            </div>

            <div className="relative">
              <input
                id="byok-openai-key"
                type={revealOpenai ? 'text' : 'password'}
                autoComplete="off"
                maxLength={300}
                value={openaiKey}
                onChange={(e) => setOpenaiKey(e.target.value)}
                placeholder="sk-..."
                className={`${inputClass} font-mono`}
              />
              <button
                type="button"
                onClick={() => setRevealOpenai((v) => !v)}
                title={revealOpenai ? 'Sembunyikan API Key' : 'Tampilkan API Key'}
                aria-label={
                  revealOpenai ? 'Sembunyikan OpenAI API Key' : 'Tampilkan OpenAI API Key'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#434655] hover:text-[#0037B0] hover:bg-white cursor-pointer"
              >
                {revealOpenai ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {openaiKey.trim() && !revealOpenai && (
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#434655]">
                <Lock className="w-3 h-3 text-[#434655]" />
                <span>Tersamar: {maskApiKey(openaiKey)}</span>
              </p>
            )}
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6 bg-[#FAF8FF] border-t border-[#C4C5D7]/80 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#434655] leading-relaxed min-w-0">
            Akun: <strong className="text-[#1A1B23] break-all">{session.email}</strong>
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0 ml-auto">
            {(isConfigured || geminiKey.trim() || openaiKey.trim()) &&
              (confirmDelete ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={handleDeleteKey}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#BA1A1A] hover:opacity-90 disabled:opacity-50 rounded-full cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-[#434655] bg-white border border-[#C4C5D7] hover:text-[#1A1B23] rounded-full cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setConfirmDelete(true)}
                  className="px-4 py-2 text-xs font-semibold text-[#BA1A1A] bg-white hover:bg-[#FFDAD6]/40 border border-[#C4C5D7] hover:border-[#BA1A1A]/50 rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Key</span>
                </button>
              ))}

            <button
              type="submit"
              disabled={saving || deleting}
              style={{ backgroundColor: accentColor }}
              className="px-5 py-2.5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center whitespace-nowrap shrink-0"
            >
              {saving ? 'Menyimpan...' : 'Simpan API Key'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}