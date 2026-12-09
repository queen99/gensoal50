import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Building2,
  Download,
  ExternalLink,
  FolderOpen,
  Gift,
  History,
  KeyRound,
  LayoutGrid,
  LogOut,
  Menu,
  MoreHorizontal,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  PlayCircle,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { formatReadableError } from '../lib/firebase';
import {
  getSchoolProfile,
  getUserAiKey,
  listDashboardResources,
  listQuestionBanks,
  listSubjects,
  listUsers,
} from '../lib/firestoreService';
import type {
  AuthSession,
  DashboardResource,
  InstitutionProfile,
  QuestionBankItem,
  SchoolProfile,
  SubjectItem,
  UserAccount,
  UserAiKey,
} from '../types';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AdminResourcesPanel, extractYouTubeVideoId } from './AdminResourcesPanel';
import { AdminUserPanel } from './AdminUserPanel';
import { AiQuestionGenerator } from './AiQuestionGenerator';
import { PWAInstallButton, PWAInstallPromptModal } from './PWAInstallButton';
import { SchoolProfilePanel } from './SchoolProfilePanel';
import { UserSettingsPanel } from './UserSettingsPanel';

interface WorkspaceShellProps {
  session: AuthSession;
  institution: InstitutionProfile;
  onInstitutionUpdated: (next: InstitutionProfile) => void;
  onBackToLanding?: () => void;
  onLogout: () => void;
}

type WorkspaceTab =
  | 'dashboard'
  | 'generator'
  | 'bank'
  | 'school'
  | 'resources'
  | 'users'
  | 'settings';
export type GeneratorSubView = 'generator' | 'usage' | 'config';

const TAB_META: Record<
  WorkspaceTab,
  { title: string; breadcrumb: string }
> = {
  dashboard: { title: 'Dashboard', breadcrumb: 'Dashboard' },
  generator: { title: 'Generator Soal AI', breadcrumb: 'Generator Soal' },
  bank: { title: 'Bank Soal', breadcrumb: 'Bank Soal' },
  school: { title: 'Identitas Sekolah', breadcrumb: 'Identitas Sekolah & Kop Word' },
  resources: { title: 'Produk & Konten', breadcrumb: 'Produk, Video Panduan & Freebee' },
  users: { title: 'Pengguna', breadcrumb: 'Pengguna & Aktivasi' },
  settings: { title: 'Pengaturan', breadcrumb: 'Pengaturan Aplikasi' },
};

export function WorkspaceShell({
  session,
  institution,
  onInstitutionUpdated,
  onLogout,
}: WorkspaceShellProps) {
  const isAdmin = session.role === 'admin';
  const accentColor =
    institution.accent_color && institution.accent_color !== '#1E40AF'
      ? institution.accent_color
      : '#0037B0';

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(isAdmin ? 'users' : 'generator');
  const [generatorSubView, setGeneratorSubView] = useState<GeneratorSubView>('generator');
  const [activeAiModel, setActiveAiModel] = useState<string>('gemini-3.1-flash-lite');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('ks_desktop_sidebar_open');
      return saved !== 'false';
    } catch {
      return true;
    }
  });

  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [questionBanks, setQuestionBanks] = useState<QuestionBankItem[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [schoolProfile, setSchoolProfile] = useState<SchoolProfile | null>(null);
  const [userAiKey, setUserAiKey] = useState<UserAiKey | null>(null);
  const [aiKeyLoadError, setAiKeyLoadError] = useState<string | null>(null);
  const [dismissedSettingsPrompt, setDismissedSettingsPrompt] = useState(false);
  const [dismissedInstallPrompt, setDismissedInstallPrompt] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(`ks_pwa_prompt_dismissed_${session.uid}`) === '1';
    } catch {
      return false;
    }
  });
  const { isInstallable, isInstalled, isIOS } = usePWAInstall();
  const [dashboardResources, setDashboardResources] = useState<DashboardResource[]>([]);
  const [videoModal, setVideoModal] = useState<{
    title: string;
    description: string;
    url: string;
    youtubeId: string;
  } | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    setLoadingData(true);
    setLoadError(null);
    setAiKeyLoadError(null);
    try {
      const [
        fetchedSubjects,
        fetchedBanks,
        fetchedUsers,
        fetchedSchool,
        fetchedAiKey,
        fetchedResources,
      ] = await Promise.all([
        listSubjects(),
        listQuestionBanks(session.uid),
        isAdmin ? listUsers() : Promise.resolve([]),
        getSchoolProfile(session.uid).catch(() => null),
        getUserAiKey(session.uid).catch((err) => {
          setAiKeyLoadError(
            formatReadableError(err, 'Gagal memuat API Key akun dari Firestore.')
          );
          return null;
        }),
        listDashboardResources(isAdmin).catch(() => []),
      ]);
      setSubjects(fetchedSubjects);
      setQuestionBanks(fetchedBanks);
      setSchoolProfile(fetchedSchool);
      setUserAiKey(fetchedAiKey);
      setDashboardResources(fetchedResources);
      if (isAdmin) {
        setUsers(fetchedUsers);
      }
    } catch (err) {
      setLoadError(formatReadableError(err, 'Gagal memuat data ruang kerja.'));
    } finally {
      setLoadingData(false);
    }
  }, [isAdmin, session.uid]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const handleUserAiKeyChange = useCallback((next: UserAiKey | null) => {
    setUserAiKey(next);
    setAiKeyLoadError(null);
  }, []);

  const userInitial = (session.name || session.email || 'U').charAt(0).toUpperCase();
  const activeUsersCount = users.filter((u) => u.status === 'active').length;
  const pendingUsersCount = users.filter((u) => u.status === 'pending').length;
  const suspendedUsersCount = users.filter((u) => u.status === 'suspended').length;
  const totalQuestionsStored = questionBanks.reduce(
    (sum, b) => sum + (b.question_count || b.questions.length || 0),
    0
  );
  const publishedResources = dashboardResources.filter((r) => r.is_published);
  const publishedVideos = publishedResources.filter((r) => r.category === 'video');
  const publishedFreebies = publishedResources.filter((r) => r.category === 'freebie');
  const publishedProducts = publishedResources.filter((r) => r.category === 'product');
  const workspaceDisplayLabel = schoolProfile?.school_name?.trim() || 'KalamSoal';

  function selectTab(tab: WorkspaceTab) {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  }

  function toggleDesktopSidebar() {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('ks_desktop_sidebar_open', String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof LayoutGrid;
    adminOnly?: boolean;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
    { id: 'generator', label: 'Generator Soal', icon: Wand2 },
    { id: 'bank', label: 'Bank Soal', icon: FolderOpen },
    { id: 'school', label: 'Identitas Sekolah', icon: Building2 },
    { id: 'resources', label: 'Produk & Konten', icon: Package, adminOnly: true },
    { id: 'users', label: 'Pengguna', icon: Users, adminOnly: true },
    { id: 'settings', label: 'Pengaturan', icon: Settings },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);
  const mobileBottomItems: Array<{
    id: WorkspaceTab | 'more';
    label: string;
    shortLabel: string;
    icon: typeof LayoutGrid;
  }> = isAdmin
    ? [
        { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid },
        { id: 'generator', label: 'Generator Soal', shortLabel: 'Buat Soal', icon: Wand2 },
        { id: 'users', label: 'Pengguna', shortLabel: 'Pengguna', icon: Users },
        { id: 'settings', label: 'Pengaturan', shortLabel: 'Pengaturan', icon: Settings },
        { id: 'more', label: 'Menu Lainnya', shortLabel: 'Lainnya', icon: MoreHorizontal },
      ]
    : [
        { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutGrid },
        { id: 'generator', label: 'Generator Soal', shortLabel: 'Buat Soal', icon: Wand2 },
        { id: 'bank', label: 'Bank Soal', shortLabel: 'Bank Soal', icon: FolderOpen },
        { id: 'school', label: 'Identitas Sekolah', shortLabel: 'Sekolah', icon: Building2 },
        { id: 'settings', label: 'Pengaturan', shortLabel: 'Pengaturan', icon: Settings },
      ];
  const isOverflowTabActive =
    isAdmin && (activeTab === 'bank' || activeTab === 'school' || activeTab === 'resources');
  const currentMeta = TAB_META[activeTab];
  const isAiKeyConfigured = Boolean(
    userAiKey?.gemini_api_key?.trim() || userAiKey?.openai_api_key?.trim()
  );
  const canShowPwaInstall = !loadingData && !aiKeyLoadError && isAiKeyConfigured;
  const shouldShowSettingsPrompt =
    !loadingData &&
    !aiKeyLoadError &&
    !isAiKeyConfigured &&
    !dismissedSettingsPrompt &&
    activeTab !== 'settings';
  const shouldShowInstallPrompt =
    canShowPwaInstall && !dismissedInstallPrompt && !isInstalled && (isInstallable || isIOS);

  function dismissInstallPrompt() {
    setDismissedInstallPrompt(true);
    try {
      window.localStorage.setItem(`ks_pwa_prompt_dismissed_${session.uid}`, '1');
    } catch {
      // Ignore storage write errors
    }
  }

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full bg-white border-r border-[#C4C5D7]/80 shadow-[6px_0_24px_-14px_rgba(26,27,35,0.12)] w-64 p-4">
      <div className="flex flex-col gap-6 min-h-0">
        {/* Brand Lockup */}
        <div className="flex items-center justify-between gap-2 px-2 pt-1 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl text-white shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              <BookOpen className="w-4 h-4" />
            </span>
            <div className="flex flex-col min-w-0">
              <span className="text-base font-bold tracking-tight text-[#1A1B23] truncate leading-tight">
                KalamSoal
              </span>
              <span className="text-xs text-[#434655] truncate">
                AI Question Generator
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1.5 text-[#434655] hover:text-[#1A1B23] rounded-lg cursor-pointer"
            aria-label="Tutup menu samping"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Menu Utama */}
        <div className="flex-1 overflow-y-auto space-y-5">
          <nav aria-label="Menu Workspace" className="flex flex-col gap-1">
            <span className="px-3 pb-1 text-xs font-medium text-[#434655]">
              Menu Utama
            </span>

            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  style={isActive ? { backgroundColor: accentColor } : undefined}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full px-3 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-3 transition-all whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'text-white shadow-[0_6px_14px_-4px_rgba(0,55,176,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]'
                      : 'text-[#434655] hover:bg-[#F3F2FE] hover:text-[#1A1B23]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Install & Logout Footer */}
      <div className="pt-3 border-t border-[#C4C5D7]/80 shrink-0 space-y-2">
        {canShowPwaInstall && <PWAInstallButton variant="sidebar" accentColor={accentColor} />}
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-[#BA1A1A] hover:bg-[#FFDAD6]/60 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8FF] text-[#1A1B23] flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-hidden={!desktopSidebarOpen}
        className={`hidden lg:block sticky top-0 h-screen shrink-0 transition-[width] duration-200 overflow-hidden ${
          desktopSidebarOpen ? 'w-64' : 'w-0'
        }`}
      >
        <div
          className={`w-64 h-full transition-opacity duration-150 ${
            desktopSidebarOpen ? 'opacity-100' : 'opacity-0 pointer-events-none invisible'
          }`}
        >
          {sidebarContent}
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#1A1B23]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="bg-white/95 backdrop-blur-xs border-b border-[#C4C5D7]/80 shadow-[0_4px_18px_-10px_rgba(26,27,35,0.1)] sticky top-0 z-30">
          <div className="px-4 sm:px-6 py-2.5 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-3">
            {/* Top Row: Menu + Stacked Title & Breadcrumb + Mobile/Non-generator Profile */}
            <div className="flex items-center justify-between gap-3 min-w-0 flex-1">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden p-2 -ml-2 text-[#434655] hover:text-[#1A1B23] hover:bg-[#F3F2FE] rounded-xl cursor-pointer shrink-0"
                  aria-label="Buka menu navigasi"
                >
                  <Menu className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={toggleDesktopSidebar}
                  className="hidden lg:inline-flex items-center justify-center p-2 -ml-2 text-[#434655] hover:text-[#1A1B23] hover:bg-[#F3F2FE] rounded-xl cursor-pointer shrink-0 transition-colors"
                  aria-label={
                    desktopSidebarOpen ? 'Sembunyikan menu samping' : 'Tampilkan menu samping'
                  }
                  title={
                    desktopSidebarOpen ? 'Sembunyikan menu samping' : 'Tampilkan menu samping'
                  }
                >
                  {desktopSidebarOpen ? (
                    <PanelLeftClose className="w-5 h-5" />
                  ) : (
                    <PanelLeftOpen className="w-5 h-5" />
                  )}
                </button>

                <div className="flex flex-col min-w-0">
                  <h1 className="text-base sm:text-xl font-bold tracking-tight text-[#1A1B23] truncate leading-tight">
                    {currentMeta.title}
                  </h1>
                  {activeTab === 'generator' ? (
                    <span className="font-mono text-[11px] font-medium text-[#15803D] truncate mt-0.5">
                      {activeAiModel}
                    </span>
                  ) : (
                    <span className="text-[11px] sm:text-xs text-[#434655] truncate mt-0.5">
                      {workspaceDisplayLabel} · {currentMeta.breadcrumb}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                {canShowPwaInstall && (
                  <PWAInstallButton variant="header" accentColor={accentColor} />
                )}
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  aria-label="Profil akun dan menu"
                  className={`flex items-center gap-2.5 shrink-0 cursor-pointer lg:cursor-default ${
                    activeTab === 'generator' ? 'lg:hidden' : ''
                  }`}
                >
                  <div className="hidden sm:block text-right min-w-0">
                    <div className="text-xs font-semibold text-[#1A1B23] truncate max-w-44">
                      {session.name}
                    </div>
                    <div className="text-[11px] text-[#434655] truncate max-w-44">
                      {isAdmin ? 'Administrator' : 'Pengguna Aktif'}
                    </div>
                  </div>
                  <div
                    className="w-9 h-9 rounded-full text-white font-semibold text-sm flex items-center justify-center shrink-0"
                    style={{ backgroundColor: accentColor }}
                  >
                    {userInitial}
                  </div>
                </button>
              </div>
            </div>

            {activeTab === 'generator' && (
              <div
                role="tablist"
                aria-label="Mode Generator"
                className="w-full lg:w-auto flex flex-wrap sm:inline-flex p-1 rounded-2xl sm:rounded-full bg-[#EDEDF9] border border-[#C4C5D7] gap-1 shrink-0"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={generatorSubView === 'generator'}
                  onClick={() => setGeneratorSubView('generator')}
                  className={`flex-1 sm:flex-initial justify-center px-2.5 sm:px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    generatorSubView === 'generator'
                      ? 'bg-white text-[#0037B0]'
                      : 'text-[#434655] hover:text-[#1A1B23]'
                  }`}
                >
                  <Wand2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Buat Soal AI</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={generatorSubView === 'usage'}
                  onClick={() => setGeneratorSubView('usage')}
                  className={`flex-1 sm:flex-initial justify-center px-2.5 sm:px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    generatorSubView === 'usage'
                      ? 'bg-white text-[#0037B0]'
                      : 'text-[#434655] hover:text-[#1A1B23]'
                  }`}
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>Riwayat</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={generatorSubView === 'config'}
                  onClick={() => setGeneratorSubView('config')}
                  className={`flex-1 sm:flex-initial justify-center px-2.5 sm:px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                    generatorSubView === 'config'
                      ? 'bg-white text-[#0037B0]'
                      : 'text-[#434655] hover:text-[#1A1B23]'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                  <span>Pengaturan Model</span>
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Viewport Canvas */}
        <main className="flex-1 p-4 pb-24 sm:p-6 sm:pb-24 lg:pb-6">
          <div
            className={`${
              activeTab === 'settings' && isAdmin ? 'max-w-6xl' : 'max-w-5xl'
            } mx-auto flex flex-col gap-6`}
          >
            {loadError && (
              <div
                role="alert"
                className="px-4 py-3 text-xs text-[#BA1A1A] bg-[#FFDAD6]/40 border border-[#BA1A1A]/30 rounded-xl"
              >
                {loadError}
              </div>
            )}

            {loadingData ? (
              <div className="space-y-4">
                <div className="h-24 bg-white border border-[#C4C5D7] rounded-2xl animate-pulse" />
                <div className="h-72 bg-white border border-[#C4C5D7] rounded-2xl animate-pulse" />
              </div>
            ) : activeTab === 'dashboard' ? (
              <div className="space-y-5 sm:space-y-6">
                {/* Modern Welcome Banner */}
                <div className="surface-card rounded-2xl p-5 sm:p-7 relative overflow-hidden">
                  <div className="space-y-1.5 relative z-10 min-w-0">
                    {schoolProfile?.school_name?.trim() && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F3F2FE] border border-[#C4C5D7] text-[11px] font-semibold text-[#0037B0]">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{schoolProfile.school_name.trim()}</span>
                      </span>
                    )}
                    <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-[#1A1B23]">
                      Selamat Datang, {session.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#434655] max-w-2xl leading-relaxed">
                      Susun paket soal ujian, kelola identitas sekolah untuk kop naskah Word (.docx),
                      serta akses panduan dan bonus materi dari satu ruang kerja.
                    </p>
                  </div>
                </div>

                {/* Modern 4-Card KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#434655] leading-snug">
                        Paket Soal Tersimpan
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 sm:mt-2 tabular-nums">
                        {questionBanks.length}
                      </div>
                      <div className="text-[11px] text-[#434655] mt-1">Arsip Bank Soal Anda</div>
                    </div>
                    <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#F3F2FE] border border-[#C4C5D7]/80 text-[#0037B0] inline-flex items-center justify-center shrink-0">
                      <FolderOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                  </div>

                  <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#434655] leading-snug">
                        Total Butir Soal
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 sm:mt-2 tabular-nums">
                        {totalQuestionsStored}
                      </div>
                      <div className="text-[11px] text-[#434655] mt-1">Siap ekspor .docx</div>
                    </div>
                    <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-amber-50 border border-amber-200/80 text-[#EA580C] inline-flex items-center justify-center shrink-0">
                      <Wand2 className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                  </div>

                  <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#434655] leading-snug">
                        Mata Pelajaran
                      </div>
                      <div className="text-2xl sm:text-3xl font-bold text-[#1A1B23] mt-1.5 sm:mt-2 tabular-nums">
                        {subjects.length}
                      </div>
                      <div className="text-[11px] text-[#434655] mt-1">Katalog aktif</div>
                    </div>
                    <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-[#EDEDF9] border border-[#C4C5D7]/80 text-[#0037B0] inline-flex items-center justify-center shrink-0">
                      <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
                    </span>
                  </div>

                  <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 hover:-translate-y-0.5 transition-transform">
                    {isAdmin ? (
                      <>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655] leading-snug">
                            Pengguna Aktif
                          </div>
                          <div className="text-2xl sm:text-3xl font-bold text-[#15803D] mt-1.5 sm:mt-2 tabular-nums">
                            {activeUsersCount}
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1 tabular-nums">
                            {pendingUsersCount > 0 ? `${pendingUsersCount} menunggu · ` : ''}
                            {suspendedUsersCount} ditangguhkan
                          </div>
                        </div>
                        <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#15803D] inline-flex items-center justify-center shrink-0">
                          <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#434655] leading-snug">
                            Identitas Sekolah
                          </div>
                          <div
                            className={`text-lg sm:text-xl font-bold mt-1.5 sm:mt-2 truncate ${
                              schoolProfile?.school_name ? 'text-[#15803D]' : 'text-[#B45309]'
                            }`}
                          >
                            {schoolProfile?.school_name ? 'Lengkap' : 'Belum Diisi'}
                          </div>
                          <div className="text-[11px] text-[#434655] mt-1 truncate">
                            {schoolProfile?.school_name || 'Untuk Kop Naskah Word'}
                          </div>
                        </div>
                        <span className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[#15803D] inline-flex items-center justify-center shrink-0">
                          <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
                        </span>
                      </>
                    )}
                  </div>
                </div>

                {/* Recent Question Banks */}
                <div className="surface-card rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-[#1A1B23]">Paket Soal Terbaru Anda</h3>
                    <button
                      type="button"
                      onClick={() => selectTab('bank')}
                      className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                    >
                      Lihat Semua
                    </button>
                  </div>

                  {questionBanks.length === 0 ? (
                    <div className="p-6 sm:p-8 text-center text-sm text-[#434655]">
                      Belum ada paket soal tersimpan. Mulai buat soal pertama Anda di menu{' '}
                      <button
                        type="button"
                        onClick={() => selectTab('generator')}
                        className="font-semibold text-[#0037B0] hover:underline cursor-pointer"
                      >
                        Generator Soal
                      </button>
                      .
                    </div>
                  ) : (
                    <div className="divide-y divide-[#C4C5D7]/70">
                      {questionBanks.slice(0, 5).map((bank) => (
                        <div
                          key={bank.bank_id}
                          className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F3F2FE]/60 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#1A1B23] truncate">
                              {bank.topic}
                            </div>
                            <div className="text-xs text-[#434655] tabular-nums mt-0.5">
                              {bank.subject_name} · {bank.level} · {bank.question_type} ·{' '}
                              {bank.question_count} soal
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => selectTab('bank')}
                            className="px-3.5 py-1.5 text-xs font-semibold text-[#1A1B23] bg-[#F3F2FE] border border-[#C4C5D7] hover:border-[#0037B0] rounded-full inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Buka
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Published Video Panduan */}
                {publishedVideos.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <PlayCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                          Video Panduan
                        </h3>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => selectTab('resources')}
                          className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                        >
                          Kelola Konten
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {publishedVideos.map((item) => {
                        const ytId = extractYouTubeVideoId(item.url);
                        const safeHref = /^https?:\/\/.+/i.test(item.url) ? item.url : '#';
                        const thumb =
                          item.thumbnail_url && /^https?:\/\/.+/i.test(item.thumbnail_url)
                            ? item.thumbnail_url
                            : ytId
                              ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
                              : '';

                        return (
                          <article
                            key={item.resource_id}
                            className="surface-card rounded-2xl overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 transition-transform"
                          >
                            <div>
                              <div className="relative aspect-video bg-[#1A1B23] overflow-hidden">
                                {thumb ? (
                                  <img
                                    src={thumb}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center bg-[#F3F2FE] text-rose-600">
                                    <PlayCircle className="w-10 h-10" />
                                  </div>
                                )}
                                {ytId && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setVideoModal({
                                        title: item.title,
                                        description: item.description,
                                        url: safeHref,
                                        youtubeId: ytId,
                                      })
                                    }
                                    aria-label={`Putar video ${item.title}`}
                                    className="absolute inset-0 bg-[#1A1B23]/25 hover:bg-[#1A1B23]/40 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <span className="w-12 h-12 rounded-full bg-white/95 text-rose-600 flex items-center justify-center shadow-lg">
                                      <Play className="w-5 h-5 fill-current ml-0.5" />
                                    </span>
                                  </button>
                                )}
                              </div>

                              <div className="p-4 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-rose-50 border border-rose-200 text-rose-700">
                                    Video Panduan
                                  </span>
                                  {item.badge_text && (
                                    <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#F3F2FE] border border-[#C4C5D7] text-[#434655]">
                                      {item.badge_text}
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-sm font-semibold text-[#1A1B23] leading-snug">
                                  {item.title}
                                </h4>
                                {item.description && (
                                  <p className="text-xs text-[#434655] line-clamp-2 leading-relaxed">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="px-4 pb-4 pt-1 flex items-center gap-2">
                              {ytId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVideoModal({
                                      title: item.title,
                                      description: item.description,
                                      url: safeHref,
                                      youtubeId: ytId,
                                    })
                                  }
                                  style={{ backgroundColor: accentColor }}
                                  className="flex-1 justify-center px-4 py-2 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95"
                                >
                                  <Play className="w-3.5 h-3.5" />
                                  <span>{item.cta_label || 'Tonton Video'}</span>
                                </button>
                              ) : (
                                <a
                                  href={safeHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ backgroundColor: accentColor }}
                                  className="flex-1 justify-center px-4 py-2 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:opacity-95"
                                >
                                  <span>{item.cta_label || 'Tonton Video'}</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Published Freebees */}
                {publishedFreebies.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Gift className="w-4 h-4 text-emerald-700 shrink-0" />
                        <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                          Freebee &amp; Bonus Gratis
                        </h3>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => selectTab('resources')}
                          className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                        >
                          Kelola Konten
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {publishedFreebies.map((item) => {
                        const safeHref = /^https?:\/\/.+/i.test(item.url) ? item.url : '#';
                        const hasThumb =
                          item.thumbnail_url && /^https?:\/\/.+/i.test(item.thumbnail_url);

                        return (
                          <article
                            key={item.resource_id}
                            className="surface-card rounded-2xl overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 transition-transform"
                          >
                            <div>
                              {hasThumb && (
                                <div className="aspect-[16/9] bg-[#F3F2FE] overflow-hidden border-b border-[#C4C5D7]/60">
                                  <img
                                    src={item.thumbnail_url}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              <div className="p-4 sm:p-5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-semibold rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700">
                                    <Gift className="w-3 h-3" />
                                    {item.badge_text || 'Gratis'}
                                  </span>
                                </div>
                                <h4 className="text-sm font-semibold text-[#1A1B23] leading-snug">
                                  {item.title}
                                </h4>
                                {item.description && (
                                  <p className="text-xs text-[#434655] leading-relaxed line-clamp-3">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1">
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="w-full justify-center px-4 py-2 rounded-full text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 inline-flex items-center gap-1.5 transition-colors"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{item.cta_label || 'Ambil Freebee'}</span>
                                <ExternalLink className="w-3 h-3 opacity-70" />
                              </a>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Published Products */}
                {publishedProducts.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-[#0037B0] shrink-0" />
                        <h3 className="text-sm sm:text-base font-semibold text-[#1A1B23]">
                          Produk &amp; Rekomendasi
                        </h3>
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => selectTab('resources')}
                          className="text-xs font-semibold text-[#0037B0] hover:underline cursor-pointer"
                        >
                          Kelola Konten
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {publishedProducts.map((item) => {
                        const safeHref = /^https?:\/\/.+/i.test(item.url) ? item.url : '#';
                        const hasThumb =
                          item.thumbnail_url && /^https?:\/\/.+/i.test(item.thumbnail_url);

                        return (
                          <article
                            key={item.resource_id}
                            className="surface-card rounded-2xl overflow-hidden flex flex-col justify-between hover:-translate-y-0.5 transition-transform"
                          >
                            <div>
                              {hasThumb && (
                                <div className="aspect-[16/9] bg-[#F3F2FE] overflow-hidden border-b border-[#C4C5D7]/60">
                                  <img
                                    src={item.thumbnail_url}
                                    alt={item.title}
                                    className="w-full h-full object-cover"
                                  />
                                </div>
                              )}
                              <div className="p-4 sm:p-5 space-y-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-[#F3F2FE] border border-[#C4C5D7] text-[#0037B0]">
                                    Produk
                                  </span>
                                  {item.badge_text && (
                                    <span className="px-2 py-0.5 text-[11px] font-semibold rounded-md bg-amber-50 border border-amber-200 text-amber-800">
                                      {item.badge_text}
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-sm font-semibold text-[#1A1B23] leading-snug">
                                  {item.title}
                                </h4>
                                {item.description && (
                                  <p className="text-xs text-[#434655] leading-relaxed line-clamp-3">
                                    {item.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-1">
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ backgroundColor: accentColor }}
                                className="w-full justify-center px-4 py-2 rounded-full text-xs font-semibold text-white inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity"
                              >
                                <span>{item.cta_label || 'Lihat Produk'}</span>
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {isAdmin && publishedResources.length === 0 && (
                  <div className="surface-card rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F3F2FE]/60">
                    <div className="space-y-0.5">
                      <div className="text-sm font-semibold text-[#1A1B23]">
                        Tampilkan Produk, Video Panduan &amp; Freebee di Dashboard Pengguna
                      </div>
                      <p className="text-xs text-[#434655]">
                        Tambahkan katalog produk, video tutorial YouTube, atau file gratis agar
                        otomatis muncul di Dashboard seluruh pengguna.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab('resources')}
                      className="px-4 py-2 rounded-full text-xs font-semibold text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Tambah Konten Sekarang
                    </button>
                  </div>
                )}
              </div>
            ) : activeTab === 'generator' || activeTab === 'bank' ? (
              <AiQuestionGenerator
                session={session}
                institution={institution}
                schoolProfile={schoolProfile}
                subjects={subjects}
                questionBanks={questionBanks}
                activeViewTab={activeTab}
                subView={generatorSubView}
                initialUserAiKey={userAiKey}
                onUserAiKeyChange={handleUserAiKeyChange}
                onChangeSubView={setGeneratorSubView}
                onActiveModelChange={setActiveAiModel}
                onChangeViewTab={(tab) => selectTab(tab)}
                onRefreshData={refreshData}
              />
            ) : activeTab === 'school' ? (
              <SchoolProfilePanel
                session={session}
                accentColor={accentColor}
                schoolProfile={schoolProfile}
                onSaved={(saved) => setSchoolProfile(saved)}
              />
            ) : activeTab === 'resources' && isAdmin ? (
              <AdminResourcesPanel
                session={session}
                accentColor={accentColor}
                resources={dashboardResources}
                onRefreshData={refreshData}
              />
            ) : activeTab === 'settings' ? (
              <div
                className={
                  isAdmin
                    ? 'grid grid-cols-1 lg:grid-cols-2 gap-6 items-start'
                    : 'space-y-6'
                }
              >
                <UserSettingsPanel
                  session={session}
                  accentColor={accentColor}
                  userAiKey={userAiKey}
                  loadError={aiKeyLoadError}
                  onSaved={handleUserAiKeyChange}
                />

                {isAdmin && (
                  <AdminUserPanel
                    session={session}
                    institution={institution}
                    users={users}
                    mode="settings"
                    onRefreshData={refreshData}
                    onInstitutionUpdated={onInstitutionUpdated}
                  />
                )}
              </div>
            ) : activeTab === 'users' && isAdmin ? (
              <AdminUserPanel
                session={session}
                institution={institution}
                users={users}
                mode="users"
                onRefreshData={refreshData}
                onInstitutionUpdated={onInstitutionUpdated}
              />
            ) : null}
          </div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Navigasi Bawah"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#C4C5D7]/80 shadow-[0_-6px_20px_-10px_rgba(26,27,35,0.14)]"
      >
        <div className="grid grid-cols-5 items-stretch max-w-lg mx-auto">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const isItemActive =
              item.id === 'more' ? isOverflowTabActive || mobileMenuOpen : activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'more') {
                    setMobileMenuOpen(true);
                  } else {
                    selectTab(item.id);
                  }
                }}
                aria-label={item.label}
                aria-current={item.id !== 'more' && isItemActive ? 'page' : undefined}
                style={isItemActive ? { color: accentColor } : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[56px] px-1 py-1.5 text-[10px] font-semibold transition-colors cursor-pointer ${
                  isItemActive ? '' : 'text-[#434655] hover:text-[#1A1B23]'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={isItemActive ? { backgroundColor: accentColor } : undefined}
                  className={`absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-7 rounded-b-full transition-opacity ${
                    isItemActive ? 'opacity-100' : 'opacity-0'
                  }`}
                />
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Inline YouTube Video Player Modal */}
      {videoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="video-modal-title"
          className="fixed inset-0 z-50 bg-[#1A1B23]/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl w-full max-w-3xl overflow-hidden bg-white">
            <div className="px-4 sm:px-6 py-3.5 border-b border-[#C4C5D7] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <PlayCircle className="w-4 h-4 text-rose-600 shrink-0" />
                <h3
                  id="video-modal-title"
                  className="text-sm sm:text-base font-semibold text-[#1A1B23] truncate"
                >
                  {videoModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVideoModal(null)}
                aria-label="Tutup pemutar video"
                className="p-1.5 rounded-lg text-[#434655] hover:text-[#1A1B23] hover:bg-[#F3F2FE] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="aspect-video bg-black">
              <iframe
                src={`https://www.youtube.com/embed/${videoModal.youtubeId}?autoplay=1`}
                title={videoModal.title}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            <div className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F3F2FE]/60">
              <p className="text-xs text-[#434655] line-clamp-2">
                {videoModal.description || 'Video panduan penggunaan KalamSoal.'}
              </p>
              <a
                href={videoModal.url}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#0037B0] bg-white border border-[#C4C5D7] hover:border-[#0037B0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto"
              >
                <span>Buka di YouTube</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
      {/* Onboarding Settings Prompt Popup */}
      {shouldShowSettingsPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="settings-prompt-title"
          className="fixed inset-0 z-50 bg-[#1A1B23]/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="surface-card rounded-2xl w-full max-w-md bg-white overflow-hidden">
            <div className="px-5 py-4 bg-[#F3F2FE] border-b border-[#C4C5D7] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-xl bg-white border border-[#C4C5D7] text-[#0037B0] inline-flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </span>
                <h3
                  id="settings-prompt-title"
                  className="text-sm sm:text-base font-bold text-[#1A1B23]"
                >
                  Masukkan API Key Gemini / OpenAI
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDismissedSettingsPrompt(true)}
                aria-label="Tutup pemberitahuan API Key"
                className="p-1.5 rounded-lg text-[#434655] hover:text-[#1A1B23] hover:bg-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-xs sm:text-sm text-[#434655] leading-relaxed">
                Akun <strong>{session.name}</strong> belum mengatur API Key AI pribadi. Silakan
                masukkan <strong>API Key Gemini</strong> atau <strong>OpenAI</strong> Anda pada
                halaman <strong>Pengaturan</strong> agar fitur generator soal AI siap digunakan
                kapan saja.
              </p>

              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 flex items-start gap-2.5 text-xs text-emerald-900 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Dijamin aman &amp; privat:</strong> API Key hanya tersimpan khusus di akun
                  Anda sendiri, tidak dapat dilihat pengguna lain maupun admin, dan tetap aman
                  tersimpan setelah logout.
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setDismissedSettingsPrompt(true)}
                  className="px-4 py-2 rounded-full text-xs font-semibold text-[#434655] bg-[#F3F2FE] border border-[#C4C5D7] hover:text-[#1A1B23] cursor-pointer"
                >
                  Nanti Saja
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedSettingsPrompt(true);
                    selectTab('settings');
                  }}
                  style={{ backgroundColor: accentColor }}
                  className="px-5 py-2 rounded-full text-xs font-semibold text-white btn-3d-primary hover:opacity-95 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Atur API Key Sekarang</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* PWA Install Prompt Popup (Only for registered active users with configured API Key) */}
      <PWAInstallPromptModal
        open={shouldShowInstallPrompt}
        accentColor={accentColor}
        userName={session.name}
        onDismiss={dismissInstallPrompt}
      />
    </div>
  );
}
