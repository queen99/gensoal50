import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Chrome,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  Wand2,
} from 'lucide-react';
import { auth, formatReadableError } from '../lib/firebase';
import {
  EmailVerificationRequiredError,
  completeGeneratorVerifiedEmailSignIn,
  getPublicTenantBySlug,
  isValidSlug,
  listPublicTenants,
  registerTenantWithEmailPassword,
  resendVerificationEmail,
  sendAccountPasswordReset,
  signInGeneratorWithEmailPassword,
  signInGeneratorWithGoogle,
} from '../lib/firestoreService';
import type {
  AuthUser,
  BrandingConfig,
  PublicTenantCard,
  TenantSummary,
} from '../types';

interface StandaloneGeneratorLoginProps {
  initialSlug?: string;
  onBackToMain: () => void;
  onAuthenticated: (payload: {
    user: AuthUser;
    branding: BrandingConfig;
    tenant: TenantSummary;
  }) => void;
}

export function StandaloneGeneratorLogin({
  initialSlug,
  onBackToMain,
  onAuthenticated,
}: StandaloneGeneratorLoginProps) {
  const [publicTenants, setPublicTenants] = useState<PublicTenantCard[]>([]);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [tenantSlug, setTenantSlug] = useState(initialSlug || '');
  const [loadedBranding, setLoadedBranding] = useState<BrandingConfig | null>(null);
  const [tenantStatusError, setTenantStatusError] = useState<string | null>(null);

  const [authMethod, setAuthMethod] = useState<'email' | 'google'>('email');
  const [emailAction, setEmailAction] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationPendingEmail, setVerificationPendingEmail] = useState<string | null>(null);

  const [activeGoogleEmail, setActiveGoogleEmail] = useState<string | null>(
    () => auth.currentUser?.email ?? null
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadDirectory() {
      setLoadingDirectory(true);
      try {
        const list = await listPublicTenants();
        if (cancelled) return;
        setPublicTenants(list);
        if (initialSlug) {
          setTenantSlug(initialSlug);
        } else if (list.length > 0) {
          setTenantSlug((prev) => prev || list[0].app_slug);
        }
      } catch {
        // Non-blocking fallback to manual slug input
      } finally {
        if (!cancelled) setLoadingDirectory(false);
      }
    }
    void loadDirectory();
    return () => {
      cancelled = true;
    };
  }, [initialSlug]);

  useEffect(() => {
    const clean = tenantSlug.trim().toLowerCase();
    if (!clean) {
      setLoadedBranding(null);
      setTenantStatusError(null);
      return;
    }
    if (!isValidSlug(clean)) {
      setLoadedBranding(null);
      setTenantStatusError('Kode lembaga minimal 3 karakter (huruf kecil, angka, atau tanda -).');
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const data = await getPublicTenantBySlug(clean);
        if (!data) {
          setLoadedBranding(null);
          setTenantStatusError('Kode lembaga belum ditemukan atau belum aktif.');
          return;
        }
        setLoadedBranding(data.branding);
        if (data.status !== 'active') {
          setTenantStatusError(`Akses lembaga sedang berstatus ${data.status}.`);
        } else {
          setTenantStatusError(null);
        }
      } catch (err) {
        setLoadedBranding(null);
        setTenantStatusError(
          formatReadableError(err, 'Kode lembaga tidak dapat dimuat dari server.')
        );
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [tenantSlug]);

  const activeAccent = loadedBranding?.accent_color || '#1E40AF';

  function persistGeneratorSlug(slugValue: string) {
    try {
      sessionStorage.setItem('aksara_generator_slug', slugValue);
    } catch {
      // Ignore storage failures
    }
  }

  async function handleGoogleSignIn(useCurrentSession = false) {
    setErrorMsg(null);
    setInfoMsg(null);
    setVerificationPendingEmail(null);
    const cleanSlug = tenantSlug.trim().toLowerCase();
    if (!cleanSlug || !isValidSlug(cleanSlug)) {
      setErrorMsg('Pilih atau masukkan kode lembaga yang valid terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await signInGeneratorWithGoogle(cleanSlug, { useCurrentSession });
      setActiveGoogleEmail(res.user.email ?? res.user.username);
      persistGeneratorSlug(cleanSlug);
      onAuthenticated(res);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Jendela pilih akun Google ditutup sebelum selesai.');
      } else {
        setErrorMsg(
          formatReadableError(
            err,
            'Akun Google Anda belum terdaftar atau belum diaktivasi sebagai Guru/Admin.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const cleanSlug = tenantSlug.trim().toLowerCase();
    if (!cleanSlug || !isValidSlug(cleanSlug)) {
      setErrorMsg('Pilih atau masukkan kode lembaga yang valid terlebih dahulu.');
      return;
    }
    setSubmitting(true);
    try {
      if (emailAction === 'register') {
        await registerTenantWithEmailPassword(cleanSlug, email, password);
      } else {
        const res = await signInGeneratorWithEmailPassword(cleanSlug, email, password);
        setActiveGoogleEmail(res.user.email ?? res.user.username);
        persistGeneratorSlug(cleanSlug);
        onAuthenticated(res);
      }
    } catch (err) {
      if (err instanceof EmailVerificationRequiredError) {
        setVerificationPendingEmail(err.email || email.trim().toLowerCase());
        setInfoMsg(err.message);
      } else {
        setErrorMsg(
          formatReadableError(
            err,
            'Gagal masuk. Pastikan akun Anda sudah diaktivasi oleh Admin lembaga.'
          )
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteVerification() {
    setErrorMsg(null);
    setInfoMsg(null);
    const cleanSlug = tenantSlug.trim().toLowerCase();
    setSubmitting(true);
    try {
      const res = await completeGeneratorVerifiedEmailSignIn(cleanSlug);
      setVerificationPendingEmail(null);
      setActiveGoogleEmail(res.user.email ?? res.user.username);
      persistGeneratorSlug(cleanSlug);
      onAuthenticated(res);
    } catch (err) {
      if (err instanceof EmailVerificationRequiredError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(formatReadableError(err, 'Gagal memverifikasi akses akun Anda.'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      await resendVerificationEmail();
      setInfoMsg('Tautan verifikasi baru telah dikirim ke email Anda.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengirim ulang tautan verifikasi.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotPassword() {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await sendAccountPasswordReset(email);
      setInfoMsg(
        `Tautan atur ulang kata sandi dikirim ke ${email.trim().toLowerCase()}. Periksa inbox atau folder spam.`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengirim tautan atur ulang kata sandi.'));
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl text-white flex items-center justify-center shrink-0"
              style={{ backgroundColor: activeAccent }}
            >
              <Wand2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900 truncate">
                Generator Soal AI &amp; Ekspor Word
              </div>
              <div className="text-xs text-slate-500 truncate">
                Halaman Standalone · Akses Teraktivasi Admin
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToMain}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Portal Utama
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md surface-card rounded-2xl p-6 sm:p-7 space-y-5">
          <div className="flex items-start gap-3.5 pb-4 border-b border-slate-200">
            <div
              className="w-11 h-11 rounded-xl text-white font-bold text-sm flex items-center justify-center shrink-0"
              style={{ backgroundColor: activeAccent }}
            >
              {loadedBranding?.logo_initials || 'GS'}
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-bold text-slate-900 truncate">
                {loadedBranding?.institution_name || 'Masuk Generator Soal AI'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                Khusus Guru dan Admin yang akunnya sudah diaktivasi oleh Admin lembaga.
              </p>
            </div>
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span className="leading-relaxed">
              Akun yang belum didaftarkan atau berstatus nonaktif tidak dapat membuka halaman ini.
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl leading-relaxed"
            >
              {errorMsg}
            </div>
          )}

          {infoMsg && (
            <div className="px-4 py-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl leading-relaxed">
              {infoMsg}
            </div>
          )}

          {tenantStatusError && !errorMsg && (
            <div className="px-4 py-2.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl">
              {tenantStatusError}
            </div>
          )}

          {/* Lembaga Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              Lembaga / Workspace Terdaftar
            </label>
            {!initialSlug && publicTenants.length > 0 && (
              <div className="relative">
                <select
                  value={
                    publicTenants.some((t) => t.app_slug === tenantSlug.trim().toLowerCase())
                      ? tenantSlug.trim().toLowerCase()
                      : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) setTenantSlug(e.target.value);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs font-medium bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                >
                  {publicTenants.map((t) => (
                    <option key={t.app_slug} value={t.app_slug}>
                      {t.institution_name} ({t.app_slug})
                    </option>
                  ))}
                  {!publicTenants.some((t) => t.app_slug === tenantSlug.trim().toLowerCase()) && (
                    <option value="">Masukkan kode slug manual di bawah...</option>
                  )}
                </select>
              </div>
            )}

            {!loadingDirectory && publicTenants.length === 0 && !initialSlug && (
              <div className="px-3.5 py-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2">
                <Building2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Belum ada lembaga aktif. Buka <strong>Portal Utama</strong> untuk mendaftarkan
                  lembaga pertama oleh Admin/Pemilik.
                </span>
              </div>
            )}

            <div className="flex items-center border border-slate-300 rounded-xl overflow-hidden focus-within:ring-2 focus-within:ring-blue-600/20 focus-within:border-blue-700 bg-white">
              <span className="px-3 py-2 text-xs font-mono text-slate-500 bg-slate-50 border-r border-slate-200">
                /generator/
              </span>
              <input
                type="text"
                required
                readOnly={Boolean(initialSlug)}
                value={tenantSlug}
                onChange={(e) => setTenantSlug(e.target.value.toLowerCase())}
                placeholder="kode-lembaga"
                className="w-full px-3 py-2 text-xs font-mono bg-white focus:outline-none read-only:text-slate-600"
              />
            </div>
          </div>

          {/* Auth Method Tabs */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setAuthMethod('email');
                setErrorMsg(null);
              }}
              className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                authMethod === 'email'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Email &amp; Password
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMethod('google');
                setErrorMsg(null);
                setVerificationPendingEmail(null);
              }}
              className={`flex-1 py-1.5 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                authMethod === 'google'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Akun Google
            </button>
          </div>

          {authMethod === 'email' ? (
            verificationPendingEmail ? (
              <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
                <div className="flex items-start gap-2.5">
                  <MailCheck className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-slate-700 leading-relaxed">
                    <p className="font-semibold text-slate-900">Verifikasi Email Diperlukan</p>
                    <p className="mt-1">
                      Klik tautan verifikasi yang dikirim ke{' '}
                      <span className="font-mono font-semibold">{verificationPendingEmail}</span>,
                      lalu tekan tombol di bawah.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleCompleteVerification}
                  style={{ backgroundColor: activeAccent }}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? 'Memeriksa...' : 'Saya Sudah Verifikasi — Masuk'}
                </button>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleResendVerification}
                    className="font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Kirim Ulang Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVerificationPendingEmail(null);
                      setInfoMsg(null);
                    }}
                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Ganti Email
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleEmailSubmit} className="space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    {emailAction === 'login'
                      ? 'Masuk dengan Akun Terdaftar'
                      : 'Aktivasi Password Pertama'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEmailAction((prev) => (prev === 'login' ? 'register' : 'login'));
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    {emailAction === 'login' ? 'Aktivasi undangan?' : 'Sudah punya password'}
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Email Terdaftar
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value.toLowerCase())}
                    placeholder="guru@lembaga.id"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-700">Kata Sandi</label>
                    {emailAction === 'login' && (
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        Lupa kata sandi?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-700"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: activeAccent }}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 rounded-xl transition-opacity flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  {submitting
                    ? 'Memverifikasi Akses...'
                    : emailAction === 'register'
                      ? 'Buat Password & Verifikasi'
                      : 'Masuk ke Generator Soal'}
                </button>
              </form>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Masuk menggunakan akun Google yang sudah didaftarkan dan diaktivasi sebagai{' '}
                <strong>Admin</strong> atau <strong>Guru</strong>.
              </p>

              {activeGoogleEmail && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleGoogleSignIn(true)}
                  style={{ backgroundColor: activeAccent }}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 rounded-xl transition-opacity flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Chrome className="w-4 h-4" />
                  {submitting ? 'Memverifikasi...' : `Lanjutkan sebagai ${activeGoogleEmail}`}
                </button>
              )}

              <button
                type="button"
                disabled={submitting}
                onClick={() => handleGoogleSignIn(false)}
                style={activeGoogleEmail ? undefined : { backgroundColor: activeAccent }}
                className={`w-full py-2.5 px-4 text-sm font-semibold rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                  activeGoogleEmail
                    ? 'text-slate-700 bg-slate-100 hover:bg-slate-200'
                    : 'text-white hover:opacity-95'
                }`}
              >
                <Chrome className="w-4 h-4" />
                {submitting
                  ? 'Memverifikasi...'
                  : activeGoogleEmail
                    ? 'Masuk dengan Akun Google Lain'
                    : 'Masuk dengan Google'}
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
