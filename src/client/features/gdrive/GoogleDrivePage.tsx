import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileArchive,
  FileText,
  Film,
  Folder,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { StatTile } from '@/components/ui/stat-tile';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDriveBytes } from '../../../shared/genshin-drive-helpers';
import type { GDriveAccountView, GDriveFileItem } from '../../../shared/types';
import {
  useDeleteGDriveAccount,
  useGDriveFolderPages,
  useGDriveHeavyFiles,
  useGDriveOverview,
  useSaveGDriveOAuthConfig,
  useStartGDriveOAuth,
  useSyncAllGDriveAccounts,
  useSyncGDriveAccount,
  useUpdateGDriveAccountLabel
} from './queries';

type ExplorerTab = 'folders' | 'heavy' | 'trash';
type MimeFilter = 'all' | 'video' | 'image' | 'archive' | 'doc';

interface BreadcrumbNode {
  id: string;
  name: string;
}

const CHIP =
  'inline-flex min-h-10 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors duration-120';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink hover:border-border-strong';

const MIME_FILTER_OPTIONS: Array<{ id: MimeFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'video', label: 'Video' },
  { id: 'image', label: 'Ảnh' },
  { id: 'archive', label: 'File nén' },
  { id: 'doc', label: 'Tài liệu' }
];

function classifyMime(item: GDriveFileItem): Exclude<MimeFilter, 'all'> | 'folder' {
  if (item.isFolder) return 'folder';
  const m = item.mimeType.toLowerCase();
  const n = item.name.toLowerCase();
  if (m.startsWith('video/') || /\.(mp4|mkv|mov|avi|webm|flv)$/.test(n)) return 'video';
  if (m.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|heic|raw)$/.test(n)) return 'image';
  if (
    m.includes('zip') ||
    m.includes('rar') ||
    m.includes('7z') ||
    m.includes('tar') ||
    m.includes('gzip') ||
    m.includes('compressed') ||
    /\.(zip|rar|7z|tar|gz)$/.test(n)
  ) {
    return 'archive';
  }
  return 'doc';
}

function renderFileIcon(item: GDriveFileItem) {
  const kind = classifyMime(item);
  if (kind === 'folder') return <Folder className="size-4 shrink-0 text-accent" aria-hidden="true" />;
  if (kind === 'video')
    return <Film className="size-4 shrink-0 text-ev-terracotta-fg" aria-hidden="true" />;
  if (kind === 'image')
    return <ImageIcon className="size-4 shrink-0 text-ev-cobalt-fg" aria-hidden="true" />;
  if (kind === 'archive')
    return <FileArchive className="size-4 shrink-0 text-ev-amber-fg" aria-hidden="true" />;
  return <FileText className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  }).format(d);
}

function formatSyncedRelative(iso: string | null): string {
  if (!iso) return 'Chưa đồng bộ';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Chưa đồng bộ';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Vừa đồng bộ';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} giờ trước`;
  return formatShortDate(iso);
}

function filterDriveItems(
  items: GDriveFileItem[],
  query: string,
  mimeFilter: MimeFilter,
  options: { keepFoldersOnMime?: boolean } = {}
): GDriveFileItem[] {
  const q = normalizeVietnameseSearch(query);
  if (!q && mimeFilter === 'all') return items;
  return items.filter((item) => {
    if (mimeFilter !== 'all') {
      if (item.isFolder) {
        if (!options.keepFoldersOnMime) return false;
      } else if (classifyMime(item) !== mimeFilter) {
        return false;
      }
    }
    if (q) {
      const hay = normalizeVietnameseSearch(
        `${item.name} ${item.accountLabel ?? ''} ${item.accountEmail ?? ''}`
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function GoogleDrivePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { oauth, accounts, isLoading, isError, error, refetch } = useGDriveOverview();

  const saveConfig = useSaveGDriveOAuthConfig();
  const startOAuth = useStartGDriveOAuth();
  const syncAll = useSyncAllGDriveAccounts();
  const syncOne = useSyncGDriveAccount();
  const updateLabel = useUpdateGDriveAccountLabel();
  const deleteAccount = useDeleteGDriveAccount();

  // OAuth Config Dialog
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');

  // Account action menus & dialogs
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingAccount, setRenamingAccount] = useState<GDriveAccountView | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [deletingAccount, setDeletingAccount] = useState<GDriveAccountView | null>(null);

  // Duyệt thư mục & Tệp nặng
  const [explorerTab, setExplorerTab] = useState<ExplorerTab>('folders');
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbNode[]>([
    { id: 'root', name: 'Drive của tôi' }
  ]);
  const [heavyScopeAccountId, setHeavyScopeAccountId] = useState<string>('all');

  // Client-side file search & MIME filter
  const [fileSearch, setFileSearch] = useState('');
  const [mimeFilter, setMimeFilter] = useState<MimeFilter>('all');

  useEffect(() => {
    if (oauth?.clientId && !clientIdInput) {
      setClientIdInput(oauth.clientId);
    }
  }, [oauth?.clientId, clientIdInput]);

  useEffect(() => {
    const connected = searchParams.get('connected');
    const oauthError = searchParams.get('oauth_error');
    if (!connected && !oauthError) return;

    if (connected) {
      toast.success(`Đã kết nối Google Drive: ${connected}`);
      void refetch();
    } else if (oauthError) {
      toast.error(
        oauthError === 'access_denied'
          ? 'Đã huỷ cấp quyền Google Drive.'
          : oauthError === 'invalid_state'
            ? 'Phiên OAuth hết hạn. Hãy thử lại.'
            : `Lỗi kết nối Google Drive: ${oauthError}`
      );
    }

    const next = new URLSearchParams(searchParams);
    next.delete('connected');
    next.delete('oauth_error');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, refetch]);

  const activeBrowseAccount = useMemo(() => {
    if (accounts.length === 0) return null;
    if (selectedAccountId) {
      const found = accounts.find((a) => a.id === selectedAccountId);
      if (found) return found;
    }
    return accounts[0];
  }, [accounts, selectedAccountId]);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] ?? {
    id: 'root',
    name: 'Drive của tôi'
  };

  const folderQuery = useGDriveFolderPages(
    explorerTab === 'folders' ? (activeBrowseAccount?.id ?? null) : null,
    currentFolder.id
  );
  const heavyQuery = useGDriveHeavyFiles(
    explorerTab === 'trash' ? 'trash' : 'heavy',
    heavyScopeAccountId,
    accounts.length > 0 && (explorerTab === 'heavy' || explorerTab === 'trash')
  );

  const rawFolderItems = useMemo(() => {
    const pages = folderQuery.data?.pages ?? [];
    const seen = new Set<string>();
    const merged: GDriveFileItem[] = [];
    for (const page of pages) {
      for (const item of page.items) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
    }
    return merged;
  }, [folderQuery.data?.pages]);

  const filteredFolderItems = useMemo(
    () => filterDriveItems(rawFolderItems, fileSearch, mimeFilter, { keepFoldersOnMime: true }),
    [rawFolderItems, fileSearch, mimeFilter]
  );

  const filteredFolderFileCount = useMemo(
    () => filteredFolderItems.filter((item) => !item.isFolder).length,
    [filteredFolderItems]
  );

  const trashTargetAccount = useMemo(() => {
    if (heavyScopeAccountId !== 'all') {
      return accounts.find((a) => a.id === heavyScopeAccountId) ?? null;
    }
    if (accounts.length === 1) return accounts[0] ?? null;
    return null;
  }, [accounts, heavyScopeAccountId]);

  const rawHeavyItems = heavyQuery.data?.items ?? [];
  const heavyFailedCount = heavyQuery.data?.failedAccountsCount ?? 0;
  const heavyFailedAccounts = heavyQuery.data?.failedAccounts ?? [];
  const filteredHeavyItems = useMemo(
    () => filterDriveItems(rawHeavyItems, fileSearch, mimeFilter),
    [rawHeavyItems, fileSearch, mimeFilter]
  );

  const hasActiveFileFilter = fileSearch.trim().length > 0 || mimeFilter !== 'all';

  const totals = useMemo(() => {
    let usage = 0;
    let limit = 0;
    let drive = 0;
    let trash = 0;
    let hasUnlimited = false;
    for (const acc of accounts) {
      usage += acc.quotaUsageBytes;
      drive += acc.quotaDriveBytes;
      trash += acc.quotaTrashBytes;
      if (acc.quotaLimitBytes === null) {
        hasUnlimited = true;
      } else {
        limit += acc.quotaLimitBytes;
      }
    }
    const free = hasUnlimited ? null : Math.max(0, limit - usage);
    const pct =
      !hasUnlimited && limit > 0 ? Math.min(100, Math.round((usage / limit) * 100)) : null;
    return { usage, limit, drive, trash, free, hasUnlimited, pct };
  }, [accounts]);

  const handleSelectAccountCard = (acc: GDriveAccountView) => {
    if (explorerTab === 'folders') {
      setSelectedAccountId(acc.id);
      setBreadcrumbs([{ id: 'root', name: 'Drive của tôi' }]);
      return;
    }
    setHeavyScopeAccountId((prev) => {
      const next = prev === acc.id ? 'all' : acc.id;
      if (next === acc.id) {
        setSelectedAccountId(acc.id);
        setBreadcrumbs([{ id: 'root', name: 'Drive của tôi' }]);
      }
      return next;
    });
  };

  const handleSaveOAuthConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!clientIdInput.trim()) {
      toast.error('Nhập Google OAuth Client ID.');
      return;
    }
    try {
      await saveConfig.mutateAsync({
        clientId: clientIdInput.trim(),
        ...(clientSecretInput.trim() ? { clientSecret: clientSecretInput.trim() } : {})
      });
      setClientSecretInput('');
      setConfigDialogOpen(false);
    } catch {
      // toast đã báo trong hook
    }
  };

  const copyRedirectUri = async () => {
    if (!oauth?.redirectUri) return;
    try {
      await navigator.clipboard.writeText(oauth.redirectUri);
      toast.success('Đã chép Redirect URI.');
    } catch {
      toast.error('Không tự chép được.');
    }
  };

  const isConfiguredWithAccounts = Boolean(oauth?.configured) && accounts.length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Google Drive"
        description={
          accounts.length > 0
            ? `Quản lý dung lượng, thư mục và tệp nặng trên ${accounts.length} tài khoản.`
            : 'Theo dõi dung lượng, duyệt thư mục và lọc tệp nặng đa tài khoản Google.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isConfiguredWithAccounts ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  onClick={() => setConfigDialogOpen(true)}
                  aria-label="Cấu hình OAuth"
                  title="Cấu hình OAuth"
                >
                  <Settings2 className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={syncAll.isPending}
                  onClick={() => syncAll.mutate()}
                >
                  {syncAll.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="size-4" aria-hidden="true" />
                  )}
                  <span>Đồng bộ tất cả</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={startOAuth.isPending}
                  onClick={() => startOAuth.mutate()}
                >
                  {startOAuth.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-4" aria-hidden="true" />
                  )}
                  <span>Thêm tài khoản</span>
                </Button>
              </>
            ) : (
              <>
                {oauth && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setConfigDialogOpen(true)}
                  >
                    <Settings2 className="size-4" aria-hidden="true" />
                    <span>Cấu hình OAuth</span>
                  </Button>
                )}
                {oauth?.configured && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={startOAuth.isPending}
                    onClick={() => startOAuth.mutate()}
                  >
                    {startOAuth.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="size-4" aria-hidden="true" />
                    )}
                    <span>Thêm tài khoản</span>
                  </Button>
                )}
              </>
            )}
          </div>
        }
      />

      {/* Trạng thái tải / lỗi / trống */}
      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 rounded-[var(--radius-lg)]" />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Skeleton className="h-40 rounded-xl" />
            <Skeleton className="h-40 rounded-xl" />
          </div>
        </div>
      ) : isError ? (
        <ErrorState
          title="Chưa tải được danh sách Google Drive"
          description={
            error instanceof Error ? error.message : 'Kết nối tạm gián đoạn. Hãy thử tải lại.'
          }
          onRetry={() => void refetch()}
        />
      ) : !oauth?.configured && accounts.length === 0 ? (
        <EmptyState
          icon={<HardDrive className="size-5" />}
          title="Kết nối Google Drive đa tài khoản"
          description="Cấu hình Google OAuth2 một lần để theo dõi dung lượng, lọc tệp nặng và dọn Thùng rác trên tất cả tài khoản Google của bạn."
          action={
            <Button type="button" className="min-h-10" onClick={() => setConfigDialogOpen(true)}>
              <Settings2 className="size-4" aria-hidden="true" />
              <span>Cấu hình OAuth</span>
            </Button>
          }
        >
          {/* Preview minh hoạ thanh dung lượng đa tài khoản + 3 bước thiết lập */}
          <div className="mt-4 w-full max-w-2xl space-y-4 text-left">
            <div
              aria-hidden="true"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 rounded-[var(--radius-lg)] border border-border bg-bg p-3"
            >
              {[
                { name: 'Tài khoản chính', used: '11.8 / 15 GB', pct: 79, drive: 62, trash: 8, other: 9 },
                { name: 'Kho Clip & Backup', used: '4.2 / 15 GB', pct: 28, drive: 26, trash: 2, other: 0 }
              ].map((sample) => (
                <div
                  key={sample.name}
                  className="rounded-lg border border-border bg-surface p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-ink truncate">{sample.name}</span>
                    <span className="font-mono text-xs tabular-nums text-ink-muted">
                      {sample.pct}%
                    </span>
                  </div>
                  <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full bg-accent" style={{ width: `${sample.drive}%` }} />
                    <div className="h-full bg-status-warning" style={{ width: `${sample.trash}%` }} />
                    <div className="h-full bg-ink-muted/60" style={{ width: `${sample.other}%` }} />
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                    <span>{sample.used}</span>
                    <span>Drive · Rác · Khác</span>
                  </div>
                </div>
              ))}
            </div>

            <ol className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
              {[
                { step: '01', title: 'Bật Drive API', desc: 'Google Cloud Console → Library → Google Drive API.' },
                { step: '02', title: 'Tạo OAuth Web', desc: 'Credentials → Web Application & dán Redirect URI.' },
                { step: '03', title: 'Dán Client ID', desc: 'Lưu một lần, thêm bao nhiêu tài khoản Drive tuỳ thích.' }
              ].map((s) => (
                <li
                  key={s.step}
                  className="rounded-lg border border-border bg-surface p-2.5 space-y-0.5"
                >
                  <span className="font-mono text-xs font-semibold text-accent">{s.step}</span>
                  <p className="font-medium text-ink">{s.title}</p>
                  <p className="text-xs text-ink-muted leading-snug">{s.desc}</p>
                </li>
              ))}
            </ol>
          </div>
        </EmptyState>
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<HardDrive className="size-5" />}
          title="Chưa liên kết tài khoản Google Drive nào"
          description="Google OAuth2 đã sẵn sàng. Kết nối tài khoản đầu tiên để xem dung lượng, duyệt thư mục và tìm tệp nặng."
          action={
            <Button
              type="button"
              className="min-h-10"
              disabled={startOAuth.isPending}
              onClick={() => startOAuth.mutate()}
            >
              {startOAuth.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              <span>Kết nối tài khoản Google</span>
            </Button>
          }
        />
      ) : (
        <>
          {/* Thanh tổng hợp 4 StatTile */}
          <section
            aria-label="Tổng hợp dung lượng Google Drive"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
          >
            <StatTile
              label="Tài khoản"
              value={accounts.length}
              hint="Đang liên kết"
              icon={<HardDrive className="size-3.5" />}
            />
            <StatTile
              label="Đã dùng"
              value={formatDriveBytes(totals.usage)}
              hint={
                !totals.hasUnlimited
                  ? `Tổng ${formatDriveBytes(totals.limit)}${totals.pct !== null ? ` (${totals.pct}%)` : ''}`
                  : 'Có gói không giới hạn'
              }
              tone={
                totals.pct !== null && totals.pct >= 90
                  ? 'danger'
                  : totals.pct !== null && totals.pct >= 75
                    ? 'warning'
                    : 'accent'
              }
            />
            <StatTile
              label="Còn trống"
              value={totals.free === null ? '∞' : formatDriveBytes(totals.free)}
              hint={`Drive: ${formatDriveBytes(totals.drive)}`}
              tone="success"
            />
            <StatTile
              label="Thùng rác"
              value={formatDriveBytes(totals.trash)}
              hint={totals.trash > 0 ? 'Bấm tab Thùng rác để dọn' : 'Đã sạch sẽ'}
              tone={totals.trash > 0 ? 'warning' : 'default'}
              icon={<Trash2 className="size-3.5" />}
              onClick={() => setExplorerTab('trash')}
            />
          </section>

          {/* Danh sách thẻ tài khoản */}
          <section
            aria-label="Tài khoản Google Drive"
            className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
          >
            {accounts.map((acc) => {
              const limit = acc.quotaLimitBytes;
              const pct =
                limit && limit > 0
                  ? Math.min(100, Math.round((acc.quotaUsageBytes / limit) * 100))
                  : null;
              const driveCleanBytes = Math.max(0, acc.quotaDriveBytes - acc.quotaTrashBytes);
              const drivePct = limit && limit > 0 ? (driveCleanBytes / limit) * 100 : 0;
              const trashPct = limit && limit > 0 ? (acc.quotaTrashBytes / limit) * 100 : 0;
              const otherPct = limit && limit > 0 ? (acc.quotaOtherBytes / limit) * 100 : 0;
              const freeBytes = limit !== null ? Math.max(0, limit - acc.quotaUsageBytes) : null;
              const isSelected =
                explorerTab === 'folders'
                  ? activeBrowseAccount?.id === acc.id
                  : heavyScopeAccountId === acc.id;

              return (
                <article
                  key={acc.id}
                  className={cn(
                    'relative flex min-w-0 flex-col gap-3 rounded-lg border p-3.5 transition-colors duration-150',
                    isSelected
                      ? 'border-accent bg-accent-soft/20 ring-1 ring-accent/35'
                      : 'border-border bg-surface hover:border-border-strong'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectAccountCard(acc)}
                      aria-pressed={isSelected}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left focus-visible:outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                      {acc.avatarUrl ? (
                        <img
                          src={acc.avatarUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="size-9 shrink-0 rounded-full border border-border object-cover"
                        />
                      ) : (
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-2 border border-border text-xs font-medium text-ink">
                          {(acc.label || acc.displayName || acc.email).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h2 className="truncate text-sm font-semibold text-ink">
                            {acc.label || acc.displayName}
                          </h2>
                          {isSelected && (
                            <Badge className="shrink-0 bg-accent-soft text-accent-soft-fg border border-accent/30 text-xs px-1.5 py-0">
                              Đang xem
                            </Badge>
                          )}
                        </div>
                        <p className="truncate font-mono text-xs text-ink-muted">{acc.email}</p>
                      </div>
                    </button>

                    <div className="relative z-10 flex items-center gap-1 shrink-0">
                      {pct !== null && (
                        <span
                          className={cn(
                            'pointer-events-none rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold tabular-nums',
                            pct >= 85
                              ? 'bg-status-danger-soft text-status-danger-fg'
                              : pct >= 70
                                ? 'bg-status-warning-soft text-status-warning-fg'
                                : 'bg-surface-2 text-ink'
                          )}
                        >
                          {pct}%
                        </span>
                      )}

                      <Popover
                        open={openMenuId === acc.id}
                        onOpenChange={(open) => setOpenMenuId(open ? acc.id : null)}
                      >
                        <PopoverTrigger
                          render={
                            <Button
                              type="button"
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Tuỳ chọn cho ${acc.email}`}
                              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                            >
                              <MoreHorizontal className="size-4" aria-hidden="true" />
                            </Button>
                          }
                        />
                        <PopoverContent align="end" className="w-44 space-y-1 p-1.5">
                          <button
                            type="button"
                            disabled={syncOne.isPending}
                            onClick={() => {
                              setOpenMenuId(null);
                              syncOne.mutate(acc.id);
                            }}
                            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                          >
                            <RefreshCw className="size-3.5 text-ink-muted" aria-hidden="true" />
                            <span>Làm mới</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setLabelDraft(acc.label ?? '');
                              setRenamingAccount(acc);
                            }}
                            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                          >
                            <Pencil className="size-3.5 text-ink-muted" aria-hidden="true" />
                            <span>Đổi nhãn</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setDeletingAccount(acc);
                            }}
                            className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>Gỡ kết nối</span>
                          </button>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>

                  {acc.syncStatus !== 'ok' && acc.syncMessage && (
                    <p className="rounded-md bg-status-warning-soft px-2 py-1.5 text-xs text-status-warning-fg">
                      {acc.syncMessage}
                    </p>
                  )}

                  <div className="space-y-2 text-left">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold tabular-nums text-ink">
                        {formatDriveBytes(acc.quotaUsageBytes)}
                        <span className="font-normal text-ink-muted">
                          {' '}
                          / {formatDriveBytes(acc.quotaLimitBytes)}
                        </span>
                      </span>
                      {freeBytes !== null && (
                        <span className="text-xs text-ink-secondary">
                          Trống {formatDriveBytes(freeBytes)}
                        </span>
                      )}
                    </div>

                    {limit !== null && limit > 0 && (
                      <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
                        <div
                          className="h-full bg-accent"
                          style={{ width: `${Math.min(100, drivePct)}%` }}
                        />
                        <div
                          className="h-full bg-status-warning"
                          style={{ width: `${Math.min(100, trashPct)}%` }}
                        />
                        <div
                          className="h-full bg-ink-muted/60"
                          style={{ width: `${Math.min(100, otherPct)}%` }}
                        />
                      </div>
                    )}

                    {/* Chú giải màu sắc khớp từng đoạn thanh dung lượng */}
                    <div className="grid grid-cols-3 gap-1 pt-0.5 text-xs text-ink-secondary">
                      <span className="inline-flex items-center gap-1 truncate">
                        <span className="size-2 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                        <span className="truncate">
                          Drive <strong className="font-mono text-ink">{formatDriveBytes(driveCleanBytes)}</strong>
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        <span
                          className="size-2 shrink-0 rounded-full bg-status-warning"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          Rác <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaTrashBytes)}</strong>
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1 truncate">
                        <span
                          className="size-2 shrink-0 rounded-full bg-ink-muted/60"
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          Khác <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaOtherBytes)}</strong>
                        </span>
                      </span>
                    </div>

                    {acc.lastSyncedAt && (
                      <p className="flex items-center gap-1 text-xs font-mono text-ink-muted pt-0.5 border-t border-border/60">
                        <Clock className="size-3 shrink-0" aria-hidden="true" />
                        <span>Đồng bộ: {formatSyncedRelative(acc.lastSyncedAt)}</span>
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </section>

          {/* Duyệt Thư mục / Top tệp nặng / Thùng rác */}
          <section
            aria-label="Duyệt thư mục và tệp"
            className="space-y-3.5 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
          >
            <Tabs
              value={explorerTab}
              onValueChange={(v) => setExplorerTab(v as ExplorerTab)}
              className="space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-wrap justify-start gap-1 p-1 bg-surface-2">
                  <TabsTrigger value="folders" className="flex-none h-auto min-h-11 sm:min-h-9 px-3 py-1 text-xs">
                    <Folder className="size-3.5" aria-hidden="true" />
                    <span>Thư mục</span>
                  </TabsTrigger>
                  <TabsTrigger value="heavy" className="flex-none h-auto min-h-11 sm:min-h-9 px-3 py-1 text-xs">
                    <HardDrive className="size-3.5" aria-hidden="true" />
                    <span>Top tệp nặng nhất</span>
                  </TabsTrigger>
                  <TabsTrigger value="trash" className="flex-none h-auto min-h-11 sm:min-h-9 px-3 py-1 text-xs">
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>Thùng rác</span>
                  </TabsTrigger>
                </TabsList>

                <div className="flex flex-wrap items-center gap-2">
                  {explorerTab === 'trash' && (
                    <a
                      href={
                        trashTargetAccount
                          ? `https://drive.google.com/drive/trash?authuser=${encodeURIComponent(trashTargetAccount.email)}`
                          : 'https://drive.google.com/drive/trash'
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      title={
                        trashTargetAccount
                          ? `Mở Thùng rác của ${trashTargetAccount.email}`
                          : 'Chọn 1 tài khoản cụ thể bên cạnh để mở đúng Thùng rác Google Drive'
                      }
                      className="inline-flex min-h-10 sm:min-h-8 items-center gap-1.5 rounded-md border border-status-warning/40 bg-status-warning-soft/50 px-3 text-xs font-medium text-status-warning-fg hover:bg-status-warning-soft transition-colors"
                    >
                      <span>
                        {trashTargetAccount
                          ? `Mở Thùng rác (${trashTargetAccount.label || trashTargetAccount.email.split('@')[0]}) →`
                          : 'Mở Thùng rác Drive →'}
                      </span>
                      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                    </a>
                  )}

                  {explorerTab !== 'folders' && accounts.length > 1 && (
                    <div
                      className="flex flex-wrap items-center gap-1"
                      role="group"
                      aria-label="Phạm vi tài khoản"
                    >
                      <button
                        type="button"
                        aria-pressed={heavyScopeAccountId === 'all'}
                        onClick={() => setHeavyScopeAccountId('all')}
                        className={cn(CHIP, heavyScopeAccountId === 'all' ? CHIP_ON : CHIP_OFF)}
                      >
                        Tất cả ({accounts.length})
                      </button>
                      {accounts.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          aria-pressed={heavyScopeAccountId === acc.id}
                          onClick={() => setHeavyScopeAccountId(acc.id)}
                          className={cn(CHIP, heavyScopeAccountId === acc.id ? CHIP_ON : CHIP_OFF)}
                        >
                          <span className="max-w-28 truncate">
                            {acc.label || acc.email.split('@')[0]}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Thanh tìm kiếm tệp & lọc theo loại MIME */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div
                  className="flex flex-wrap items-center gap-1"
                  role="group"
                  aria-label="Lọc theo loại tệp"
                >
                  {MIME_FILTER_OPTIONS.map((opt) => {
                    const active = mimeFilter === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setMimeFilter(opt.id)}
                        className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                <div className="relative w-full sm:w-64">
                  <Label htmlFor="gdrive-file-search" className="sr-only">
                    Tìm tên tệp hoặc thư mục
                  </Label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
                    aria-hidden="true"
                  />
                  <Input
                    id="gdrive-file-search"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Lọc tên tệp…"
                    className="h-10 sm:h-8 pl-8 pr-10 text-xs"
                  />
                  {fileSearch && (
                    <button
                      type="button"
                      onClick={() => setFileSearch('')}
                      aria-label="Xoá từ khoá tìm tệp"
                      className="absolute top-1/2 right-0 sm:right-1 flex min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <TabsContent value="folders">
                {activeBrowseAccount && (
                  <div className="space-y-3">
                    <nav
                      aria-label="Đường dẫn thư mục"
                      className="flex flex-wrap items-center gap-0.5 rounded-lg border border-border bg-surface-2/60 px-2.5 py-1 text-xs"
                    >
                      <span className="px-1 font-medium text-ink-muted">
                        {activeBrowseAccount.label || activeBrowseAccount.email}:
                      </span>
                      {breadcrumbs.map((node, idx) => {
                        const isLast = idx === breadcrumbs.length - 1;
                        return (
                          <span key={node.id} className="inline-flex items-center gap-0.5">
                            {idx > 0 && (
                              <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />
                            )}
                            {isLast ? (
                              <span className="inline-flex min-h-10 sm:min-h-8 items-center px-1.5 font-semibold text-ink">
                                {node.name}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                                className="inline-flex min-h-10 sm:min-h-8 items-center rounded-md px-1.5 cursor-pointer text-accent hover:bg-surface hover:underline"
                              >
                                {node.name}
                              </button>
                            )}
                          </span>
                        );
                      })}
                    </nav>

                    {folderQuery.isLoading ? (
                      <div className="space-y-2">
                        {Array.from({ length: 4 }).map((_, i) => (
                          <Skeleton key={i} className="h-11 w-full rounded-lg" />
                        ))}
                      </div>
                    ) : folderQuery.isError ? (
                      <ErrorState
                        compact
                        title="Không đọc được nội dung thư mục"
                        description={
                          folderQuery.error instanceof Error
                            ? folderQuery.error.message
                            : 'Kiểm tra quyền truy cập hoặc thử lại.'
                        }
                        onRetry={() => void folderQuery.refetch()}
                      />
                    ) : rawFolderItems.length === 0 ? (
                      <EmptyState
                        compact
                        icon={<Folder className="size-4" />}
                        title="Thư mục trống"
                        description="Chưa có tệp hay thư mục con nào trong mục này."
                      />
                    ) : filteredFolderItems.length === 0 ? (
                      <EmptyState
                        compact
                        icon={<Search className="size-4" />}
                        title="Không có tệp khớp bộ lọc"
                        description={
                          folderQuery.hasNextPage
                            ? 'Chưa có tệp khớp trong phần đã tải — bấm Tải thêm để tìm tiếp ở trang sau.'
                            : undefined
                        }
                        action={
                          <div className="flex flex-wrap items-center justify-center gap-2">
                            {folderQuery.hasNextPage && (
                              <Button
                                type="button"
                                size="sm"
                                disabled={folderQuery.isFetchingNextPage}
                                onClick={() => void folderQuery.fetchNextPage()}
                              >
                                {folderQuery.isFetchingNextPage && (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                                )}
                                <span>
                                  {folderQuery.isFetchingNextPage ? 'Đang tải thêm…' : 'Tải thêm'}
                                </span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setFileSearch('');
                                setMimeFilter('all');
                              }}
                            >
                              Xoá bộ lọc
                            </Button>
                          </div>
                        }
                      />
                    ) : (
                      <div className="space-y-3">
                        {mimeFilter !== 'all' && filteredFolderFileCount === 0 && (
                          <p className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-xs text-ink-secondary">
                            Chưa thấy tệp{' '}
                            <strong className="text-ink">
                              {MIME_FILTER_OPTIONS.find((o) => o.id === mimeFilter)?.label}
                            </strong>{' '}
                            ngay tại cấp này — bạn vẫn có thể mở các thư mục con bên dưới
                            {folderQuery.hasNextPage ? ' hoặc bấm "Tải thêm" để quét tiếp.' : '.'}
                          </p>
                        )}
                        <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                          {filteredFolderItems.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-2 bg-surface px-3 py-2 text-xs hover:bg-surface-2/60"
                            >
                              {item.isFolder ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setBreadcrumbs((prev) => [
                                      ...prev,
                                      { id: item.id, name: item.name }
                                    ])
                                  }
                                  className="flex min-h-10 sm:min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-medium text-ink hover:text-accent"
                                >
                                  {renderFileIcon(item)}
                                  <span className="truncate">{item.name}</span>
                                </button>
                              ) : (
                                <div className="flex min-h-10 sm:min-h-8 min-w-0 flex-1 items-center gap-2">
                                  {renderFileIcon(item)}
                                  <span className="truncate text-ink">{item.name}</span>
                                </div>
                              )}

                              <div className="flex shrink-0 items-center gap-2">
                                {!item.isFolder && (
                                  <span className="font-mono text-xs font-medium tabular-nums text-ink">
                                    {formatDriveBytes(item.sizeBytes)}
                                  </span>
                                )}
                                {item.modifiedTime && (
                                  <span className="hidden font-mono text-xs text-ink-muted sm:inline">
                                    {formatShortDate(item.modifiedTime)}
                                  </span>
                                )}
                                {item.webViewLink && (
                                  <a
                                    href={item.webViewLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={`Mở ${item.name} trên Google Drive`}
                                    title="Mở trên Google Drive"
                                    className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
                                  >
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>

                        {folderQuery.hasNextPage && (
                          <div className="flex justify-center pt-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={folderQuery.isFetchingNextPage}
                              onClick={() => void folderQuery.fetchNextPage()}
                              className="min-h-10 sm:min-h-9"
                            >
                              {folderQuery.isFetchingNextPage && (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                              )}
                              <span>
                                {folderQuery.isFetchingNextPage ? 'Đang tải thêm…' : 'Tải thêm'}
                              </span>
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="heavy">
                {heavyQuery.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full rounded-lg" />
                    ))}
                  </div>
                ) : heavyQuery.isError ? (
                  <ErrorState
                    compact
                    title="Không tải được danh sách tệp nặng"
                    description={
                      heavyQuery.error instanceof Error
                        ? heavyQuery.error.message
                        : 'Kết nối tới Google Drive tạm gián đoạn.'
                    }
                    onRetry={() => void heavyQuery.refetch()}
                  />
                ) : rawHeavyItems.length === 0 && heavyFailedCount > 0 ? (
                  <ErrorState
                    compact
                    title={`Không thể đọc dữ liệu từ ${heavyFailedCount} tài khoản Google Drive`}
                    description={
                      heavyFailedAccounts[0]?.message ||
                      'Phiên kết nối có thể đã hết hạn. Hãy bấm Kết nối lại hoặc thử làm mới.'
                    }
                    onRetry={() => void heavyQuery.refetch()}
                  />
                ) : rawHeavyItems.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<HardDrive className="size-4" />}
                    title="Chưa có tệp nào"
                    description="Không tìm thấy tệp dung lượng lớn trong phạm vi tài khoản đã chọn."
                  />
                ) : filteredHeavyItems.length === 0 && hasActiveFileFilter ? (
                  <EmptyState
                    compact
                    icon={<Search className="size-4" />}
                    title="Không có tệp khớp bộ lọc"
                    action={
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setFileSearch('');
                          setMimeFilter('all');
                        }}
                      >
                        Xoá bộ lọc
                      </Button>
                    }
                  />
                ) : (
                  <div className="space-y-2.5">
                    {heavyFailedCount > 0 && (
                      <p className="rounded-lg border border-status-warning/35 bg-status-warning-soft/50 px-3 py-2 text-xs text-status-warning-fg">
                        Không đọc được dữ liệu từ {heavyFailedCount} tài khoản (
                        {heavyFailedAccounts.map((a) => a.email).join(', ')}). Hãy kết nối lại tài khoản đó để xem đầy đủ.
                      </p>
                    )}
                    <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                      {filteredHeavyItems.map((item) => (
                        <li
                          key={`${item.accountId}:${item.id}`}
                          className="flex items-center justify-between gap-2 bg-surface px-3 py-2 text-xs hover:bg-surface-2/60"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            {renderFileIcon(item)}
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink">{item.name}</p>
                              <p className="truncate font-mono text-xs text-ink-muted">
                                {item.accountLabel
                                  ? `${item.accountLabel} (${item.accountEmail})`
                                  : item.accountEmail}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink">
                              {formatDriveBytes(item.sizeBytes)}
                            </span>
                            {item.webViewLink && (
                              <a
                                href={item.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Mở ${item.name} trên Google Drive`}
                                title="Mở trên Google Drive"
                                className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
                              >
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </TabsContent>

              <TabsContent value="trash">
                {heavyQuery.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full rounded-lg" />
                    ))}
                  </div>
                ) : heavyQuery.isError ? (
                  <ErrorState
                    compact
                    title="Không tải được Thùng rác"
                    description={
                      heavyQuery.error instanceof Error
                        ? heavyQuery.error.message
                        : 'Kết nối tới Google Drive tạm gián đoạn.'
                    }
                    onRetry={() => void heavyQuery.refetch()}
                  />
                ) : rawHeavyItems.length === 0 && heavyFailedCount > 0 ? (
                  <ErrorState
                    compact
                    title={`Không kiểm tra được Thùng rác của ${heavyFailedCount} tài khoản`}
                    description={
                      heavyFailedAccounts[0]?.message ||
                      'Phiên Google Drive đã hết hạn hoặc lỗi truy cập. Hãy bấm Kết nối lại.'
                    }
                    onRetry={() => void heavyQuery.refetch()}
                  />
                ) : rawHeavyItems.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<Trash2 className="size-4" />}
                    title="Không có tệp nào trong Thùng rác"
                    description="Dung lượng thùng rác đang sạch sẽ."
                  />
                ) : filteredHeavyItems.length === 0 && hasActiveFileFilter ? (
                  <EmptyState
                    compact
                    icon={<Search className="size-4" />}
                    title="Không có tệp khớp bộ lọc"
                    action={
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setFileSearch('');
                          setMimeFilter('all');
                        }}
                      >
                        Xoá bộ lọc
                      </Button>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                    {filteredHeavyItems.map((item) => (
                      <li
                        key={`${item.accountId}:${item.id}`}
                        className="flex items-center justify-between gap-2 bg-surface px-3 py-2 text-xs hover:bg-surface-2/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {renderFileIcon(item)}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{item.name}</p>
                            <p className="truncate font-mono text-xs text-ink-muted">
                              {item.accountLabel
                                ? `${item.accountLabel} (${item.accountEmail})`
                                : item.accountEmail}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-ink">
                            {formatDriveBytes(item.sizeBytes)}
                          </span>
                          {item.webViewLink && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Mở ${item.name} trên Google Drive`}
                              title="Mở trên Google Drive"
                              className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
                            >
                              <ExternalLink className="size-3.5" aria-hidden="true" />
                            </a>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </TabsContent>
            </Tabs>
          </section>
        </>
      )}

      {/* OAuth Config Dialog */}
      <Dialog open={configDialogOpen} onOpenChange={setConfigDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Cấu hình Google OAuth2</DialogTitle>
          </DialogHeader>

          {oauth && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-ink">Authorized redirect URI</span>
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface-2/60 px-2.5 py-1.5">
                  <code className="min-w-0 flex-1 break-all font-mono text-xs text-ink">
                    {oauth.redirectUri}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void copyRedirectUri()}
                    className="h-8 shrink-0 px-2 text-xs"
                  >
                    <Copy className="size-3" aria-hidden="true" />
                    Chép
                  </Button>
                </div>
              </div>

              <details className="group rounded-lg border border-border bg-surface-2/50">
                <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between px-3 text-xs font-medium text-ink">
                  <span>Hướng dẫn tạo OAuth trên Google Cloud</span>
                  <ChevronDown
                    className="size-3.5 text-ink-muted transition-transform duration-180 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ol className="list-decimal space-y-1.5 border-t border-border p-3 pl-7 text-xs leading-relaxed text-ink-secondary">
                  <li>
                    Mở <strong className="text-ink">Google Cloud Console</strong> → Library → bật{' '}
                    <strong className="text-ink">Google Drive API</strong>.
                  </li>
                  <li>
                    Vào <strong className="text-ink">OAuth consent screen</strong> → External →{' '}
                    <strong className="text-ink">Publish App</strong>.
                  </li>
                  <li>
                    Vào <strong className="text-ink">Credentials</strong> → Create OAuth client ID
                    (Web application) và dán Redirect URI ở trên.
                  </li>
                </ol>
              </details>

              {oauth.source === 'env' ? (
                <div className="space-y-3">
                  <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                    <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
                    Đang dùng biến môi trường máy chủ (
                    <code className="font-mono">{oauth.clientId.slice(0, 24)}…</code>).
                  </p>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfigDialogOpen(false)}
                    >
                      Đóng
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <form onSubmit={(e) => void handleSaveOAuthConfig(e)} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="gdrive-client-id" className="text-xs font-medium">
                      Client ID
                    </Label>
                    <Input
                      id="gdrive-client-id"
                      value={clientIdInput}
                      placeholder="1234567890-xxxx.apps.googleusercontent.com"
                      onChange={(e) => setClientIdInput(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="gdrive-client-secret" className="text-xs font-medium">
                      Client Secret {oauth.configured ? '(bỏ trống để giữ nguyên)' : ''}
                    </Label>
                    <Input
                      id="gdrive-client-secret"
                      type="password"
                      value={clientSecretInput}
                      placeholder="GOCSPX-…"
                      onChange={(e) => setClientSecretInput(e.target.value)}
                      className="font-mono text-xs"
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setConfigDialogOpen(false)}
                    >
                      Đóng
                    </Button>
                    <Button type="submit" disabled={saveConfig.isPending}>
                      {saveConfig.isPending && (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      )}
                      Lưu cấu hình
                    </Button>
                  </DialogFooter>
                </form>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Rename Label Dialog */}
      <Dialog
        open={renamingAccount !== null}
        onOpenChange={(open) => {
          if (!open) setRenamingAccount(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Đổi nhãn tài khoản</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!renamingAccount) return;
              updateLabel.mutate({
                id: renamingAccount.id,
                label: labelDraft.trim() || null
              });
              setRenamingAccount(null);
            }}
            className="space-y-3"
          >
            <div className="space-y-1">
              <Label htmlFor="gd-label-input" className="text-xs">
                Tên gợi nhớ
              </Label>
              <Input
                id="gd-label-input"
                value={labelDraft}
                maxLength={60}
                placeholder="VD: Acc lưu clip stream"
                onChange={(e) => setLabelDraft(e.target.value)}
                autoFocus
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRenamingAccount(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={updateLabel.isPending}>
                Lưu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirm Dialog */}
      <Dialog
        open={deletingAccount !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingAccount(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Gỡ kết nối Google Drive?</DialogTitle>
            <DialogDescription>
              Ngắt kết nối <strong className="text-ink">{deletingAccount?.email}</strong>? Tệp trên
              Google Drive không bị ảnh hưởng.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeletingAccount(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (!deletingAccount) return;
                deleteAccount.mutate(deletingAccount.id);
                setDeletingAccount(null);
              }}
            >
              Gỡ kết nối
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
