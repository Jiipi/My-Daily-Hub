import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { formatDdMmVn } from '../../../shared/date-vn';
import {
  formatCompactNumberVi,
  SOCIAL_PLATFORMS,
  SOCIAL_POST_FORMAT_LABELS,
  SOCIAL_POST_STATUS_LABELS,
  SOCIAL_ROLE_LABELS,
  SOCIAL_STATUS_LABELS
} from '../../../shared/social-platforms';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type {
  SocialAccountView,
  SocialMetricSnapshot,
  SocialPostItem
} from '../../../shared/types';
import { PlatformIcon, PlatformPill } from './PlatformBadge';
import { SocialGrowthChart } from './SocialGrowthChart';

interface SocialDetailSheetProps {
  account: SocialAccountView | null;
  snapshots: SocialMetricSnapshot[];
  posts: SocialPostItem[];
  syncing: boolean;
  onClose: () => void;
  onSync: (id: string) => void;
  onEdit: (account: SocialAccountView) => void;
  onCreatePost: (account: SocialAccountView) => void;
}

export function SocialDetailSheet({
  account,
  snapshots,
  posts,
  syncing,
  onClose,
  onSync,
  onEdit,
  onCreatePost
}: SocialDetailSheetProps) {
  const [showAllPosts, setShowAllPosts] = useState(false);

  useEffect(() => {
    setShowAllPosts(false);
  }, [account?.id]);

  if (!account) return null;
  const meta = SOCIAL_PLATFORMS[account.platform];
  const canAutoSync = meta.syncTier !== 'manual_checkin';
  const safeProfileUrl = sanitizeHttpUrl(account.profileUrl);
  const safeStudioUrl = sanitizeHttpUrl(account.studioUrl);
  const goalPct =
    account.monthlyGoalTarget && account.monthlyGoalTarget > 0
      ? Math.min(100, Math.round((account.metricPrimary / account.monthlyGoalTarget) * 100))
      : null;
  const recentItems = account.extra.recentItems ?? [];
  const languages = account.extra.languages ?? [];

  return (
    <Sheet open={Boolean(account)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg overflow-y-auto bg-surface/96 dark:bg-surface/95 backdrop-blur-xl p-5 space-y-5"
      >
        <SheetHeader className="p-0 space-y-3 text-left">
          <div className="flex items-start gap-3">
            {account.avatarUrl ? (
              <img
                src={account.avatarUrl}
                alt={account.displayName}
                referrerPolicy="no-referrer"
                className="size-12 rounded-2xl object-cover border border-border shrink-0"
              />
            ) : (
              <div className="size-12 rounded-2xl bg-accent-soft text-accent-soft-fg border border-accent/25 flex items-center justify-center shrink-0">
                <PlatformIcon platform={account.platform} className="size-6" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <PlatformPill platform={account.platform} size="xs" />
                <Badge variant="outline" className="text-[10px]">
                  {SOCIAL_ROLE_LABELS[account.role]}
                </Badge>
                <Badge variant="secondary" className="text-[10px]">
                  {SOCIAL_STATUS_LABELS[account.status]}
                </Badge>
              </div>
              <SheetTitle className="font-display text-xl leading-tight truncate">
                {account.displayName}
              </SheetTitle>
              {account.handle && (
                <p className="font-mono text-xs text-ink-muted truncate">{account.handle}</p>
              )}
            </div>
          </div>

          {/* Action cluster */}
          <div className="flex flex-wrap items-center gap-1.5">
            {canAutoSync && (
              <Button
                type="button"
                size="sm"
                disabled={syncing}
                onClick={() => onSync(account.id)}
              >
                <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} aria-hidden="true" />
                <span>{syncing ? 'Đang đồng bộ…' : 'Đồng bộ ngay'}</span>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant={canAutoSync ? 'outline' : 'default'}
              onClick={() => onCreatePost(account)}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Lên lịch bài</span>
            </Button>
            {safeProfileUrl && (
              <a
                href={safeProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 max-sm:min-h-10 items-center gap-1.5 rounded-xl border border-border/90 bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-2 transition-colors"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span>Mở kênh</span>
              </a>
            )}
            {safeStudioUrl && (
              <a
                href={safeStudioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 max-sm:min-h-10 items-center gap-1.5 rounded-xl border border-border/90 bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-2 transition-colors"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>Studio</span>
              </a>
            )}
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Sửa tài khoản"
              onClick={() => onEdit(account)}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </SheetHeader>

        {account.lastSyncError && (
          <div className="rounded-xl border border-status-warning/40 bg-status-warning-soft/55 px-3 py-2 text-xs text-status-warning-fg flex items-start gap-2">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{account.lastSyncError}</span>
          </div>
        )}

        {/* 3 Metrics */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { label: meta.metrics.primary, val: account.metricPrimary, highlight: true },
            { label: meta.metrics.secondary, val: account.metricSecondary, highlight: false },
            { label: meta.metrics.tertiary, val: account.metricTertiary, highlight: false }
          ].map((m) => (
            <div
              key={m.label}
              className={cn(
                'rounded-2xl border p-3 space-y-0.5',
                m.highlight
                  ? 'border-accent/35 bg-accent-soft/45'
                  : 'border-border/80 bg-surface-2/55'
              )}
            >
              <p className="text-[10px] font-medium uppercase tracking-wider text-ink-muted truncate">
                {m.label}
              </p>
              <p className="font-display text-xl font-semibold tabular-nums text-ink">
                {formatCompactNumberVi(m.val)}
              </p>
            </div>
          ))}
        </div>

        {/* Monthly Goal Progress */}
        {account.monthlyGoalTarget && account.monthlyGoalTarget > 0 && (
          <div className="rounded-2xl border border-border/80 bg-surface-2/45 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                <Target className="size-3.5 text-accent" aria-hidden="true" />
                <span>{account.monthlyGoalLabel || `Mục tiêu ${meta.metrics.primary}`}</span>
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-accent">
                {goalPct}% ({formatCompactNumberVi(account.metricPrimary)} /{' '}
                {formatCompactNumberVi(account.monthlyGoalTarget)})
              </span>
            </div>
            <div className="h-2 rounded-full bg-surface-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-all duration-260"
                style={{ width: `${goalPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Growth SVG Chart */}
        <SocialGrowthChart snapshots={snapshots} metricLabel={meta.metrics.primary} />

        {/* Strategy / Bio Notes */}
        {(account.bioNote || account.extra.bio || languages.length > 0) && (
          <div className="rounded-2xl border border-border/80 bg-surface-2/45 p-3.5 space-y-2">
            <p className="text-xs font-semibold text-ink">Định vị &amp; Hồ sơ</p>
            {account.bioNote && (
              <p className="text-xs text-ink-secondary whitespace-pre-line leading-relaxed">
                {account.bioNote}
              </p>
            )}
            {account.extra.bio && account.extra.bio !== account.bioNote && (
              <p className="text-xs text-ink-muted italic">{account.extra.bio}</p>
            )}
            {languages.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {languages.map((lang) => (
                  <Badge key={lang} variant="outline" className="text-[10px] font-mono">
                    {lang}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Synced Platform Feed (GitHub Top Repos / YouTube Videos / Reddit Posts) */}
        {recentItems.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
              <span>
                {account.platform === 'github'
                  ? 'Top Repositories mới cập nhật'
                  : account.platform === 'youtube'
                    ? 'Video mới nhất trên kênh'
                    : 'Hoạt động gần đây'}
              </span>
            </p>
            <div className="space-y-2">
              {recentItems.map((item, idx) => {
                const safeItemUrl = sanitizeHttpUrl(item.url);
                if (!safeItemUrl) return null;
                return (
                <a
                  key={`${safeItemUrl}-${idx}`}
                  href={safeItemUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-start gap-2.5 rounded-2xl border border-border/80 bg-surface/80 hover:border-accent/45 p-2.5 transition-colors"
                >
                  {item.thumbnailUrl && (
                    <img
                      src={item.thumbnailUrl}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-20 aspect-video rounded-lg object-cover shrink-0 border border-border/70"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-xs font-semibold text-ink line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className="text-[11px] text-ink-muted line-clamp-1">{item.subtitle}</p>
                    )}
                    <div className="flex items-center gap-2 text-[10px] font-mono text-ink-secondary pt-0.5">
                      {item.metricLabel && <span>{item.metricLabel}</span>}
                      {item.publishedAt && <span>· {formatDdMmVn(item.publishedAt.slice(0, 10))}</span>}
                    </div>
                  </div>
                  <ExternalLink className="size-3.5 text-ink-muted shrink-0 mt-0.5" aria-hidden="true" />
                </a>
                );
              })}
            </div>
          </div>
        )}

        {/* Scheduled / Linked Posts */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-ink">
              Bài đăng của kênh ({posts.length})
            </p>
            <Button type="button" size="xs" variant="outline" onClick={() => onCreatePost(account)}>
              <Plus className="size-3" aria-hidden="true" />
              <span>Thêm bài</span>
            </Button>
          </div>
          {posts.length === 0 ? (
            <p className="text-xs text-ink-muted rounded-xl border border-dashed border-border p-3 text-center">
              Chưa có bài đăng nào gắn với kênh này.
            </p>
          ) : (
            <div className="space-y-1.5">
              {(showAllPosts ? posts : posts.slice(0, 8)).map((post) => {
                const safePostUrl = sanitizeHttpUrl(post.postUrl);
                return (
                  <div
                    key={post.id}
                    className="rounded-xl border border-border/80 bg-surface-2/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">{post.title}</p>
                      <p className="text-[10px] font-mono text-ink-muted">
                        {SOCIAL_POST_FORMAT_LABELS[post.format]} · {SOCIAL_POST_STATUS_LABELS[post.status]}
                        {post.scheduledDateVn ? ` · ${formatDdMmVn(post.scheduledDateVn)}` : ''}
                      </p>
                    </div>
                    {safePostUrl && (
                      <a
                        href={safePostUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Mở bài ${post.title}`}
                        className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 items-center justify-center rounded-lg text-accent hover:bg-surface shrink-0 transition-colors"
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                );
              })}
              {posts.length > 8 && (
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setShowAllPosts((v) => !v)}
                  className="w-full text-xs text-ink-secondary"
                >
                  {showAllPosts ? 'Thu gọn danh sách bài' : `Xem thêm ${posts.length - 8} bài đăng`}
                </Button>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
