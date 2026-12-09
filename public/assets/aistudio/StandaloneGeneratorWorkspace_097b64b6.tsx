import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  LogOut,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  createSubjectItem,
  createTenantUser,
  deleteTenantUser,
  getTenantLiveMeta,
  listClasses,
  listMaterials,
  listSubjects,
  listTenantUsers,
  toggleTenantUserStatus,
} from '../lib/firestoreService';
import type {
  AuthUser,
  BrandingConfig,
  ClassRoom,
  MaterialItem,
  SubjectItem,
  TenantRole,
  TenantSummary,
  TenantUser,
} from '../types';
import { AiQuestionGenerator } from './AiQuestionGenerator';

interface StandaloneGeneratorWorkspaceProps {
  user: AuthUser;
  initialBranding: BrandingConfig;
  initialTenant: TenantSummary;
  onLogout: () => void;
  onBackToMain: () => void;
}

const inputClass =
  'w-full px-3.5 py-2 text-xs bg-slate-50/70 focus:bg-white border border-slate-200 rounded-xl focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition-all';

export function StandaloneGeneratorWorkspace({
  user,
  initialBranding,
  initialTenant,
  onLogout,
  onBackToMain,
}: StandaloneGeneratorWorkspaceProps) {
  const tenantId = user.tenantId || initialTenant.tenant_id || '';
  const initialOwnerUid = user.ownerUid || initialTenant.owner_uid || user.userId;
  const isAdmin = user.role === 'admin';

  const [branding, setBranding] = useState<BrandingConfig>(initialBranding);
  const [tenantInfo, setTenantInfo] = useState<TenantSummary>(initialTenant);
  const [liveOwnerUid, setLiveOwnerUid] = useState<string>(initialOwnerUid);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [users, setUsers] = useState<TenantUser[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Quick Subject modal/inline creator
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectLevel, setNewSubjectLevel] = useState('SMA / Umum');
  const [creatingSubject, setCreatingSubject] = useState(false);

  // Admin-only Access & User Activation modal
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<TenantRole>('teacher');
  const [savingUser, setSavingUser] = useState(false);

  async function refreshData() {
    if (!tenantId) return;
    setLoadingData(true);
    try {
      const [live, fetchedSubjects, fetchedMaterials, fetchedClasses, fetchedUsers] =
        await Promise.all([
          getTenantLiveMeta(tenantId),
          listSubjects(tenantId),
          listMaterials(tenantId),
          listClasses(tenantId),
          isAdmin ? listTenantUsers(tenantId) : Promise.resolve([]),
        ]);
      setLiveOwnerUid(live.ownerUid || initialOwnerUid);
      setBranding(live.branding);
      setTenantInfo(live.tenant);
      setSubjects(fetchedSubjects);
      setMaterials(fetchedMaterials);
      setClasses(fetchedClasses);
      if (isAdmin) {
        setUsers(fetchedUsers);
      }
      if (fetchedSubjects.length === 0) {
        setShowAddSubject(true);
      }
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal memuat data workspace generator.'));
    } finally {
      setLoadingData(false);
    }
  }

  useEffect(() => {
    void refreshData();
  }, [tenantId]);

  async function handleCreateSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    setCreatingSubject(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await createSubjectItem({
        tenantId,
        ownerUid: liveOwnerUid,
        actorId: user.userId,
        currentCount: subjects.length,
        subject_name: newSubjectName.trim(),
        level: newSubjectLevel.trim() || 'Umum',
      });
      setNewSubjectName('');
      setShowAddSubject(false);
      setSuccessMsg('Mata pelajaran ditambahkan dan siap dipakai.');
      await refreshData();
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menambah mata pelajaran.'));
    } finally {
      setCreatingSubject(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await createTenantUser({
        tenantId,
        ownerUid: liveOwnerUid,
        actorId: user.userId,
        maxStudents: tenantInfo.max_students,
        existingUsers: users,
        classes,
        name: newUserName,
        email: newUserEmail,
        password: newUserPassword || undefined,
        role: newUserRole,
        class_id: null,
      });
      setNewUserName('');
      setNewUserEmail('');
      setNewUserPassword('');
      setSuccessMsg(
        res.emailProvisioned
          ? 'Akun pengguna berhasil dibuat dan langsung aktif untuk Generator Soal.'
          : 'Akses pengguna berhasil diaktivasi. Pengguna dapat masuk dengan Google atau aktivasi email.'
      );
      await refreshData();
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menambahkan akses pengguna.'));
    } finally {
      setSavingUser(false);
    }
  }

  async function handleToggleUser(target: TenantUser) {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await toggleTenantUserStatus({
        tenantId,
        ownerUid: liveOwnerUid,
        actorId: user.userId,
        target,
      });
      setSuccessMsg(
        `Status ${target.name} diubah menjadi ${
          target.status === 'active' ? 'Nonaktif' : 'Aktif'
        }.`
      );
      await refreshData();
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal mengubah status aktivasi pengguna.'));
    }
  }

  async function handleDeleteUser(target: TenantUser) {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await deleteTenantUser({
        tenantId,
        ownerUid: liveOwnerUid,
        actorId: user.userId,
        target,
        remainingCount: Math.max(0, users.length - 1),
        classes,
      });
      setSuccessMsg(`Akses untuk ${target.email || target.name} dihapus.`);
      await refreshData();
    } catch (err) {
      setErrorMsg(formatReadableError(err, 'Gagal menghapus akses pengguna.'));
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl text-white font-bold text-xs flex items-center justify-center shrink-0"
              style={{ backgroundColor: branding.accent_color }}
            >
              {branding.logo_initials || 'GS'}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-slate-900 truncate">
                  Generator Soal AI &amp; Ekspor Word
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md">
                  <Wand2 className="w-3 h-3" />
                  Standalone
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">
                {branding.institution_name} · /generator/{tenantInfo.app_slug}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs text-slate-700">
              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span className="font-medium truncate max-w-36">{user.name}</span>
              <span className="text-slate-400">·</span>
              <span className="font-semibold">{isAdmin ? 'Admin' : 'Guru'}</span>
            </div>

            <button
              type="button"
              onClick={() => setShowAddSubject((v) => !v)}
              className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mapel</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowAccessModal(true)}
                className="px-3 py-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Aktivasi Pengguna</span>
              </button>
            )}

            <button
              type="button"
              onClick={onBackToMain}
              title="Buka Portal Utama"
              className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Portal Utama</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-5">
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

        {showAddSubject && (
          <form
            onSubmit={handleCreateSubject}
            className="surface-card rounded-2xl p-5 flex flex-col md:flex-row md:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {subjects.length === 0
                  ? 'Tambahkan Mata Pelajaran Pertama untuk Mulai Membuat Soal'
                  : 'Tambah Mata Pelajaran Baru'}
              </label>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Misal: Matematika, Bahasa Indonesia, IPA Terpadu"
                className={inputClass}
              />
            </div>
            <div className="w-full md:w-52">
              <label className="block text-xs font-medium text-slate-700 mb-1">Jenjang</label>
              <input
                type="text"
                required
                value={newSubjectLevel}
                onChange={(e) => setNewSubjectLevel(e.target.value)}
                placeholder="SD / SMP / SMA / SMK"
                className={inputClass}
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={creatingSubject}
                style={{ backgroundColor: branding.accent_color }}
                className="px-4 py-2 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {creatingSubject ? 'Menyimpan...' : 'Simpan Mapel'}
              </button>
              {subjects.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAddSubject(false)}
                  className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  Tutup
                </button>
              )}
            </div>
          </form>
        )}

        {!loadingData && (
          <AiQuestionGenerator
            tenantId={tenantId}
            ownerUid={liveOwnerUid}
            actorId={user.userId}
            branding={branding}
            isAdmin={isAdmin}
            subjects={subjects}
            materials={materials}
            classes={classes}
            onSavedToBank={refreshData}
          />
        )}
      </main>

      {/* Modal Kelola Akses & Aktivasi Pengguna (Admin Only) */}
      {isAdmin && showAccessModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Aktivasi &amp; Akses Generator Soal
                  </h2>
                  <p className="text-xs text-slate-500">
                    Hanya Guru &amp; Admin berstatus Aktif yang bisa masuk ke halaman standalone ini.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAccessModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Tutup modal akses pengguna"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <form
                onSubmit={handleCreateUser}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="text-xs font-bold text-slate-800">
                  Daftarkan &amp; Aktivasi Pengguna Baru
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    placeholder="Nama Lengkap"
                    className={inputClass}
                  />
                  <input
                    type="email"
                    required
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value.toLowerCase())}
                    placeholder="Email (guru@sekolah.id)"
                    className={inputClass}
                  />
                  <input
                    type="password"
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    placeholder="Password awal (opsional)"
                    className={inputClass}
                  />
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as TenantRole)}
                    className={inputClass}
                  >
                    <option value="teacher">Guru (Akses Generator)</option>
                    <option value="admin">Admin (Akses Penuh)</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500">
                    Isi password awal agar pengguna langsung aktif tanpa verifikasi email tambahan.
                  </p>
                  <button
                    type="submit"
                    disabled={savingUser}
                    style={{ backgroundColor: branding.accent_color }}
                    className="px-4 py-2 text-xs font-semibold text-white rounded-xl hover:opacity-95 disabled:opacity-50 cursor-pointer"
                  >
                    {savingUser ? 'Mengaktifkan...' : 'Tambah & Aktivasi'}
                  </button>
                </div>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2.5 px-4">Nama &amp; Email</th>
                      <th className="py-2.5 px-3">Peran</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const canAccessGenerator = u.role === 'admin' || u.role === 'teacher';
                      return (
                        <tr key={u.user_id} className="hover:bg-slate-50/60">
                          <td className="py-2.5 px-4">
                            <div className="font-semibold text-slate-900">{u.name}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {u.email || u.username}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-medium ${
                                canAccessGenerator
                                  ? 'bg-blue-50 text-blue-700'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {u.role === 'admin'
                                ? 'Admin'
                                : u.role === 'teacher'
                                  ? 'Guru'
                                  : 'Peserta (Tanpa Akses)'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                u.status === 'active'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {u.status === 'active' ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleToggleUser(u)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                                  u.status === 'active'
                                    ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                }`}
                              >
                                {u.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
                              </button>
                              {u.claimed_uid !== user.userId && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteUser(u)}
                                  title="Hapus akses"
                                  aria-label="Hapus akses"
                                  className="p-1 text-slate-400 hover:text-red-600 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {users.length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-500">
                          Belum ada pengguna terdaftar.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
