import { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Package,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  createDashboardResource,
  deleteDashboardResource,
  updateDashboardResource,
} from '../lib/firestoreService';
import type {
  AuthSession,
  DashboardResource,
  DashboardResourceCategory,
} from '../types';

interface AdminResourcesPanelProps {
  session: AuthSession;
  accentColor: string;
  resources: DashboardResource[];
  onRefreshData: () => Promise<void>;
}

const inputClass =
  'w-full px-3.5 py-2 text-xs sm:text-sm bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-all';

const CATEGORY_META: Record<
  DashboardResourceCategory,
  {
    label: string;
    defaultCta: string;
    badgeBg: string;
    badgeText: string;
    iconBg: string;
    iconColor: string;
  }
> = {
  product: {
    label: 'Produk',
    defaultCta: 'Lihat Produk',
    badgeBg: 'bg-[#F3F2FE] border-[#C4C5D7]',
    badgeText: 'text-[#0037B0]',
    iconBg: 'bg-[#F3F2FE] border-[#C4C5D7]/80',
    iconColor: 'text-[#0037B0]',
  },
  video: {
    label: 'Video Panduan',
    defaultCta: 'Tonton Video',
    badgeBg: 'bg-rose-50 border-rose-200',
    badgeText: 'text-rose-700',
    iconBg: 'bg-rose-50 border-rose-200/80',
    iconColor: 'text-rose-600',
  },
  freebie: {
    label: 'Freebee',
    defaultCta: 'Ambil Freebee',
    badgeBg: 'bg-emerald-50 border-emerald-200',
    badgeText: 'text-emerald-700',
    iconBg: 'bg-emerald-50 border-emerald-200/80',
    iconColor: 'text-emerald-700',
  },
};

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function AdminResourcesPanel({
  session,
  accentColor,
  resources,
  onRefreshData,
}: AdminResourcesPanelProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState<DashboardResourceCategory>('product');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [thumbnailUrl, setThumbnailUrl] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [sortOrder, setSortOrder] = useState<number>(1);
  const [isPublished, setIsPublished] = useState<boolean>(true);

  const [filterCategory, setFilterCategory] = useState<'all' | DashboardResourceCategory>('all');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const productCount = resources.filter((r) => r.category === 'product').length;
  const videoCount = resources.filter((r) => r.category === 'video').length;
  const freebieCount = resources.filter((r) => r.category === 'freebie').length;

  const filteredResources = useMemo(
    () =>
      filterCategory === 'all'
        ? resources
        : resources.filter((r) => r.category === filterCategory),
    [resources, filterCategory]
  );

  function resetForm(nextCat?: DashboardResourceCategory) {
    setEditingId(null);
    setCategory(nextCat || 'product');
    setTitle('');
    setDescription('');
    setUrl('');
    setThumbnailUrl('');
    setBadgeText('');
    setCtaLabel('');
    setSortOrder(resources.length + 1);
    setIsPublished(true);
  }

  function startEdit(item: DashboardResource) {
    setEditingId(item.resource_id);
    setCategory(item.category);
    setTitle(item.title);
    setDescription(item.description);
    setUrl(item.url);
    setThumbnailUrl(item.thumbnail_url || '');
    setBadgeText(item.badge_text || '');
    setCtaLabel(item.cta_label || '');
    setSortOrder(item.sort_order ?? 1);
    setIsPublished(item.is_published);
    setErrorMsg(null);
    setSuccessMsg(null);
  }

  const detectedYouTubeId = extractYouTubeVideoId(url);

  function handleFillYouTubeThumb() {
    if (!detectedYouTubeId) return;
    setThumbnailUrl(`https://img.youtube.com/vi/${detectedYouTubeId}/hqdefault.jpg`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const autoThumb =
      !thumbnailUrl.trim() && category === 'video' && detectedYouTubeId
        ? `https://img.youtube.com/vi/${detectedYouTubeId}/hqdefault.jpg`
        : thumbnailUrl.trim();

    try {
      if (editingId) {
        await updateDashboardResource({
          resource_id: editingId,
          category,
          title,
          description,
          url,
          badge_text: badgeText,
          thumbnail_url: autoThumb,
          cta_label: ctaLabel || CATEGORY_META[category].defaultCta,
          is_published: isPublished,
          sort_order: sortOrder,
        });
        await onRefreshData();
        resetForm(category);
        setSuccessMsg('Konten berhasil diperbarui.');
      } else {
        await createDashboardResource({
          category,
          title,
          description,
          url,
          badge_text: badgeText,
          thumbnail_url: autoThumb,
          cta_label: ctaLabel || CATEGORY_META[category].defaultCta,
          is_published: isPublished,
          sort_order: sortOrder,
          actorUid: session.uid,
        });
        await onRefreshData();
        resetForm(category);
        setSuccessMsg('Konten baru berhasil ditambahkan dan siap tampil di Dashboard pengguna.');
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan item konten.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleTogglePublish(item: DashboardResource) {
    setBusyId(item.resource_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await updateDashboardResource({
        resource_id: item.resource_id,
        category: item.category,
        title: item.title,
        description: item.description,
        url: item.url,
        badge_text: item.badge_text,
        thumbnail_url: item.thumbnail_url,
        cta_label: item.cta_label,
        is_published: !item.is_published,
        sort_order: item.sort_order,
      });
      await onRefreshData();
      setSuccessMsg(
        !item.is_published
          ? `"${item.title}" sekarang tayang di Dashboard pengguna.`
          : `"${item.title}" disembunyikan dari Dashboard pengguna.`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengubah status tayang.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(item: DashboardResource) {
    setBusyId(item.resource_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteDashboardResource(item.resource_id);
      if (editingId === item.resource_id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      await onRefreshData();
      setSuccessMsg(`"${item.title}" telah dihapus.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus item.'));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-xs text-[#BA1A1A] bg-[#FFDAD6]/50 border border-[#BA1A1A]/30 rounded-xl flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-[#BA1A1A] hover:opacity-75 cursor-pointer"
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
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary 3-Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setFilterCategory(filterCategory === 'product' ? 'all' : 'product')}
          className={`surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-3 text-left hover:-translate-y-0.5 transition-all cursor-pointer ${
            filterCategory === 'product' ? 'ring-2 ring-[#0037B0]' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#434655]">Produk</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 tabular-nums">
              {productCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Katalog &amp; layanan unggulan</div>
          </div>
          <span className="w-9 h-9 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 text-[#0037B0] inline-flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterCategory(filterCategory === 'video' ? 'all' : 'video')}
          className={`surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-3 text-left hover:-translate-y-0.5 transition-all cursor-pointer ${
            filterCategory === 'video' ? 'ring-2 ring-rose-600' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#434655]">Video Panduan</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 tabular-nums">
              {videoCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Tutorial YouTube / tautan video</div>
          </div>
          <span className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-600 inline-flex items-center justify-center shrink-0">
            <PlayCircle className="w-4 h-4" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterCategory(filterCategory === 'freebie' ? 'all' : 'freebie')}
          className={`surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-3 text-left hover:-translate-y-0.5 transition-all cursor-pointer ${
            filterCategory === 'freebie' ? 'ring-2 ring-emerald-600' : ''
          }`}
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#434655]">Freebee</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 tabular-nums">
              {freebieCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Bonus materi &amp; templat gratis</div>
          </div>
          <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 inline-flex items-center justify-center shrink-0">
            <Gift className="w-4 h-4" />
          </span>
        </button>
      </div>

      {/* Create / Edit Form */}
      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#C4C5D7]">
          <div className="flex items-center gap-2">
            {editingId ? (
              <Edit3 className="w-4 h-4 text-[#0037B0]" />
            ) : (
              <Plus className="w-4 h-4 text-[#0037B0]" />
            )}
            <h2 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
              {editingId ? 'Edit Konten Dashboard' : 'Tambah Produk, Video Panduan, atau Freebee'}
            </h2>
          </div>

          {editingId && (
            <button
              type="button"
              onClick={() => resetForm()}
              className="px-3 py-1 text-xs font-semibold text-[#434655] bg-[#F3F2FE] border border-[#C4C5D7] rounded-full hover:text-[#1A1B23] cursor-pointer"
            >
              Batal Edit
            </button>
          )}
        </div>

        {/* Category segmented selector */}
        <div>
          <label className="block text-xs font-semibold text-[#434655] mb-1.5">
            Kategori Konten
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(['product', 'video', 'freebie'] as DashboardResourceCategory[]).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                    active
                      ? 'bg-[#0037B0] text-white border-[#0037B0] shadow-xs'
                      : 'bg-[#F3F2FE] text-[#434655] border-[#C4C5D7] hover:text-[#1A1B23]'
                  }`}
                >
                  {cat === 'product' ? (
                    <Package className="w-3.5 h-3.5 shrink-0" />
                  ) : cat === 'video' ? (
                    <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Gift className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{CATEGORY_META[cat].label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              Judul <span className="text-[#BA1A1A]">*</span>
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                category === 'video'
                  ? 'Misal: Panduan Membuat Soal HOTS dalam 2 Menit'
                  : category === 'freebie'
                    ? 'Misal: Paket Templat Kisi-Kisi Kurikulum Merdeka'
                    : 'Misal: Paket Modul Ajar & Perangkat Guru Lengkap'
              }
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              Label Badge (Opsional)
            </label>
            <input
              type="text"
              maxLength={40}
              value={badgeText}
              onChange={(e) => setBadgeText(e.target.value)}
              placeholder={
                category === 'freebie'
                  ? 'Gratis'
                  : category === 'video'
                    ? '3 Menit'
                    : 'Populer'
              }
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label className="text-xs font-semibold text-[#434655]">
                Tautan / URL Tujuan <span className="text-[#BA1A1A]">*</span>
              </label>
              {detectedYouTubeId && (
                <button
                  type="button"
                  onClick={handleFillYouTubeThumb}
                  className="text-[11px] font-semibold text-[#0037B0] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  Ambil Thumbnail YouTube
                </button>
              )}
            </div>
            <input
              type="url"
              required
              maxLength={500}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={
                category === 'video'
                  ? 'https://www.youtube.com/watch?v=...'
                  : 'https://...'
              }
              className={`${inputClass} font-mono`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              Teks Tombol CTA
            </label>
            <input
              type="text"
              maxLength={40}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder={CATEGORY_META[category].defaultCta}
              className={inputClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              URL Thumbnail / Cover Gambar (Opsional)
            </label>
            <input
              type="url"
              maxLength={500}
              value={thumbnailUrl}
              onChange={(e) => setThumbnailUrl(e.target.value)}
              placeholder="https://... (otomatis terisi bila link YouTube)"
              className={`${inputClass} font-mono`}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              Urutan Tampil
            </label>
            <input
              type="number"
              min={0}
              max={9999}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
              className={`${inputClass} font-mono`}
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-[#434655] mb-1.5">
              Deskripsi Singkat
            </label>
            <textarea
              rows={2}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Jelaskan manfaat produk, materi yang dibahas di video, atau isi file freebee..."
              className={inputClass}
            />
          </div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#C4C5D7]/70">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1A1B23] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4 rounded border-[#C4C5D7] text-[#0037B0] focus:ring-[#0037B0]"
            />
            Tampilkan langsung di Dashboard semua pengguna
          </label>

          <button
            type="submit"
            disabled={submitting}
            style={{ backgroundColor: accentColor }}
            className="w-full sm:w-auto justify-center px-5 py-2.5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
          >
            <Check className="w-4 h-4" />
            {submitting
              ? 'Menyimpan...'
              : editingId
                ? 'Simpan Perubahan'
                : 'Simpan & Publikasikan'}
          </button>
        </div>
      </form>

      {/* Catalog List */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1A1B23]">
              Daftar Produk, Video Panduan &amp; Freebee
            </h3>
            <p className="text-xs text-[#434655] mt-0.5">
              Hanya item berstatus <strong>Tayang</strong> yang terlihat di Dashboard pengguna.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDEDF9] border border-[#C4C5D7] rounded-xl sm:rounded-full">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'product', label: 'Produk' },
                { id: 'video', label: 'Video' },
                { id: 'freebie', label: 'Freebee' },
              ] as Array<{ id: 'all' | DashboardResourceCategory; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterCategory(tab.id)}
                className={`px-3 py-1 text-xs font-semibold rounded-lg sm:rounded-full whitespace-nowrap cursor-pointer ${
                  filterCategory === tab.id
                    ? 'bg-white text-[#0037B0]'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredResources.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-[#434655]">
            Belum ada item pada kategori ini. Tambahkan melalui formulir di atas.
          </div>
        ) : (
          <div className="divide-y divide-[#C4C5D7]/70">
            {filteredResources.map((item) => {
              const meta = CATEGORY_META[item.category];
              const isBusy = busyId === item.resource_id;
              const safeHref = /^https?:\/\/.+/i.test(item.url) ? item.url : '#';

              return (
                <div
                  key={item.resource_id}
                  className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#F3F2FE]/45 transition-colors"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {item.thumbnail_url && /^https?:\/\/.+/i.test(item.thumbnail_url) ? (
                      <img
                        src={item.thumbnail_url}
                        alt={item.title}
                        className="w-16 h-12 rounded-lg object-cover border border-[#C4C5D7] shrink-0 bg-[#F3F2FE]"
                      />
                    ) : (
                      <span
                        className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center shrink-0 ${meta.iconBg} ${meta.iconColor}`}
                      >
                        {item.category === 'product' ? (
                          <Package className="w-4 h-4" />
                        ) : item.category === 'video' ? (
                          <PlayCircle className="w-4 h-4" />
                        ) : (
                          <Gift className="w-4 h-4" />
                        )}
                      </span>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-md border ${meta.badgeBg} ${meta.badgeText}`}
                        >
                          {meta.label}
                        </span>
                        {item.badge_text && (
                          <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                            {item.badge_text}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                            item.is_published
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-600 border border-slate-200'
                          }`}
                        >
                          {item.is_published ? 'Tayang' : 'Draf'}
                        </span>
                        <span className="text-[11px] font-mono text-[#434655]">
                          #{item.sort_order}
                        </span>
                      </div>

                      <div className="text-sm font-semibold text-[#1A1B23] mt-1">
                        {item.title}
                      </div>
                      {item.description && (
                        <p className="text-xs text-[#434655] line-clamp-2 mt-0.5">
                          {item.description}
                        </p>
                      )}
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-mono text-[#0037B0] hover:underline mt-1 break-all"
                      >
                        <span>{item.url}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleTogglePublish(item)}
                      title={item.is_published ? 'Sembunyikan' : 'Tayangkan'}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-[#C4C5D7] bg-white text-[#1A1B23] hover:border-[#0037B0] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {item.is_published ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 text-amber-700" />
                          <span>Sembunyikan</span>
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Tayangkan</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => startEdit(item)}
                      title="Edit item"
                      className="p-2 rounded-lg border border-[#C4C5D7] bg-white text-[#1A1B23] hover:border-[#0037B0] cursor-pointer disabled:opacity-50"
                      aria-label={`Edit ${item.title}`}
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === item.resource_id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(item)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                        >
                          Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg text-xs text-slate-600 bg-slate-100 cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.resource_id)}
                        title="Hapus item"
                        aria-label={`Hapus ${item.title}`}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
