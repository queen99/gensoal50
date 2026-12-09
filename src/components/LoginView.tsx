import { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Chrome,
  Clock,
  Lock,
  Mail,
  Phone,
  User,
  UserPlus,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  formatPhoneDisplay,
  registerPendingUser,
  signInWithGoogle,
} from '../lib/firestoreService';
import type { AuthSession, InstitutionProfile } from '../types';

interface LoginViewProps {
  institution: InstitutionProfile;
  onBackToLanding: () => void;
  onAuthenticated: (payload: {
    session: AuthSession;
    institution: InstitutionProfile;
  }) => void;
}

type AuthPanelMode = 'login' | 'register';

export function LoginView({
  institution,
  onBackToLanding,
  onAuthenticated,
}: LoginViewProps) {
  const [authMode, setAuthMode] = useState<AuthPanelMode>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Registration form fields
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [registrationSuccess, setRegistrationSuccess] = useState<{
    name: string;
    email: string;
    phone: string;
  } | null>(null);

  const accentColor =
    institution.accent_color && institution.accent_color !== '#1E40AF'
      ? institution.accent_color
      : '#0037B0';

  async function handleGoogleLogin() {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await signInWithGoogle();
      onAuthenticated(result);
    } catch (err) {
      setErrorMsg(
        formatReadableError(
          err,
          'Gagal masuk. Pastikan email Google Anda sudah terdaftar dan berstatus Aktif.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setRegistrationSuccess(null);
    setSubmitting(true);
    try {
      const created = await registerPendingUser({
        name: regName,
        email: regEmail,
        phone: regPhone,
      });
      setRegistrationSuccess({
        name: created.name,
        email: created.email,
        phone: formatPhoneDisplay(created.phone),
      });
      setRegName('');
      setRegEmail('');
      setRegPhone('');
    } catch (err) {
      setErrorMsg(
        formatReadableError(
          err,
          'Gagal mengirim pendaftaran akun. Periksa kembali data dan email Google Anda.'
        )
      );
    } finally {
      setSubmitting(false);
    }
  }

  function switchMode(nextMode: AuthPanelMode) {
    setAuthMode(nextMode);
    setErrorMsg(null);
    if (nextMode === 'login') {
      setRegistrationSuccess(null);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#FAF8FF] text-[#1A1B23] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Full-Height Brand Panel */}
      <aside
        className="hidden lg:flex lg:col-span-6 flex-col justify-between p-10 xl:p-14 text-white relative overflow-hidden"
        style={{ backgroundColor: accentColor }}
      >
        {/* Subtle Architectural Grid Accent */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-10 pointer-events-none"
          style={{
            backgroundImage:
              'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.65) 1px, transparent 0)',
            backgroundSize: '24px 24px',
          }}
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5">
            <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 backdrop-blur-xs">
              <BookOpen className="w-4 h-4 text-white" />
            </span>
            <span className="font-display text-xl font-bold tracking-tight">KalamSoal</span>
          </div>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Halaman Utama</span>
          </button>
        </div>

        <div className="relative z-10 max-w-lg space-y-5 my-auto py-12">
          <p className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 text-xs font-semibold">
            {institution.institution_name}
          </p>
          <h1 className="font-display text-4xl xl:text-[42px] font-bold leading-[1.15] tracking-tight text-balance">
            Satu Pintu Masuk ke Meja Kerja Evaluasi
          </h1>
          <p className="text-sm xl:text-base text-white/85 leading-relaxed">
            Susun paket soal 6 model, atur stimulus bacaan dan ilustrasi AI, lengkapi kisi-kisi
            serta kartu soal, lalu ekspor ke dokumen Word dan Google Form siap pakai.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-white/75">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>Akses ruang kerja diverifikasi otomatis berdasarkan email Google terdaftar.</span>
        </div>
      </aside>

      {/* Right Full-Height Login / Registration Area */}
      <main className="lg:col-span-6 min-h-screen flex flex-col justify-between p-6 sm:p-10 bg-[#FAF8FF]">
        {/* Mobile Back Bar */}
        <div className="flex lg:hidden items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2">
            <span
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-white"
              style={{ backgroundColor: accentColor }}
            >
              <BookOpen className="w-4 h-4" />
            </span>
            <span className="font-display text-lg font-bold text-[#1A1B23]">KalamSoal</span>
          </div>

          <button
            type="button"
            onClick={onBackToLanding}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#1A1B23] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Beranda</span>
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center py-8">
          <div className="w-full max-w-md surface-card rounded-2xl p-7 sm:p-9 space-y-6">
            <div className="flex items-center gap-3.5">
              <div
                className="w-12 h-12 rounded-2xl text-white font-bold text-base flex items-center justify-center shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                {institution.logo_initials || 'KS'}
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-2xl font-bold text-[#1A1B23]">
                  {authMode === 'login' ? 'Masuk ke KalamSoal' : 'Daftar Akun Baru'}
                </h2>
                <p className="text-xs text-[#434655] truncate mt-0.5">
                  {institution.institution_name}
                </p>
              </div>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EDEDF9] border border-[#C4C5D7] rounded-xl">
              <button
                type="button"
                disabled={submitting}
                onClick={() => switchMode('login')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  authMode === 'login'
                    ? 'bg-white text-[#0037B0] shadow-xs'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                Masuk
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => switchMode('register')}
                className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                  authMode === 'register'
                    ? 'bg-white text-[#0037B0] shadow-xs'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Daftar Baru</span>
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="px-4 py-3 text-xs text-[#BA1A1A] bg-[#FFDAD6]/60 border border-[#BA1A1A]/30 rounded-xl leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            {authMode === 'login' ? (
              <>
                <p className="text-sm text-[#434655] leading-relaxed">
                  Masuk menggunakan akun Google aktif Anda. Sistem akan mengarahkan ke ruang kerja
                  yang sesuai secara otomatis.
                </p>

                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleGoogleLogin}
                  style={{ backgroundColor: accentColor }}
                  className="w-full py-3.5 px-5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 rounded-full btn-3d-primary transition-all flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <Chrome className="w-4 h-4" />
                  <span>{submitting ? 'Memverifikasi Akun...' : 'Masuk dengan Google'}</span>
                </button>

                <div className="pt-2 border-t border-[#C4C5D7]/60 text-[11px] text-[#434655] text-center space-y-1">
                  <p>
                    Hanya akun Google berstatus <strong>Aktif</strong> yang dapat masuk ke aplikasi.
                  </p>
                  <p>
                    Belum punya akun?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-[#0037B0] hover:underline cursor-pointer"
                    >
                      Daftar di sini
                    </button>
                  </p>
                </div>
              </>
            ) : registrationSuccess ? (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 space-y-2">
                  <div className="flex items-center gap-2 font-semibold text-sm text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Pendaftaran Berhasil Dikirim</span>
                  </div>
                  <p className="text-xs leading-relaxed text-emerald-900">
                    Data pendaftaran Anda telah tercatat dan saat ini berstatus{' '}
                    <strong>Menunggu Persetujuan Admin</strong>:
                  </p>
                  <div className="text-xs bg-white/80 border border-emerald-200 rounded-lg p-3 space-y-1">
                    <div>
                      <span className="text-[#434655]">Nama:</span>{' '}
                      <strong>{registrationSuccess.name}</strong>
                    </div>
                    <div>
                      <span className="text-[#434655]">Email:</span>{' '}
                      <strong className="font-mono break-all">{registrationSuccess.email}</strong>
                    </div>
                    <div>
                      <span className="text-[#434655]">No. WA:</span>{' '}
                      <strong className="font-mono">{registrationSuccess.phone}</strong>
                    </div>
                  </div>
                  <p className="text-[11px] leading-relaxed text-emerald-800">
                    Akun belum dapat langsung digunakan sebelum disetujui Admin. Setelah disetujui,
                    Admin dapat mengirimkan instruksi aktivasi melalui WhatsApp ke nomor Anda.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  style={{ backgroundColor: accentColor }}
                  className="w-full py-3 px-5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 cursor-pointer"
                >
                  Kembali ke Halaman Masuk
                </button>
              </div>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <p className="text-xs text-[#434655] leading-relaxed">
                  Lengkapi biodata berikut lalu verifikasi dengan akun Google Anda. Akun baru akan
                  berstatus <strong>Menunggu Persetujuan Admin</strong> sebelum bisa digunakan.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-[#434655] mb-1">
                    Nama Lengkap
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-[#434655] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Contoh: Siti Rahmawati, S.Pd"
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#434655] mb-1">
                    Email Google Aktif
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-[#434655] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      maxLength={180}
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value.toLowerCase())}
                      placeholder="guru@gmail.com"
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs font-mono bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#434655] mb-1">
                    No. HP yang Terhubung WhatsApp (WA)
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-[#434655] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      minLength={9}
                      maxLength={20}
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="081234567890"
                      className="w-full pl-9 pr-3.5 py-2.5 text-xs font-mono bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-[11px] text-amber-900 leading-relaxed">
                  <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    Setelah klik daftar, pilih akun Google yang sama pada jendela verifikasi. Akun
                    tidak langsung aktif dan menunggu persetujuan Admin.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  style={{ backgroundColor: accentColor }}
                  className="w-full py-3.5 px-5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 rounded-full btn-3d-primary transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Chrome className="w-4 h-4" />
                  <span>{submitting ? 'Memproses Pendaftaran...' : 'Daftar & Verifikasi Google'}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="hidden lg:block text-center text-xs text-[#434655]">
          {institution.institution_name} · Portal Masuk Terpadu
        </div>
      </main>
    </div>
  );
}
