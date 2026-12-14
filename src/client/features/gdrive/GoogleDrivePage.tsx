import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import {
  AlertCircle,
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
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
  if (m.startsWith('video/')) return <Film className="size-4 shrink-0 text-ev-terracotta-fg" aria-hidden="true" />;
  if (m.startsWith('image/')) return <ImageIcon className="size-4 shrink-0 text-ev-cobalt-fg" aria-hidden="true" />;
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

  // Cấu hình Google OAuth Client
  const [showConfigForm, setShowConfigForm] = useState(false);
  const [clientIdInput, setClientIdInput] = useState('');
  const [clientSecretInput, setClientSecretInput] = useState('');

  // Chỉnh nhãn gợi nhớ từng acc
  const [editingLabelId, setEditingLabelId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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

  // Xử lý thông báo trả về từ OAuth callback (?connected=... hoặc ?oauth_error=...)
  useEffect(() => {
    const connected = searchParams.get('connected');
    const oauthError = searchParams.get('oauth_error');
    if (!connected && !oauthError) return;

    if (connected) {
      toast.success(`Đã kết nối thành công Google Drive: ${connected}`);
      void refetch();
    } else if (oauthError) {
      toast.error(
        oauthError === 'access_denied'
          ? 'Bạn đã huỷ cấp quyền truy cập Google Drive.'
          : oauthError === 'invalid_state'
            ? 'Phiên xác thực OAuth đã hết hạn. Hãy bấm Kết nối lại.'
            : `Kết nối Google Drive chưa hoàn tất: ${oauthError}`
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

  // Tổng hợp GB trên toàn bộ tài khoản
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
    const pct = !hasUnlimited && limit > 0 ? Math.min(100, Math.round((usage / limit) * 100)) : null;
    return { usage, limit, drive, trash, free, hasUnlimited, pct };
  }, [accounts]);

  const selectAccountForBrowse = (acc: GDriveAccountView) => {
    setSelectedAccountId(acc.id);
    setBreadcrumbs([{ id: 'root', name: 'Drive của tôi' }]);
    setExplorerTab('folders');
  };

  const handleSaveOAuthConfig = async (e: FormEvent) => {
    e.preventDefault();
    if (!clientIdInput.trim()) {
      toast.error('Hãy nhập Google OAuth Client ID.');
      return;
    }
    try {
      await saveConfig.mutateAsync({
        clientId: clientIdInput.trim(),
        ...(clientSecretInput.trim() ? { clientSecret: clientSecretInput.trim() } : {})
      });
      setClientSecretInput('');
      setShowConfigForm(false);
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
      toast.error('Không tự chép được, hãy bôi đen và sao chép trực tiếp.');
    }
  };

  const showConfigSection = !isLoading && oauth && (!oauth.configured || showConfigForm);

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      {/* Đầu trang */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Google Drive
          </h1>
          <p className="text-sm text-ink-muted">
            Quản lý dung lượng GB, cây thư mục và tệp nặng trên nhiều tài khoản Google (chỉ đọc metadata, an toàn tuyệt đối)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {oauth?.configured && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowConfigForm((prev) => !prev)}
            >
              <Settings2 className="size-4" aria-hidden="true" />
              Cấu hình OAuth
            </Button>
          )}
          {accounts.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncAll.isPending}
              onClick={() => syncAll.mutate()}
            >
              {syncAll.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
              Làm mới tất cả
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={!oauth?.configured || startOAuth.isPending}
            onClick={() => startOAuth.mutate()}
          >
            {startOAuth.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="size-4" aria-hidden="true" />
            )}
            Kết nối tài khoản Google
          </Button>
        </div>
      </header>

      {/* Khối cấu hình Google OAuth2 (1 lần duy nhất) */}
      {showConfigSection && oauth && (
        <section
          aria-label="Cấu hình kết nối Google OAuth2"
          className="space-y-4 rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <h2 className="font-display text-base font-semibold text-ink">
                Cài đặt Google OAuth2 (chỉ làm 1 lần cho mọi tài khoản Gmail)
              </h2>
              <p className="text-xs text-ink-muted">
                Nhịp chỉ yêu cầu quyền <code className="font-mono">drive.metadata.readonly</code> — chỉ đọc số GB và tên/kích thước mục, không thể xem nội dung hay xoá tệp của bạn.
              </p>
            </div>
            {oauth.configured && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setShowConfigForm(false)}
              >
                Thu gọn
              </Button>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs">
            <ol className="list-decimal space-y-1.5 pl-4 leading-relaxed text-ink-secondary">
              <li>
                Mở <strong className="text-ink">Google Cloud Console</strong> → tạo Project mới → vào{' '}
                <strong className="text-ink">APIs &amp; Services → Library</strong> và bật{' '}
                <strong className="text-ink">Google Drive API</strong>.
              </li>
              <li>
                Vào <strong className="text-ink">OAuth consent screen</strong> → chọn loại{' '}
                <strong className="text-ink">External</strong> → bấm nút{' '}
                <strong className="text-ink">Publish App (In Production)</strong> (không cần gửi duyệt — bước này giúp token giữ lâu dài, không bị hết hạn sau 7 ngày).
              </li>
              <li>
                Vào <strong className="text-ink">Credentials → Create Credentials → OAuth client ID (Web application)</strong> và dán đúng dòng{' '}
                <strong className="text-ink">Authorized redirect URI</strong> bên dưới:
              </li>
            </ol>

            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5">
              <code className="min-w-0 flex-1 break-all font-mono text-[11px] text-ink">
                {oauth.redirectUri}
              </code>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyRedirectUri()}
                className="h-7 shrink-0 px-2 text-xs"
              >
                <Copy className="size-3" aria-hidden="true" />
                Chép URI
              </Button>
            </div>
          </div>

          {oauth.source === 'env' ? (
            <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
              <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
              Đang sử dụng Google OAuth Client từ biến môi trường máy chủ (Client ID:{' '}
              <code className="font-mono">{oauth.clientId.slice(0, 24)}…</code>).
            </p>
          ) : (
            <form onSubmit={(e) => void handleSaveOAuthConfig(e)} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="gdrive-client-id" className="text-xs font-medium">
                  Google OAuth Client ID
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
                  Client Secret {oauth.configured ? '(bỏ trống để giữ nguyên)' : '(bắt buộc)'}
                </Label>
                <Input
                  id="gdrive-client-secret"
                  type="password"
                  value={clientSecretInput}
                  placeholder="GOCSPX-..."
                  onChange={(e) => setClientSecretInput(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                  <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" />
                  Client Secret &amp; Refresh Token được mã hoá AES-256-GCM trong SQLite trên VPS của bạn.
                </span>
                <Button type="submit" size="sm" disabled={saveConfig.isPending}>
                  {saveConfig.isPending && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                  Lưu cấu hình OAuth
                </Button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Trạng thái tải / lỗi / trống */}
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Skeleton className="h-44 rounded-xl" />
            <Skeleton className="h-44 rounded-xl" />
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
      ) : accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
            <HardDrive className="size-6" aria-hidden="true" />
          </div>
          <div className="max-w-md space-y-1">
            <h2 className="font-display text-base font-semibold text-ink">
              Chưa liên kết tài khoản Google Drive nào
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              {oauth?.configured
                ? 'Bấm "Kết nối tài khoản Google" ở góc trên — bạn có thể liên kết lần lượt nhiều Gmail để gom toàn bộ dung lượng GB, duyệt thư mục và săn tệp nặng trên cùng một trang.'
                : 'Hãy điền Client ID & Client Secret ở khung phía trên trước, sau đó bấm "Kết nối tài khoản Google" cho từng acc Gmail của bạn.'}
            </p>
          </div>
          {oauth?.configured && (
            <Button
              type="button"
              disabled={startOAuth.isPending}
              onClick={() => startOAuth.mutate()}
            >
              <Plus className="size-4" aria-hidden="true" />
              Kết nối tài khoản Google đầu tiên
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Thẻ tổng hợp GB toàn bộ các tài khoản */}
          <section
            aria-label="Tổng hợp dung lượng tất cả tài khoản Google Drive"
            className="grid grid-cols-2 gap-3 lg:grid-cols-4"
          >
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Tổng tài khoản</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">{accounts.length}</p>
              <p className="mt-0.5 text-[11px] text-ink-secondary">
                {totals.hasUnlimited
                  ? 'Có acc không giới hạn'
                  : `Tổng trần ${formatDriveBytes(totals.limit)}`}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Tổng đã dùng</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {formatDriveBytes(totals.usage)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-secondary">
                {totals.pct !== null ? `${totals.pct}% tổng dung lượng` : 'Tính trên toàn bộ dịch vụ'}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Còn trống tổng cộng</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {totals.free === null ? 'Không giới hạn' : formatDriveBytes(totals.free)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-secondary">
                Riêng Google Drive: {formatDriveBytes(totals.drive)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3.5">
              <p className="text-xs text-ink-muted">Đang nằm trong Thùng rác</p>
              <p className="mt-1 font-mono text-2xl font-bold text-ink">
                {formatDriveBytes(totals.trash)}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-secondary">
                {totals.trash > 100 * 1024 * 1024
                  ? 'Có thể dọn thùng rác để lấy lại GB'
                  : 'Thùng rác đang khá gọn'}
              </p>
            </div>
          </section>

          {/* Danh sách thẻ từng tài khoản Gmail */}
          <section aria-label="Chi tiết dung lượng từng tài khoản" className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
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
                    'flex min-w-0 flex-col justify-between gap-3 rounded-xl border bg-surface p-3.5 transition-shadow',
                    isSelected ? 'border-accent shadow-[var(--shadow-xs)]' : 'border-border'
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {acc.avatarUrl ? (
                          <img
                            src={acc.avatarUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="size-9 shrink-0 rounded-full border border-border object-cover"
                          />
                        ) : (
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft font-semibold text-xs text-accent-soft-fg">
                            {(acc.label || acc.displayName || acc.email).slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-ink">
                            {acc.label || acc.displayName}
                          </h2>
                          <p className="truncate font-mono text-[11px] text-ink-muted">{acc.email}</p>
                        </div>
                      </div>
                      {pct !== null && (
                        <span
                          className={cn(
                            'shrink-0 rounded-md px-1.5 py-0.5 font-mono text-xs font-semibold',
                            pct >= 85
                              ? 'bg-status-danger-soft text-status-danger-fg'
                              : 'bg-surface-2 text-ink'
                          )}
                        >
                          {pct}%
                        </span>
                      )}
                    </div>

                    {acc.syncStatus !== 'ok' && acc.syncMessage && (
                      <p className="rounded-md bg-status-warning-soft px-2 py-1.5 text-[11px] text-ink">
                        {acc.syncMessage}
                      </p>
                    )}

                    {/* Thanh phân bổ dung lượng */}
                    <div className="space-y-1.5">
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
                            title={`Google Drive: ${formatDriveBytes(driveCleanBytes)}`}
                          />
                          <div
                            className="h-full bg-status-warning"
                            style={{ width: `${Math.min(100, trashPct)}%` }}
                            title={`Thùng rác: ${formatDriveBytes(acc.quotaTrashBytes)}`}
                          />
                          <div
                            className="h-full bg-ink-muted/60"
                            style={{ width: `${Math.min(100, otherPct)}%` }}
                            title={`Gmail & Google Photos: ${formatDriveBytes(acc.quotaOtherBytes)}`}
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1 pt-0.5 text-[11px] text-ink-secondary">
                        <div className="truncate" title="Dung lượng tệp trên Google Drive">
                          Drive: <strong className="font-mono text-ink">{formatDriveBytes(driveCleanBytes)}</strong>
                        </div>
                        <div className="truncate" title="Dung lượng nằm trong Thùng rác Drive">
                          Rác: <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaTrashBytes)}</strong>
                        </div>
                        <div className="truncate" title="Gmail và Google Photos dùng chung">
                          Mail/Ảnh: <strong className="font-mono text-ink">{formatDriveBytes(acc.quotaOtherBytes)}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Thanh thao tác thẻ */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                    <Button
                      type="button"
                      size="sm"
                      variant={isSelected && explorerTab === 'folders' ? 'default' : 'outline'}
                      onClick={() => selectAccountForBrowse(acc)}
                      className="h-8 px-2.5 text-xs"
                    >
                      <Folder className="size-3.5" aria-hidden="true" />
                      Xem thư mục
                    </Button>

                    <div className="flex items-center gap-0.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Làm mới dung lượng ${acc.email}`}
                        disabled={syncOne.isPending}
                        onClick={() => syncOne.mutate(acc.id)}
                        className="h-8 w-8 p-0"
                      >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                      </Button>

                      <Popover
                        open={editingLabelId === acc.id}
                        onOpenChange={(open) => {
                          setEditingLabelId(open ? acc.id : null);
                          if (open) setLabelDraft(acc.label ?? '');
                        }}
                      >
                        <PopoverTrigger
                          render={
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={`Đổi nhãn cho ${acc.email}`}
                              className="h-8 w-8 p-0"
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                            </Button>
                          }
                        />
                        <PopoverContent className="w-60 space-y-2 p-3" align="end">
                          <Label htmlFor={`gd-label-${acc.id}`} className="text-xs font-medium">
                            Tên gợi nhớ (VD: Acc lưu clip stream)
                          </Label>
                          <Input
                            id={`gd-label-${acc.id}`}
                            value={labelDraft}
                            maxLength={60}
                            placeholder="Để trống để dùng tên Google"
                            onChange={(e) => setLabelDraft(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setEditingLabelId(null)}
                              className="h-7 text-xs"
                            >
                              Huỷ
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              disabled={updateLabel.isPending}
                              onClick={() => {
                                updateLabel.mutate({
                                  id: acc.id,
                                  label: labelDraft.trim() || null
                                });
                                setEditingLabelId(null);
                              }}
                              className="h-7 text-xs"
                            >
                              Lưu
                            </Button>
                          </div>
                        </PopoverContent>
                      </Popover>

                      <Popover
                        open={confirmDeleteId === acc.id}
                        onOpenChange={(open) => setConfirmDeleteId(open ? acc.id : null)}
                      >
                        <PopoverTrigger
                          render={
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={`Gỡ tài khoản ${acc.email}`}
                              className="h-8 w-8 p-0 text-status-danger-fg hover:bg-status-danger-soft"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          }
                        />
                        <PopoverContent className="w-60 space-y-2.5 p-3" align="end">
                          <p className="text-xs text-ink">
                            Ngắt kết nối <strong>{acc.email}</strong> khỏi Nhịp? (Không ảnh hưởng file trên Google Drive.)
                          </p>
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 text-xs"
                            >
                              Huỷ
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                deleteAccount.mutate(acc.id);
                              }}
                              className="h-7 text-xs"
                            >
                              Gỡ kết nối
                            </Button>
                          </div>
                        </PopoverContent>
                      </Popover>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          {/* Khối duyệt Thư mục, Top tệp nặng nhất và Thùng rác */}
          <section
            aria-label="Duyệt thư mục và tệp chiếm dung lượng"
            className="space-y-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Chế độ xem Google Drive">
                <button
                  type="button"
                  aria-pressed={explorerTab === 'folders'}
                  onClick={() => setExplorerTab('folders')}
                  className={cn(CHIP, explorerTab === 'folders' ? CHIP_ON : CHIP_OFF)}
                >
                  <Folder className="size-3.5" aria-hidden="true" />
                  <span>Duyệt thư mục</span>
                </button>
                <button
                  type="button"
                  aria-pressed={explorerTab === 'heavy'}
                  onClick={() => setExplorerTab('heavy')}
                  className={cn(CHIP, explorerTab === 'heavy' ? CHIP_ON : CHIP_OFF)}
                >
                  <HardDrive className="size-3.5" aria-hidden="true" />
                  <span>Top tệp nặng nhất</span>
                </button>
                <button
                  type="button"
                  aria-pressed={explorerTab === 'trash'}
                  onClick={() => setExplorerTab('trash')}
                  className={cn(CHIP, explorerTab === 'trash' ? CHIP_ON : CHIP_OFF)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>Tệp trong Thùng rác</span>
                </button>
              </div>

              {explorerTab !== 'folders' && (
                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Phạm vi tài khoản">
                  <button
                    type="button"
                    aria-pressed={heavyScopeAccountId === 'all'}
                    onClick={() => setHeavyScopeAccountId('all')}
                    className={cn(CHIP, heavyScopeAccountId === 'all' ? CHIP_ON : CHIP_OFF)}
                  >
                    Gộp tất cả ({accounts.length})
                  </button>
                  {accounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      aria-pressed={heavyScopeAccountId === acc.id}
                      onClick={() => setHeavyScopeAccountId(acc.id)}
                      className={cn(CHIP, heavyScopeAccountId === acc.id ? CHIP_ON : CHIP_OFF)}
                    >
                      <span className="max-w-28 truncate">{acc.label || acc.email.split('@')[0]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {explorerTab === 'folders' && activeBrowseAccount && (
              <div className="space-y-3">
                {/* Breadcrumb đường dẫn thư mục */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/60 px-3 py-2 text-xs">
                  <nav aria-label="Đường dẫn thư mục" className="flex flex-wrap items-center gap-1">
                    <span className="font-medium text-ink-muted">
                      {activeBrowseAccount.label || activeBrowseAccount.email}:
                    </span>
                    {breadcrumbs.map((node, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <span key={node.id} className="inline-flex items-center gap-1">
                          {idx > 0 && <ChevronRight className="size-3.5 text-ink-muted" aria-hidden="true" />}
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
                </div>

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
                    Thư mục này đang trống.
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
                              setBreadcrumbs((prev) => [...prev, { id: item.id, name: item.name }])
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

            {(explorerTab === 'heavy' || explorerTab === 'trash') && (
              <div className="space-y-2.5">
                {heavyQuery.isLoading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Skeleton key={i} className="h-12 w-full rounded-lg" />
                    ))}
                  </div>
                ) : (heavyQuery.data?.items.length ?? 0) === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-ink-muted">
                    {explorerTab === 'trash'
                      ? 'Không có tệp nặng nào trong Thùng rác.'
                      : 'Chưa ghi nhận tệp tốn dung lượng nào.'}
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
                              {item.accountLabel ? `${item.accountLabel} (${item.accountEmail})` : item.accountEmail}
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
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
