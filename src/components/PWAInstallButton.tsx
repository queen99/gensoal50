import { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'sidebar';
  accentColor?: string;
}

interface PWAInstallPromptModalProps {
  open: boolean;
  accentColor?: string;
  userName?: string;
  onDismiss: () => void;
}

export function PWAInstallPromptModal({
  open,
  accentColor = '#0037B0',
  userName,
  onDismiss,
}: PWAInstallPromptModalProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);

  if (!open || isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  async function handleInstallClick() {
    setInstalling(true);
    try {
      const accepted = await install();
      if (accepted) {
        onDismiss();
      }
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-prompt-title"
      className="fixed inset-0 z-50 bg-[#1A1B23]/55 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="surface-card rounded-2xl w-full max-w-md bg-white overflow-hidden">
        <div className="px-5 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-white border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center shrink-0">
              <Smartphone className="w-4 h-4" />
            </span>
            <h3
              id="pwa-install-prompt-title"
              className="text-sm sm:text-base font-bold text-[#1A1B23] truncate"
            >
              Instal Aplikasi KalamSoal
            </h3>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Tutup tawaran instalasi aplikasi"
            className="p-1.5 rounded-lg text-[#434655] hover:text-[#1A1B23] hover:bg-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
            {userName ? (
              <>
                API Key akun <strong>{userName}</strong> sudah aktif.{' '}
              </>
            ) : null}
            Pasang <strong>KalamSoal</strong> di layar utama perangkat agar dapat dibuka langsung
            seperti aplikasi tanpa mengetik ulang alamat URL.
          </p>

          <div className="rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] px-3.5 py-3 flex items-start gap-2.5 text-xs text-[#1A1B23] leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
            <span>
              <strong>Sesi login tersimpan:</strong> Saat aplikasi dibuka kembali nanti, Anda
              langsung masuk ke ruang kerja tanpa login ulang.
            </span>
          </div>

          {isInstallable ? (
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={onDismiss}
                className="px-4 py-2 rounded-full text-xs font-semibold text-[#434655] bg-[#F3F2FE] border border-[#C4C5D7] hover:text-[#1A1B23] cursor-pointer"
              >
                Nanti Saja
              </button>
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleInstallClick()}
                style={{ backgroundColor: accentColor }}
                className="px-5 py-2.5 rounded-full text-xs font-semibold text-white btn-3d-primary hover:opacity-95 disabled:opacity-60 cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{installing ? 'Memasang...' : 'Instal Aplikasi Sekarang'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-white border border-[#C4C5D7] p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#1A1B23]">
                  Panduan Instalasi di iPhone / iPad (Safari):
                </div>
                <ol className="space-y-1.5 text-xs text-[#434655] leading-relaxed list-decimal pl-4">
                  <li>
                    Ketuk ikon{' '}
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0037B0]">
                      <Share className="w-3.5 h-3.5" /> Bagikan (Share)
                    </span>{' '}
                    di bilah Safari.
                  </li>
                  <li>
                    Pilih <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                  </li>
                  <li>
                    Ketuk <strong>Tambah (Add)</strong> untuk memasang ikon aplikasi.
                  </li>
                </ol>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onDismiss}
                  style={{ backgroundColor: accentColor }}
                  className="w-full sm:w-auto px-5 py-2 rounded-full text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
                >
                  Mengerti
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({
  variant = 'header',
  accentColor = '#0037B0',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    if (variant === 'sidebar') {
      return (
        <button
          type="button"
          onClick={() => void install()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#0037B0] bg-[#F3F2FE] hover:bg-[#E7E5FD] border border-[#C4C5D7] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          <span>Instal Aplikasi</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Instal KalamSoal sebagai aplikasi di perangkat Anda"
        className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full bg-[#F3F2FE] text-[#0037B0] border border-[#C4C5D7] hover:border-[#0037B0] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Instal Aplikasi</span>
        <span className="sm:hidden">Instal</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'sidebar'
              ? 'w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#0037B0] bg-[#F3F2FE] hover:bg-[#E7E5FD] border border-[#C4C5D7] text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer'
              : 'inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-full bg-[#F3F2FE] text-[#0037B0] border border-[#C4C5D7] hover:border-[#0037B0] text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer'
          }
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          {variant === 'sidebar' ? (
            <span>Instal Aplikasi</span>
          ) : (
            <>
              <span className="hidden sm:inline">Instal Aplikasi</span>
              <span className="sm:hidden">Instal</span>
            </>
          )}
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1B23]/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white border border-[#C4C5D7] p-5 shadow-xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#1A1B23]">
                    Instal di iPhone / iPad
                  </h3>
                  <p className="text-xs text-[#434655] mt-0.5">
                    Tambahkan KalamSoal ke Layar Utama Safari
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Tutup panduan instalasi"
                  className="p-1.5 rounded-lg text-[#434655] hover:bg-[#F3F2FE] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <ol className="space-y-2.5 text-xs text-[#1A1B23] leading-relaxed list-decimal pl-4">
                <li>
                  Ketuk tombol{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0037B0]">
                    <Share className="w-3.5 h-3.5" /> Bagikan (Share)
                  </span>{' '}
                  pada bilah menu Safari.
                </li>
                <li>
                  Gulir ke bawah lalu pilih{' '}
                  <strong>Tambah ke Layar Utama (Add to Home Screen)</strong>.
                </li>
                <li>
                  Ketuk <strong>Tambah (Add)</strong> untuk memasang ikon KalamSoal seperti
                  aplikasi.
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                style={{ backgroundColor: accentColor }}
                className="w-full py-2.5 rounded-full text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Mode Offline — Menampilkan data tersimpan</span>
    </div>
  );
}
