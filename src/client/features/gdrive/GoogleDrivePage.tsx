import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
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
  Settings2,
  ShieldCheck,
  Trash2
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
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
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatDriveBytes } from '../../../shared/genshin-drive-helpers';
import type { GDriveAccountView, GDriveFileItem } from '../../../shared/types';
import {
  useDeleteGDriveAccount,
  useGDriveFolder,
  useGDriveHeavyFiles,
  useGDriveOverview,
  useSaveGDriveOAuthConfig,
  useStartGDriveOAuth,
  useSyncAllGDriveAccounts,
  useSyncGDriveAccount,
  useUpdateGDriveAccountLabel
} from './queries';

type ExplorerTab = 'folders' | 'heavy' | 'trash';

interface BreadcrumbNode {
  id: string;
  name: string;
}

const CHIP =
  'inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

function renderFileIcon(item: GDriveFileItem) {
  if (item.isFolder) return <Folder className="size-4 shrink-0 text-accent" aria-hidden="true" />;
  const m = item.mimeType.toLowerCase();
  if (m.startsWith('video/'))
    return <Film className="size-4 shrink-0 text-ev-terracotta-fg" aria-hidden="true" />;
  if (m.startsWith('image/'))
    return <ImageIcon className="size-4 shrink-0 text-ev-cobalt-fg" aria-hidden="true" />;
  if (m.includes('zip') || m.includes('rar') || m.includes('7z') || m.includes('tar')) {
    return <FileArchive className="size-4 shrink-0 text-ev-amber-fg" aria-hidden="true" />;
  }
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

  const folderQuery = useGDriveFolder(
    explorerTab === 'folders' ? (activeBrowseAccount?.id ?? null) : null,
    currentFolder.id
  );
  const heavyQuery = useGDriveHeavyFiles(
    explorerTab === 'trash' ? 'trash' : 'heavy',
    heavyScopeAccountId,
    accounts.length > 0 && (explorerTab === 'heavy' || explorerTab === 'trash')
  );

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

  const selectAccountForBrowse = (acc: GDriveAccountView) => {
    setSelectedAccountId(acc.id);
    setBreadcrumbs([{ id: 'root', name: 'Drive của tôi' }]);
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

  return (
    <div className="space-y-6">
      {/* Đầu trang */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Google Drive
        </h1>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {oauth && (
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfigDialogOpen(true)}
              className="min-h-10"
            >
              <Settings2 className="size-4" aria-hidden="true" />
              <span>Cấu hình OAuth</span>
            </Button>
          )}
          {accounts.length > 0 && (
            <Button
              type="button"
              variant="outline"
              disabled={syncAll.isPending}
              onClick={() => syncAll.mutate()}
              className="min-h-10"
            >
              {syncAll.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
              <span>Làm mới</span>
            </Button>
          )}
          {oauth?.configured && (
            <Button
              type="button"
              disabled={startOAuth.isPending}
              onClick={() => startOAuth.mutate()}
              className="min-h-10"
            >
              {startOAuth.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              <span>Kết nối tài khoản</span>
            </Button>
          )}
        </div>
      </header>

      {/* Trạng thái tải / lỗi / trống */}
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-14 w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Skeleton className="h-36 rounded-xl" />
            <Skeleton className="h-36 rounded-xl" />
          </div>
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface p-8 text-center">
          <AlertCircle className="size-6 text-status-danger-fg" aria-hidden="true" />
          <p className="text-sm text-ink">
            {error instanceof Error ? error.message : 'Chưa tải được danh sách Google Drive.'}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : !oauth?.configured && accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-ink-muted">
            <HardDrive className="size-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-secondary max-w-md">
            Chưa cấu hình Google OAuth. Nhập Client ID &amp; Secret một lần để kết nối các tài khoản
            Drive.
          </p>
          <Button type="button" onClick={() => setConfigDialogOpen(true)}>
            <Settings2 className="size-4" aria-hidden="true" />
            Cấu hình OAuth
          </Button>
        </div>
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-ink-muted">
            <HardDrive className="size-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-secondary max-w-md">
            Chưa liên kết tài khoản Google Drive nào.
          </p>
          <Button
            type="button"
            disabled={startOAuth.isPending}
            onClick={() => startOAuth.mutate()}
          >
            <Plus className="size-4" aria-hidden="true" />
            Kết nối tài khoản Google
          </Button>
        </div>
      ) : (
        <>
          {/* Thanh tổng hợp 1 dòng */}
          <p
            aria-label="Tổng hợp dung lượng Google Drive"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-surface px-4 py-3 font-mono text-xs tabular-nums text-ink-secondary"
          >
            <span>
              <strong className="text-ink">{accounts.length}</strong> tài khoản
            </span>
            <span>·</span>
            <span>
              Đã dùng <strong className="text-ink">{formatDriveBytes(totals.usage)}</strong>
              {!totals.hasUnlimited ? ` / ${formatDriveBytes(totals.limit)}` : ''}
              {totals.pct !== null ? ` (${totals.pct}%)` : ''}
            </span>
            <span>·</span>
            <span>
              Trống{' '}
              <strong className="text-ink">
                {totals.free === null ? 'Không giới hạn' : formatDriveBytes(totals.free)}
              </strong>
            </span>
            <span>·</span>
            <span>
              Thùng rác <strong className="text-ink">{formatDriveBytes(totals.trash)}</strong>
            </span>
          </p>

          {/* Danh sách thẻ tài khoản (bấm thẻ để duyệt thư mục) */}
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
              const isSelected = activeBrowseAccount?.id === acc.id;

              return (
                <article
                  key={acc.id}
                  className={cn(
                    'flex min-w-0 flex-col gap-3 rounded-xl border p-3.5 transition-colors duration-180',
                    isSelected
                      ? 'border-accent bg-accent-soft/20'
                      : 'border-border bg-surface hover:border-border-strong'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => selectAccountForBrowse(acc)}
                      aria-pressed={isSelected}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left"
                    >
                      {acc.avatarUrl ? (
                        <img
                          src={acc.avatarUrl}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="size-9 shrink-0 rounded-full border border-border object-cover"
                        />
                      ) : (
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-fg">
                          {(acc.label || acc.displayName || acc.email).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold text-ink">
                          {acc.label || acc.displayName}
                        </h2>
                        <p className="truncate font-mono text-[11px] text-ink-muted">{acc.email}</p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {pct !== null && (
                        <span
                          className={cn(
                            'rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold',
                            pct >= 85
                              ? 'bg-status-danger-soft text-status-danger-fg'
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
                              className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8"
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
                    <p className="rounded-md bg-status-warning-soft px-2 py-1.5 text-[11px] text-ink">
                      {acc.syncMessage}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={() => selectAccountForBrowse(acc)}
                    className="space-y-1.5 text-left cursor-pointer"
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-ink">
                        {formatDriveBytes(acc.quotaUsageBytes)}
                        <span className="font-normal text-ink-muted">
                          {' '}
                          / {formatDriveBytes(acc.quotaLimitBytes)}
                        </span>
                      </span>
                      {freeBytes !== null && (
                        <span className="text-[11px] text-ink-secondary">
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

                    <div className="grid grid-cols-3 gap-1 pt-0.5 text-[11px] text-ink-secondary">
                      <span className="truncate">
                        Drive: <strong className="font-mono text-ink">{formatDriveBytes(driveCleanBytes)}</strong>
                      </span>
                      <span className="truncate">
                        Rác: <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaTrashBytes)}</strong>
                      </span>
                      <span className="truncate">
                        Khác: <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaOtherBytes)}</strong>
                      </span>
                    </div>
                  </button>
                </article>
              );
            })}
          </section>

          {/* Duyệt Thư mục / Top tệp nặng / Thùng rác */}
          <section
            aria-label="Duyệt thư mục và tệp"
            className="space-y-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
          >
            <Tabs
              value={explorerTab}
              onValueChange={(v) => setExplorerTab(v as ExplorerTab)}
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-wrap justify-start gap-1 p-1 bg-surface-2">
                  <TabsTrigger value="folders" className="flex-none h-auto min-h-8 px-3 py-1 text-xs">
                    <Folder className="size-3.5" aria-hidden="true" />
                    <span>Thư mục</span>
                  </TabsTrigger>
                  <TabsTrigger value="heavy" className="flex-none h-auto min-h-8 px-3 py-1 text-xs">
                    <HardDrive className="size-3.5" aria-hidden="true" />
                    <span>Top tệp nặng nhất</span>
                  </TabsTrigger>
                  <TabsTrigger value="trash" className="flex-none h-auto min-h-8 px-3 py-1 text-xs">
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>Thùng rác</span>
                  </TabsTrigger>
                </TabsList>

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

              <TabsContent value="folders">
                {activeBrowseAccount && (
                  <div className="space-y-3">
                    <nav
                      aria-label="Đường dẫn thư mục"
                      className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-ink-muted">
                        {activeBrowseAccount.label || activeBrowseAccount.email}:
                      </span>
                      {breadcrumbs.map((node, idx) => {
                        const isLast = idx === breadcrumbs.length - 1;
                        return (
                          <span key={node.id} className="inline-flex items-center gap-1">
                            {idx > 0 && (
                              <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />
                            )}
                            {isLast ? (
                              <span className="font-semibold text-ink">{node.name}</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setBreadcrumbs((prev) => prev.slice(0, idx + 1))}
                                className="cursor-pointer text-accent hover:underline"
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
                      <p className="rounded-lg border border-border bg-surface-2 p-4 text-xs text-status-danger-fg">
                        {folderQuery.error instanceof Error
                          ? folderQuery.error.message
                          : 'Không đọc được nội dung thư mục.'}
                      </p>
                    ) : (folderQuery.data?.items.length ?? 0) === 0 ? (
                      <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-ink-muted">
                        Thư mục trống.
                      </p>
                    ) : (
                      <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                        {folderQuery.data!.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-2 bg-surface px-3 py-2.5 text-xs hover:bg-surface-2/60"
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
                                className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-medium text-ink hover:text-accent"
                              >
                                {renderFileIcon(item)}
                                <span className="truncate">{item.name}</span>
                              </button>
                            ) : (
                              <div className="flex min-w-0 flex-1 items-center gap-2">
                                {renderFileIcon(item)}
                                <span className="truncate text-ink">{item.name}</span>
                              </div>
                            )}

                            <div className="flex shrink-0 items-center gap-2.5">
                              {!item.isFolder && (
                                <span className="font-mono text-[11px] font-medium text-ink">
                                  {formatDriveBytes(item.sizeBytes)}
                                </span>
                              )}
                              {item.modifiedTime && (
                                <span className="hidden font-mono text-[11px] text-ink-muted sm:inline">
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
                                  className="inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
                                >
                                  <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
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
                ) : (heavyQuery.data?.items.length ?? 0) === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-ink-muted">
                    Chưa có tệp nào.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                    {heavyQuery.data!.items.map((item) => (
                      <li
                        key={`${item.accountId}:${item.id}`}
                        className="flex items-center justify-between gap-2 bg-surface px-3 py-2.5 text-xs hover:bg-surface-2/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {renderFileIcon(item)}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{item.name}</p>
                            <p className="truncate font-mono text-[11px] text-ink-muted">
                              {item.accountLabel
                                ? `${item.accountLabel} (${item.accountEmail})`
                                : item.accountEmail}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                            {formatDriveBytes(item.sizeBytes)}
                          </span>
                          {item.webViewLink && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Mở ${item.name} trên Google Drive`}
                              title="Mở trên Google Drive"
                              className="inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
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

              <TabsContent value="trash">
                {heavyQuery.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full rounded-lg" />
                    ))}
                  </div>
                ) : (heavyQuery.data?.items.length ?? 0) === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-ink-muted">
                    Không có tệp nào trong Thùng rác.
                  </p>
                ) : (
                  <ul className="divide-y divide-border/70 overflow-hidden rounded-lg border border-border">
                    {heavyQuery.data!.items.map((item) => (
                      <li
                        key={`${item.accountId}:${item.id}`}
                        className="flex items-center justify-between gap-2 bg-surface px-3 py-2.5 text-xs hover:bg-surface-2/60"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          {renderFileIcon(item)}
                          <div className="min-w-0">
                            <p className="truncate font-medium text-ink">{item.name}</p>
                            <p className="truncate font-mono text-[11px] text-ink-muted">
                              {item.accountLabel
                                ? `${item.accountLabel} (${item.accountEmail})`
                                : item.accountEmail}
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-semibold text-ink">
                            {formatDriveBytes(item.sizeBytes)}
                          </span>
                          {item.webViewLink && (
                            <a
                              href={item.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Mở ${item.name} trên Google Drive`}
                              title="Mở trên Google Drive"
                              className="inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:bg-surface-2 hover:text-ink"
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
                  <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-ink">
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
                <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                  <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
                  Đang dùng biến môi trường máy chủ (
                  <code className="font-mono">{oauth.clientId.slice(0, 24)}…</code>).
                </p>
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
