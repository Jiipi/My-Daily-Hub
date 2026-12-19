import { startTransition, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import NumberFlow from '@number-flow/react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Columns3,
  ExternalLink,
  Layers,
  List,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Share2,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Users,
  Video
} from 'lucide-react';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn, isoToDateVn } from '../../../shared/date-vn';
import {
  formatCompactNumberVi,
  SOCIAL_PLATFORM_LIST,
  SOCIAL_PLATFORMS,
  SOCIAL_POST_FORMAT_LABELS,
  SOCIAL_POST_STATUS_LABELS,
  SOCIAL_ROLE_LABELS
} from '../../../shared/social-platforms';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type {
  SocialAccountView,
  SocialExtraFeedItem,
  SocialPlatformId,
  SocialPostItem,
  SocialPostStatus
} from '../../../shared/types';
import { PlatformIcon, PlatformPill } from './PlatformBadge';
import { SocialAccountDialog } from './SocialAccountDialog';
import { SocialCampaignDialog } from './SocialCampaignDialog';
import { SocialDetailSheet } from './SocialDetailSheet';
import { computeEngagementRatePct, SocialPostDetailSheet } from './SocialPostDetailSheet';
import {
  useBatchSaveSocialSnapshots,
  useCreateSocialAccount,
  useCreateSocialCampaign,
  useDeleteSocialAccount,
  useDeleteSocialPost,
  useDeleteSocialSnapshot,
  useNotifyDiscordSocialPost,
  usePushSocialPostToCalendar,
  useSocialsOverview,
  useSyncAllSocialAccounts,
  useSyncSocialAccount,
  useUpdateSocialAccount,
  useUpdateSocialPost,
  useUpsertSocialSnapshot
} from './queries';

type SocialsTab = 'accounts' | 'posts' | 'checkin';
type PostsViewMode = 'list' | 'board' | 'week';
type PostsSortMode = 'schedule' | 'er_desc' | 'views_desc';

const VALID_TABS: readonly SocialsTab[] = ['accounts', 'posts', 'checkin'];
const VALID_VIEWS: readonly PostsViewMode[] = ['list', 'board', 'week'];
const KANBAN_STATUSES: readonly SocialPostStatus[] = ['idea', 'drafting', 'scheduled', 'published'];
const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

interface CheckinDraftRow {
  m1: string;
  m2: string;
  m3: string;
  note: string;
}

function getMondayOfWeekVn(dateVn: string): string {
  const [y, m, d] = dateVn.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const dow = dt.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysVn(dateVn, offset);
}

export function SocialsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const todayVn = useTodayVn();

  const overview = useSocialsOverview();
  const { accounts, snapshotsByAccount, posts, summary, isLoading, isError, error, refetch } =
    overview;

  const createAccount = useCreateSocialAccount();
  const updateAccount = useUpdateSocialAccount();
  const deleteAccount = useDeleteSocialAccount();
  const syncAccount = useSyncSocialAccount();
  const syncAll = useSyncAllSocialAccounts();
  const batchCheckin = useBatchSaveSocialSnapshots();
  const upsertSnapshot = useUpsertSocialSnapshot();
  const deleteSnapshot = useDeleteSocialSnapshot();
  const createCampaign = useCreateSocialCampaign();
  const updatePost = useUpdateSocialPost();
  const deletePost = useDeleteSocialPost();
  const pushToCalendar = usePushSocialPostToCalendar();
  const notifyDiscord = useNotifyDiscordSocialPost();

  const rawTab = searchParams.get('tab');
  const activeTab: SocialsTab =
    rawTab && (VALID_TABS as readonly string[]).includes(rawTab)
      ? (rawTab as SocialsTab)
      : 'accounts';

  const rawView = searchParams.get('view');
  const postsView: PostsViewMode =
    rawView && (VALID_VIEWS as readonly string[]).includes(rawView)
      ? (rawView as PostsViewMode)
      : 'list';

  const changeTab = (next: SocialsTab) => {
    const p = new URLSearchParams(searchParams);
    if (next === 'accounts') p.delete('tab');
    else p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const changePostsView = (next: PostsViewMode) => {
    const p = new URLSearchParams(searchParams);
    if (next === 'list') p.delete('view');
    else p.set('view', next);
    setSearchParams(p, { replace: true });
  };

  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatformId>(() => {
    const p = searchParams.get('platform');
    return p && SOCIAL_PLATFORM_LIST.some((x) => x.id === p) ? (p as SocialPlatformId) : 'all';
  });
  const [postStatusFilter, setPostStatusFilter] = useState<'all' | SocialPostStatus>(() => {
    const s = searchParams.get('status');
    return s === 'idea' || s === 'drafting' || s === 'scheduled' || s === 'published' ? s : 'all';
  });
  const [postsSort, setPostsSort] = useState<PostsSortMode>('schedule');
  const [weekOffset, setWeekOffset] = useState(0);
  const [searchText, setSearchText] = useState<string>(() => searchParams.get('q') ?? '');

  // Account dialogs & sheet
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [addAccountPresetPlatform, setAddAccountPresetPlatform] =
    useState<SocialPlatformId | null>(null);
  const [editingAccount, setEditingAccount] = useState<SocialAccountView | null>(null);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [armedDeleteAccId, setArmedDeleteAccId] = useState<string | null>(null);
  const [openMenuAccId, setOpenMenuAccId] = useState<string | null>(null);

  // Campaign & Post detail drawer
  const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
  const [campaignDefaults, setCampaignDefaults] = useState<{
    platforms?: SocialPlatformId[];
    title?: string;
    caption?: string;
    hook?: string;
    dateVn?: string | null;
    sourceIdeaId?: string | null;
  }>({});
  const [detailPostId, setDetailPostId] = useState<string | null>(null);
  const [armedDeletePostId, setArmedDeletePostId] = useState<string | null>(null);

  // Batch Check-in state (tracks dirty accountIds so auto-sync updates untouched rows)
  const [checkinDate, setCheckinDate] = useState(todayVn);
  const [checkinDrafts, setCheckinDrafts] = useState<Record<string, CheckinDraftRow>>({});
  const [dirtyCheckinIds, setDirtyCheckinIds] = useState<Record<string, boolean>>({});

  // Sync incoming navigation prefill from ContentPage ("Đẩy sang Chiến dịch MXH")
  useEffect(() => {
    const st = location.state as {
      campaignPrefill?: {
        title: string;
        hook?: string;
        caption?: string;
        sourceIdeaId?: string | null;
      };
    } | null;
    if (st?.campaignPrefill?.title) {
      setCampaignDefaults({
        title: st.campaignPrefill.title,
        hook: st.campaignPrefill.hook ?? '',
        caption: st.campaignPrefill.caption ?? '',
        sourceIdeaId: st.campaignPrefill.sourceIdeaId ?? null,
        platforms: ['youtube', 'tiktok', 'threads', 'facebook']
      });
      setCampaignDialogOpen(true);
      changeTab('posts');
      navigate(`${location.pathname}?tab=posts`, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Deep-link from CommandPalette (?account=<id>) + URL filter persistence
  useEffect(() => {
    const accParam = searchParams.get('account');
    if (!accParam) return;
    setPlatformFilter('all');
    setDetailAccountId(accParam);
    const next = new URLSearchParams(searchParams);
    next.delete('account');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (searchParams.has('account')) return;
    const timer = window.setTimeout(() => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (platformFilter !== 'all') next.set('platform', platformFilter);
          else next.delete('platform');
          if (postStatusFilter !== 'all') next.set('status', postStatusFilter);
          else next.delete('status');
          if (searchText.trim()) next.set('q', searchText.trim());
          else next.delete('q');
          return next.toString() === prev.toString() ? prev : next;
        },
        { replace: true }
      );
    }, 150);
    return () => window.clearTimeout(timer);
  }, [platformFilter, postStatusFilter, searchText, searchParams, setSearchParams]);

  // Contextual Mobile FAB handler
  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      if (activeTab === 'posts') {
        setCampaignDefaults(platformFilter !== 'all' ? { platforms: [platformFilter] } : {});
        setCampaignDialogOpen(true);
      } else {
        setEditingAccount(null);
        setAccountDialogOpen(true);
      }
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, [activeTab, platformFilter]);

  // Populate & refresh Check-in drafts whenever accounts load or auto-sync updates metrics
  useEffect(() => {
    if (accounts.length === 0) return;
    setCheckinDrafts((prev) => {
      const next: Record<string, CheckinDraftRow> = { ...prev };
      for (const acc of accounts) {
        if (!next[acc.id] || !dirtyCheckinIds[acc.id]) {
          next[acc.id] = {
            m1: String(acc.metricPrimary),
            m2: String(acc.metricSecondary),
            m3: String(acc.metricTertiary),
            note: next[acc.id]?.note ?? ''
          };
        }
      }
      return next;
    });
  }, [accounts, dirtyCheckinIds]);

  const countsByPlatform = useMemo(() => {
    const map: Record<SocialPlatformId, number> = {
      youtube: 0,
      tiktok: 0,
      facebook: 0,
      instagram: 0,
      discord: 0,
      threads: 0,
      linkedin: 0,
      reddit: 0,
      github: 0,
      pinterest: 0
    };
    for (const acc of accounts) {
      map[acc.platform] = (map[acc.platform] ?? 0) + 1;
    }
    return map;
  }, [accounts]);

  const publishedThisWeekByAccount = useMemo(() => {
    const cutoff = addDaysVn(todayVn, -6);
    const map: Record<string, number> = {};
    for (const p of posts) {
      if (p.status !== 'published') continue;
      const d = isoToDateVn(p.publishedAt ?? p.scheduledDateVn ?? p.createdAt);
      if (d < cutoff) continue;
      if (p.accountId) {
        map[p.accountId] = (map[p.accountId] ?? 0) + 1;
      }
    }
    return map;
  }, [posts, todayVn]);

  const hasDiscordWebhook = useMemo(
    () => accounts.some((a) => a.platform === 'discord' && a.hasCredential),
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = normalizeVietnameseSearch(searchText);
    return accounts.filter((acc) => {
      if (platformFilter !== 'all' && acc.platform !== platformFilter) return false;
      if (q) {
        const hay = normalizeVietnameseSearch(
          `${acc.displayName} ${acc.handle} ${acc.bioNote} ${SOCIAL_PLATFORMS[acc.platform].label}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, platformFilter, searchText]);

  const filteredPosts = useMemo(() => {
    const q = normalizeVietnameseSearch(searchText);
    const list = posts.filter((p) => {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      if (postsView !== 'board' && postStatusFilter !== 'all' && p.status !== postStatusFilter) {
        return false;
      }
      if (q) {
        const hay = normalizeVietnameseSearch(
          `${p.title} ${p.captionDraft} ${p.details?.hook ?? ''} ${p.tags.join(' ')} ${SOCIAL_PLATFORMS[p.platform].label}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (postsSort === 'er_desc') {
      sorted.sort(
        (a, b) =>
          (computeEngagementRatePct(b) ?? -1) - (computeEngagementRatePct(a) ?? -1) ||
          b.views - a.views
      );
    } else if (postsSort === 'views_desc') {
      sorted.sort((a, b) => b.views - a.views || b.likes - a.likes);
    } else {
      sorted.sort((a, b) => {
        const da = a.scheduledDateVn ?? '9999-99-99';
        const db = b.scheduledDateVn ?? '9999-99-99';
        if (da !== db) return da.localeCompare(db);
        return b.createdAt.localeCompare(a.createdAt);
      });
    }
    return sorted;
  }, [posts, platformFilter, postStatusFilter, postsView, postsSort, searchText]);

  const detailAccount = useMemo(
    () => (detailAccountId ? (accounts.find((a) => a.id === detailAccountId) ?? null) : null),
    [accounts, detailAccountId]
  );

  const detailPost = useMemo(
    () => (detailPostId ? (posts.find((p) => p.id === detailPostId) ?? null) : null),
    [posts, detailPostId]
  );

  const detailPosts = useMemo(() => {
    if (!detailAccount) return [];
    return posts.filter(
      (p) =>
        p.accountId === detailAccount.id ||
        (p.accountId === null && p.platform === detailAccount.platform)
    );
  }, [detailAccount, posts]);

  const activeAccountsForCheckin = useMemo(() => {
    const q = normalizeVietnameseSearch(searchText);
    return accounts.filter((a) => {
      if (a.status === 'archived') return false;
      if (platformFilter !== 'all' && a.platform !== platformFilter) return false;
      if (q) {
        const hay = normalizeVietnameseSearch(
          `${a.displayName} ${a.handle} ${SOCIAL_PLATFORMS[a.platform].label}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, platformFilter, searchText]);

  const weekDays = useMemo(() => {
    const baseMonday = getMondayOfWeekVn(todayVn);
    const start = addDaysVn(baseMonday, weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => ({
      dateVn: addDaysVn(start, i),
      dayLabel: WEEKDAY_LABELS[i]
    }));
  }, [todayVn, weekOffset]);

  const postsByWeekDay = useMemo(() => {
    const map: Record<string, SocialPostItem[]> = {};
    for (const d of weekDays) map[d.dateVn] = [];
    for (const p of filteredPosts) {
      if (p.scheduledDateVn && map[p.scheduledDateVn]) {
        map[p.scheduledDateVn].push(p);
      }
    }
    return map;
  }, [filteredPosts, weekDays]);

  const unscheduledPosts = useMemo(
    () => filteredPosts.filter((p) => !p.scheduledDateVn),
    [filteredPosts]
  );

  const handleSaveCheckinBatch = () => {
    const entries = activeAccountsForCheckin.map((acc) => {
      const row = checkinDrafts[acc.id];
      const toNum = (s: string | undefined, fallback: number) =>
        s !== undefined ? Math.max(0, Math.floor(Number(s.replace(/[^\d]/g, '')) || 0)) : fallback;
      return {
        accountId: acc.id,
        metricPrimary: toNum(row?.m1, acc.metricPrimary),
        metricSecondary: toNum(row?.m2, acc.metricSecondary),
        metricTertiary: toNum(row?.m3, acc.metricTertiary),
        note: row?.note?.trim() || null
      };
    });
    if (entries.length === 0) return;
    batchCheckin.mutate(
      { dateVn: checkinDate, entries },
      {
        onSuccess: () => {
          setDirtyCheckinIds({});
          setCheckinDrafts((prev) => {
            const next: Record<string, CheckinDraftRow> = {};
            for (const [k, v] of Object.entries(prev)) {
              next[k] = { ...v, note: '' };
            }
            return next;
          });
        }
      }
    );
  };

  const openAddAccount = (preset?: SocialPlatformId) => {
    setEditingAccount(null);
    setAddAccountPresetPlatform(preset ?? null);
    setAccountDialogOpen(true);
  };

  const openNewCampaign = (opts?: {
    platforms?: SocialPlatformId[];
    title?: string;
    caption?: string;
    hook?: string;
    dateVn?: string | null;
  }) => {
    setCampaignDefaults({
      platforms:
        opts?.platforms ??
        (platformFilter !== 'all' ? [platformFilter] : ['youtube', 'tiktok', 'threads']),
      title: opts?.title ?? '',
      caption: opts?.caption ?? '',
      hook: opts?.hook ?? '',
      dateVn: opts?.dateVn ?? null
    });
    setCampaignDialogOpen(true);
  };

  const handleRepurposeFeedItem = (acc: SocialAccountView, item: SocialExtraFeedItem) => {
    const suggested: SocialPlatformId[] =
      acc.platform === 'youtube'
        ? ['tiktok', 'instagram', 'threads', 'facebook']
        : acc.platform === 'github'
          ? ['linkedin', 'threads', 'reddit', 'discord']
          : ['threads', 'facebook', 'linkedin'];
    setDetailAccountId(null);
    openNewCampaign({
      platforms: suggested,
      title: item.title.slice(0, 160),
      caption: `${item.subtitle ? `${item.subtitle}\n\n` : ''}Xem gốc: ${item.url}`
    });
  };

  const handleDeleteAccountStep = (id: string) => {
    if (armedDeleteAccId === id) {
      setArmedDeleteAccId(null);
      setOpenMenuAccId(null);
      if (detailAccountId === id) setDetailAccountId(null);
      deleteAccount.mutate(id);
      return;
    }
    setArmedDeleteAccId(id);
    window.setTimeout(() => {
      setArmedDeleteAccId((cur) => (cur === id ? null : cur));
    }, 3500);
  };

  const handleDeletePostStep = (id: string) => {
    if (armedDeletePostId === id) {
      setArmedDeletePostId(null);
      deletePost.mutate(id);
      return;
    }
    setArmedDeletePostId(id);
    window.setTimeout(() => {
      setArmedDeletePostId((cur) => (cur === id ? null : cur));
    }, 3500);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Mạng xã hội"
        description="Quản lý 10 nền tảng, lịch sử tăng trưởng, bộ công cụ kênh (Hashtag/CTA) và trung tâm sản xuất nội dung."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Đồng bộ tất cả kênh tự động"
              title="Đồng bộ dữ liệu & làm mới hồ sơ các kênh"
              disabled={syncAll.isPending}
              onClick={() => syncAll.mutate()}
            >
              <RefreshCw
                className={cn('size-4', syncAll.isPending && 'animate-spin')}
                aria-hidden="true"
              />
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => (activeTab === 'posts' ? openNewCampaign() : openAddAccount())}
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{activeTab === 'posts' ? 'Chiến dịch 1→10' : 'Thêm tài khoản'}</span>
            </Button>
          </div>
        }
      >
        {/* Dải lọc 10 nền tảng */}
        <div
          aria-label="Bộ lọc 10 nền tảng"
          className="flex items-center gap-1.5 overflow-x-auto scrollbar-none scroll-fade-x"
        >
          <button
            type="button"
            aria-pressed={platformFilter === 'all'}
            onClick={() => setPlatformFilter('all')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 min-h-9 sm:min-h-7.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0',
              platformFilter === 'all'
                ? 'border-border-strong bg-surface-2 text-ink font-semibold'
                : 'border-transparent text-ink-secondary hover:text-ink hover:bg-surface-2/70'
            )}
          >
            <span>Tất cả 10 hãng</span>
            <span className="font-mono text-xs tabular-nums opacity-80">({accounts.length})</span>
          </button>

          {SOCIAL_PLATFORM_LIST.map((p) => {
            const count = countsByPlatform[p.id] ?? 0;
            const active = platformFilter === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => setPlatformFilter(active ? 'all' : p.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 min-h-9 sm:min-h-7.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0',
                  active
                    ? 'border-accent/45 bg-accent-soft text-accent-soft-fg font-semibold'
                    : 'border-transparent text-ink-secondary hover:text-ink hover:bg-surface-2/70'
                )}
              >
                <PlatformIcon platform={p.id} className="size-3.5 shrink-0" />
                <span>{p.label}</span>
                {count > 0 && (
                  <span className="font-mono text-xs tabular-nums rounded-[4px] bg-surface-2 px-1.5 py-px text-ink-secondary">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </PageHeader>

      {/* 4 KPI StatTiles */}
      <section
        aria-label="Tổng quan 10 nền tảng"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
      >
        <StatTile
          label="Tổng chỉ số"
          value={<NumberFlow value={summary.totalPrimaryReach} locales="vi-VN" />}
          hint={
            summary.totalDelta7d !== 0
              ? `${summary.totalDelta7d > 0 ? '+' : ''}${formatCompactNumberVi(summary.totalDelta7d)} so với 7 ngày trước`
              : `${summary.totalAccounts} tài khoản đang quản lý`
          }
          icon={<Users className="size-3.5" />}
          tone="accent"
          active={activeTab === 'accounts'}
          onClick={() => changeTab('accounts')}
        />
        <StatTile
          label="Độ phủ nền tảng"
          value={`${summary.coveredPlatforms}/10`}
          hint="Nền tảng đã kết nối"
          icon={<TrendingUp className="size-3.5" />}
          tone={summary.coveredPlatforms >= 5 ? 'success' : 'default'}
          onClick={() => {
            setPlatformFilter('all');
            changeTab('accounts');
          }}
        />
        <StatTile
          label="Bài sắp đăng"
          value={summary.scheduledPostsCount}
          hint={`${summary.publishedThisWeekCount} bài đã đăng tuần này`}
          icon={<CalendarDays className="size-3.5" />}
          tone={summary.scheduledPostsCount > 0 ? 'accent' : 'default'}
          active={activeTab === 'posts'}
          onClick={() => changeTab('posts')}
        />
        <StatTile
          label={summary.staleAccountsCount > 0 ? 'Kênh cần đăng mới' : 'Nhịp đăng bài'}
          value={
            summary.staleAccountsCount > 0
              ? summary.staleAccountsCount
              : `${summary.publishedThisWeekCount}`
          }
          hint={
            summary.staleAccountsCount > 0 ? 'Quá chu kỳ nhắc đăng bài' : 'Đều tay trong tuần này'
          }
          icon={
            summary.staleAccountsCount > 0 ? (
              <AlertTriangle className="size-3.5" />
            ) : (
              <BarChart3 className="size-3.5" />
            )
          }
          tone={summary.staleAccountsCount > 0 ? 'warning' : 'success'}
          onClick={() => changeTab(summary.staleAccountsCount > 0 ? 'accounts' : 'posts')}
        />
      </section>

      {isError ? (
        <ErrorState
          title="Không tải được dữ liệu Mạng xã hội"
          description={error instanceof Error ? error.message : 'Kết nối tạm gián đoạn.'}
          onRetry={() => void refetch()}
        />
      ) : (
        <Tabs value={activeTab} onValueChange={(v) => changeTab(v as SocialsTab)} className="space-y-4">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex">
              <TabsTrigger value="accounts" className="text-xs">
                Kênh ({filteredAccounts.length})
              </TabsTrigger>
              <TabsTrigger value="posts" className="text-xs">
                Lịch &amp; Bài ({filteredPosts.length})
              </TabsTrigger>
              <TabsTrigger value="checkin" className="text-xs">
                Check-in 10s
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2 sm:w-64">
              <Input
                aria-label="Tìm kênh hoặc bài đăng"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Lọc nhanh tên kênh, @handle, bài…"
                className="h-10 sm:h-8 text-base sm:text-xs bg-surface"
              />
            </div>
          </div>

          {/* ── TAB 1: KÊNH & HỒ SƠ 10 NỀN TẢNG ── */}
          <TabsContent value="accounts" className="space-y-4">
            {isLoading ? (
              <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                <Skeleton className="h-52 rounded-[8px]" />
                <Skeleton className="h-52 rounded-[8px]" />
                <Skeleton className="h-52 rounded-[8px]" />
              </div>
            ) : filteredAccounts.length === 0 ? (
              <Card className="rounded-[8px] shadow-none">
                <CardContent className="py-8">
                  <EmptyState
                    icon={
                      platformFilter !== 'all' ? (
                        <PlatformIcon platform={platformFilter} className="size-6" />
                      ) : (
                        <Share2 className="size-6" />
                      )
                    }
                    title={
                      platformFilter !== 'all'
                        ? `Chưa thêm tài khoản ${SOCIAL_PLATFORMS[platformFilter].label}`
                        : 'Chưa có tài khoản mạng xã hội nào'
                    }
                    description={
                      platformFilter !== 'all'
                        ? SOCIAL_PLATFORMS[platformFilter].syncHint
                        : 'Thêm các kênh YouTube, TikTok, Facebook, Instagram, Discord, Threads, LinkedIn, Reddit, GitHub, Pinterest để theo dõi số liệu, kịch bản và bộ công cụ kênh tại 1 chỗ.'
                    }
                    action={
                      <Button
                        type="button"
                        onClick={() => openAddAccount(platformFilter !== 'all' ? platformFilter : 'youtube')}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        <span>
                          {platformFilter !== 'all'
                            ? `Thêm ${SOCIAL_PLATFORMS[platformFilter].label}`
                            : 'Thêm tài khoản đầu tiên'}
                        </span>
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                {filteredAccounts.map((acc) => {
                  const meta = SOCIAL_PLATFORMS[acc.platform];
                  const isApiAutoSync = meta.syncTier !== 'manual_checkin';
                  const goalPct =
                    acc.monthlyGoalTarget && acc.monthlyGoalTarget > 0
                      ? Math.min(100, Math.round((acc.metricPrimary / acc.monthlyGoalTarget) * 100))
                      : null;
                  const weeklyTarget = acc.extra.weeklyTargetPosts ?? null;
                  const publishedWeek = publishedThisWeekByAccount[acc.id] ?? 0;
                  const isSyncingThis = syncAccount.isPending && syncAccount.variables === acc.id;

                  return (
                    <Card
                      key={acc.id}
                      className="rounded-[8px] shadow-none border border-border bg-surface hover:border-border-strong transition-colors min-w-0"
                    >
                      <CardContent className="p-4 space-y-3.5">
                        {/* Identity Row */}
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailAccountId(acc.id)}
                            className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                          >
                            {acc.avatarUrl ? (
                              <img
                                src={acc.avatarUrl}
                                alt={acc.displayName}
                                referrerPolicy="no-referrer"
                                className="size-10 rounded-full object-cover border border-border shrink-0"
                              />
                            ) : (
                              <span className="size-10 rounded-full bg-surface-2 text-ink border border-border flex items-center justify-center shrink-0">
                                <PlatformIcon platform={acc.platform} className="size-4.5" />
                              </span>
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <PlatformPill platform={acc.platform} size="xs" />
                                <span className="text-xs text-ink-muted">
                                  {SOCIAL_ROLE_LABELS[acc.role]}
                                </span>
                                {acc.isStaleToPost && (
                                  <Badge
                                    variant="outline"
                                    className="rounded-[4px] text-[11px] bg-status-warning-soft text-status-warning-fg border-status-warning/35"
                                  >
                                    Chưa đăng {acc.daysSinceLastPost} ngày
                                  </Badge>
                                )}
                                {weeklyTarget !== null && weeklyTarget > 0 && (
                                  <span className="rounded-[4px] border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                                    {publishedWeek}/{weeklyTarget} tuần
                                  </span>
                                )}
                              </div>
                              <h2 className="font-display text-base font-semibold text-ink leading-snug truncate group-hover:text-accent transition-colors">
                                {acc.displayName}
                              </h2>
                              <p className="font-mono text-xs text-ink-muted truncate">
                                {acc.handle || acc.profileUrl}
                              </p>
                            </div>
                          </button>

                          <Popover
                            open={openMenuAccId === acc.id}
                            onOpenChange={(o) => {
                              setOpenMenuAccId(o ? acc.id : null);
                              if (!o) setArmedDeleteAccId(null);
                            }}
                          >
                            <PopoverTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Tuỳ chọn kênh ${acc.displayName}`}
                                  className="shrink-0 text-ink-muted"
                                >
                                  <MoreHorizontal className="size-4" />
                                </Button>
                              }
                            />
                            <PopoverContent align="end" className="w-48 p-1.5 space-y-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuAccId(null);
                                  setDetailAccountId(acc.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-[6px] px-2.5 min-h-9 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer"
                              >
                                <BarChart3 className="size-3.5 text-ink-muted" />
                                <span>Mở không gian kênh</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuAccId(null);
                                  setEditingAccount(acc);
                                  setAccountDialogOpen(true);
                                }}
                                className="flex w-full items-center gap-2 rounded-[6px] px-2.5 min-h-9 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer"
                              >
                                <Pencil className="size-3.5 text-ink-muted" />
                                <span>Sửa cấu hình</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAccountStep(acc.id)}
                                className="flex w-full items-center gap-2 rounded-[6px] px-2.5 min-h-9 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                                <span>
                                  {armedDeleteAccId === acc.id ? 'Bấm lần nữa để xoá' : 'Xoá tài khoản'}
                                </span>
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>

                        {/* Flat 3-Metric Hairline Strip */}
                        <div className="grid grid-cols-3 divide-x divide-border rounded-[6px] border border-border bg-bg/50">
                          <div className="px-2.5 py-2 min-w-0">
                            <p className="text-[11px] font-medium text-ink-muted truncate">
                              {meta.metrics.primary}
                            </p>
                            <div className="flex items-baseline gap-1 flex-wrap mt-0.5">
                              <span className="font-mono text-base font-semibold tabular-nums text-ink">
                                {formatCompactNumberVi(acc.metricPrimary)}
                              </span>
                              {acc.deltaPrimary7d !== null && acc.deltaPrimary7d !== 0 && (
                                <span
                                  className={cn(
                                    'font-mono text-[11px] font-semibold tabular-nums',
                                    acc.deltaPrimary7d > 0
                                      ? 'text-status-success-fg'
                                      : 'text-status-danger-fg'
                                  )}
                                >
                                  {acc.deltaPrimary7d > 0 ? '+' : ''}
                                  {formatCompactNumberVi(acc.deltaPrimary7d)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="px-2.5 py-2 min-w-0">
                            <p className="text-[11px] font-medium text-ink-muted truncate">
                              {meta.metrics.secondary}
                            </p>
                            <span className="block mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                              {formatCompactNumberVi(acc.metricSecondary)}
                            </span>
                          </div>
                          <div className="px-2.5 py-2 min-w-0">
                            <p className="text-[11px] font-medium text-ink-muted truncate">
                              {meta.metrics.tertiary}
                            </p>
                            <span className="block mt-0.5 font-mono text-base font-semibold tabular-nums text-ink">
                              {formatCompactNumberVi(acc.metricTertiary)}
                            </span>
                          </div>
                        </div>

                        {/* Monthly Goal Progress */}
                        {goalPct !== null && acc.monthlyGoalTarget && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-ink-secondary truncate">
                                {acc.monthlyGoalLabel || `Mục tiêu ${meta.metrics.primary}`}
                              </span>
                              <span className="font-mono font-semibold text-accent tabular-nums shrink-0">
                                {goalPct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-accent transition-[width] duration-260 ease-[var(--ease-spring-out)]"
                                style={{ width: `${goalPct}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {acc.bioNote && (
                          <p className="text-xs text-ink-secondary line-clamp-2 leading-relaxed">
                            {acc.bioNote}
                          </p>
                        )}

                        {acc.lastSyncError && (
                          <p className="text-xs text-status-warning-fg bg-status-warning-soft/50 border border-status-warning/30 rounded-[6px] px-2.5 py-1.5">
                            {acc.lastSyncError}
                          </p>
                        )}

                        {/* Card Footer */}
                        <div className="pt-2.5 border-t border-border flex flex-wrap items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="secondary"
                              onClick={() => setDetailAccountId(acc.id)}
                            >
                              <BarChart3 className="size-3" aria-hidden="true" />
                              <span>Chi tiết</span>
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={isSyncingThis}
                              onClick={() => syncAccount.mutate(acc.id)}
                            >
                              <RefreshCw
                                className={cn('size-3', isSyncingThis && 'animate-spin')}
                                aria-hidden="true"
                              />
                              <span>{isApiAutoSync ? 'Đồng bộ' : 'Làm mới'}</span>
                            </Button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {(() => {
                              const safeProfileHref = sanitizeHttpUrl(acc.profileUrl);
                              const safeStudioHref = sanitizeHttpUrl(acc.studioUrl);
                              return (
                                <>
                                  {safeProfileHref && (
                                    <a
                                      href={safeProfileHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex h-7 max-sm:min-h-10 items-center gap-1 rounded-[6px] border border-border bg-surface px-2 text-xs font-medium text-ink-secondary hover:text-ink hover:border-border-strong transition-colors"
                                    >
                                      <span>Mở</span>
                                      <ExternalLink className="size-3" aria-hidden="true" />
                                    </a>
                                  )}
                                  {safeStudioHref && (
                                    <a
                                      href={safeStudioHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex h-7 max-sm:min-h-10 items-center gap-1 rounded-[6px] border border-border bg-surface px-2 text-xs font-medium text-ink-secondary hover:text-ink hover:border-border-strong transition-colors"
                                    >
                                      <SlidersHorizontal className="size-3" aria-hidden="true" />
                                      <span>Studio</span>
                                    </a>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}

            {/* Quick Cross-Workspace Bridges */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-ink-muted">
              <span>Liên kết nhanh:</span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/content'))}
              >
                <Video className="size-3 text-ink-secondary" aria-hidden="true" />
                <span>Dàn ý &amp; YouTube Radar</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/calendar'))}
              >
                <CalendarDays className="size-3 text-ink-secondary" aria-hidden="true" />
                <span>Lịch đăng bài</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/cv'))}
              >
                <Briefcase className="size-3 text-ink-secondary" aria-hidden="true" />
                <span>Hồ sơ CV (LinkedIn/GitHub)</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
            </div>
          </TabsContent>

          {/* ── TAB 2: LỊCH & BÀI (PRODUCTION HUB: DANH SÁCH · KANBAN · LỊCH TUẦN) ── */}
          <TabsContent value="posts" className="space-y-4">
            <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                {/* 3-View Switcher synced to ?view= */}
                <div
                  className="inline-flex items-center rounded-[6px] border border-border bg-bg p-0.5"
                  role="group"
                  aria-label="Chế độ xem bài đăng"
                >
                  {(
                    [
                      { id: 'list', label: 'Danh sách', icon: List },
                      { id: 'board', label: 'Kanban', icon: Columns3 },
                      { id: 'week', label: 'Lịch tuần', icon: CalendarDays }
                    ] as const
                  ).map((v) => {
                    const Icon = v.icon;
                    const active = postsView === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => changePostsView(v.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-[4px] px-2.5 min-h-8 text-xs font-medium cursor-pointer transition-colors',
                          active
                            ? 'bg-surface text-ink border border-border'
                            : 'text-ink-muted hover:text-ink border border-transparent'
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>{v.label}</span>
                      </button>
                    );
                  })}
                </div>

                {postsView !== 'board' && (
                  <div
                    className="flex flex-wrap items-center gap-1"
                    role="group"
                    aria-label="Lọc trạng thái bài đăng"
                  >
                    {(['all', 'idea', 'drafting', 'scheduled', 'published'] as const).map((st) => {
                      const active = postStatusFilter === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setPostStatusFilter(st)}
                          className={cn(
                            'rounded-[6px] border px-2.5 min-h-8 text-xs font-medium cursor-pointer transition-colors',
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                              : 'border-border bg-surface text-ink-secondary hover:text-ink'
                          )}
                        >
                          {st === 'all' ? 'Tất cả' : SOCIAL_POST_STATUS_LABELS[st]}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Select
                  aria-label="Sắp xếp bài đăng"
                  selectSize="sm"
                  wrapperClassName="w-36"
                  value={postsSort}
                  onChange={(e) => setPostsSort(e.target.value as PostsSortMode)}
                >
                  <option value="schedule">Sắp đăng</option>
                  <option value="er_desc">ER% cao nhất</option>
                  <option value="views_desc">Lượt xem cao nhất</option>
                </Select>

                <Button type="button" size="sm" onClick={() => openNewCampaign()}>
                  <Layers className="size-3.5" aria-hidden="true" />
                  <span>Tạo chiến dịch 1→10</span>
                </Button>
              </div>
            </div>

            {filteredPosts.length === 0 && postsView !== 'week' ? (
              <Card className="rounded-[8px] shadow-none">
                <CardContent className="py-8">
                  <EmptyState
                    icon={<Layers className="size-6" />}
                    title="Chưa có bài đăng hoặc chiến dịch nào"
                    description="Tạo 1 chủ đề rồi chọn các nền tảng muốn phát để lập kịch bản, checklist sản xuất và theo dõi tỷ lệ tương tác (ER%)."
                    action={
                      <Button type="button" onClick={() => openNewCampaign()}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tạo chiến dịch đầu tiên</span>
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            ) : postsView === 'board' ? (
              /* ── VIEW 2: KANBAN 4 CỘT ── */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 items-start">
                {KANBAN_STATUSES.map((colStatus) => {
                  const colPosts = filteredPosts.filter((p) => p.status === colStatus);
                  return (
                    <div
                      key={colStatus}
                      className="rounded-[8px] border border-border bg-bg/50 overflow-hidden"
                    >
                      <div className="px-3 py-2.5 border-b border-border bg-surface flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-ink">
                          {SOCIAL_POST_STATUS_LABELS[colStatus]}
                        </span>
                        <span className="font-mono text-xs tabular-nums rounded-[4px] border border-border bg-bg px-1.5 py-0.5 text-ink-secondary">
                          {colPosts.length}
                        </span>
                      </div>

                      <div className="p-2 space-y-2">
                        {colPosts.length === 0 ? (
                          <p className="py-6 text-center text-xs text-ink-muted">Trống</p>
                        ) : (
                          colPosts.map((post) => {
                            const checklist = post.details?.checklist ?? [];
                            const done = checklist.filter((c) => c.done).length;
                            const er = computeEngagementRatePct(post);
                            return (
                              <div
                                key={post.id}
                                className="rounded-[6px] border border-border bg-surface p-2.5 space-y-2 hover:border-border-strong transition-colors"
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  <PlatformPill platform={post.platform} size="xs" />
                                  {post.scheduledDateVn && (
                                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                      {formatDdMmVn(post.scheduledDateVn)}
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setDetailPostId(post.id)}
                                  className="block w-full text-left text-xs font-semibold text-ink hover:text-accent leading-snug line-clamp-2 cursor-pointer"
                                >
                                  {post.title}
                                </button>

                                {post.details?.hook && (
                                  <p className="text-[11px] text-ink-muted line-clamp-1">
                                    Hook: {post.details.hook}
                                  </p>
                                )}

                                <div className="pt-1.5 border-t border-border flex items-center justify-between gap-1.5">
                                  <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-ink-secondary">
                                    {checklist.length > 0 && (
                                      <span className="inline-flex items-center gap-0.5">
                                        <ListChecks className="size-3" aria-hidden="true" />
                                        {done}/{checklist.length}
                                      </span>
                                    )}
                                    {er !== null && (
                                      <span className="text-accent font-semibold">
                                        {er.toFixed(1)}%
                                      </span>
                                    )}
                                  </div>

                                  <Select
                                    aria-label={`Chuyển trạng thái ${post.title}`}
                                    selectSize="sm"
                                    wrapperClassName="w-28"
                                    value={post.status}
                                    onChange={(e) =>
                                      updatePost.mutate({
                                        id: post.id,
                                        payload: { status: e.target.value as SocialPostStatus }
                                      })
                                    }
                                  >
                                    {Object.entries(SOCIAL_POST_STATUS_LABELS).map(([k, label]) => (
                                      <option key={k} value={k}>
                                        {label}
                                      </option>
                                    ))}
                                  </Select>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : postsView === 'week' ? (
              /* ── VIEW 3: LỊCH TUẦN 7 NGÀY ── */
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-border bg-surface px-3 py-2">
                  <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                    Tuần {formatDdMmVn(weekDays[0].dateVn)} – {formatDdMmVn(weekDays[6].dateVn)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setWeekOffset((w) => w - 1)}
                    >
                      <ChevronLeft className="size-3.5" aria-hidden="true" />
                      <span>Tuần trước</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setWeekOffset(0)}
                    >
                      Tuần này
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setWeekOffset((w) => w + 1)}
                    >
                      <span>Tuần sau</span>
                      <ChevronRight className="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 rounded-[8px] border border-border bg-surface divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
                  {weekDays.map((day) => {
                    const dayPosts = postsByWeekDay[day.dateVn] ?? [];
                    const isToday = day.dateVn === todayVn;
                    return (
                      <div
                        key={day.dateVn}
                        className={cn(
                          'min-w-0 p-2.5 flex flex-col gap-2 min-h-[150px]',
                          isToday && 'bg-accent-soft/20'
                        )}
                      >
                        <div className="flex items-center justify-between gap-1 pb-1.5 border-b border-border">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-ink">{day.dayLabel}</span>
                            <span
                              className={cn(
                                'font-mono text-xs tabular-nums',
                                isToday ? 'text-accent font-semibold' : 'text-ink-muted'
                              )}
                            >
                              {formatDdMmVn(day.dateVn)}
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Thêm bài ngày ${formatDdMmVn(day.dateVn)}`}
                            onClick={() => openNewCampaign({ dateVn: day.dateVn })}
                            className="inline-flex size-6 items-center justify-center rounded-[4px] border border-border text-ink-muted hover:text-ink hover:bg-bg cursor-pointer"
                          >
                            <Plus className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <div className="space-y-1.5 flex-1">
                          {dayPosts.map((post) => (
                            <button
                              key={post.id}
                              type="button"
                              onClick={() => setDetailPostId(post.id)}
                              className="w-full text-left rounded-[6px] border border-border bg-bg/60 hover:border-border-strong p-2 space-y-1 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-secondary">
                                  <PlatformIcon platform={post.platform} className="size-3 shrink-0" />
                                  <span>{SOCIAL_PLATFORMS[post.platform].shortLabel}</span>
                                </span>
                                {post.scheduledTime && (
                                  <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                                    {post.scheduledTime}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium text-ink line-clamp-2 leading-snug">
                                {post.title}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {unscheduledPosts.length > 0 && (
                  <div className="rounded-[8px] border border-border bg-surface p-3 space-y-2">
                    <p className="text-xs font-semibold text-ink">
                      Chưa xếp ngày ({unscheduledPosts.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {unscheduledPosts.map((post) => (
                        <button
                          key={post.id}
                          type="button"
                          onClick={() => setDetailPostId(post.id)}
                          className="inline-flex items-center gap-1.5 rounded-[6px] border border-border bg-bg px-2.5 py-1.5 text-xs text-ink hover:border-border-strong cursor-pointer"
                        >
                          <PlatformIcon platform={post.platform} className="size-3.5 shrink-0" />
                          <span className="truncate max-w-[220px]">{post.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* ── VIEW 1: DANH SÁCH PHẲNG ── */
              <div className="rounded-[8px] border border-border bg-surface divide-y divide-border overflow-hidden">
                {filteredPosts.map((post) => {
                  const checklist = post.details?.checklist ?? [];
                  const done = checklist.filter((c) => c.done).length;
                  const er = computeEngagementRatePct(post);
                  const safePostHref = sanitizeHttpUrl(post.postUrl);

                  return (
                    <div
                      key={post.id}
                      className="p-3.5 sm:p-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between hover:bg-bg/35 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {post.thumbnailUrl && (
                          <img
                            src={post.thumbnailUrl}
                            alt={post.title}
                            referrerPolicy="no-referrer"
                            className="w-20 aspect-video rounded-[6px] object-cover border border-border shrink-0"
                          />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <PlatformPill platform={post.platform} size="xs" />
                            <Badge variant="outline" className="text-[11px] rounded-[4px]">
                              {SOCIAL_POST_FORMAT_LABELS[post.format]}
                            </Badge>
                            {post.campaignGroupId && (
                              <Badge variant="secondary" className="text-[11px] rounded-[4px]">
                                Chiến dịch 1→10
                              </Badge>
                            )}
                            {post.scheduledDateVn && (
                              <span className="font-mono text-xs tabular-nums text-ink-secondary">
                                {formatDdMmVn(post.scheduledDateVn)}
                                {post.scheduledTime ? ` · ${post.scheduledTime}` : ''}
                              </span>
                            )}
                            {checklist.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-ink-secondary">
                                <ListChecks className="size-3" aria-hidden="true" />
                                {done}/{checklist.length}
                              </span>
                            )}
                            {er !== null && (
                              <span className="rounded-[4px] border border-accent/35 bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-accent-soft-fg">
                                ER {er.toFixed(1)}%
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setDetailPostId(post.id)}
                            className="block text-left text-sm font-semibold text-ink hover:text-accent leading-snug break-words cursor-pointer"
                          >
                            {post.title}
                          </button>

                          {post.details?.hook && (
                            <p className="text-xs text-ink-secondary line-clamp-1">
                              <span className="font-medium text-ink">Hook:</span> {post.details.hook}
                            </p>
                          )}

                          {post.captionDraft && (
                            <p className="text-xs text-ink-muted line-clamp-2">{post.captionDraft}</p>
                          )}

                          {(post.views > 0 || post.likes > 0 || post.comments > 0 || post.shares > 0) && (
                            <div className="flex flex-wrap items-center gap-2 font-mono text-xs tabular-nums text-ink-secondary pt-0.5">
                              <span>{formatCompactNumberVi(post.views)} xem</span>
                              <span>·</span>
                              <span>{formatCompactNumberVi(post.likes)} thích</span>
                              <span>·</span>
                              <span>{formatCompactNumberVi(post.comments)} cmt</span>
                              {post.shares > 0 && (
                                <>
                                  <span>·</span>
                                  <span>{formatCompactNumberVi(post.shares)} chia sẻ</span>
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Select
                          aria-label={`Trạng thái bài ${post.title}`}
                          selectSize="sm"
                          wrapperClassName="w-32"
                          value={post.status}
                          onChange={(e) =>
                            updatePost.mutate({
                              id: post.id,
                              payload: { status: e.target.value as SocialPostStatus }
                            })
                          }
                        >
                          {Object.entries(SOCIAL_POST_STATUS_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </Select>

                        <Button
                          type="button"
                          size="xs"
                          variant="secondary"
                          onClick={() => setDetailPostId(post.id)}
                        >
                          <Pencil className="size-3" aria-hidden="true" />
                          <span>Biên tập</span>
                        </Button>

                        {!post.calendarEventId && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            title="Đẩy lịch đăng này sang trang Lịch"
                            disabled={pushToCalendar.isPending}
                            onClick={() => pushToCalendar.mutate(post.id)}
                          >
                            <CalendarPlus className="size-3" aria-hidden="true" />
                            <span className="hidden sm:inline">Đẩy Lịch</span>
                          </Button>
                        )}

                        {hasDiscordWebhook && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            title="Gửi thông báo bài này lên Discord Webhook"
                            disabled={notifyDiscord.isPending}
                            onClick={() => notifyDiscord.mutate({ id: post.id })}
                          >
                            <Send className="size-3 text-accent" aria-hidden="true" />
                            <span className="hidden sm:inline">Discord</span>
                          </Button>
                        )}

                        {safePostHref && (
                          <a
                            href={safePostHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Mở link bài ${post.title}`}
                            className="inline-flex size-7 max-sm:min-h-10 max-sm:min-w-10 items-center justify-center rounded-[6px] border border-border bg-surface text-ink-secondary hover:text-ink"
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </a>
                        )}

                        <Button
                          type="button"
                          size="xs"
                          variant={armedDeletePostId === post.id ? 'destructive' : 'ghost'}
                          aria-label={`Xoá bài ${post.title}`}
                          onClick={() => handleDeletePostStep(post.id)}
                        >
                          <Trash2 className="size-3.5" />
                          {armedDeletePostId === post.id && <span>Xoá?</span>}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── TAB 3: BẢNG CHECK-IN NHANH 10 GIÂY ── */}
          <TabsContent value="checkin" className="space-y-4">
            <Card className="rounded-[8px] shadow-none border border-border bg-surface">
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <h2 className="font-display text-lg font-semibold text-ink">
                      Bảng Check-in số liệu nhanh (10 giây)
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      Cập nhật hàng tuần cho các kênh không mở API kèm ghi chú sự kiện — tự vẽ biểu đồ tăng trưởng theo ngày.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Input
                      type="date"
                      aria-label="Ngày ghi nhận Check-in"
                      value={checkinDate}
                      onChange={(e) => setCheckinDate(e.target.value)}
                      className="w-36 h-9 font-mono text-xs"
                    />
                    <Button
                      type="button"
                      disabled={batchCheckin.isPending || activeAccountsForCheckin.length === 0}
                      onClick={handleSaveCheckinBatch}
                    >
                      <Check className="size-4" aria-hidden="true" />
                      <span>{batchCheckin.isPending ? 'Đang lưu…' : 'Lưu toàn bộ'}</span>
                    </Button>
                  </div>
                </div>

                {activeAccountsForCheckin.length === 0 ? (
                  <EmptyState
                    icon={<CheckSquare className="size-6" />}
                    title="Chưa có kênh nào để Check-in"
                    description="Thêm ít nhất 1 tài khoản mạng xã hội trước để mở bảng ghi nhanh chỉ số."
                    action={
                      <Button type="button" onClick={() => openAddAccount()}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Thêm tài khoản</span>
                      </Button>
                    }
                  />
                ) : (
                  <div className="rounded-[8px] border border-border divide-y divide-border overflow-hidden">
                    {activeAccountsForCheckin.map((acc) => {
                      const meta = SOCIAL_PLATFORMS[acc.platform];
                      const row = checkinDrafts[acc.id] ?? {
                        m1: String(acc.metricPrimary),
                        m2: String(acc.metricSecondary),
                        m3: String(acc.metricTertiary),
                        note: ''
                      };
                      const updateRow = (field: keyof CheckinDraftRow, val: string) => {
                        setDirtyCheckinIds((prev) =>
                          prev[acc.id] ? prev : { ...prev, [acc.id]: true }
                        );
                        setCheckinDrafts((prev) => ({
                          ...prev,
                          [acc.id]: { ...row, [field]: val }
                        }));
                      };
                      return (
                        <div
                          key={acc.id}
                          className="p-3 bg-surface grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                        >
                          <div className="lg:col-span-3 flex items-center gap-2.5 min-w-0">
                            <PlatformPill platform={acc.platform} size="xs" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">
                                {acc.displayName}
                              </p>
                              <p className="font-mono text-xs text-ink-muted truncate">
                                {acc.handle || meta.syncBadge}
                              </p>
                            </div>
                          </div>

                          <div className="lg:col-span-6 grid grid-cols-3 gap-2">
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m1-${acc.id}`}
                                className="text-[11px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.primary}
                              </Label>
                              <Input
                                id={`checkin-m1-${acc.id}`}
                                inputMode="numeric"
                                value={row.m1}
                                onChange={(e) => updateRow('m1', e.target.value)}
                                className="h-8 font-mono text-xs bg-bg/50 tabular-nums"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m2-${acc.id}`}
                                className="text-[11px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.secondary}
                              </Label>
                              <Input
                                id={`checkin-m2-${acc.id}`}
                                inputMode="numeric"
                                value={row.m2}
                                onChange={(e) => updateRow('m2', e.target.value)}
                                className="h-8 font-mono text-xs bg-bg/50 tabular-nums"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m3-${acc.id}`}
                                className="text-[11px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.tertiary}
                              </Label>
                              <Input
                                id={`checkin-m3-${acc.id}`}
                                inputMode="numeric"
                                value={row.m3}
                                onChange={(e) => updateRow('m3', e.target.value)}
                                className="h-8 font-mono text-xs bg-bg/50 tabular-nums"
                              />
                            </div>
                          </div>

                          <div className="lg:col-span-3 space-y-1">
                            <Label
                              htmlFor={`checkin-note-${acc.id}`}
                              className="text-[11px] font-medium text-ink-muted block"
                            >
                              Ghi chú sự kiện (tuỳ chọn)
                            </Label>
                            <Input
                              id={`checkin-note-${acc.id}`}
                              value={row.note}
                              maxLength={200}
                              onChange={(e) => updateRow('note', e.target.value)}
                              placeholder="VD: Ra clip mới, viral…"
                              className="h-8 text-xs bg-bg/50"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Add / Edit Account Dialog */}
      <SocialAccountDialog
        open={accountDialogOpen}
        onOpenChange={(open) => {
          setAccountDialogOpen(open);
          if (!open) setAddAccountPresetPlatform(null);
        }}
        editing={editingAccount}
        defaultPlatform={
          addAccountPresetPlatform ?? (platformFilter !== 'all' ? platformFilter : 'youtube')
        }
        submitting={createAccount.isPending || updateAccount.isPending}
        onSubmitCreate={(payload) =>
          createAccount.mutate(payload, {
            onSuccess: () => {
              setAccountDialogOpen(false);
              setAddAccountPresetPlatform(null);
            }
          })
        }
        onSubmitUpdate={(id, payload) =>
          updateAccount.mutate(
            { id, payload },
            {
              onSuccess: () => {
                setAccountDialogOpen(false);
                setAddAccountPresetPlatform(null);
              }
            }
          )
        }
      />

      {/* Campaign 1 -> 10 Repurpose Dialog */}
      <SocialCampaignDialog
        open={campaignDialogOpen}
        onOpenChange={setCampaignDialogOpen}
        accounts={accounts}
        defaultPlatforms={campaignDefaults.platforms}
        initialTitle={campaignDefaults.title}
        initialCaption={campaignDefaults.caption}
        initialHook={campaignDefaults.hook}
        initialDateVn={campaignDefaults.dateVn}
        sourceIdeaId={campaignDefaults.sourceIdeaId}
        submitting={createCampaign.isPending}
        onCreateCampaign={(payload) =>
          createCampaign.mutate(payload, {
            onSuccess: () => {
              setCampaignDialogOpen(false);
              changeTab('posts');
            }
          })
        }
      />

      {/* Full Post Production Drawer */}
      <SocialPostDetailSheet
        post={detailPost}
        accounts={accounts}
        hasDiscordWebhook={hasDiscordWebhook}
        saving={updatePost.isPending}
        pushingCalendar={pushToCalendar.isPending}
        notifyingDiscord={notifyDiscord.isPending}
        onClose={() => setDetailPostId(null)}
        onSave={(id, payload) =>
          updatePost.mutate(
            { id, payload },
            {
              onSuccess: () => {
                toast.success('Đã lưu chi tiết bài đăng.');
                setDetailPostId(null);
              }
            }
          )
        }
        onDelete={(id) => deletePost.mutate(id)}
        onPushCalendar={(id) => pushToCalendar.mutate(id)}
        onNotifyDiscord={(id) => notifyDiscord.mutate({ id })}
      />

      {/* 3-Tab Deep Channel Workspace Drawer */}
      <SocialDetailSheet
        account={detailAccount}
        snapshots={detailAccount ? (snapshotsByAccount[detailAccount.id] ?? []) : []}
        posts={detailPosts}
        syncing={syncAccount.isPending && syncAccount.variables === detailAccount?.id}
        savingSnapshot={upsertSnapshot.isPending}
        deletingSnapshot={deleteSnapshot.isPending}
        savingKit={updateAccount.isPending}
        onClose={() => setDetailAccountId(null)}
        onSync={(id) => syncAccount.mutate(id)}
        onEdit={(acc) => {
          setEditingAccount(acc);
          setAccountDialogOpen(true);
        }}
        onCreatePost={(acc) => {
          setDetailAccountId(null);
          openNewCampaign({ platforms: [acc.platform] });
        }}
        onSelectPost={(post) => {
          setDetailAccountId(null);
          setDetailPostId(post.id);
        }}
        onRepurposeFeedItem={handleRepurposeFeedItem}
        onUpsertSnapshot={(accountId, payload, onDone) =>
          upsertSnapshot.mutate(
            { accountId, payload },
            {
              onSuccess: () => onDone?.()
            }
          )
        }
        onDeleteSnapshot={(snapshotId) => deleteSnapshot.mutate(snapshotId)}
        onSaveChannelKit={(accountId, extraKit) =>
          updateAccount.mutate({ id: accountId, payload: { extraKit } })
        }
      />
    </div>
  );
}
