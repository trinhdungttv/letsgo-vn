import { useEffect, useState, useMemo, useRef } from 'react';
import { ArrowLeft, Pencil, Save, Plus, X, MapPin, ExternalLink, User, RotateCcw, Settings, Trash2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import ServiceTypeBadge, { ServiceModeChip } from '../../components/ServiceTypeBadge';
import { SERVICE_MODE_LABEL, pruneMissing, type ServiceMode } from '../../lib/serviceMode';
import { formatCurrency } from '../../lib/format';
import type { Competitor, CompetitorClient, CompetitorLog, MarketZone, Client, MarketLead } from '../../lib/types';
import { useProvinces } from '../../hooks/useProvinces';
import { useAuth } from '../../lib/auth';
import { logActivity } from '../../lib/audit';
import SearchSelect from './SearchSelect';
import CoverImage from '../../components/CoverImage';
import ImageUploadButton from '../../components/ImageUploadButton';
import { type CompetitorLinkType, fetchLinkTypes, getLinkUrl, iconForLinkKey } from './competitorLinks';
import { FOCUS_PROVINCES } from './populationData';
import { type RecruitmentSource, fetchRecruitmentSources, addRecruitmentSource, deleteRecruitmentSource } from './recruitmentSources';
import {
  insertCompetitorClient, updateCompetitorClient, missingCompetitorClientColumns,
  workersTooltip, workersDateInput, dateInputToIso,
} from './competitorClients';

interface Contact { name: string; phone: string }

// Chưa nhập nhân sự nào theo danh sách mới (migration 127) — dùng tạm Giám đốc + tối đa 2 SĐT
// cũ để không mất dữ liệu đã có, cho tới khi người dùng sửa & lưu lại theo danh sách mới.
function legacyContactsOf(c: Competitor): Contact[] {
  const list: Contact[] = [];
  if (c.director || c.director_phone) list.push({ name: c.director ?? '', phone: c.director_phone ?? '' });
  if (c.director_phone2) list.push({ name: '', phone: c.director_phone2 });
  return list;
}

// Tên tỉnh cũ (trước sáp nhập 01/07/2025) của 1 tỉnh MỚI — dùng để hiện tooltip khi hover.
function oldNamesOfProvince(name: string): string[] {
  const match = FOCUS_PROVINCES.find(p => p.name === name);
  return match ? match.oldNames.map(o => o.replace(/\s*\(cũ\)\s*$/, '').trim()) : [];
}
import { useBeforeUnloadWarning } from '../../hooks/useBeforeUnloadWarning';
import MapLinkHint from '../../components/MapLinkHint';
import CompetitorSchoolsBlock from './sources/CompetitorSchoolsBlock';
import { LinkHealthDot, linkHealthCls, linkHealthTitle } from '../../components/LinkHealthDot';
import { useLinkHealth } from '../../lib/linkCheck';
import { deriveSupplyFromCompanies, type DerivedSupplyRow } from './supplierLink';
import { companyZoneNames } from './companyZones';

interface Props {
  competitor: Competitor;
  allCompetitors: Competitor[];
  marketZones: MarketZone[];
  clients: Client[];
  marketLeads: MarketLead[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  toast: (msg: string) => void;
  /** Mở sẵn ở chế độ chỉnh sửa (từ nút ✎ ngoài danh sách). */
  initialEditing?: boolean;
}

interface LgClient { id: string; name: string; industrial_zones: string[] }

export default function CompetitorDetail({ competitor, allCompetitors, marketZones, clients, marketLeads, onBack, onRefresh, toast, initialEditing }: Props) {
  const { user } = useAuth();
  const [lgClients, setLgClients] = useState<LgClient[]>([]);
  const [compClients, setCompClients] = useState<CompetitorClient[]>([]);
  // NCC đã gắn ở thẻ Công ty/Dự án (Thị trường) nhưng chưa có dòng trong danh sách này.
  const derivedClients = useMemo(
    () => deriveSupplyFromCompanies([competitor], clients, marketLeads, compClients),
    [competitor, clients, marketLeads, compClients],
  );
  const [logs, setLogs] = useState<CompetitorLog[]>([]);
  const { provinces } = useProvinces();

  const [editing, setEditing] = useState(!!initialEditing);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    company_name: competitor.company_name,
    zone_name: competitor.zone_name,
    total_workers: competitor.total_workers ?? 0,
    recruitment_source: competitor.recruitment_source ?? '',
    strengths: competitor.strengths ?? '',
    weaknesses: competitor.weaknesses ?? '',
    image_url: competitor.image_url ?? '',
    image_pos_x: competitor.image_pos_x ?? 50,
    image_pos_y: competitor.image_pos_y ?? 50,
    image_fit: competitor.image_fit ?? 'cover',
    contacts: competitor.contacts?.length ? competitor.contacts : legacyContactsOf(competitor),
    map_link: competitor.map_link ?? '',
    website_url: competitor.website_url ?? '',
    facebook_url: competitor.facebook_url ?? '',
    tiktok_url: competitor.tiktok_url ?? '',
    social_other_url: competitor.social_other_url ?? '',
    // hình thức + phí giới thiệu (migration 184)
    service_mode: (competitor.service_mode ?? 'leasing') as ServiceMode,
    referral_fee: competitor.referral_fee != null ? String(competitor.referral_fee) : '',
    referral_guarantee_days: competitor.referral_guarantee_days != null ? String(competitor.referral_guarantee_days) : '',
  });
  // Chốt lại snapshot ban đầu để cảnh báo F5/đóng tab khi đang sửa dở mà chưa bấm "Lưu".
  const [initialForm, setInitialForm] = useState(form);
  useBeforeUnloadWarning(JSON.stringify(form) !== JSON.stringify(initialForm));
  const [activeZones, setActiveZones] = useState<string[]>(competitor.active_zones ?? []);

  // Nút liên kết nhanh (Bản đồ/Website/Facebook/TikTok…) — cấu hình chung, quản lý ở tab
  // Đối thủ (nút cài đặt). Loại tự thêm (field null) lưu giá trị vào custom_links[key].
  const [linkTypes, setLinkTypes] = useState<CompetitorLinkType[]>([]);
  const health = useLinkHealth([
    ...linkTypes.map(t => getLinkUrl(competitor, t) ?? ''),
    competitor.social_other_url ?? '',
  ]);
  useEffect(() => { fetchLinkTypes().then(setLinkTypes); }, []);
  const [customLinkDrafts, setCustomLinkDrafts] = useState<Record<string, string>>(competitor.custom_links ?? {});

  const addContactRow = () => setForm(f => ({ ...f, contacts: [...f.contacts, { name: '', phone: '' }] }));
  const removeContactRow = (i: number) => setForm(f => ({ ...f, contacts: f.contacts.filter((_, idx) => idx !== i) }));
  const updateContactRow = (i: number, patch: Partial<Contact>) => setForm(f => ({ ...f, contacts: f.contacts.map((c, idx) => idx === i ? { ...c, ...patch } : c) }));

  // Danh sách "Nguồn tuyển" dùng chung toàn hệ thống — thêm ở đây (kể cả gõ tự do trong ô
  // chọn) sẽ lưu lại để lần sau chỉ việc chọn, không phải gõ lại.
  const [sources, setSources] = useState<RecruitmentSource[]>([]);
  const [showSourceSettings, setShowSourceSettings] = useState(false);
  const loadSources = () => { fetchRecruitmentSources().then(setSources); };
  useEffect(() => { loadSources(); }, []);
  const sourceOptions = useMemo(() => sources.map(s => ({ value: s.label, label: s.label })), [sources]);
  const handleAddSource = async (label: string) => {
    const err = await addRecruitmentSource(label, sources);
    if (err) { toast('Lỗi thêm nguồn tuyển: ' + err); return; }
    loadSources();
  };
  const handleDeleteSource = async (s: RecruitmentSource) => {
    if (!confirm(`Xoá nguồn tuyển "${s.label}"? Đối thủ đã chọn nguồn này vẫn giữ nguyên giá trị, chỉ không còn trong danh sách gợi ý.`)) return;
    const err = await deleteRecruitmentSource(s.id);
    if (err) { toast('Lỗi xoá: ' + err); return; }
    loadSources();
  };

  // Kéo ảnh cover để chỉnh object-position — khung xem trước cùng tỷ lệ với thẻ thật (h-32)
  // nên "vừa với khung hình" đúng như hiển thị thực tế, không cần biết ảnh ngang hay dọc.
  const imgBoxRef = useRef<HTMLDivElement>(null);
  const [draggingImg, setDraggingImg] = useState(false);
  // Pointer events để kéo được cả bằng ngón tay trên điện thoại.
  const handleImgDragStart = (e: React.PointerEvent) => {
    e.preventDefault();
    setDraggingImg(true);
    const box = imgBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    let lastX = e.clientX, lastY = e.clientY;
    const onMove = (ev: PointerEvent) => {
      const dxPct = ((ev.clientX - lastX) / rect.width) * 100;
      const dyPct = ((ev.clientY - lastY) / rect.height) * 100;
      lastX = ev.clientX; lastY = ev.clientY;
      // Kéo ảnh sang phải → lộ phần bên trái ảnh ra → object-position X giảm.
      setForm(f => ({
        ...f,
        image_pos_x: Math.min(100, Math.max(0, f.image_pos_x - dxPct)),
        image_pos_y: Math.min(100, Math.max(0, f.image_pos_y - dyPct)),
      }));
    };
    const onUp = () => {
      setDraggingImg(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const kcnNameSet = useMemo(() => new Set(marketZones.map(z => z.name)), [marketZones]);

  const zoneOptions = useMemo(() => {
    const kcnNames = marketZones.map(z => z.name);
    // `provinces` (useProvinces) là tên tỉnh CŨ đang dùng phổ biến trong dữ liệu hiện có — vẫn giữ
    // nguyên để chọn. Thêm tên tỉnh MỚI sau sáp nhập (FOCUS_PROVINCES) làm lựa chọn bổ sung.
    const focusNew = FOCUS_PROVINCES.map(p => p.name);
    const all = [...new Set([...kcnNames, ...provinces, ...focusNew])].sort((a, b) => a.localeCompare(b, 'vi'));
    return all.filter(z => !activeZones.includes(z)).map(z => ({ value: z, label: z }));
  }, [marketZones, provinces, activeZones]);

  // Nhóm các khu vực hoạt động thành cột theo tỉnh — KCN thì lấy tỉnh đã gán sẵn lúc tạo KCN
  // (marketZones.location); mục nhập kiểu "tỉnh thành" (gõ tay, không phải KCN) tự làm cột riêng.
  const groupedZones = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const z of activeZones) {
      const key = kcnNameSet.has(z) ? (marketZones.find(m => m.name === z)?.location || 'Chưa gắn tỉnh') : z;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(z);
    }
    return Array.from(map.entries())
      .map(([province, items]) => ({ province, items }))
      .sort((a, b) => a.province.localeCompare(b.province, 'vi'));
  }, [activeZones, kcnNameSet, marketZones]);

  const addActiveZone = async (zone: string) => {
    const next = [...activeZones, zone];
    setActiveZones(next);
    const { error } = await supabase.from('competitors').update({ active_zones: next }).eq('id', competitor.id);
    if (error) { toast('Lỗi: ' + error.message); return; }
    competitor.active_zones = next;
  };

  // Danh sách gợi ý cho "Trụ sở chính" — đếm số đối thủ khác đang dùng mỗi khu vực (Trụ sở chính +
  // Khu vực hoạt động của họ) để khu vực nào đang tập trung nhiều đối thủ hiện lên đầu, dễ chọn
  // nhanh hơn là phải gõ lại từ đầu. Vẫn cho gõ tự do (allowAdd) cho các trường hợp như "Toàn quốc".
  const hqOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allCompetitors) {
      if (c.id === competitor.id) continue;
      if (c.zone_name) counts.set(c.zone_name, (counts.get(c.zone_name) ?? 0) + 1);
      for (const z of c.active_zones ?? []) counts.set(z, (counts.get(z) ?? 0) + 1);
    }
    const kcnNames = marketZones.map(z => z.name);
    const focusNew = FOCUS_PROVINCES.map(p => p.name);
    const all = new Set<string>(['Toàn quốc', ...counts.keys(), ...provinces, ...kcnNames, ...focusNew]);
    return Array.from(all)
      .sort((a, b) => {
        const diff = (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
        return diff !== 0 ? diff : a.localeCompare(b, 'vi');
      })
      .map(z => ({ value: z, label: z }));
  }, [allCompetitors, competitor.id, marketZones, provinces]);

  // Danh sách KCN/Tỉnh thành để chọn cho "KH đang phục vụ" khi công ty chưa có hồ sơ gán sẵn
  // KCN (industrial_zones/region) — tránh phải gõ tay, dữ liệu không đồng bộ được với các nơi
  // khác đang dùng đúng tên KCN chính thức.
  const kcnPickOptions = useMemo(() => {
    const kcnNames = marketZones.map(z => z.name);
    const focusNew = FOCUS_PROVINCES.map(p => p.name);
    const all = [...new Set([...kcnNames, ...provinces, ...focusNew])].sort((a, b) => a.localeCompare(b, 'vi'));
    return all.map(z => ({ value: z, label: z }));
  }, [marketZones, provinces]);

  const removeActiveZone = async (zone: string) => {
    const next = activeZones.filter(z => z !== zone);
    setActiveZones(next);
    const { error } = await supabase.from('competitors').update({ active_zones: next }).eq('id', competitor.id);
    if (error) { toast('Lỗi: ' + error.message); return; }
    competitor.active_zones = next;
  };

  const [logNote, setLogNote] = useState('');
  const [logSource, setLogSource] = useState('');
  const [clientForm, setClientForm] = useState({ client_name: '', kcn: '', worker_count: '', sale_name: '', sale_phone: '', sale_fee: '', service_type: 'leasing' as 'leasing' | 'recruitment' });
  // Các KCN của công ty đang chọn theo hồ sơ đã setup (Khách hàng / thẻ Pipeline). 1 KCN → tự điền;
  // nhiều KCN → bắt chọn đúng KCN đối thủ đang phục vụ (không tự lấy KCN đầu tiên); 0 → chọn tay, lưu ngược lại hồ sơ.
  const [profileZones, setProfileZones] = useState<string[]>([]);
  const [kcnOther, setKcnOther] = useState(false);
  const [pipelineZoneIds, setPipelineZoneIds] = useState<Map<string, string[]>>(new Map());

  // Sửa tại chỗ 1 dòng "KH đang phục vụ" — gồm cả NGÀY chốt số LĐ, để nhập được số liệu
  // của kỳ trước mà không làm nó trông như vừa khảo sát hôm nay.
  const [editingClientId, setEditingClientId] = useState<string | null>(null);
  const [editClientForm, setEditClientForm] = useState({ client_name: '', kcn: '', worker_count: '', sale_name: '', sale_phone: '', sale_fee: '', workers_date: '', service_type: 'leasing' as 'leasing' | 'recruitment' });
  const [savingClient, setSavingClient] = useState(false);
  const [missingCols, setMissingCols] = useState<string[]>([]);
  useEffect(() => { missingCompetitorClientColumns().then(setMissingCols); }, []);

  const startEditClient = (c: CompetitorClient) => {
    setEditingClientId(c.id);
    setEditClientForm({
      client_name: c.client_name,
      kcn: c.kcn ?? '',
      worker_count: String(c.worker_count ?? ''),
      sale_name: c.sale_name ?? '',
      sale_phone: c.sale_phone ?? '',
      sale_fee: c.sale_fee != null ? String(c.sale_fee) : '',
      workers_date: workersDateInput(c),
      service_type: c.service_type === 'recruitment' ? 'recruitment' : 'leasing',
    });
  };

  const handleSaveClientRow = async (row: CompetitorClient) => {
    if (!editClientForm.client_name.trim()) { toast('Tên nhà máy không được để trống'); return; }
    setSavingClient(true);
    const { data, error } = await updateCompetitorClient(row, {
      client_name: editClientForm.client_name.trim(),
      kcn: editClientForm.kcn.trim() || null,
      worker_count: parseInt(editClientForm.worker_count, 10) || 0,
      sale_name: editClientForm.sale_name.trim() || null,
      sale_phone: editClientForm.sale_phone.trim() || null,
      sale_fee: editClientForm.sale_fee ? parseFloat(editClientForm.sale_fee) : null,
      workers_updated_at: dateInputToIso(editClientForm.workers_date),
      service_type: editClientForm.service_type,
    });
    setSavingClient(false);
    if (error) { toast('Lỗi: ' + error.message); return; }
    await logActivity({
      user, action: 'update', table: 'competitor_clients', recordId: row.id,
      description: `Cập nhật KH đang phục vụ "${row.client_name}" của đối thủ "${competitor.company_name}"`,
      oldData: row, newData: data,
    });
    setEditingClientId(null);
    await load();
    toast('Đã cập nhật');
  };

  const handleDeleteClientRow = async (row: CompetitorClient) => {
    if (!confirm(
      `Xoá "${row.client_name}" khỏi danh sách KH đang phục vụ của "${competitor.company_name}"?\n\n`
      + `Dòng này bị XOÁ VĨNH VIỄN, không thể hoàn tác. Hồ sơ khách hàng/dự án của công ty đó không bị ảnh hưởng.`,
    )) return;
    const { error } = await supabase.from('competitor_clients').delete().eq('id', row.id);
    if (error) { toast('Lỗi: ' + error.message); return; }
    await logActivity({
      user, action: 'delete', table: 'competitor_clients', recordId: row.id,
      description: `Xoá KH đang phục vụ "${row.client_name}" của đối thủ "${competitor.company_name}"`,
      oldData: row,
    });
    await load();
    toast('Đã xoá');
  };

  // Danh sách gợi ý cho "Tên nhà máy" — gộp Khách hàng đang hợp tác (clients) +
  // Công ty/Dự án đang tìm hiểu (market_leads) bên tab Công ty/Dự án. Chọn tên chưa có
  // trong 2 nguồn này sẽ tạo mới 1 "Công ty/Dự án đang tìm hiểu" để đồng bộ ngược lại đó.
  const companyNameOptions = useMemo(() => {
    const names = new Set<string>([...clients.map(c => c.name), ...marketLeads.map(l => l.company_name)]);
    return [...names].sort((a, b) => a.localeCompare(b, 'vi')).map(n => ({ value: n, label: n }));
  }, [clients, marketLeads]);

  // TẤT CẢ KCN đã setup ở hồ sơ Khách hàng / Dự án (kể cả các KCN chọn ở thẻ BD Pipeline) ứng với tên công ty.
  const zonesOfCompany = (name: string): string[] =>
    companyZoneNames(name, { clients, leads: marketLeads, pipelineZoneIds, zones: marketZones });

  const handlePickClientName = (name: string) => {
    const zones = zonesOfCompany(name);
    setClientForm(f => ({ ...f, client_name: name, kcn: zones.length === 1 ? zones[0] : '' }));
    setProfileZones(zones);
    setKcnOther(false);
  };

  const handleCreateLeadFromName = async (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const { data, error } = await supabase.from('market_leads').insert({
        company_name: trimmed,
        region: competitor.zone_name || null,
        source: `Phát hiện từ đối thủ "${competitor.company_name}"`,
        status: 'Chưa LH',
        suppliers: [{ name: competitor.company_name, qty: 0, is_us: false }],
      }).select().single();
      if (error) throw error;
      await logActivity({
        user, action: 'insert', table: 'market_leads', recordId: data.id,
        description: `Thêm công ty/dự án "${trimmed}" (phát hiện từ đối thủ "${competitor.company_name}")`,
        newData: data,
      });
      if (!competitor.supplying_for?.includes(trimmed)) {
        const supplying_for = [...(competitor.supplying_for ?? []), trimmed];
        await supabase.from('competitors').update({ supplying_for }).eq('id', competitor.id);
        competitor.supplying_for = supplying_for;
      }
      await onRefresh();
      toast(`Đã thêm "${trimmed}" vào Công ty/Dự án đang tìm hiểu`);
    } catch (e: any) { toast('Lỗi: ' + e.message); }
    setClientForm(f => ({ ...f, client_name: trimmed }));
  };

  const saveDerivedRow = async (r: DerivedSupplyRow) => {
    const zones = zonesOfCompany(r.client_name);
    const all = zones.length ? zones : r.zones;
    // Công ty nhiều KCN: không đoán — đưa lên form thêm để chọn đúng KCN đối thủ đang phục vụ
    if (all.length > 1) {
      setClientForm(f => ({ ...f, client_name: r.client_name, kcn: '', worker_count: r.worker_count ? String(r.worker_count) : '' }));
      setProfileZones(all);
      setKcnOther(false);
      toast(`"${r.client_name}" có ${all.length} KCN — chọn KCN ở form bên dưới rồi bấm Thêm`);
      return;
    }
    const { error } = await insertCompetitorClient(competitor.id, { client_name: r.client_name, kcn: all[0] ?? null, worker_count: r.worker_count ?? 0 });
    if (error) { toast('Lỗi: ' + error.message); return; }
    toast(`Đã lưu "${r.client_name}" vào danh sách`);
    await load();
  };

  const load = async () => {
    const [{ data: clientsData }, { data: ccData }, { data: logsData }] = await Promise.all([
      supabase.from('clients').select('id, name, industrial_zones').is('archived_at', null),
      supabase.from('competitor_clients').select('*').eq('competitor_id', competitor.id),
      supabase.from('competitor_logs').select('*').eq('competitor_id', competitor.id).order('created_at', { ascending: false }),
    ]);
    setLgClients(clientsData ?? []);
    setCompClients(ccData ?? []);
    setLogs(logsData ?? []);
    // KCN chọn nhiều ở thẻ BD Pipeline (migration 186) — thiếu cột / lỗi thì chỉ dùng KCN chính như cũ
    const { data: pipeData } = await supabase.from('crm_pipeline').select('id, zone_ids').not('zone_ids', 'is', null);
    setPipelineZoneIds(new Map((pipeData ?? []).map((r: { id: string; zone_ids: string[] | null }) => [r.id, r.zone_ids ?? []])));
  };

  useEffect(() => { load(); }, [competitor.id]);

  const handleSave = async () => {
    setSaving(true);
    const custom_links = Object.fromEntries(Object.entries(customLinkDrafts).filter(([, v]) => v.trim()));
    const patch = {
      company_name: form.company_name.trim(),
      zone_name: form.zone_name.trim(),
      total_workers: form.total_workers,
      recruitment_source: form.recruitment_source.trim() || null,
      strengths: form.strengths.trim() || null,
      weaknesses: form.weaknesses.trim() || null,
      image_url: form.image_url.trim() || null,
      image_pos_x: form.image_pos_x,
      image_pos_y: form.image_pos_y,
      image_fit: form.image_fit,
      contacts: form.contacts.map(c => ({ name: c.name.trim(), phone: c.phone.trim() })).filter(c => c.name || c.phone),
      map_link: form.map_link.trim() || null,
      website_url: form.website_url.trim() || null,
      facebook_url: form.facebook_url.trim() || null,
      tiktok_url: form.tiktok_url.trim() || null,
      social_other_url: form.social_other_url.trim() || null,
      custom_links,
      service_mode: form.service_mode,
      referral_fee: form.service_mode !== 'leasing' ? parseFloat(form.referral_fee) || null : null,
      referral_guarantee_days: form.service_mode !== 'leasing' ? parseInt(form.referral_guarantee_days) || null : null,
    };
    const { error } = await supabase.from('competitors').update(await pruneMissing('competitors', patch, ['service_mode', 'referral_fee', 'referral_guarantee_days'])).eq('id', competitor.id);
    setSaving(false);
    if (error) { toast('Lỗi: ' + error.message); return; }
    Object.assign(competitor, patch);
    setEditing(false);
    setInitialForm(form);
    toast('Đã lưu thông tin đối thủ');
  };

  const handleAddLog = async () => {
    if (!logNote.trim()) return;
    const { error } = await supabase.from('competitor_logs').insert({
      competitor_id: competitor.id,
      note: logNote.trim(),
      source: logSource.trim() || null,
    });
    if (error) { toast('Lỗi: ' + error.message); return; }
    setLogNote('');
    setLogSource('');
    await load();
  };

  const handleAddClient = async () => {
    const name = clientForm.client_name.trim();
    const kcn = clientForm.kcn.trim();
    if (!name) return;
    if (!kcn && profileZones.length > 1) {
      toast(`"${name}" có ${profileZones.length} KCN — chọn KCN mà đối thủ đang phục vụ`);
      return;
    }
    const { error } = await insertCompetitorClient(competitor.id, {
      client_name: name,
      kcn: kcn || null,
      worker_count: clientForm.worker_count ? parseInt(clientForm.worker_count, 10) : 0,
      sale_name: clientForm.sale_name.trim() || null,
      sale_phone: clientForm.sale_phone.trim() || null,
      sale_fee: clientForm.sale_fee ? parseFloat(clientForm.sale_fee) : null,
      service_type: clientForm.service_type,
    });
    if (error) { toast('Lỗi: ' + error.message); return; }

    // Công ty chưa có KCN nào ở hồ sơ Khách hàng/Dự án — KCN gõ tay ở đây được đồng bộ
    // ngược lại hồ sơ đó, để lần sau chọn tên sẽ tự nhảy về đúng KCN.
    if (kcn && profileZones.length === 0) {
      const cl = clients.find(c => c.name === name);
      const ld = marketLeads.find(l => l.company_name === name);
      if (cl && !cl.industrial_zones?.length) {
        await supabase.from('clients').update({ industrial_zones: [kcn] }).eq('id', cl.id);
      } else if (ld && !ld.region) {
        await supabase.from('market_leads').update({ region: kcn }).eq('id', ld.id);
      }
      await onRefresh();
    }

    setClientForm({ client_name: '', kcn: '', worker_count: '', sale_name: '', sale_phone: '', sale_fee: '', service_type: 'leasing' });
    setProfileZones([]);
    setKcnOther(false);
    await load();
  };

  const isSharedClient = (name: string) => {
    const n = name.trim().toLowerCase();
    if (!n) return false;
    return lgClients.some(c => {
      const cn = c.name.trim().toLowerCase();
      return cn === n || cn.includes(n) || n.includes(cn);
    });
  };

  const feeRow = (label: string, value: number | null, cls?: string) => (
    <div className="flex items-center justify-between px-3 py-2 border-b border-[#F0EEE9] last:border-0">
      <span className="text-[12px] text-[#888]">{label}</span>
      <span className={`text-[13px] font-semibold ${cls ?? 'text-[#111]'}`}>{value != null ? formatCurrency(value) : '—'}</span>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-medium border border-[#E8E7E2] bg-white hover:bg-[#F9F9F7] transition">
          <ArrowLeft size={13} /> Quay lại
        </button>
        {competitor.image_url && (
          <div className="w-9 h-9 rounded-lg overflow-hidden border border-gray-200 shrink-0">
            <CoverImage compact src={competitor.image_url} className={`w-full h-full ${competitor.image_fit === 'contain' ? 'object-contain' : 'object-cover'}`} style={{ objectPosition: `${competitor.image_pos_x ?? 50}% ${competitor.image_pos_y ?? 50}%` }} />
          </div>
        )}
        <div className="text-[15px] font-semibold text-[#111]">{competitor.company_name}</div>
        <span className="px-2 py-0.5 rounded-full bg-[#F9F9F7] border border-[#E8E7E2] text-[11px] text-[#666]">{competitor.zone_name}</span>
      </div>

      <div className="bg-white border border-[#E8E7E2] rounded-[10px] overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E8E7E2] flex items-center justify-between gap-2 flex-wrap bg-gradient-to-r from-blue-50/60 to-transparent">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0"><MapPin size={14} /></div>
            <div>
              <div className="text-[12.5px] font-semibold text-[#111]">Khu vực hoạt động</div>
              <div className="text-[10.5px] text-[#999]">{activeZones.length} khu vực đã chọn</div>
            </div>
          </div>
          <SearchSelect value="" onChange={addActiveZone} options={zoneOptions} placeholder="+ Chọn KCN / Tỉnh thành…" className="w-56" />
        </div>
        <div className="p-3.5 flex gap-4 overflow-x-auto">
          {activeZones.length ? groupedZones.map(g => {
            const oldNames = oldNamesOfProvince(g.province);
            return (
              <div key={g.province} className="flex flex-col gap-1.5 min-w-[136px] shrink-0">
                <div
                  className="text-[11px] font-semibold text-[#666] flex items-center gap-1 pb-1.5 border-b border-[#F0EEE9]"
                  title={oldNames.length ? `Tên cũ: ${oldNames.join(', ')}` : undefined}
                >
                  <MapPin size={10} className="text-[#999] shrink-0" />
                  <span className="truncate">{g.province}</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {g.items.map(z => {
                    const isKcn = kcnNameSet.has(z);
                    return (
                      <span key={z} className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11.5px] font-medium border ${isKcn ? 'bg-blue-50 text-blue-700 border-blue-100' : 'bg-violet-50 text-violet-700 border-violet-100'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isKcn ? 'bg-blue-500' : 'bg-violet-500'}`} />
                        <span className="truncate">{z}</span>
                        <button onClick={() => removeActiveZone(z)} className="p-1.5 sm:p-0.5 rounded-full hover:bg-black/5 transition shrink-0"><X size={10} /></button>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          }) : (
            <span className="text-[11.5px] text-[#aaa]">Chưa chọn khu vực hoạt động nào</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* CỘT TRÁI */}
        <div className="space-y-3">
          <div className="bg-white border border-[#E8E7E2] rounded-[10px] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-[#E8E7E2]">
              <div className="text-[12.5px] font-semibold text-[#111]">Thông tin chung</div>
              {!editing ? (
                <button onClick={() => setEditing(true)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border border-[#E8E7E2] bg-white hover:bg-[#F9F9F7] transition">
                  <Pencil size={11} /> Chỉnh sửa
                </button>
              ) : (
                <button onClick={handleSave} disabled={saving || uploading} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-50 transition">
                  <Save size={11} />{saving ? 'Đang lưu...' : 'Lưu'}
                </button>
              )}
            </div>
            <div className="p-4 space-y-3">
              {editing ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Tên</label>
                      <input value={form.company_name} onChange={e => setForm(f => ({ ...f, company_name: e.target.value }))} className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Trụ sở chính</label>
                      <SearchSelect value={form.zone_name} onChange={v => setForm(f => ({ ...f, zone_name: v }))} options={hqOptions} placeholder="VD: Biên Hòa - Đồng Nai" allowAdd onAdd={() => {}} />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Tổng LĐ ước tính</label>
                      <input type="number" min={0} value={form.total_workers} onChange={e => setForm(f => ({ ...f, total_workers: +e.target.value }))} className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] text-[#888]">Nguồn tuyển</label>
                        <div className="relative">
                          <button type="button" onClick={() => setShowSourceSettings(v => !v)} title="Quản lý danh sách nguồn tuyển" className={`p-0.5 rounded transition ${showSourceSettings ? 'text-blue-700' : 'text-[#999] hover:text-[#333]'}`}>
                            <Settings size={11} />
                          </button>
                          {showSourceSettings && (
                            <>
                              <div className="fixed inset-0 z-10" onClick={() => setShowSourceSettings(false)} />
                              <div className="absolute right-0 top-full mt-1.5 z-20 w-[240px] bg-white border border-[#E8E7E2] rounded-[12px] shadow-xl p-3 space-y-2">
                                <div className="flex items-center justify-between">
                                  <div className="text-[11.5px] font-semibold text-[#111]">Danh sách nguồn tuyển</div>
                                  <button onClick={() => setShowSourceSettings(false)} className="p-1 hover:bg-gray-100 rounded"><X size={12} /></button>
                                </div>
                                <div className="space-y-1 max-h-48 overflow-y-auto">
                                  {sources.map(s => (
                                    <div key={s.id} className="flex items-center gap-1.5 px-2 py-1 rounded-lg border border-gray-200">
                                      <span className="text-[11.5px] text-[#333] flex-1 truncate">{s.label}</span>
                                      <button onClick={() => handleDeleteSource(s)} className="p-1.5 sm:p-0.5 text-[#aaa] hover:text-red-500"><Trash2 size={11} /></button>
                                    </div>
                                  ))}
                                  {sources.length === 0 && <div className="text-[10.5px] text-[#aaa] py-1">Chưa có nguồn tuyển nào.</div>}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                      <SearchSelect value={form.recruitment_source} onChange={v => setForm(f => ({ ...f, recruitment_source: v }))} options={sourceOptions} placeholder="Chọn hoặc gõ để thêm mới…" allowAdd onAdd={handleAddSource} />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Hình thức đang làm</label>
                      <select value={form.service_mode} onChange={e => setForm(f => ({ ...f, service_mode: e.target.value as ServiceMode }))} className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]">
                        {(Object.keys(SERVICE_MODE_LABEL) as ServiceMode[]).map(k => <option key={k} value={k}>{SERVICE_MODE_LABEL[k]}</option>)}
                      </select>
                    </div>
                    {form.service_mode !== 'leasing' && (<>
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] text-[#888]">Phí giới thiệu / người (₫)</label>
                        <input type="number" min={0} value={form.referral_fee} onChange={e => setForm(f => ({ ...f, referral_fee: e.target.value }))} className="text-[13px] px-2.5 py-1.5 border border-purple-200 rounded-lg outline-none focus:border-purple-500" />
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[11px] text-[#888]">Bảo hành (ngày)</label>
                        <input type="number" min={0} value={form.referral_guarantee_days} onChange={e => setForm(f => ({ ...f, referral_guarantee_days: e.target.value }))} className="text-[13px] px-2.5 py-1.5 border border-purple-200 rounded-lg outline-none focus:border-purple-500" />
                      </div>
                    </>)}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] text-[#888]">Nhân sự liên hệ</label>
                      <button type="button" onClick={addContactRow} className="inline-flex items-center gap-1 text-[10.5px] text-blue-600 hover:underline"><Plus size={10} /> Thêm nhân sự</button>
                    </div>
                    {form.contacts.length === 0 && <span className="text-[11px] text-[#aaa]">Chưa có nhân sự nào</span>}
                    {form.contacts.map((c, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <input value={c.name} onChange={e => updateContactRow(i, { name: e.target.value })} placeholder="Tên nhân sự / chức vụ" className="flex-1 text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                        <input value={c.phone} onChange={e => updateContactRow(i, { phone: e.target.value })} placeholder="09xx xxx xxx" className="w-32 text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                        <button type="button" onClick={() => removeContactRow(i)} className="p-1.5 sm:p-1 rounded-lg text-[#aaa] hover:text-red-500 hover:bg-red-50 transition shrink-0"><X size={13} /></button>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] text-[#888]">Ảnh cover (dán link, dán ảnh đã copy, hoặc tải từ máy)</label>
                    <div className="flex items-center gap-1.5">
                      <input value={form.image_url} onChange={e => setForm(f => ({ ...f, image_url: e.target.value }))} placeholder="Dán link ảnh…" className="flex-1 min-w-0 text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                      <ImageUploadButton onBusy={setUploading} onUploaded={url => setForm(f => ({ ...f, image_url: url, image_pos_x: 50, image_pos_y: 50 }))} />
                    </div>
                    {form.image_url && (
                      <div className="mt-1">
                        <div className="flex items-center gap-1 mb-1.5">
                          <button
                            type="button"
                            onClick={() => setForm(f => ({ ...f, image_fit: 'cover' }))}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-medium border transition ${form.image_fit !== 'contain' ? 'bg-blue-50 border-blue-200 text-blue-700' : 'border-gray-300 text-[#666] hover:bg-[#F9F9F7]'}`}
                          >
                            Lấp đầy (cắt ảnh)
                          </button>
                          <button
                            type="button"
                            onClick={() => setForm(f => ({ ...f, image_fit: 'contain' }))}
                            className={`px-2 py-1 rounded-lg text-[10.5px] font-medium border transition ${form.image_fit === 'contain' ? 'bg-blue-50 border-blue-200 text-blue-700' : 'border-gray-300 text-[#666] hover:bg-[#F9F9F7]'}`}
                          >
                            Tự khớp (giữ nguyên ảnh)
                          </button>
                        </div>
                        <div
                          ref={imgBoxRef}
                          onPointerDown={form.image_fit === 'contain' ? undefined : handleImgDragStart}
                          style={form.image_fit === 'contain' ? undefined : { touchAction: 'none' }}
                          className={`h-32 w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100 ${form.image_fit === 'contain' ? '' : draggingImg ? 'cursor-grabbing' : 'cursor-grab'}`}
                        >
                          <CoverImage
                            src={form.image_url}
                            draggable={false}
                            className={`w-full h-full pointer-events-none select-none ${form.image_fit === 'contain' ? 'object-contain' : 'object-cover'}`}
                            style={{ objectPosition: `${form.image_pos_x}% ${form.image_pos_y}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between mt-1">
                          <span className="text-[10.5px] text-[#999]">
                            {form.image_fit === 'contain' ? 'Chế độ tự khớp: hiện toàn bộ ảnh, không cắt' : 'Kéo ảnh để chỉnh vị trí hiển thị — khung này đúng tỷ lệ thẻ thật'}
                          </span>
                          {form.image_fit !== 'contain' && (
                            <button onClick={() => setForm(f => ({ ...f, image_pos_x: 50, image_pos_y: 50 }))} className="inline-flex items-center gap-1 text-[10.5px] text-blue-600 hover:underline shrink-0">
                              <RotateCcw size={10} /> Về giữa
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Bản đồ (link Google Maps)</label>
                      <input value={form.map_link} onChange={e => setForm(f => ({ ...f, map_link: e.target.value }))} placeholder="https://maps.google.com/…" className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                      <MapLinkHint value={form.map_link} />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Website</label>
                      <input value={form.website_url} onChange={e => setForm(f => ({ ...f, website_url: e.target.value }))} placeholder="https://…" className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Facebook</label>
                      <input value={form.facebook_url} onChange={e => setForm(f => ({ ...f, facebook_url: e.target.value }))} placeholder="https://facebook.com/…" className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">TikTok</label>
                      <input value={form.tiktok_url} onChange={e => setForm(f => ({ ...f, tiktok_url: e.target.value }))} placeholder="https://tiktok.com/@…" className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label className="text-[11px] text-[#888]">Mạng xã hội khác</label>
                      <input value={form.social_other_url} onChange={e => setForm(f => ({ ...f, social_other_url: e.target.value }))} placeholder="https://…" className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                    </div>
                    {linkTypes.filter(t => !t.field).map(t => (
                      <div key={t.id} className="flex flex-col gap-1">
                        <label className="text-[11px] text-[#888]">{t.label}</label>
                        <input
                          value={customLinkDrafts[t.key] ?? ''}
                          onChange={e => setCustomLinkDrafts(d => ({ ...d, [t.key]: e.target.value }))}
                          placeholder="https://…"
                          className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] text-[#888]">Điểm mạnh</label>
                    <textarea value={form.strengths} onChange={e => setForm(f => ({ ...f, strengths: e.target.value }))} rows={2} className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8] resize-y leading-relaxed" />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] text-[#888]">Điểm yếu</label>
                    <textarea value={form.weaknesses} onChange={e => setForm(f => ({ ...f, weaknesses: e.target.value }))} rows={2} className="text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8] resize-y leading-relaxed" />
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-[12.5px]">
                  <div className="flex justify-between"><span className="text-[#888]">Tên</span><span className="font-medium text-[#111]">{competitor.company_name}</span></div>
                  <div className="flex justify-between"><span className="text-[#888]">Trụ sở chính</span><span className="font-medium text-[#111]">{competitor.zone_name}</span></div>
                  <div className="flex justify-between"><span className="text-[#888]">Tổng LĐ ước tính</span><span className="font-medium text-[#111]">{(competitor.total_workers ?? 0).toLocaleString('vi-VN')}</span></div>
                  <div className="flex justify-between"><span className="text-[#888]">Nguồn tuyển</span><span className="font-medium text-[#111]">{competitor.recruitment_source || '—'}</span></div>
                  <div className="flex justify-between"><span className="text-[#888]">Hình thức</span><span className="font-medium text-[#111] flex items-center gap-1.5">{SERVICE_MODE_LABEL[competitor.service_mode ?? 'leasing']} <ServiceModeChip mode={competitor.service_mode} /></span></div>
                  <div>
                    <div className="text-[#888] mb-1 flex items-center gap-1"><User size={11} /> Nhân sự liên hệ</div>
                    {(() => {
                      const list = competitor.contacts?.length ? competitor.contacts : legacyContactsOf(competitor);
                      if (!list.length) return <span className="text-[11.5px] text-[#aaa]">Chưa có</span>;
                      return (
                        <div className="space-y-1">
                          {list.map((c, i) => (
                            <div key={i} className="flex items-center justify-between bg-[#F9F9F7] rounded-lg px-2.5 py-1.5">
                              <span className="text-[#111] font-medium">{c.name || '—'}</span>
                              {c.phone ? <a href={`tel:${c.phone}`} className="text-[#1D4ED8] font-medium hover:underline">{c.phone}</a> : <span className="text-[#aaa]">—</span>}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <div className="text-[#888] mb-1.5">Liên kết nhanh</div>
                    {(() => {
                      const activeLinks = linkTypes.map(t => ({ t, url: getLinkUrl(competitor, t) })).filter(x => x.url);
                      if (activeLinks.length === 0 && !competitor.social_other_url) return <span className="text-[11.5px] text-[#aaa]">Chưa có</span>;
                      return (
                        <div className="flex flex-wrap gap-1.5">
                          {activeLinks.map(({ t, url }) => {
                            const Icon = iconForLinkKey(t.key);
                            return (
                              <a key={t.id} href={url!} target="_blank" rel="noopener noreferrer" title={linkHealthTitle(health[url!.trim()])} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border text-[#333] hover:bg-white transition ${linkHealthCls(health[url!.trim()])}`}>
                                <LinkHealthDot info={health[url!.trim()]} /> <Icon size={11} /> {t.label} <ExternalLink size={9} className="text-[#999]" />
                              </a>
                            );
                          })}
                          {competitor.social_other_url && (
                            <a href={competitor.social_other_url} target="_blank" rel="noopener noreferrer" title={linkHealthTitle(health[competitor.social_other_url.trim()])} className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border text-[#333] hover:bg-white transition ${linkHealthCls(health[competitor.social_other_url.trim()])}`}><LinkHealthDot info={health[competitor.social_other_url.trim()]} /> Khác <ExternalLink size={9} className="text-[#999]" /></a>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  <div>
                    <div className="text-[#888] mb-1">Điểm mạnh</div>
                    <div className="text-[#111] whitespace-pre-line bg-[#F9F9F7] rounded-lg px-2.5 py-1.5">{competitor.strengths || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[#888] mb-1">Điểm yếu</div>
                    <div className="text-[#111] whitespace-pre-line bg-[#F9F9F7] rounded-lg px-2.5 py-1.5">{competitor.weaknesses || '—'}</div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="bg-white border border-[#E8E7E2] rounded-[10px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E8E7E2] text-[12.5px] font-semibold text-[#111]">Nhật ký tình báo</div>
            <div className="p-4 space-y-3">
              <div className="space-y-2">
                <textarea value={logNote} onChange={e => setLogNote(e.target.value)} placeholder="Ghi chú mới..." rows={2}
                  className="w-full text-[13px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8] resize-y leading-relaxed" />
                <div className="flex gap-2">
                  <input value={logSource} onChange={e => setLogSource(e.target.value)} placeholder="Nguồn tin..."
                    className="flex-1 text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
                  <button onClick={handleAddLog} className="px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition">Ghi lại</button>
                </div>
              </div>
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {logs.length === 0 && <div className="text-center text-[12px] text-[#aaa] py-4">Chưa có ghi chú nào</div>}
                {logs.map(l => (
                  <div key={l.id} className="flex gap-2.5">
                    <div className="mt-1.5 w-2 h-2 rounded-full bg-[#1D4ED8] flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-[12.5px] text-[#111] whitespace-pre-line">{l.note}</div>
                      <div className="text-[10.5px] text-[#aaa] mt-0.5 flex items-center gap-1.5">
                        {l.source && <span className="px-1.5 py-0.5 rounded bg-[#F9F9F7] border border-[#E8E7E2]">{l.source}</span>}
                        <span>{l.created_at ? new Date(l.created_at).toLocaleDateString('vi-VN') : ''}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* CỘT PHẢI */}
        <div className="space-y-3">
          {/* Trường / nguồn SV đối thủ này đã làm (Thị trường → Nguồn LĐ) */}
          <CompetitorSchoolsBlock companyName={competitor.company_name} />
          <div className="bg-white border border-[#E8E7E2] rounded-[10px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E8E7E2] text-[12.5px] font-semibold text-[#111]">KH đang phục vụ</div>
            {missingCols.length > 0 && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800">
                Database chưa có cột <b>{missingCols.join(', ')}</b> — các ô này sẽ không lưu được. Chạy migration <b>{missingCols.includes('service_type') && missingCols.length === 1 ? '184' : missingCols.includes('service_type') ? '139 và 184' : '139'}</b> trong Supabase SQL Editor.
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]">
                <thead><tr className="border-b border-[#E8E7E2]">
                  {['Tên nhà máy', 'KCN', 'LĐ', 'Sale phụ trách', 'SĐT sale', 'Phí sale/tháng', 'Quan hệ', ''].map(h => (
                    <th key={h} className="text-left px-3 py-2 text-[11px] text-[#888] font-medium bg-[#F9F9F7] whitespace-nowrap">{h}</th>
                  ))}
                </tr></thead>
                <tbody>
                  {compClients.map(c => editingClientId === c.id ? (
                    <tr key={c.id} className="border-b border-[#F0EEE9] last:border-0 bg-blue-50/40">
                      <td className="px-2 py-1.5">
                        <input value={editClientForm.client_name} onChange={e => setEditClientForm(f => ({ ...f, client_name: e.target.value }))} className="w-32 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" />
                        <select value={editClientForm.service_type} onChange={e => setEditClientForm(f => ({ ...f, service_type: e.target.value as 'leasing' | 'recruitment' }))} aria-label="Hình thức" className="mt-1 w-32 text-[11.5px] px-1.5 py-0.5 rounded border border-gray-300 outline-none">
                          <option value="leasing">Cho thuê</option><option value="recruitment">Giới thiệu</option>
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input value={editClientForm.kcn} onChange={e => setEditClientForm(f => ({ ...f, kcn: e.target.value }))} list={`cc-kcn-${c.id}`} placeholder="KCN…" className="w-32 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" />
                        {/* Gợi ý: KCN của công ty này theo hồ sơ trước, rồi tới cả danh mục */}
                        <datalist id={`cc-kcn-${c.id}`}>
                          {[...new Set([...zonesOfCompany(editClientForm.client_name), ...kcnPickOptions.map(o => o.value)])].map(z => <option key={z} value={z} />)}
                        </datalist>
                      </td>
                      <td className="px-2 py-1.5">
                        <input type="number" min={0} value={editClientForm.worker_count} onChange={e => setEditClientForm(f => ({ ...f, worker_count: e.target.value }))} className="w-16 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" />
                        {/* Ngày chốt số LĐ — sửa được để nhập số liệu của kỳ trước cho đúng mốc. */}
                        <input type="date" title="Ngày chốt số LĐ này" value={editClientForm.workers_date} onChange={e => setEditClientForm(f => ({ ...f, workers_date: e.target.value }))} className="mt-1 w-[122px] text-[10.5px] px-1.5 py-0.5 rounded border border-gray-300 outline-none focus:border-blue-500 text-[#666]" />
                      </td>
                      <td className="px-2 py-1.5"><input value={editClientForm.sale_name} onChange={e => setEditClientForm(f => ({ ...f, sale_name: e.target.value }))} className="w-24 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" /></td>
                      <td className="px-2 py-1.5"><input value={editClientForm.sale_phone} onChange={e => setEditClientForm(f => ({ ...f, sale_phone: e.target.value }))} className="w-24 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" /></td>
                      <td className="px-2 py-1.5"><input type="number" min={0} value={editClientForm.sale_fee} onChange={e => setEditClientForm(f => ({ ...f, sale_fee: e.target.value }))} className="w-24 text-[12px] px-2 py-1 rounded border border-gray-300 outline-none focus:border-blue-500" /></td>
                      <td className="px-2 py-1.5 text-[10.5px] text-[#999]">—</td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <button onClick={() => handleSaveClientRow(c)} disabled={savingClient} className="px-2 py-1 rounded text-[11px] font-medium bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:opacity-60">{savingClient ? '…' : 'Lưu'}</button>
                        <button onClick={() => setEditingClientId(null)} className="ml-1 px-2 py-1 rounded text-[11px] border border-gray-300 text-[#666]">Huỷ</button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={c.id} className="border-b border-[#F0EEE9] last:border-0">
                      <td className="px-3 py-2 font-medium">{c.client_name} <ServiceTypeBadge type={c.service_type ?? 'leasing'} className="align-middle" /></td>
                      <td className="px-3 py-2 text-[#666]">{c.kcn || '—'}</td>
                      {/* Rê chuột vào con số → biết số liệu này chốt từ bao giờ. */}
                      <td className="px-3 py-2">
                        <span title={workersTooltip(c)} className="border-b border-dotted border-gray-400 cursor-help">
                          {(c.worker_count ?? 0).toLocaleString('vi-VN')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-[#666]">{c.sale_name || '—'}</td>
                      <td className="px-3 py-2 text-[#666]">{c.sale_phone || '—'}</td>
                      <td className="px-3 py-2 text-blue-700 font-medium">{c.sale_fee ? formatCurrency(c.sale_fee) : '—'}</td>
                      <td className="px-3 py-2">
                        {isSharedClient(c.client_name)
                          ? <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[11px] font-medium">⚠ Chung LG</span>
                          : <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-[11px] font-medium">Tiềm năng</span>}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-right">
                        <button onClick={() => startEditClient(c)} title="Sửa số LĐ / sale / ngày chốt số liệu" className="p-1 rounded hover:bg-blue-50 text-[#bbb] hover:text-blue-600"><Pencil size={11} /></button>
                        <button onClick={() => handleDeleteClientRow(c)} title="Xoá dòng này" className="p-1 rounded hover:bg-red-50 text-[#ccc] hover:text-red-600"><Trash2 size={11} /></button>
                      </td>
                    </tr>
                  ))}
                  {derivedClients.map(r => (
                    <tr key={r.id} className="border-b border-[#F0EEE9] last:border-0 bg-amber-50/40">
                      <td className="px-3 py-2 font-medium">{r.client_name}</td>
                      <td className="px-3 py-2 text-[#666]">{r.kcn || '—'}</td>
                      <td className="px-3 py-2">{(r.worker_count ?? 0).toLocaleString('vi-VN')}</td>
                      <td className="px-3 py-2 text-[#aaa]">—</td>
                      <td className="px-3 py-2 text-[#aaa]">—</td>
                      <td className="px-3 py-2 text-[#aaa]">—</td>
                      <td className="px-3 py-2">
                        <span title="Đối thủ này đã được thêm làm NCC ở thẻ Công ty/Dự án (tab Công ty/Dự án) nhưng chưa có trong danh sách này" className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 text-[11px] font-medium whitespace-nowrap">Từ Công ty/Dự án</span>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-right">
                        <button onClick={() => saveDerivedRow(r)} title="Lưu vào danh sách để nhập sale / số LĐ" className="px-2 py-1 rounded text-[11px] border border-blue-300 text-blue-700 hover:bg-blue-50">Lưu vào danh sách</button>
                      </td>
                    </tr>
                  ))}
                  {compClients.length === 0 && derivedClients.length === 0 && (
                    <tr><td colSpan={8} className="text-center py-5 text-[#aaa]">Chưa có dữ liệu</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="p-3 border-t border-[#E8E7E2] grid grid-cols-2 gap-2">
              <div className="col-span-2 flex flex-col gap-1">
                <SearchSelect value={clientForm.client_name} onChange={handlePickClientName}
                  options={companyNameOptions} placeholder="Chọn tên nhà máy (KH đang hợp tác / Dự án đang tìm hiểu)…"
                  allowAdd onAdd={handleCreateLeadFromName} />
                <span className="text-[10.5px] text-[#999]">Không thấy trong danh sách? Gõ tên mới → sẽ tự thêm vào "Công ty/Dự án đang tìm hiểu"</span>
              </div>
              <div className={`flex flex-col gap-1 ${profileZones.length > 1 && !kcnOther ? 'col-span-2' : ''}`}>
                {profileZones.length > 0 && !kcnOther ? (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {profileZones.map(z => {
                        const on = clientForm.kcn === z;
                        return (
                          <button key={z} type="button" onClick={() => setClientForm(f => ({ ...f, kcn: on && profileZones.length > 1 ? '' : z }))}
                            className={`inline-flex items-center gap-1 text-[12px] px-2.5 py-1.5 rounded-lg border transition ${on ? 'border-[#1D4ED8] bg-[#1D4ED8]/[0.07] text-[#1D4ED8] font-medium' : 'border-[#E8E7E2] text-[#555] hover:bg-[#F5F4EF]'}`}>
                            <MapPin size={11} /> {z}
                          </button>
                        );
                      })}
                      <button type="button" onClick={() => { setKcnOther(true); setClientForm(f => ({ ...f, kcn: '' })); }}
                        className="text-[11.5px] px-2 py-1.5 rounded-lg text-[#888] hover:text-[#1D4ED8] hover:bg-[#F5F4EF]">KCN khác…</button>
                    </div>
                    {profileZones.length > 1 ? (
                      <span className={`text-[10px] ${clientForm.kcn ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {clientForm.kcn ? `✓ Đối thủ phục vụ nhà máy ở ${clientForm.kcn}` : `Công ty có ${profileZones.length} KCN theo hồ sơ — chọn KCN mà đối thủ đang phục vụ`}
                      </span>
                    ) : (
                      <span className="text-[10px] text-emerald-600">✓ Theo hồ sơ đã setup</span>
                    )}
                  </>
                ) : (
                  <>
                    <SearchSelect value={clientForm.kcn} onChange={v => setClientForm(f => ({ ...f, kcn: v }))}
                      options={kcnPickOptions} placeholder="Chọn KCN…" allowAdd onAdd={() => {}} />
                    {profileZones.length > 0 ? (
                      <button type="button" onClick={() => { setKcnOther(false); setClientForm(f => ({ ...f, kcn: profileZones.length === 1 ? profileZones[0] : '' })); }}
                        className="self-start text-[10px] text-[#1D4ED8] hover:underline">← Về KCN theo hồ sơ ({profileZones.join(', ')})</button>
                    ) : (
                      <span className="text-[10px] text-[#999]">Công ty chưa gán KCN — chọn sẽ tự lưu ngược lại hồ sơ</span>
                    )}
                  </>
                )}
              </div>
              <input type="number" min={0} value={clientForm.worker_count} onChange={e => setClientForm(f => ({ ...f, worker_count: e.target.value }))} placeholder="Số LĐ"
                className="text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
              <input value={clientForm.sale_name} onChange={e => setClientForm(f => ({ ...f, sale_name: e.target.value }))} placeholder="Tên sale phụ trách"
                className="text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
              <input value={clientForm.sale_phone} onChange={e => setClientForm(f => ({ ...f, sale_phone: e.target.value }))} placeholder="SĐT sale"
                className="text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
              <input type="number" min={0} value={clientForm.sale_fee} onChange={e => setClientForm(f => ({ ...f, sale_fee: e.target.value }))} placeholder="Phí sale/tháng (₫)"
                className="text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8]" />
              <select value={clientForm.service_type} onChange={e => setClientForm(f => ({ ...f, service_type: e.target.value as 'leasing' | 'recruitment' }))} aria-label="Hình thức đối thủ cung cấp"
                className={`text-[12.5px] px-2.5 py-1.5 border border-[#E8E7E2] rounded-lg outline-none focus:border-[#1D4ED8] ${profileZones.length > 1 && !kcnOther ? 'col-span-2' : ''}`}>
                <option value="leasing">Cho thuê lao động</option><option value="recruitment">Giới thiệu lao động</option>
              </select>
              <button onClick={handleAddClient} className="col-span-2 inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg text-[12px] font-medium bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition whitespace-nowrap">
                <Plus size={12} /> Thêm
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#E8E7E2] rounded-[10px] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-[#E8E7E2] text-[12.5px] font-semibold text-[#111]">Bảng phí dịch vụ</div>
            <div>
              {feeRow('Phí PT', competitor.fee_unskilled)}
              {feeRow('Phí TN', competitor.fee_skilled, 'text-blue-700')}
              {feeRow('Phí KTV', competitor.fee_tech, 'text-emerald-700')}
              {feeRow('Lương trả LĐ', competitor.wage_paid)}
              {feeRow('Phí/công', competitor.fee_per_shift)}
              {(competitor.service_mode === 'recruitment' || competitor.service_mode === 'both') && (<>
                {feeRow('Phí giới thiệu / người', competitor.referral_fee ?? null, 'text-purple-700')}
                <div className="flex items-center justify-between px-3 py-2 border-b border-[#F0EEE9] last:border-0">
                  <span className="text-[12px] text-[#888]">Bảo hành giới thiệu</span>
                  <span className="text-[13px] font-semibold text-purple-700">{competitor.referral_guarantee_days ? `${competitor.referral_guarantee_days} ngày` : '—'}</span>
                </div>
              </>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
