import { useState, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import Sidebar from './components/Sidebar';
import MobileNav from './components/MobileNav';
import MobileBackBar from './components/MobileBackBar';
import { useAppData } from './hooks/useAppData';
import { useCRMData } from './hooks/useCRMData';
import { useAuth, AuthProvider, canAccess, isReadOnlyRole } from './lib/auth';
import { READONLY_EVENT, READONLY_MESSAGE } from './lib/writeGuard';
import type { Page, Client, LaborHistoryEntry, ClientManagerHistory, MarketZone, FinanceRecord, CRMProduct, CRMDeal as CRMDealType, CRMActivity } from './lib/types';
import { usePersistedState } from './hooks/usePersistedState';
import { useKeepPopoversOnScreen } from './hooks/useKeepPopoversOnScreen';
import { latestLaborEntry } from './lib/format';
import { shortId, expandId } from './hooks/useHashSubRoute';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Clients from './pages/Clients';
import ClientDetail from './pages/ClientDetail';
import Branches from './pages/Branches';
import Finance from './pages/Finance';
import Market from './pages/Market';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import type { HistoryTab } from './pages/History';
import { LEGACY_SETTINGS_PAGES } from './lib/settingsSections';
import ExecOverview from './pages/ExecOverview';
import DataGuardLoginAlert from './components/DataGuardLoginAlert';
import StampAlertWatcher from './components/StampAlertWatcher';
import CRMDash from './pages/CRMDash';
import CRMBoard from './pages/CRMBoard';
import CRMLeads from './pages/CRMLeads';
import CRMProds from './pages/CRMProds';
import CRMDeal from './pages/CRMDeal';
import CRMPipeline from './pages/CRMPipeline';
import Workspace from './pages/Workspace';
import Loans from './pages/Loans';
import Recruit from './pages/Recruit';
import SharedCostPlan from './pages/SharedCostPlan';
import { parseShareHash } from './lib/costPlan/api';
import { parseApplyHash } from './lib/recruit/publicLink';
import { parseSurveyShareHash } from './lib/kcnSurvey/share';
import { RECRUIT_ENABLED } from './lib/featureFlags';
import UpcomingDatesReminder from './components/contacts/UpcomingDatesReminder';
import QuickNotesDock from './components/quickNotes/QuickNotesDock';
import { CskhQuickButton } from './components/workspace/CskhQuickButton';
import CareAutomationRunner from './modules/cskh/CareAutomationRunner';
import LaborReminderRunner from './pages/market/sources/LaborReminderRunner';
import SessionGate from './components/session/SessionGate';
import ModuleKeys from './components/shortcuts/ModuleKeys';
import LockScreen from './components/shortcuts/LockScreen';
import ReleaseUpdatePrompt from './components/ReleaseUpdatePrompt';
import { VoiceRecorderProvider } from './components/voice/VoiceRecorderProvider';
import { OFFICE_PAGES, isOfficePage } from './modules/office-rental/pages';
import DailyAttentionAlert from './components/DailyAttentionAlert';
import { pageTitle } from './lib/pageTitle';
import { CSKH_OPEN_KEY } from './lib/laborSources/api';
import { CARD, BTN_PRIMARY, BTN_SECONDARY } from './components/workspace/wsTheme';

// Văn phòng Orient: tải bundle riêng khi mở (nhân viên không phải admin không bao giờ tải)
const OfficeRental = lazy(() => import('./modules/office-rental'));
// Pháp lý (Workspace → nút "Pháp lý"): bundle riêng, chỉ tải khi mở
const Legal = lazy(() => import('./pages/Legal'));
// Form ứng tuyển công khai (#/apply/<mã>) — người ngoài mở, không cần đăng nhập
const PublicApply = lazy(() => import('./pages/PublicApply'));
// Link chia sẻ Khảo sát KCN (#/ks/<mã>) — người ngoài xem bằng mã 4 số, không cần đăng nhập
const SharedSurvey = lazy(() => import('./pages/SharedSurvey'));

/** Trang Mạng lưới Sale cũ — nay là tệp Sale trong CSKH (#/crm-leads/sale). */
const LEGACY_SALE_PAGE = 'crm-sales';

/** Tuyển dụng đang tắt (featureFlags.ts): link cũ #/recruit/… và form ứng tuyển #/apply/… quay về Dashboard. */
const readApplyLink = (hash: string) => (RECRUIT_ENABLED ? parseApplyHash(hash) : null);

const PAGES: Page[] = ['dashboard', 'overview', 'clients', 'client-detail', 'branches', 'finance', 'market', 'reports', 'crm-dash', 'crm-board', 'crm-leads', 'crm-prods', 'crm-deal', 'crm-pipeline', 'settings', 'workspace', 'loans', 'legal', ...(RECRUIT_ENABLED ? ['recruit' as Page] : []), ...OFFICE_PAGES];

function Toast({ message }: { message: string }) {
  if (!message) return null;
  // Mobile: nằm giữa, phía trên thanh điều hướng dưới (không bị che/đè lên nút).
  return <div className="fixed left-4 right-4 bottom-[calc(68px+env(safe-area-inset-bottom))] text-center md:text-left md:left-auto md:right-6 md:bottom-6 bg-[#1D1D1F]/90 backdrop-blur-xl text-white px-4 py-2.5 rounded-[12px] text-[13px] z-[90] shadow-[0_12px_32px_-6px_rgba(0,0,0,0.3)]">{message}</div>;
}

function AppInner() {
  const { user, loading: authLoading, logout, rolePermissions } = useAuth();
  // Menu thả xuống bị lòi ra ngoài mép màn hình (điện thoại) → tự dịch vào trong
  useKeepPopoversOnScreen();

  // Link chia sẻ "Phương án giá" (#/p/<mã>) — mở được KHÔNG cần đăng nhập, chỉ cần mã 4 số.
  // Khi đang ở link này thì không nạp dữ liệu toàn app (người ngoài không có quyền).
  const [shareCode, setShareCode] = useState<string | null>(() => parseShareHash(window.location.hash));
  // Link ứng tuyển (#/apply/<mã>[/<id CTV>]) — cũng mở không cần đăng nhập, không nạp dữ liệu app
  const [applyLink, setApplyLink] = useState(() => readApplyLink(window.location.hash));
  // Link chia sẻ Khảo sát KCN (#/ks/<mã>) — cũng không cần đăng nhập, không nạp dữ liệu app
  const [surveyShare, setSurveyShare] = useState<string | null>(() => parseSurveyShareHash(window.location.hash));
  useEffect(() => {
    const sync = () => { setShareCode(parseShareHash(window.location.hash)); setApplyLink(readApplyLink(window.location.hash)); setSurveyShare(parseSurveyShareHash(window.location.hash)); };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);

  const {
    clients, setClients,
    laborHistory, setLaborHistory,
    managerHistory, setManagerHistory,
    finance, setFinance,
    marketSurveys, competitors, marketZones, setMarketZones, marketLeads,
    loading, error,
    loadClients, loadFinance, loadMarket,
  } = useAppData(!!user && !shareCode && !applyLink && !surveyShare);

  const {
    leads,
    products, setProducts,
    deals, setDeals,
    activities, setActivities,
    pipeline,
    reloadPipeline,
  } = useCRMData(!!user && !shareCode && !applyLink && !surveyShare);

  function parseHash(): Page {
    const parts = window.location.hash.replace('#/', '').split('/');
    // Mạng lưới Sale đã gộp vào CSKH thành tệp Sale (31/10/2026): link cũ #/crm-sales/<tab> → #/crm-leads/sale/<tab>
    if (parts[0] === LEGACY_SALE_PAGE) {
      window.history.replaceState(null, '', `#/crm-leads/sale${parts[1] ? `/${parts[1]}` : ''}`);
      return 'crm-leads';
    }
<<<<<<< HEAD
    // Lịch sử / Phân quyền / Users nay là các mục trong Cài đặt
    if (LEGACY_SETTINGS_PAGES[parts[0]]) {
      window.history.replaceState(null, '', `#/settings/${LEGACY_SETTINGS_PAGES[parts[0]]}`);
      return 'settings';
=======
    // Link từ app Tony (tonydung.vn): #/crm-leads/nguoi/<id> → mở CSKH rồi bật hồ sơ người đó.
    // Nhớ qua sessionStorage nên chưa đăng nhập thì đăng nhập xong vẫn mở đúng người.
    if (parts[0] === 'crm-leads' && parts[1] === 'nguoi') {
      if (parts[2]) try { sessionStorage.setItem(CSKH_OPEN_KEY, JSON.stringify({ space: 'client', contactId: parts[2] })); } catch { /* bỏ qua */ }
      window.history.replaceState(null, '', '#/crm-leads/matrix');
      return 'crm-leads';
>>>>>>> dc756d53be0186b2ae1feab220a162e724525805
    }
    if (!RECRUIT_ENABLED && (parts[0] === 'recruit' || parts[0] === 'apply')) {
      window.history.replaceState(null, '', '#/dashboard');
      return 'dashboard';
    }
    const h = parts[0];
    return h && PAGES.includes(h as Page) ? (h as Page) : 'dashboard';
  }

  const [page, setPageRaw] = useState<Page>(() => {
    const fromHash = window.location.hash.length > 2 ? parseHash() : null;
    if (fromHash) return fromHash;
    const saved = localStorage.getItem('lgvn_page');
    if (saved === LEGACY_SALE_PAGE) {
      window.history.replaceState(null, '', '#/crm-leads/sale');
      return 'crm-leads';
    }
    if (saved && LEGACY_SETTINGS_PAGES[saved]) {
      window.history.replaceState(null, '', `#/settings/${LEGACY_SETTINGS_PAGES[saved]}`);
      return 'settings';
    }
    return saved && PAGES.includes(saved as Page) ? (saved as Page) : 'dashboard';
  });

  const skipHashSync = useRef(false);

  const setPage = useCallback((p: Page, replace = false) => {
    setPageRaw(p);
    const newHash = `#/${p}`;
    if (window.location.hash !== newHash) {
      skipHashSync.current = true;
      if (replace) {
        window.history.replaceState(null, '', newHash);
      } else {
        window.history.pushState(null, '', newHash);
      }
    }
  }, []);

  const resolveHashIds = useCallback(() => {
    const parts = window.location.hash.replace('#/', '').split('/');
    const page = parts[0];
    const sub = parts[1];
    if (page === 'client-detail' && sub) {
      const id = expandId(sub, clients) || clients.find(c => c.id === sub)?.id || null;
      if (id) setSelectedClientId(id);
    }
    if (page === 'crm-deal' && sub) {
      const id = expandId(sub, deals) || deals.find(d => d.id === sub)?.id || null;
      if (id) setSelectedDealId(id);
    }
  }, [clients, deals]);

  useEffect(() => {
    const onNav = () => {
      if (skipHashSync.current) { skipHashSync.current = false; return; }
      const p = parseHash();
      setPageRaw(p);
      resolveHashIds();
      if (p === 'finance' || p === 'workspace') loadFinance('2026-06');
      if (p === 'market') loadMarket();
    };
    window.addEventListener('popstate', onNav);
    window.addEventListener('hashchange', onNav);
    return () => { window.removeEventListener('popstate', onNav); window.removeEventListener('hashchange', onNav); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadFinance, loadMarket, resolveHashIds]);

  // CRM (hồ sơ công ty) sửa NCC/ảnh tuyển dụng của Thị trường → nạp lại để trang Thị trường không
  // giữ dữ liệu cũ rồi ghi đè lên khi bấm lưu.
  useEffect(() => {
    const onMarketChanged = () => { loadMarket(); loadClients(); };
    window.addEventListener('lgvn:market-changed', onMarketChanged);
    return () => window.removeEventListener('lgvn:market-changed', onMarketChanged);
  }, [loadMarket, loadClients]);

  useEffect(() => {
    if (!window.location.hash || window.location.hash === '#/') {
      window.history.replaceState(null, '', `#/${page}`);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { resolveHashIds(); }, [resolveHashIds]);

  const [activeRegion, setActiveRegion] = usePersistedState<string[]>('lgvn_activeRegion', ['Tất cả']);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(() => localStorage.getItem('lgvn_selectedClientId'));
  const [selectedDealId, setSelectedDealId] = useState<string | null>(() => localStorage.getItem('lgvn_selectedDealId'));

  // Persist current page/selection so a page reload (F5) returns to the same place
  useEffect(() => { localStorage.setItem('lgvn_page', page); }, [page]);
  useEffect(() => {
    if (shareCode || applyLink || surveyShare) return; // trang công khai tự đặt tiêu đề riêng
    document.title = pageTitle(page);
  }, [page, shareCode, applyLink, surveyShare]);
  useEffect(() => {
    if (selectedClientId) localStorage.setItem('lgvn_selectedClientId', selectedClientId);
    else localStorage.removeItem('lgvn_selectedClientId');
  }, [selectedClientId]);
  useEffect(() => {
    if (selectedDealId) localStorage.setItem('lgvn_selectedDealId', selectedDealId);
    else localStorage.removeItem('lgvn_selectedDealId');
  }, [selectedDealId]);

  // Load data needed by the restored page on first mount
  useEffect(() => {
    if (page === 'finance' || page === 'workspace') loadFinance('2026-06');
    if (page === 'market') loadMarket();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Guard against a restored page the current user no longer has access to
  useEffect(() => {
    if (user && rolePermissions.length && !canAccess(user.role, page, rolePermissions)) {
      // Ban Điều Hành (chỉ xem) → về trang Tổng quan; vai trò khác → Dashboard như cũ
      setPage(isReadOnlyRole(user.role) && canAccess(user.role, 'overview', rolePermissions) ? 'overview' : 'dashboard', true);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, rolePermissions]);
  const [toastMsg, setToastMsg] = useState('');
  const [toastTimer, setToastTimer] = useState<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer) clearTimeout(toastTimer);
    const t = setTimeout(() => setToastMsg(''), 2500);
    setToastTimer(t);
  }, [toastTimer]);

  // Vai trò chỉ xem bấm Lưu / Xoá ở đâu đó → lớp chặn ghi (lib/writeGuard.ts) báo 1 câu chung
  useEffect(() => {
    const onBlocked = () => toast(READONLY_MESSAGE);
    window.addEventListener(READONLY_EVENT, onBlocked);
    return () => window.removeEventListener(READONLY_EVENT, onBlocked);
  }, [toast]);

  // Popup cảnh báo dữ liệu (admin) → "Xem & khôi phục" mở Lịch sử ở tab Cảnh báo
  const [historyTab, setHistoryTab] = useState<HistoryTab | null>(null);
  const clearHistoryTab = useCallback(() => setHistoryTab(null), []);

  // Chặn mở thẳng URL #/office… khi không có quyền (chỉ admin) → về trang chính + báo.
  // (Tệp Sale trong CSKH tự chặn trong trang CSKH — xem pages/CRMLeads.tsx)
  useEffect(() => {
    if (user && isOfficePage(page) && !canAccess(user.role, page, rolePermissions)) {
      setPage('dashboard', true);
      toast('Chỉ tài khoản admin được vào Văn phòng Orient');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, user, rolePermissions]);

  // Điện thoại không có nút back của trình duyệt: trang mở bằng liên kết trong trang khác (không phải bấm
  // thanh điều hướng) nhớ trang vừa rời để hiện thanh "‹ Trang trước". Bấm thanh điều hướng thì xoá.
  const [backCtx, setBackCtx] = useState<{ from: Page; to: Page } | null>(null);
  const pageRef = useRef(page);
  pageRef.current = page;
  const rememberBack = useCallback((to: Page) => {
    const from = pageRef.current;
    setBackCtx(from === to ? null : { from, to });
  }, []);

  const goTo = useCallback((p: Page) => {
    setPage(p);
    if (p === 'finance' || p === 'workspace') loadFinance('2026-06');
    if (p === 'market') loadMarket();
  }, [setPage, loadFinance, loadMarket]);

  // Liên kết trong trang (Workspace, CRM…) → nhớ trang trước
  const navigate = useCallback((p: Page) => {
    rememberBack(p);
    goTo(p);
  }, [rememberBack, goTo]);

  // Thanh bên / thanh điều hướng dưới → chuyển mục chính, không có "trang trước"
  const navigateTop = useCallback((p: Page) => {
    setBackCtx(null);
    goTo(p);
  }, [goTo]);

  const [branchFocusRegion, setBranchFocusRegion] = useState<string | null>(null);
  const openBranch = useCallback((region: string) => {
    setBranchFocusRegion(region);
    rememberBack('branches');
    setPage('branches');
  }, [setPage, rememberBack]);

  const handleSelectClient = useCallback((id: string) => {
    setSelectedClientId(id);
    setPageRaw('client-detail');
    const sid = shortId(id);
    window.history.pushState(null, '', `#/client-detail/${sid}`);
  }, []);

  const [pipelineFocusId, setPipelineFocusId] = useState<string | null>(null);
  const openPipelineEntry = useCallback((crmId: string) => {
    setPipelineFocusId(crmId);
    rememberBack('crm-pipeline');
    setPage('crm-pipeline');
  }, [setPage, rememberBack]);
  // Mở hồ sơ công ty CRM Pipeline từ trang không có sẵn hàm này (VD Thị trường → Bản đồ → Khảo sát KCN)
  useEffect(() => {
    const onOpen = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id) openPipelineEntry(id); };
    window.addEventListener('lgvn:open-pipeline', onOpen);
    return () => window.removeEventListener('lgvn:open-pipeline', onOpen);
  }, [openPipelineEntry]);

  const handleSelectDeal = useCallback((id: string) => {
    setSelectedDealId(id);
    setPageRaw('crm-deal');
    const sid = shortId(id);
    window.history.pushState(null, '', `#/crm-deal/${sid}`);
  }, []);

  const handleClientUpdate = useCallback((updated: Client) => {
    setClients(prev => prev.map(c => c.id === updated.id ? updated : c));
  }, [setClients]);

  const handleLaborUpdate = useCallback((entry: LaborHistoryEntry) => {
    setLaborHistory(prev => {
      const arr = prev[entry.client_id] || [];
      const idx = arr.findIndex(e => e.id === entry.id);
      const newArr = idx >= 0 ? arr.map((e, i) => i === idx ? entry : e) : [...arr, entry];
      return { ...prev, [entry.client_id]: newArr };
    });
    setClients(prev => {
      const client = prev.find(c => c.id === entry.client_id);
      if (!client) return prev;
      const hist = laborHistory[entry.client_id] || [];
      const allHist = [...hist.filter(e => e.id !== entry.id), entry];
      const latest = latestLaborEntry(allHist)?.count ?? client.current_workers;
      return prev.map(c => c.id === entry.client_id ? { ...c, current_workers: latest } : c);
    });
  }, [setLaborHistory, setClients, laborHistory]);

  const handleMarketZoneAdd = useCallback((zone: MarketZone) => {
    setMarketZones(prev => [...prev, zone].sort((a, b) => a.name.localeCompare(b.name)));
  }, [setMarketZones]);

  const handleManagerHistoryAdd = useCallback((entry: ClientManagerHistory) => {
    setManagerHistory(prev => ({ ...prev, [entry.client_id]: [...(prev[entry.client_id] || []), entry] }));
  }, [setManagerHistory]);

  const handleFinanceUpdate = useCallback((rec: FinanceRecord) => {
    setFinance(prev => prev.map(r => r.id === rec.id ? rec : r));
  }, [setFinance]);

  // CRM handlers
  const handleDealActivate = useCallback((newClient: Client) => {
    setClients(prev => [...prev, newClient]);
    setSelectedClientId(newClient.id);
    setPage('client-detail');
  }, [setClients]);
  const handleProductCreate = useCallback((p: CRMProduct) => setProducts(prev => [...prev, p]), [setProducts]);
  const handleProductUpdate = useCallback((p: CRMProduct) => setProducts(prev => prev.map(x => x.id === p.id ? p : x)), [setProducts]);
  const handleProductDelete = useCallback((id: string) => setProducts(prev => prev.filter(x => x.id !== id)), [setProducts]);
  const handleDealCreate = useCallback((d: CRMDealType) => setDeals(prev => [d, ...prev]), [setDeals]);
  const handleDealUpdate = useCallback((d: CRMDealType) => {
    setDeals(prev => prev.map(x => x.id === d.id ? d : x));
    if (selectedDealId === d.id) setSelectedDealId(d.id);
  }, [setDeals, selectedDealId]);
  const handleActivityCreate = useCallback((a: CRMActivity) => setActivities(prev => [a, ...prev]), [setActivities]);

  if (shareCode) return <SharedCostPlan code={shareCode} />;
  if (surveyShare) return <Suspense fallback={null}><SharedSurvey code={surveyShare} /></Suspense>;
  if (applyLink) {
    return (
      <Suspense fallback={<div className="h-screen bg-[#F5F5F7]" />}>
        <PublicApply code={applyLink.code} refId={applyLink.ref} />
      </Suspense>
    );
  }

  if (authLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F5F5F7]">
        <div className="w-5 h-5 border-2 border-black/[0.08] border-t-[#0071E3] rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) return <Login />;

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F5F5F7]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-6 h-6 border-2 border-black/[0.08] border-t-[#0071E3] rounded-full animate-spin" />
          <div className="text-[13px] text-[#86868B]">Đang tải dữ liệu...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-screen flex items-center justify-center bg-[#F5F5F7] p-4">
        <div className={`${CARD} p-6 max-w-md text-center`}>
          <div className="text-[#D70015] text-[17px] font-semibold mb-1.5">Lỗi kết nối</div>
          <div className="text-[#6E6E73] text-[13px] mb-5">{error}</div>
          <div className="flex gap-2 justify-center">
            <button onClick={() => window.location.reload()} className={`${BTN_PRIMARY} px-4 py-2 text-[13px]`}>Thử lại</button>
            <button onClick={logout} className={`${BTN_SECONDARY} px-4 py-2 text-[13px]`}>Đăng xuất</button>
          </div>
        </div>
      </div>
    );
  }

  const selectedClient = selectedClientId ? clients.find(c => c.id === selectedClientId) || null : null;
  const selectedDeal = selectedDealId ? deals.find(d => d.id === selectedDealId) || null : null;

  return (
    // 100dvh: chiều cao viewport động — tự khớp khi thanh địa chỉ Safari ẩn/hiện; h-screen là fallback cho trình duyệt cũ
    <div className="flex h-screen overflow-hidden bg-[#F5F5F7]" style={{ height: '100dvh' }}>
      <div className="hidden md:flex shrink-0">
        <Sidebar currentPage={page} onNavigate={navigateTop} />
      </div>
      <MobileNav currentPage={page} onNavigate={navigateTop} />
      <div className="flex-1 flex flex-col overflow-hidden bg-[#F5F5F7] pt-[env(safe-area-inset-top)] pb-[calc(52px+max(6px,env(safe-area-inset-bottom)))] md:pt-0 md:pb-0">
        {backCtx && backCtx.to === page && <MobileBackBar from={backCtx.from} onBack={() => window.history.back()} />}
        {isReadOnlyRole(user.role) && (
          <div className="shrink-0 px-3 md:px-5 py-1.5 bg-[#5856D6]/[0.08] text-[#3634A3] text-[12px] flex items-center gap-1.5">
            <span className="font-semibold">Chế độ chỉ xem</span>
            <span className="text-[#3634A3]/80 truncate">· Ban Điều Hành xem số liệu tổng thể, không thêm / sửa / xoá dữ liệu</span>
          </div>
        )}
        {page === 'overview' && <ExecOverview clients={clients} pipeline={pipeline} />}
        {page === 'dashboard' && <Dashboard clients={clients} laborHistory={laborHistory} managerHistory={managerHistory} onOpenBranch={openBranch} onOpenClient={handleSelectClient} onOpenPipelineEntry={openPipelineEntry} onOpenWorkspace={() => navigate('workspace')} onClientUpdate={handleClientUpdate} />}
        {page === 'clients' && (
          <Clients
            clients={clients}
            laborHistory={laborHistory}
            activeRegion={activeRegion}
            onRegionChange={setActiveRegion}
            onSelectClient={handleSelectClient}
            onClientUpdate={handleClientUpdate}
            onLaborUpdate={handleLaborUpdate}
            onManagerHistoryAdd={handleManagerHistoryAdd}
            onReload={loadClients}
            isAdmin={user?.role === 'admin'}
            marketZones={marketZones}
            onMarketZoneAdd={handleMarketZoneAdd}
            toast={toast}
          />
        )}
        {page === 'client-detail' && selectedClient && (
          <ClientDetail
            client={selectedClient}
            laborHistory={laborHistory[selectedClient.id] || []}
            managerHistory={managerHistory[selectedClient.id] || []}
            products={products}
            onBack={() => window.history.back()}
            onClientUpdate={handleClientUpdate}
            onLaborUpdate={handleLaborUpdate}
            onManagerHistoryAdd={handleManagerHistoryAdd}
            onMarketZoneAdd={handleMarketZoneAdd}
            marketZones={marketZones}
            toast={toast}
            onOpenDeal={handleSelectDeal}
            clients={clients}
          />
        )}
        {page === 'branches' && (
          <div className="flex-1 overflow-y-auto p-3 md:p-5">
            <Branches clients={clients} toast={toast} focusRegion={branchFocusRegion} onFocusConsumed={() => setBranchFocusRegion(null)} />
          </div>
        )}
        {page === 'finance' && (
          <Finance finance={finance} clients={clients} onLoadFinance={loadFinance} onFinanceUpdate={handleFinanceUpdate} onClientUpdate={handleClientUpdate} toast={toast} />
        )}
        {page === 'market' && (
          <Market marketSurveys={marketSurveys} competitors={competitors} marketZones={marketZones} marketLeads={marketLeads} clients={clients} laborHistory={laborHistory} onRefresh={async () => { await Promise.all([loadMarket(), loadClients()]); }} toast={toast} />
        )}
        {page === 'reports' && <Reports clients={clients} laborHistory={laborHistory} />}
        {page === 'settings' && <Settings toast={toast} onReload={loadClients} historyTab={historyTab} onHistoryTabConsumed={clearHistoryTab} />}
        {page === 'loans' && <Loans toast={toast} />}
        {page === 'recruit' && user && canAccess(user.role, page, rolePermissions) && <Recruit clients={clients} toast={toast} />}
        {isOfficePage(page) && user && canAccess(user.role, page, rolePermissions) && (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center"><div className="w-5 h-5 border-2 border-black/[0.08] border-t-[#0071E3] rounded-full animate-spin" /></div>}>
            <OfficeRental page={page} toast={toast} />
          </Suspense>
        )}
        {page === 'legal' && user && canAccess(user.role, page, rolePermissions) && (
          <Suspense fallback={<div className="flex-1 flex items-center justify-center"><div className="w-5 h-5 border-2 border-black/[0.08] border-t-[#0071E3] rounded-full animate-spin" /></div>}>
            <Legal toast={toast} onBack={() => navigate('workspace')} />
          </Suspense>
        )}
        {page === 'workspace' && (
          <Workspace clients={clients} finance={finance} pipeline={pipeline} products={products} onNavigate={navigate} onClientUpdate={handleClientUpdate} toast={toast} />
        )}
        {/* CRM Module */}
        {page === 'crm-dash' && (
          <CRMDash leads={leads} activities={activities} clients={clients} pipeline={pipeline} isAdmin={user?.role === 'admin'} onNavigate={navigate} />
        )}
        {page === 'crm-board' && (
          <CRMBoard
            deals={deals} products={products}
            onDealUpdate={handleDealUpdate} onDealCreate={handleDealCreate}
            onSelectDeal={handleSelectDeal} onDealActivate={handleDealActivate}
            toast={toast}
          />
        )}
        {page === 'crm-leads' && (
          <CRMLeads clients={clients} products={products} onSelectClient={handleSelectClient} onNavigate={navigate} toast={toast} />
        )}
        {page === 'crm-prods' && (
          <CRMProds
            products={products} deals={deals}
            onProductCreate={handleProductCreate} onProductUpdate={handleProductUpdate} onProductDelete={handleProductDelete}
            toast={toast}
          />
        )}
        {page === 'crm-deal' && selectedDeal && (
          <CRMDeal
            deal={selectedDeal} leads={leads} products={products}
            activities={activities.filter(a => a.deal_id === selectedDeal.id)}
            onDealUpdate={handleDealUpdate} onActivityCreate={handleActivityCreate}
            onBack={() => window.history.back()} toast={toast}
          />
        )}
        {page === 'crm-pipeline' && (
          <CRMPipeline
            pipeline={pipeline}
            clients={clients}
            products={products}
            onRefresh={reloadPipeline}
            onDealCreate={handleDealCreate}
            toast={toast}
            focusEntryId={pipelineFocusId}
            onFocusHandled={() => setPipelineFocusId(null)}
          />
        )}
      </div>
      <Toast message={toastMsg} />
      {/* Phím tắt: giữ ⌘⌥ (Ctrl+Alt) hiện bảng chuyển mục */}
      <ModuleKeys currentPage={page} onNavigate={navigateTop} />
      {user && <UpcomingDatesReminder userId={user.id} />}
      {/* Lần mở app đầu tiên mỗi ngày: việc quá hạn / hôm nay, nhất là hợp đồng cần báo khách */}
      {user && <DailyAttentionAlert userId={user.id} clients={clients} onOpenWorkspace={() => navigateTop('workspace')} onOpenFinance={() => navigateTop('finance')} />}
      {/* Việc nhắc tự động CSKH: mỗi ngày 1 lần khi mở app, không cần mở trang CSKH */}
      {user && <CareAutomationRunner clients={clients} toast={toast} />}
      {/* Nguồn LĐ: trước mùa thực tập của trường tự tạo việc nhắc trong Workspace (mỗi ngày 1 lần) */}
      {user && <LaborReminderRunner toast={toast} />}
      {/* Ghi chú nhanh: dải thẻ dính mép phải trên mọi trang (ghi chú riêng từng người + ghi âm cuộc họp) */}
      {user && <QuickNotesDock userId={user.id} />}
      {/* Nút cuốn sổ "Ghi nhanh khách" (trên chuông) — mọi trang, ai có quyền CSKH */}
      {user && canAccess(user.role, 'crm-leads', rolePermissions) && <CskhQuickButton clients={clients} toast={toast} onNavigate={navigate} />}
      {/* Admin: cảnh báo nhân viên xoá nhiều / sửa hàng loạt (migration 218) — hiện khi đăng nhập */}
      {user.role === 'admin' && canAccess(user.role, 'history', rolePermissions) && (
        <DataGuardLoginAlert onOpenAlerts={() => { setHistoryTab('alerts'); setBackCtx(null); setPageRaw('settings'); window.history.pushState(null, '', '#/settings/history'); }} />
      )}
      {/* Admin: popup ngay khi nhân viên dùng chữ ký / con dấu làm giấy tờ (migration 219) */}
      {user.role === 'admin' && <StampAlertWatcher />}
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <VoiceRecorderProvider>
        <AppInner />
      </VoiceRecorderProvider>
      {/* Ngoài AppInner để hiện ở mọi màn hình (kể cả đăng nhập / đang tải), không phụ thuộc đăng nhập */}
      <ReleaseUpdatePrompt />
      {/* Hết phiên đăng nhập → popup nhập mã 4 số, dùng tiếp tại chỗ (migration 236) */}
      <SessionGate />
      {/* Khóa tay (⌘⌥L) — che cả app cho tới khi nhập mã 4 số */}
      <LockScreen />
    </AuthProvider>
  );
}
