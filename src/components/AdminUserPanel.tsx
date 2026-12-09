import { useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileSpreadsheet,
  MessageCircle,
  Pencil,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildWhatsAppActivationUrl,
  buildWhatsAppInstructionMessage,
  createOrActivateUser,
  formatPhoneDisplay,
  importUsersBatch,
  parseBulkUserImportText,
  removeUserAccount,
  setUserRole,
  setUserStatus,
  updateInstitutionProfile,
  updateUserPhone,
} from '../lib/firestoreService';
import type {
  AuthSession,
  InstitutionProfile,
  UserAccount,
  UserRole,
  UserStatus,
} from '../types';

interface AdminUserPanelProps {
  session: AuthSession;
  institution: InstitutionProfile;
  users: UserAccount[];
  mode: 'users' | 'settings';
  onRefreshData: () => Promise<void>;
  onInstitutionUpdated: (next: InstitutionProfile) => void;
  demoMode?: boolean;
  onDemoUsersChange?: (next: UserAccount[]) => void;
}

type AddUserPanelTab = 'single' | 'import';

const inputClass =
  'w-full px-3.5 py-2 text-xs bg-[#F3F2FE] focus:bg-white border border-[#C4C5D7] rounded-xl text-[#1A1B23] focus:border-[#0037B0] focus:outline-none focus:ring-2 focus:ring-[#0037B0]/15 transition-all';

export function AdminUserPanel({
  session,
  institution,
  users,
  mode,
  onRefreshData,
  onInstitutionUpdated,
  demoMode = false,
  onDemoUsersChange,
}: AdminUserPanelProps) {
  const accentColor =
    institution.accent_color && institution.accent_color !== '#1E40AF'
      ? institution.accent_color
      : '#0037B0';

  const appUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://kalamsoal.app';

  // Add / Import switcher
  const [addTab, setAddTab] = useState<AddUserPanelTab>('single');

  // Add User state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('teacher');
  const [initialStatus, setInitialStatus] = useState<UserStatus>('active');
  const [submittingUser, setSubmittingUser] = useState(false);

  // Bulk Import state
  const [importText, setImportText] = useState('');
  const [importDefaultRole, setImportDefaultRole] = useState<UserRole>('teacher');
  const [importDefaultStatus, setImportDefaultStatus] = useState<UserStatus>('active');
  const [importingUsers, setImportingUsers] = useState(false);

  // User table filter & pagination state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | UserStatus>('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [editingPhoneUserId, setEditingPhoneUserId] = useState<string | null>(null);
  const [editingPhoneValue, setEditingPhoneValue] = useState('');
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

  // Institution settings state
  const [instName, setInstName] = useState(institution.institution_name);
  const [instInitials, setInstInitials] = useState(institution.logo_initials);
  const [instAccent, setInstAccent] = useState(institution.accent_color);
  const [savingInst, setSavingInst] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const totalCount = users.length;
  const activeCount = users.filter((u) => u.status === 'active').length;
  const pendingCount = users.filter((u) => u.status === 'pending').length;
  const suspendedCount = users.filter((u) => u.status === 'suspended').length;
  const adminCount = users.filter((u) => u.role === 'admin').length;

  const existingEmailSet = useMemo(
    () => new Set(users.map((u) => u.email.trim().toLowerCase())),
    [users]
  );

  const parsedImport = useMemo(
    () =>
      parseBulkUserImportText({
        rawText: importText,
        defaultRole: importDefaultRole,
        defaultStatus: importDefaultStatus,
      }),
    [importText, importDefaultRole, importDefaultStatus]
  );

  const readyToImportRows = useMemo(
    () => parsedImport.validRows.filter((row) => !existingEmailSet.has(row.email)),
    [parsedImport.validRows, existingEmailSet]
  );
  const duplicateImportCount = parsedImport.validRows.length - readyToImportRows.length;

  async function handleAddUser(e: React.FormEvent) {
    e.preventDefault();
    setSubmittingUser(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        const cleanEmail = email.trim().toLowerCase();
        if (!cleanEmail || !name.trim()) {
          setErrorMsg('Nama dan email wajib diisi.');
          return;
        }
        if (existingEmailSet.has(cleanEmail)) {
          setErrorMsg(`Email ${cleanEmail} sudah ada di daftar pratinjau.`);
          return;
        }
        const createdDemo: UserAccount = {
          user_id: `demo_user_${Date.now()}`,
          institution_id: institution.institution_id,
          name: name.trim(),
          email: cleanEmail,
          phone: phone.trim(),
          role,
          status: initialStatus,
          claimed_uid: '',
          owner_email: cleanEmail,
          created_by: session.uid,
        };
        onDemoUsersChange?.([createdDemo, ...users]);
        setName('');
        setEmail('');
        setPhone('');
        setCurrentPage(1);
        setSuccessMsg(`Mode Pratinjau: Akun ${createdDemo.email} ditambahkan sementara.`);
        return;
      }

      const created = await createOrActivateUser({
        name,
        email,
        phone,
        role,
        status: initialStatus,
        actorUid: session.uid,
        actorEmail: session.email,
      });
      setName('');
      setEmail('');
      setPhone('');
      setCurrentPage(1);
      await onRefreshData();
      const statusLabel =
        created.status === 'active'
          ? 'Aktif'
          : created.status === 'pending'
            ? 'Menunggu Persetujuan'
            : 'Ditangguhkan';
      setSuccessMsg(`Akun ${created.email} berhasil ditambahkan dengan status ${statusLabel}.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menambahkan pengguna baru.'));
    } finally {
      setSubmittingUser(false);
    }
  }

  async function handleImportFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const content = await file.text();
      setImportText(content);
    } catch {
      setErrorMsg('Gagal membaca file impor. Pastikan file berupa .csv atau .txt UTF-8.');
    } finally {
      e.target.value = '';
    }
  }

  function handleDownloadCsvTemplate() {
    const csvContent = [
      'nama,email,no_wa,peran,status',
      'Siti Rahmawati,siti.rahma@gmail.com,081234567890,teacher,active',
      'Budi Santoso,budi.santoso@gmail.com,085612345678,teacher,pending',
    ].join('\n');
    const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'template-impor-pengguna.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleImportUsers(e: React.FormEvent) {
    e.preventDefault();
    if (readyToImportRows.length === 0) {
      setErrorMsg('Tidak ada data pengguna baru yang siap diimpor.');
      return;
    }

    setImportingUsers(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        const demoImported: UserAccount[] = readyToImportRows.map((row, idx) => ({
          user_id: `demo_import_${Date.now()}_${idx}`,
          institution_id: institution.institution_id,
          name: row.name,
          email: row.email,
          phone: row.phone,
          role: row.role,
          status: row.status,
          claimed_uid: '',
          owner_email: row.email,
          created_by: session.uid,
        }));
        onDemoUsersChange?.([...demoImported, ...users]);
        setCurrentPage(1);
        setImportText('');
        setSuccessMsg(
          `Mode Pratinjau: ${demoImported.length} pengguna berhasil ditambahkan dari daftar CSV.`
        );
        return;
      }

      const result = await importUsersBatch({
        rows: parsedImport.validRows,
        existingEmails: existingEmailSet,
        actorUid: session.uid,
        actorEmail: session.email,
      });
      await onRefreshData();
      setCurrentPage(1);

      const parts: string[] = [`${result.importedCount} pengguna berhasil diimpor`];
      if (result.skippedEmails.length > 0) {
        parts.push(`${result.skippedEmails.length} dilewati karena email sudah terdaftar`);
      }
      if (result.failedRows.length > 0) {
        parts.push(`${result.failedRows.length} gagal disimpan`);
        setErrorMsg(
          result.failedRows
            .slice(0, 3)
            .map((f) => `${f.email}: ${f.reason}`)
            .join(' | ')
        );
      } else {
        setImportText('');
      }
      setSuccessMsg(`${parts.join(', ')}.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengimpor daftar pengguna.'));
    } finally {
      setImportingUsers(false);
    }
  }

  async function handleApproveOrToggleStatus(target: UserAccount) {
    const nextStatus: UserStatus = target.status === 'active' ? 'suspended' : 'active';
    setBusyUserId(target.user_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        onDemoUsersChange?.(
          users.map((u) => (u.user_id === target.user_id ? { ...u, status: nextStatus } : u))
        );
        setSuccessMsg(
          nextStatus === 'active'
            ? `Mode Pratinjau: Akun ${target.name} disetujui dan diaktifkan.`
            : `Mode Pratinjau: Akses akun ${target.name} ditangguhkan.`
        );
        return;
      }

      await setUserStatus({
        target,
        status: nextStatus,
        actorUid: session.uid,
      });
      await onRefreshData();
      setSuccessMsg(
        nextStatus === 'active'
          ? `Akun ${target.name} telah disetujui dan diaktifkan. Anda dapat mengirim instruksi aktivasi via WA.`
          : `Akses akun ${target.name} telah ditangguhkan.`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengubah status pengguna.'));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleSavePhoneEdit(target: UserAccount) {
    setBusyUserId(target.user_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        onDemoUsersChange?.(
          users.map((u) =>
            u.user_id === target.user_id ? { ...u, phone: editingPhoneValue.trim() } : u
          )
        );
        setEditingPhoneUserId(null);
        setEditingPhoneValue('');
        setSuccessMsg(`Mode Pratinjau: Nomor WhatsApp ${target.name} diperbarui.`);
        return;
      }

      await updateUserPhone({
        target,
        phone: editingPhoneValue,
      });
      setEditingPhoneUserId(null);
      setEditingPhoneValue('');
      await onRefreshData();
      setSuccessMsg(`Nomor WhatsApp untuk ${target.name} berhasil diperbarui.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan nomor WhatsApp.'));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleCopyInstruction(target: UserAccount) {
    const text = buildWhatsAppInstructionMessage({
      name: target.name,
      email: target.email,
      status: target.status,
      institutionName: institution.institution_name,
      appUrl,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedUserId(target.user_id);
      setTimeout(() => {
        setCopiedUserId((prev) => (prev === target.user_id ? null : prev));
      }, 2000);
    } catch {
      setErrorMsg('Browser tidak mengizinkan salin otomatis. Gunakan tombol Kirim WA.');
    }
  }

  async function handleChangeRole(target: UserAccount, nextRole: UserRole) {
    setBusyUserId(target.user_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        onDemoUsersChange?.(
          users.map((u) => (u.user_id === target.user_id ? { ...u, role: nextRole } : u))
        );
        setSuccessMsg(
          `Mode Pratinjau: Peran ${target.name} diubah menjadi ${
            nextRole === 'admin' ? 'Admin' : 'Pengguna'
          }.`
        );
        return;
      }

      await setUserRole({
        target,
        role: nextRole,
        actorUid: session.uid,
      });
      await onRefreshData();
      setSuccessMsg(
        `Peran ${target.name} diubah menjadi ${nextRole === 'admin' ? 'Admin' : 'Pengguna'}.`
      );
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengubah peran pengguna.'));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleDeleteUser(target: UserAccount) {
    setBusyUserId(target.user_id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        onDemoUsersChange?.(users.filter((u) => u.user_id !== target.user_id));
        setConfirmDeleteId(null);
        setSuccessMsg(`Mode Pratinjau: Akun ${target.email} dihapus dari daftar contoh.`);
        return;
      }

      await removeUserAccount({
        target,
        actorUid: session.uid,
      });
      setConfirmDeleteId(null);
      await onRefreshData();
      setSuccessMsg(`Akun ${target.email} telah dihapus.`);
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus akun pengguna.'));
    } finally {
      setBusyUserId(null);
    }
  }

  async function handleSaveInstitution(e: React.FormEvent) {
    e.preventDefault();
    setSavingInst(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      if (demoMode) {
        onInstitutionUpdated({
          ...institution,
          institution_name: instName.trim() || institution.institution_name,
          logo_initials: instInitials.trim().toUpperCase() || institution.logo_initials,
          accent_color: instAccent || institution.accent_color,
        });
        setSuccessMsg('Mode Pratinjau: Branding & warna aksen diterapkan sementara di halaman ini.');
        return;
      }

      const updated = await updateInstitutionProfile({
        institution_name: instName,
        logo_initials: instInitials,
        accent_color: instAccent,
      });
      onInstitutionUpdated(updated);
      setSuccessMsg('Branding aplikasi berhasil diperbarui.');
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menyimpan branding aplikasi.'));
    } finally {
      setSavingInst(false);
    }
  }

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users
      .filter((u) => {
        const matchesSearch =
          !q ||
          u.name.toLowerCase().includes(q) ||
          u.email.toLowerCase().includes(q) ||
          (u.phone || '').toLowerCase().includes(q);
        const matchesStatus = statusFilter === 'all' || u.status === statusFilter;
        return matchesSearch && matchesStatus;
      })
      .sort((a, b) => {
        if (a.status === 'pending' && b.status !== 'pending') return -1;
        if (a.status !== 'pending' && b.status === 'pending') return 1;
        return a.name.localeCompare(b.name, 'id');
      });
  }, [users, searchQuery, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const paginatedUsers = filteredUsers.slice(startIndex, startIndex + pageSize);
  const showingFrom = filteredUsers.length === 0 ? 0 : startIndex + 1;
  const showingTo = Math.min(startIndex + pageSize, filteredUsers.length);

  if (mode === 'settings') {
    return (
      <div className="w-full space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl"
          >
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="px-4 py-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSaveInstitution} className="surface-card rounded-2xl p-4 sm:p-6 space-y-5">
          <div className="pb-4 border-b border-[#C4C5D7]">
            <h2 className="text-base font-semibold text-[#1A1B23]">
              Branding Aplikasi &amp; Tampilan Utama
            </h2>
            <p className="text-xs text-[#434655] mt-1">
              Informasi ini tampil pada halaman login dan bagian header aplikasi. Untuk Kop Naskah
              Word (.docx), setiap guru mengisi data lengkap pada menu Identitas Sekolah.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                Nama Aplikasi / Ruang Kerja
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={instName}
                onChange={(e) => setInstName(e.target.value)}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                  Inisial Logo (1–4 huruf)
                </label>
                <input
                  type="text"
                  required
                  minLength={1}
                  maxLength={4}
                  value={instInitials}
                  onChange={(e) => setInstInitials(e.target.value.toUpperCase())}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#434655] mb-1.5">
                  Warna Aksen
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={instAccent}
                    onChange={(e) => setInstAccent(e.target.value)}
                    className="w-10 h-9 rounded-lg border border-[#C4C5D7] cursor-pointer bg-white"
                  />
                  <input
                    type="text"
                    pattern="^#[0-9a-fA-F]{6}$"
                    value={instAccent}
                    onChange={(e) => setInstAccent(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={savingInst}
              style={{ backgroundColor: accentColor }}
              className="w-full sm:w-auto justify-center px-5 py-2.5 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 cursor-pointer inline-flex items-center"
            >
              {savingInst ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="px-4 py-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-500 hover:text-red-800 cursor-pointer"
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
            className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Modern 4-Card Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#434655] leading-snug">Total Terdaftar</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 sm:mt-2 tabular-nums">
              {totalCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Semua akun terdaftar</div>
          </div>
          <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 text-[#0037B0] inline-flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#15803D] leading-snug">Pengguna Aktif</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#15803D] mt-1.5 sm:mt-2 tabular-nums">
              {activeCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Akses ruang kerja</div>
          </div>
          <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#15803D] inline-flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#B45309] leading-snug">
              Menunggu Persetujuan
            </div>
            <div className="text-2xl sm:text-3xl font-bold text-[#B45309] mt-1.5 sm:mt-2 tabular-nums">
              {pendingCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1 tabular-nums">
              {suspendedCount} ditangguhkan
            </div>
          </div>
          <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-50 border border-amber-200/80 text-[#B45309] inline-flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#434655] leading-snug">Administrator</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 sm:mt-2 tabular-nums">
              {adminCount}
            </div>
            <div className="text-[11px] text-[#434655] mt-1">Pengelola sistem</div>
          </div>
          <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#EDEDF9] border border-[#C4C5D7]/80 text-[#0037B0] inline-flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
          </span>
        </div>
      </div>

      {/* Add User / Bulk Import Card */}
      <div className="surface-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#C4C5D7]">
          <div className="flex items-center gap-2">
            {addTab === 'single' ? (
              <UserPlus className="w-4 h-4 text-[#0037B0]" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-[#0037B0]" />
            )}
            <h2 className="text-sm font-semibold text-[#1A1B23]">
              {addTab === 'single'
                ? 'Tambahkan & Aktivasi Pengguna Baru'
                : 'Impor Daftar Pengguna (CSV / Teks)'}
            </h2>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-[#EDEDF9] border border-[#C4C5D7] rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setAddTab('single')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                addTab === 'single'
                  ? 'bg-white text-[#0037B0] shadow-xs'
                  : 'text-[#434655] hover:text-[#1A1B23]'
              }`}
            >
              Tambah Satuan
            </button>
            <button
              type="button"
              onClick={() => setAddTab('import')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors ${
                addTab === 'import'
                  ? 'bg-white text-[#0037B0] shadow-xs'
                  : 'text-[#434655] hover:text-[#1A1B23]'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Impor Pengguna</span>
            </button>
          </div>
        </div>

        {addTab === 'single' ? (
          <form onSubmit={handleAddUser} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Misal: Siti Rahmawati"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  Email Google Pengguna
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="guru@gmail.com"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  No. HP / WhatsApp
                </label>
                <input
                  type="tel"
                  maxLength={20}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="081234567890 (opsional)"
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">Peran</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className={inputClass}
                >
                  <option value="teacher">Pengguna</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  Status Awal
                </label>
                <select
                  value={initialStatus}
                  onChange={(e) => setInitialStatus(e.target.value as UserStatus)}
                  className={inputClass}
                >
                  <option value="active">Aktif</option>
                  <option value="pending">Menunggu Persetujuan</option>
                  <option value="suspended">Ditangguhkan</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#434655]">
                Pengguna berstatus <strong>Aktif</strong> dapat langsung masuk menggunakan akun
                Google di atas.
              </p>
              <button
                type="submit"
                disabled={submittingUser}
                style={{ backgroundColor: accentColor }}
                className="w-full sm:w-auto justify-center px-5 py-2.5 sm:py-2 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 whitespace-nowrap cursor-pointer inline-flex items-center"
              >
                {submittingUser ? 'Menyimpan...' : 'Tambahkan Pengguna'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleImportUsers} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]">
              <div className="text-xs text-[#434655] space-y-0.5">
                <p className="font-semibold text-[#1A1B23]">
                  Format baris: <code className="font-mono">Nama Lengkap, Email, No. WA, Peran, Status</code>
                </p>
                <p>
                  Kolom No. WA, Peran (<code className="font-mono">teacher/admin</code>), dan Status (
                  <code className="font-mono">active/pending/suspended</code>) bersifat opsional.
                  Pemisah mendukung koma (<code className="font-mono">,</code>), titik koma (
                  <code className="font-mono">;</code>), atau salin langsung dari Excel/Sheets.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadCsvTemplate}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#C4C5D7] hover:border-[#0037B0] text-xs font-semibold text-[#1A1B23] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0037B0]" />
                  <span>Unduh Template CSV</span>
                </button>

                <label className="px-3 py-1.5 rounded-lg bg-white border border-[#0037B0] text-xs font-semibold text-[#0037B0] hover:bg-[#0037B0]/5 inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Pilih File CSV/TXT</span>
                  <input
                    type="file"
                    accept=".csv,.txt,text/csv,text/plain"
                    onChange={handleImportFileChange}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  Peran Bawaan (jika tidak ditulis di CSV)
                </label>
                <select
                  value={importDefaultRole}
                  onChange={(e) => setImportDefaultRole(e.target.value as UserRole)}
                  className={inputClass}
                >
                  <option value="teacher">Pengguna</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#434655] mb-1">
                  Status Awal Bawaan (jika tidak ditulis di CSV)
                </label>
                <select
                  value={importDefaultStatus}
                  onChange={(e) => setImportDefaultStatus(e.target.value as UserStatus)}
                  className={inputClass}
                >
                  <option value="active">Aktif</option>
                  <option value="pending">Menunggu Persetujuan</option>
                  <option value="suspended">Ditangguhkan</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#434655] mb-1">
                Tempel Daftar Pengguna atau Muat dari File CSV
              </label>
              <textarea
                rows={5}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={[
                  'Siti Rahmawati, siti.rahma@gmail.com, 081234567890',
                  'Ahmad Fauzi, ahmad.fauzi@gmail.com, 085712345678, teacher, pending',
                ].join('\n')}
                className={`${inputClass} font-mono`}
              />
            </div>

            {importText.trim() && (
              <div className="p-3.5 rounded-xl bg-white border border-[#C4C5D7] space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-semibold text-emerald-700">
                    Siap diimpor: {readyToImportRows.length} akun
                  </span>
                  {duplicateImportCount > 0 && (
                    <span className="font-semibold text-amber-700">
                      Sudah terdaftar (dilewati): {duplicateImportCount}
                    </span>
                  )}
                  {parsedImport.errors.length > 0 && (
                    <span className="font-semibold text-red-700">
                      Baris bermasalah: {parsedImport.errors.length}
                    </span>
                  )}
                </div>

                {parsedImport.errors.length > 0 && (
                  <ul className="list-disc pl-5 text-[11px] text-red-700 space-y-0.5">
                    {parsedImport.errors.slice(0, 5).map((err) => (
                      <li key={err.lineNumber}>
                        Baris {err.lineNumber}: {err.reason}
                      </li>
                    ))}
                    {parsedImport.errors.length > 5 && (
                      <li>...dan {parsedImport.errors.length - 5} baris bermasalah lainnya.</li>
                    )}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-[#434655]">
                Email yang sudah terdaftar akan dilewati otomatis tanpa menimpa akun yang ada.
              </p>
              <button
                type="submit"
                disabled={importingUsers || readyToImportRows.length === 0}
                style={{ backgroundColor: accentColor }}
                className="w-full sm:w-auto justify-center px-5 py-2.5 sm:py-2 text-xs font-semibold text-white rounded-full btn-3d-primary hover:opacity-95 disabled:opacity-50 whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>
                  {importingUsers
                    ? 'Mengimpor...'
                    : `Impor ${readyToImportRows.length} Pengguna`}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Users Table */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 bg-[#F3F2FE] border-b border-[#C4C5D7] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#0037B0]" />
            <h2 className="text-sm font-semibold text-[#1A1B23]">
              Daftar Pengguna &amp; Status Akses
            </h2>
          </div>

          <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-[#434655] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari nama, email, atau WA..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#C4C5D7] rounded-full text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
              />
            </div>

            <div className="w-full sm:w-auto flex flex-wrap items-center gap-1 p-1 bg-[#EDEDF9] border border-[#C4C5D7] rounded-2xl sm:rounded-full">
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('all');
                  setCurrentPage(1);
                }}
                className={`flex-1 sm:flex-initial justify-center px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-white text-[#0037B0]'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('pending');
                  setCurrentPage(1);
                }}
                className={`flex-1 sm:flex-initial justify-center px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                  statusFilter === 'pending'
                    ? 'bg-white text-[#B45309]'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                Menunggu{pendingCount > 0 ? ` (${pendingCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('active');
                  setCurrentPage(1);
                }}
                className={`flex-1 sm:flex-initial justify-center px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                  statusFilter === 'active'
                    ? 'bg-white text-[#0037B0]'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                Aktif
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('suspended');
                  setCurrentPage(1);
                }}
                className={`flex-1 sm:flex-initial justify-center px-3 py-1 text-xs font-semibold rounded-full whitespace-nowrap cursor-pointer ${
                  statusFilter === 'suspended'
                    ? 'bg-white text-[#0037B0]'
                    : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                Ditangguhkan
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F3F2FE] border-b border-[#C4C5D7] text-[11px] font-semibold text-[#434655]">
                <th className="py-3 pl-5 pr-2 w-12">No</th>
                <th className="py-3 px-4">Nama, Email &amp; No. WA</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Status Akses</th>
                <th className="py-3 px-5 text-right">Aksi Admin &amp; Notifikasi WA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedUsers.map((u, idx) => {
                const isProtected =
                  u.email === BOOTSTRAP_ADMIN_EMAIL || u.claimed_uid === session.uid;
                const isBusy = busyUserId === u.user_id;
                const rowNumber = startIndex + idx + 1;
                const waUrl = buildWhatsAppActivationUrl({
                  name: u.name,
                  email: u.email,
                  phone: u.phone,
                  status: u.status,
                  institutionName: institution.institution_name,
                  appUrl,
                });
                const isEditingPhone = editingPhoneUserId === u.user_id;

                return (
                  <tr key={u.user_id} className="hover:bg-[#F3F2FE]/50 transition-colors">
                    <td className="py-3 pl-5 pr-2 font-mono text-xs text-[#434655] tabular-nums align-top">
                      {rowNumber}
                    </td>

                    <td className="py-3 px-4 align-top">
                      <div className="font-semibold text-slate-900">{u.name}</div>
                      <div className="font-mono text-[11px] text-slate-500 mt-0.5">{u.email}</div>

                      {isEditingPhone ? (
                        <div className="mt-2 flex items-center gap-1.5 max-w-xs">
                          <input
                            type="tel"
                            value={editingPhoneValue}
                            onChange={(e) => setEditingPhoneValue(e.target.value)}
                            placeholder="081234567890"
                            className="px-2.5 py-1 text-[11px] font-mono bg-white border border-[#0037B0] rounded-lg focus:outline-none w-36"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSavePhoneEdit(u)}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0037B0] rounded-lg cursor-pointer"
                          >
                            Simpan
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPhoneUserId(null);
                              setEditingPhoneValue('');
                            }}
                            className="px-2 py-1 text-[11px] text-[#434655] bg-slate-100 rounded-lg cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-[#434655]">
                          <Phone className="w-3 h-3 shrink-0 text-emerald-700" />
                          <span className="font-mono">
                            {u.phone ? formatPhoneDisplay(u.phone) : 'Belum ada No. WA'}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPhoneUserId(u.user_id);
                              setEditingPhoneValue(u.phone || '');
                            }}
                            title="Ubah nomor WhatsApp"
                            aria-label={`Ubah nomor WhatsApp ${u.name}`}
                            className="p-0.5 text-slate-400 hover:text-[#0037B0] cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      {isProtected ? (
                        <span className="font-semibold text-slate-800">
                          {u.role === 'admin' ? 'Admin' : 'Pengguna'}
                        </span>
                      ) : (
                        <select
                          aria-label={`Peran untuk ${u.name}`}
                          disabled={isBusy}
                          value={u.role}
                          onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-lg focus:border-[#0037B0] focus:outline-none"
                        >
                          <option value="teacher">Pengguna</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}
                    </td>

                    <td className="py-3 px-4 align-top">
                      {u.status === 'active' ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          Aktif
                        </span>
                      ) : u.status === 'pending' ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          Menunggu Persetujuan
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                          <Ban className="w-3.5 h-3.5 shrink-0" />
                          Ditangguhkan
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-5 text-right align-top">
                      {isProtected ? (
                        <span className="text-[11px] text-slate-400">Akun Sesi Ini</span>
                      ) : (
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {waUrl ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Kirim pemberitahuan & instruksi aktivasi via WhatsApp"
                              aria-label={`Kirim pemberitahuan WhatsApp ke ${u.name}`}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                            >
                              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>Kirim WA</span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleCopyInstruction(u)}
                              title="Salin instruksi aktivasi akun (No. WA belum diisi)"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 cursor-pointer transition-colors"
                            >
                              {copiedUserId === u.user_id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>Tersalin</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Salin Info</span>
                                </>
                              )}
                            </button>
                          )}

                          {u.status === 'pending' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApproveOrToggleStatus(u)}
                              title="Setujui & aktifkan akun"
                              aria-label={`Setujui dan aktifkan ${u.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#0037B0] text-white hover:opacity-95 disabled:opacity-50 cursor-pointer transition-colors"
                            >
                              <UserCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>Setujui</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApproveOrToggleStatus(u)}
                              title={u.status === 'active' ? 'Tangguhkan akun' : 'Aktifkan akun'}
                              aria-label={
                                u.status === 'active'
                                  ? `Tangguhkan ${u.name}`
                                  : `Aktifkan ${u.name}`
                              }
                              className={`p-2 rounded-lg border cursor-pointer disabled:opacity-50 transition-colors ${
                                u.status === 'active'
                                  ? 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border-emerald-200'
                              }`}
                            >
                              {u.status === 'active' ? (
                                <UserX className="w-4 h-4" />
                              ) : (
                                <UserCheck className="w-4 h-4" />
                              )}
                            </button>
                          )}

                          {confirmDeleteId === u.user_id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteUser(u)}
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
                              onClick={() => setConfirmDeleteId(u.user_id)}
                              title="Hapus pengguna"
                              aria-label={`Hapus ${u.name}`}
                              className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 border border-transparent hover:border-red-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    {users.length === 0
                      ? 'Belum ada pengguna terdaftar.'
                      : 'Tidak ada pengguna yang cocok dengan filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#F3F2FE]/80 border-t border-[#C4C5D7] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#434655]">
          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-3">
            <span className="tabular-nums">
              Menampilkan <strong className="text-[#1A1B23]">{showingFrom}–{showingTo}</strong> dari{' '}
              <strong className="text-[#1A1B23]">{filteredUsers.length}</strong> pengguna
            </span>

            <label className="inline-flex items-center gap-1.5">
              <span>Baris:</span>
              <select
                aria-label="Jumlah baris per halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setCurrentPage(1);
                }}
                className="px-2 py-1 bg-white border border-[#C4C5D7] rounded-lg text-xs font-semibold text-[#1A1B23] focus:border-[#0037B0] focus:outline-none"
              >
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={25}>25</option>
              </select>
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Halaman sebelumnya"
              className="p-1.5 rounded-lg bg-white border border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                onClick={() => setCurrentPage(pageNum)}
                aria-current={pageNum === safePage ? 'page' : undefined}
                className={`min-w-8 h-8 px-2 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                  pageNum === safePage
                    ? 'bg-[#0037B0] text-white'
                    : 'bg-white border border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0]'
                }`}
              >
                {pageNum}
              </button>
            ))}

            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Halaman berikutnya"
              className="p-1.5 rounded-lg bg-white border border-[#C4C5D7] text-[#1A1B23] hover:border-[#0037B0] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
