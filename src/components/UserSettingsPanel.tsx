import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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

interface UserSettingsPanelProps {
  session: AuthSession;
  accentColor: string;
  userAiKey: UserAiKey | null;
  loadError?: string | null;
  onSaved: (next: UserAiKey | null) => void;
  demoMode?: boolean;
}

const byokInputClass =
  'w-full pl-4 pr-11 py-3 text-xs sm:text-sm bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] placeholder:text-[#747686] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-all font-mono';

export function UserSettingsPanel({
  session,
  accentColor,
  userAiKey,
  loadError = null,
  onSaved,
  demoMode = false,
}: UserSettingsPanelProps) {
  const [geminiValue, setGeminiValue] = useState(userAiKey?.gemini_api_key || '');
  const [openaiValue, setOpenaiValue] = useState(userAiKey?.openai_api_key || '');
  const [revealGemini, setRevealGemini] = useState(false);
  const [revealOpenai, setRevealOpenai] = useState(false);
  const [guideGeminiOpen, setGuideGeminiOpen] = useState(false);
  const [guideOpenaiOpen, setGuideOpenaiOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(loadError);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setGeminiValue(userAiKey?.gemini_api_key || '');
    setOpenaiValue(userAiKey?.openai_api_key || '');
    setRevealGemini(false);
    setRevealOpenai(false);
  }, [userAiKey]);

  useEffect(() => {
    if (loadError) {
      setErrorMsg(loadError);
    }
  }, [loadError]);

  const isConfigured = Boolean(
    userAiKey?.gemini_api_key?.trim() || userAiKey?.openai_api_key?.trim()
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const cleanGemini = geminiValue.trim();
      const cleanOpenai = openaiValue.trim();

      if (!cleanGemini && !cleanOpenai) {
        if (demoMode) {
          onSaved(null);
          setRevealGemini(false);
          setRevealOpenai(false);
          setConfirmClearAll(false);
          setSuccessMsg('Mode Pratinjau: API Key contoh dikosongkan (tidak memengaruhi server).');
          return;
        }
        if (isConfigured) {
          await deleteUserAiKey(session.uid);
        }
        onSaved(null);
        setRevealGemini(false);
        setRevealOpenai(false);
        setConfirmClearAll(false);
        setSuccessMsg('API Key berhasil dikosongkan dari akun Anda.');
        return;
      }

      if (demoMode) {
        onSaved({
          uid: session.uid,
          owner_uid: session.uid,
          gemini_api_key: cleanGemini,
          openai_api_key: cleanOpenai,
        });
        setRevealGemini(false);
        setRevealOpenai(false);
        setConfirmClearAll(false);
        setSuccessMsg('Mode Pratinjau: API Key contoh berhasil diperbarui (hanya di browser ini).');
        return;
      }

      const savedKey = await saveUserAiKey({
        uid: session.uid,
        gemini_api_key: cleanGemini,
        openai_api_key: cleanOpenai,
      });

      onSaved(savedKey);
      setRevealGemini(false);
      setRevealOpenai(false);
      setConfirmClearAll(false);
      setSuccessMsg('API Key pribadi berhasil disimpan ke akun Anda.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan API Key.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleClearAllStored() {
    setDeleting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        setGeminiValue('');
        setOpenaiValue('');
        setRevealGemini(false);
        setRevealOpenai(false);
        setConfirmClearAll(false);
        onSaved(null);
        setSuccessMsg('Mode Pratinjau: API Key contoh berhasil dikosongkan.');
        return;
      }
      if (isConfigured) {
        await deleteUserAiKey(session.uid);
      }
      setGeminiValue('');
      setOpenaiValue('');
      setRevealGemini(false);
      setRevealOpenai(false);
      setConfirmClearAll(false);
      onSaved(null);
      setSuccessMsg('API Key pribadi berhasil dihapus dan dikosongkan.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus API Key tersimpan.'));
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
                Pengaturan API Key Akun (BYOK)
              </h2>
              <p className="text-xs text-[#434655] mt-0.5 leading-relaxed">
                Pisahkan pengisian API Key Gemini dan OpenAI agar pengguna tidak tertukar dan
                kuota berjalan per akun.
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
          {/* Blok Khusus GEMINI */}
          <div className="rounded-2xl border border-[#C4C5D7] bg-[#F8F9FF] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="user-pref-primary"
                className="text-xs font-bold tracking-wide uppercase text-[#334155]"
              >
                GEMINI API KEY (BYOK)
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0037B0] hover:underline whitespace-nowrap"
              >
                <span>Dapatkan API Key</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="relative">
              <input
                id="user-pref-primary"
                type={revealGemini ? 'text' : 'password'}
                autoComplete="off"
                maxLength={300}
                value={geminiValue}
                onChange={(e) => setGeminiValue(e.target.value)}
                placeholder="Tempel API Key Gemini (AIza... / AQ....)"
                className={byokInputClass}
              />
              <button
                type="button"
                onClick={() => setRevealGemini((v) => !v)}
                title={revealGemini ? 'Sembunyikan API Key Gemini' : 'Tampilkan API Key Gemini'}
                aria-label={
                  revealGemini ? 'Sembunyikan Gemini API Key' : 'Tampilkan Gemini API Key'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#64748B] hover:text-[#0037B0] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {revealGemini ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed">
              Khusus model <strong>Google Gemini</strong>. Tersimpan per akun dan tetap ada setelah
              logout.
            </p>

            {geminiValue.trim() && !revealGemini && (
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#434655]">
                <Lock className="w-3 h-3 text-[#434655]" />
                <span>Tersamar: {maskApiKey(geminiValue)}</span>
              </p>
            )}

            <div>
              <button
                type="button"
                onClick={() => setGuideGeminiOpen((o) => !o)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0037B0] hover:underline cursor-pointer"
              >
                {guideGeminiOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Panduan mendapatkan API Key Gemini</span>
              </button>
              {guideGeminiOpen && (
                <p className="mt-2 text-xs text-[#434655] bg-white border border-[#E2E8F0] rounded-xl p-3 leading-relaxed">
                  Buka <strong>Google AI Studio</strong> → klik <em>Get API key</em> → salin key
                  milikmu, lalu tempel pada kolom di atas.
                </p>
              )}
            </div>
          </div>

          {/* Blok Khusus OPENAI */}
          <div className="rounded-2xl border border-[#C4C5D7] bg-[#F8F9FF] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="user-pref-secondary"
                className="text-xs font-bold tracking-wide uppercase text-[#334155]"
              >
                OPENAI API KEY (BYOK — OPSIONAL)
              </label>
              <a
                href="https://platform.openai.com/api-keys"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0037B0] hover:underline whitespace-nowrap"
              >
                <span>Dapatkan API Key</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="relative">
              <input
                id="user-pref-secondary"
                type={revealOpenai ? 'text' : 'password'}
                autoComplete="off"
                maxLength={300}
                value={openaiValue}
                onChange={(e) => setOpenaiValue(e.target.value)}
                placeholder="Tempel API Key OpenAI (sk-...)"
                className={byokInputClass}
              />
              <button
                type="button"
                onClick={() => setRevealOpenai((v) => !v)}
                title={revealOpenai ? 'Sembunyikan API Key OpenAI' : 'Tampilkan API Key OpenAI'}
                aria-label={
                  revealOpenai ? 'Sembunyikan OpenAI API Key' : 'Tampilkan OpenAI API Key'
                }
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#64748B] hover:text-[#0037B0] hover:bg-[#F1F5F9] cursor-pointer"
              >
                {revealOpenai ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <p className="text-xs text-[#64748B] leading-relaxed">
              Khusus model <strong>OpenAI (GPT)</strong>. Kosongkan jika hanya memakai Gemini.
            </p>

            {openaiValue.trim() && !revealOpenai && (
              <p className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#434655]">
                <Lock className="w-3 h-3 text-[#434655]" />
                <span>Tersamar: {maskApiKey(openaiValue)}</span>
              </p>
            )}

            <div>
              <button
                type="button"
                onClick={() => setGuideOpenaiOpen((o) => !o)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#0037B0] hover:underline cursor-pointer"
              >
                {guideOpenaiOpen ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                <span>Panduan mendapatkan API Key OpenAI</span>
              </button>
              {guideOpenaiOpen && (
                <p className="mt-2 text-xs text-[#434655] bg-white border border-[#E2E8F0] rounded-xl p-3 leading-relaxed">
                  Masuk ke <strong>OpenAI Platform</strong> → menu <em>API keys</em> → buat secret key
                  yang diawali <code>sk-...</code>, lalu tempel pada kolom di atas.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="px-5 py-4 sm:px-6 bg-[#FAF8FF] border-t border-[#C4C5D7]/80 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#434655] leading-relaxed min-w-0">
            Tersimpan di akun <strong className="text-[#1A1B23] break-all">{session.email}</strong>
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0 ml-auto">
            {(isConfigured || geminiValue.trim() || openaiValue.trim()) &&
              (confirmClearAll ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    disabled={deleting || saving}
                    onClick={handleClearAllStored}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#BA1A1A] hover:opacity-90 disabled:opacity-50 rounded-full cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {deleting ? 'Menghapus...' : 'Ya, Hapus Semua'}
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => setConfirmClearAll(false)}
                    className="px-3.5 py-2 text-xs font-semibold text-[#434655] bg-white border border-[#C4C5D7] hover:text-[#1A1B23] rounded-full cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Batal
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={saving || deleting}
                  onClick={() => setConfirmClearAll(true)}
                  className="px-4 py-2 text-xs font-semibold text-[#BA1A1A] bg-white hover:bg-[#FFDAD6]/40 border border-[#C4C5D7] hover:border-[#BA1A1A]/50 rounded-full inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus / Kosongkan</span>
                </button>
              ))}

            <button
              type="submit"
              disabled={saving || deleting}
              style={{ backgroundColor: accentColor }}
              className="px-5 py-2.5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center justify-center whitespace-nowrap shrink-0"
            >
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}