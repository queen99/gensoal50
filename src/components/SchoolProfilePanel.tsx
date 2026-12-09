import { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Mail,
  MapPin,
  Phone,
  Printer,
  Save,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import { saveSchoolProfile } from '../lib/firestoreService';
import type {
  AuthSession,
  SchoolLevelOption,
  SchoolProfile,
  SemesterOption,
} from '../types';

interface SchoolProfilePanelProps {
  session: AuthSession;
  accentColor: string;
  schoolProfile: SchoolProfile | null;
  onSaved: (profile: SchoolProfile) => void;
  demoMode?: boolean;
}

const inputClass =
  'w-full px-3.5 py-2 text-xs sm:text-sm bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-all';

function getDefaultAcademicPeriod(): { academicYear: string; semester: SemesterOption } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  if (month >= 7) {
    return { academicYear: `${year}/${year + 1}`, semester: 'Ganjil' };
  }
  return { academicYear: `${year - 1}/${year}`, semester: 'Genap' };
}

const SCHOOL_LEVELS: SchoolLevelOption[] = [
  'SD / MI',
  'SMP / MTs',
  'SMA / MA',
  'SMK',
  'Umum',
];

async function compressLogoFileToDataUrl(file: File): Promise<string> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca berkas gambar logo.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Berkas bukan gambar yang valid.'));
    el.src = rawUrl;
  });

  const maxSide = 200;
  const natW = Math.max(32, img.naturalWidth || img.width || 160);
  const natH = Math.max(32, img.naturalHeight || img.height || 160);
  const scale = Math.min(1, maxSide / natW, maxSide / natH);
  const w = Math.max(24, Math.round(natW * scale));
  const h = Math.max(24, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawUrl;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

  let out = canvas.toDataURL('image/png');
  if (out.length > 180000) {
    out = canvas.toDataURL('image/webp', 0.88);
  }
  return out;
}

export function SchoolProfilePanel({
  session,
  accentColor,
  schoolProfile,
  onSaved,
  demoMode = false,
}: SchoolProfilePanelProps) {
  const defaults = getDefaultAcademicPeriod();

  const [parentInstitution, setParentInstitution] = useState(
    schoolProfile?.parent_institution || ''
  );
  const [schoolName, setSchoolName] = useState(schoolProfile?.school_name || '');
  const [npsn, setNpsn] = useState(schoolProfile?.npsn || '');
  const [schoolLevel, setSchoolLevel] = useState<SchoolLevelOption>(
    schoolProfile?.school_level || 'SMP / MTs'
  );
  const [address, setAddress] = useState(schoolProfile?.address || '');
  const [phone, setPhone] = useState(schoolProfile?.phone || '');
  const [fax, setFax] = useState(schoolProfile?.fax || '');
  const [website, setWebsite] = useState(schoolProfile?.website || '');
  const [email, setEmail] = useState(schoolProfile?.email || '');
  const [logoLeftDataUrl, setLogoLeftDataUrl] = useState(
    schoolProfile?.logo_left_data_url || ''
  );
  const [logoRightDataUrl, setLogoRightDataUrl] = useState(
    schoolProfile?.logo_right_data_url || ''
  );
  const [principalName, setPrincipalName] = useState(schoolProfile?.principal_name || '');
  const [principalNip, setPrincipalNip] = useState(schoolProfile?.principal_nip || '');
  const [teacherName, setTeacherName] = useState(
    schoolProfile?.teacher_name || session.name || ''
  );
  const [teacherNip, setTeacherNip] = useState(schoolProfile?.teacher_nip || '');
  const [academicYear, setAcademicYear] = useState(
    schoolProfile?.academic_year || defaults.academicYear
  );
  const [semester, setSemester] = useState<SemesterOption>(
    schoolProfile?.semester || defaults.semester
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    const period = getDefaultAcademicPeriod();
    setParentInstitution(schoolProfile?.parent_institution || '');
    setSchoolName(schoolProfile?.school_name || '');
    setNpsn(schoolProfile?.npsn || '');
    setSchoolLevel(schoolProfile?.school_level || 'SMP / MTs');
    setAddress(schoolProfile?.address || '');
    setPhone(schoolProfile?.phone || '');
    setFax(schoolProfile?.fax || '');
    setWebsite(schoolProfile?.website || '');
    setEmail(schoolProfile?.email || '');
    setLogoLeftDataUrl(schoolProfile?.logo_left_data_url || '');
    setLogoRightDataUrl(schoolProfile?.logo_right_data_url || '');
    setPrincipalName(schoolProfile?.principal_name || '');
    setPrincipalNip(schoolProfile?.principal_nip || '');
    setTeacherName(schoolProfile?.teacher_name || session.name || '');
    setTeacherNip(schoolProfile?.teacher_nip || '');
    setAcademicYear(schoolProfile?.academic_year || period.academicYear);
    setSemester(schoolProfile?.semester || period.semester);
  }, [schoolProfile, session.name]);

  async function handleLogoUpload(
    side: 'left' | 'right',
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressLogoFileToDataUrl(file);
      if (side === 'left') {
        setLogoLeftDataUrl(compressed);
      } else {
        setLogoRightDataUrl(compressed);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal memproses gambar logo.'
      );
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (demoMode) {
        const savedDemo: SchoolProfile = {
          uid: session.uid,
          owner_uid: session.uid,
          parent_institution: parentInstitution.trim(),
          school_name: schoolName.trim(),
          npsn: npsn.trim(),
          school_level: schoolLevel,
          address: address.trim(),
          phone: phone.trim(),
          fax: fax.trim(),
          website: website.trim(),
          email: email.trim(),
          logo_left_data_url: logoLeftDataUrl,
          logo_right_data_url: logoRightDataUrl,
          principal_name: principalName.trim(),
          principal_nip: principalNip.trim(),
          teacher_name: teacherName.trim(),
          teacher_nip: teacherNip.trim(),
          academic_year: academicYear.trim(),
          semester,
        };
        onSaved(savedDemo);
        setSuccessMsg(
          'Mode Pratinjau: Identitas sekolah & struktur Kop Surat resmi diperbarui untuk contoh naskah Word (.docx).'
        );
        return;
      }

      const saved = await saveSchoolProfile({
        uid: session.uid,
        parent_institution: parentInstitution,
        school_name: schoolName,
        npsn,
        school_level: schoolLevel,
        address,
        phone,
        fax,
        website,
        email,
        logo_left_data_url: logoLeftDataUrl,
        logo_right_data_url: logoRightDataUrl,
        principal_name: principalName,
        principal_nip: principalNip,
        teacher_name: teacherName,
        teacher_nip: teacherNip,
        academic_year: academicYear,
        semester,
      });
      onSaved(saved);
      setSuccessMsg('Identitas sekolah & kop surat resmi berhasil disimpan untuk Ekspor Word (.docx).');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan identitas sekolah.'));
    } finally {
      setSaving(false);
    }
  }

  const previewParentLines = parentInstitution
    .split(/\r?\n/)
    .map((l) => l.trim().toUpperCase())
    .filter(Boolean);
  const previewSchoolTitle = (schoolName.trim() || 'NAMA SEKOLAH ANDA').toUpperCase();
  const previewAddressLine = address.trim();
  const previewPhoneFaxLine = [
    phone.trim() ? `Telepon. ${phone.trim()}` : '',
    fax.trim() ? `Faksimile. ${fax.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const cleanWebsite = website.trim();
  const cleanEmail = email.trim();
  const previewMetaLine = [
    academicYear.trim() ? `Tahun Ajaran ${academicYear.trim()}` : '',
    `Semester ${semester}`,
    npsn.trim() ? `NPSN: ${npsn.trim()}` : '',
    teacherName.trim()
      ? `Penyusun: ${teacherName.trim()}${teacherNip.trim() ? ` (NIP. ${teacherNip.trim()})` : ''}`
      : '',
  ]
    .filter(Boolean)
    .join('  •  ');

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

      {/* Live Preview Kop Surat Resmi */}
      <div className="surface-card rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-[#0037B0] inline-flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4" />
            Pratinjau Kop Surat Resmi Ekspor Word (.docx)
          </span>
          <span className="text-[11px] text-[#434655] break-all">
            Khusus akun {session.email}
          </span>
        </div>

        <div className="rounded-xl bg-white border border-[#C4C5D7] px-3 py-4 sm:px-6 sm:py-5">
          <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] sm:grid-cols-[76px_minmax(0,1fr)_76px] items-center gap-2 sm:gap-4 pb-3 border-b-[3px] border-double border-[#0F172A]">
            <div className="flex items-center justify-center">
              {logoLeftDataUrl ? (
                <img
                  src={logoLeftDataUrl}
                  alt="Logo instansi induk kiri"
                  className="w-11 h-11 sm:w-16 sm:h-16 object-contain"
                />
              ) : (
                <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-lg border border-dashed border-[#C4C5D7] bg-[#FAF8FF] text-[9px] text-[#747686] flex items-center justify-center text-center leading-tight px-1">
                  Logo Kiri
                </div>
              )}
            </div>

            <div className="text-center min-w-0 leading-snug">
              {previewParentLines.map((line, i) => (
                <div
                  key={`${line}-${i}`}
                  className="text-[11px] sm:text-sm font-medium tracking-wide text-[#0F172A] uppercase break-words"
                >
                  {line}
                </div>
              ))}
              <div className="text-xs sm:text-base font-bold tracking-wide text-[#0F172A] uppercase break-words">
                {previewSchoolTitle}
              </div>
              {previewAddressLine && (
                <div className="text-[10px] sm:text-xs text-[#1E293B] mt-0.5 break-words">
                  {previewAddressLine}
                </div>
              )}
              {previewPhoneFaxLine && (
                <div className="text-[10px] sm:text-xs text-[#1E293B] break-words">
                  {previewPhoneFaxLine}
                </div>
              )}
              {(cleanWebsite || cleanEmail) && (
                <div className="text-[10px] sm:text-xs text-[#1E293B] break-words">
                  {cleanWebsite ? `Laman : ${cleanWebsite}` : ''}
                  {cleanWebsite && cleanEmail ? ', ' : ''}
                  {cleanEmail ? (
                    <>
                      Pos-el :{' '}
                      <span className="text-[#0056D2] underline break-all">{cleanEmail}</span>
                    </>
                  ) : null}
                </div>
              )}
            </div>

            <div className="flex items-center justify-center">
              {logoRightDataUrl ? (
                <img
                  src={logoRightDataUrl}
                  alt="Logo sekolah kanan"
                  className="w-11 h-11 sm:w-16 sm:h-16 object-contain"
                />
              ) : (
                <div className="w-10 h-10 sm:w-14 sm:h-14 rounded-lg border border-dashed border-[#C4C5D7] bg-[#FAF8FF] text-[9px] text-[#747686] flex items-center justify-center text-center leading-tight px-1">
                  Logo Kanan
                </div>
              )}
            </div>
          </div>

          <div className="text-center text-[11px] sm:text-xs text-[#475569] mt-2">
            {previewMetaLine}
          </div>
        </div>
      </div>

      {/* Complete School Identity Form */}
      <form onSubmit={handleSubmit} className="surface-card rounded-2xl p-4 sm:p-6 space-y-6">
        {/* Section 1: Data Satuan Pendidikan */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#C4C5D7]">
            <Building2 className="w-4 h-4 text-[#0037B0] shrink-0" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                Identitas Satuan Pendidikan
              </h2>
              <p className="text-xs text-[#434655]">
                Lengkapi data sekolah Anda agar kop naskah soal, kisi-kisi, dan kartu soal tampil
                profesional.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Instansi Induk / Pemerintah Daerah / Yayasan (Baris Atas Kop)
              </label>
              <textarea
                rows={2}
                maxLength={200}
                value={parentInstitution}
                onChange={(e) => setParentInstitution(e.target.value)}
                placeholder={'Misal: PEMERINTAH KOTA SURABAYA\natau tambahkan DINAS PENDIDIKAN di baris kedua (opsional)'}
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Nama Sekolah / Madrasah <span className="text-[#BA1A1A]">*</span>
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={160}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Misal: SMP Negeri 50 Surabaya"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Jenjang Pendidikan
              </label>
              <select
                value={schoolLevel}
                onChange={(e) => setSchoolLevel(e.target.value as SchoolLevelOption)}
                className={inputClass}
              >
                {SCHOOL_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                NPSN
              </label>
              <input
                type="text"
                maxLength={30}
                value={npsn}
                onChange={(e) => setNpsn(e.target.value)}
                placeholder="Misal: 20109999"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Tahun Ajaran
              </label>
              <input
                type="text"
                maxLength={30}
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2025/2026"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Semester
              </label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value as SemesterOption)}
                className={inputClass}
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#434655] mb-1.5 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0037B0]" />
                Alamat Lengkap Sekolah
              </label>
              <textarea
                rows={2}
                maxLength={300}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Jl. Pendidikan No. 12, Kecamatan..., Kabupaten/Kota..., Provinsi..."
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5 inline-flex items-center gap-1.5">
                <Phone className="w-3.5 h-3.5 text-[#0037B0]" />
                Telepon Sekolah
              </label>
              <input
                type="text"
                maxLength={50}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Misal: (031) 99147110"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5 inline-flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-[#0037B0]" />
                Faksimile (Opsional)
              </label>
              <input
                type="text"
                maxLength={50}
                value={fax}
                onChange={(e) => setFax(e.target.value)}
                placeholder="Misal: (031) 99147110"
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5 inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#0037B0]" />
                Laman / Website Sekolah
              </label>
              <input
                type="text"
                maxLength={160}
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="Misal: smpn50sby.sch.id"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-xs font-semibold text-[#434655] mb-1.5 inline-flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-[#0037B0]" />
                Pos-el / Email Resmi Sekolah
              </label>
              <input
                type="email"
                maxLength={120}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Misal: admin@smpn50sby.sch.id"
                className={inputClass}
              />
            </div>
          </div>

          {/* Logo Kiri & Logo Kanan Uploaders */}
          <div className="pt-2 border-t border-[#C4C5D7]/60">
            <div className="flex items-center gap-1.5 mb-2.5">
              <ImageIcon className="w-3.5 h-3.5 text-[#0037B0]" />
              <span className="text-xs font-semibold text-[#1A1B23]">
                Logo Kop Surat Resmi (Opsional — Otomatis Disematkan ke Word .docx)
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Logo Kiri */}
              <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl bg-white border border-[#C4C5D7] flex items-center justify-center shrink-0 overflow-hidden">
                  {logoLeftDataUrl ? (
                    <img
                      src={logoLeftDataUrl}
                      alt="Pratinjau logo kiri"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] text-[#747686] text-center leading-tight px-1">
                      Logo Kiri
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-[#1A1B23]">
                    Logo Kiri (Pemda / Dinas / Kemenag)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-[11px] font-semibold text-[#0037B0] cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{logoLeftDataUrl ? 'Ganti Logo' : 'Unggah Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleLogoUpload('left', e)}
                        className="sr-only"
                      />
                    </label>
                    {logoLeftDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoLeftDataUrl('')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[#BA1A1A] hover:bg-[#FFDAD6]/50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Logo Kanan */}
              <div className="p-3 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7] flex items-center gap-3">
                <div className="w-14 h-14 rounded-xl bg-white border border-[#C4C5D7] flex items-center justify-center shrink-0 overflow-hidden">
                  {logoRightDataUrl ? (
                    <img
                      src={logoRightDataUrl}
                      alt="Pratinjau logo kanan"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <span className="text-[10px] text-[#747686] text-center leading-tight px-1">
                      Logo Kanan
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-[#1A1B23]">
                    Logo Kanan (Logo Sekolah / Tut Wuri)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-[11px] font-semibold text-[#0037B0] cursor-pointer">
                      <Upload className="w-3 h-3" />
                      <span>{logoRightDataUrl ? 'Ganti Logo' : 'Unggah Logo'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleLogoUpload('right', e)}
                        className="sr-only"
                      />
                    </label>
                    {logoRightDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLogoRightDataUrl('')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-semibold text-[#BA1A1A] hover:bg-[#FFDAD6]/50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 2: Pejabat & Guru Penyusun */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-[#C4C5D7]">
            <UserCheck className="w-4 h-4 text-[#0037B0] shrink-0" />
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                Kepala Sekolah &amp; Guru Penyusun
              </h3>
              <p className="text-xs text-[#434655]">
                Opsional, digunakan untuk kelengkapan identitas penyusun dan pengesahan naskah.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Nama Kepala Sekolah
              </label>
              <input
                type="text"
                maxLength={120}
                value={principalName}
                onChange={(e) => setPrincipalName(e.target.value)}
                placeholder="Misal: Drs. Ahmad Suryanto, M.Pd."
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                NIP / NUPTK Kepala Sekolah
              </label>
              <input
                type="text"
                maxLength={50}
                value={principalNip}
                onChange={(e) => setPrincipalNip(e.target.value)}
                placeholder="Misal: 19720415 199802 1 002"
                className={`${inputClass} font-mono`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Nama Guru Penyusun
              </label>
              <input
                type="text"
                maxLength={120}
                value={teacherName}
                onChange={(e) => setTeacherName(e.target.value)}
                placeholder="Misal: Siti Rahmawati, S.Pd."
                className={inputClass}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                NIP / NUPTK Guru Penyusun
              </label>
              <input
                type="text"
                maxLength={50}
                value={teacherNip}
                onChange={(e) => setTeacherNip(e.target.value)}
                placeholder="Misal: 19890812 201503 2 004"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
        </div>

        <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#C4C5D7]/70">
          <p className="text-xs text-[#434655]">
            Setiap guru dapat menyimpan identitas sekolahnya sendiri secara terpisah.
          </p>
          <button
            type="submit"
            disabled={saving}
            style={{ backgroundColor: accentColor }}
            className="w-full sm:w-auto justify-center px-5 py-2.5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : 'Simpan Identitas Sekolah'}
          </button>
        </div>
      </form>
    </div>
  );
}
