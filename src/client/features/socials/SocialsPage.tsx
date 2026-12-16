import { startTransition, useEffect, useMemo, useState, type FormEvent } from 'react';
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
  ExternalLink,
  Layers,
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { formatDdMmVn } from '../../../shared/date-vn';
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
  SocialPlatformId,
  SocialPostFormat,
  SocialPostItem,
  SocialPostStatus
} from '../../../shared/types';
import { PlatformIcon, PlatformPill } from './PlatformBadge';
import { SocialAccountDialog } from './SocialAccountDialog';
import { SocialCampaignDialog } from './SocialCampaignDialog';
import { SocialDetailSheet } from './SocialDetailSheet';
import {
  useBatchSaveSocialSnapshots,
  useCreateSocialAccount,
  useCreateSocialCampaign,
  useDeleteSocialAccount,
  useDeleteSocialPost,
  useNotifyDiscordSocialPost,
  usePushSocialPostToCalendar,
  useSocialsOverview,
  useSyncAllSocialAccounts,
  useSyncSocialAccount,
  useUpdateSocialAccount,
  useUpdateSocialPost
} from './queries';

type SocialsTab = 'accounts' | 'posts' | 'checkin';
const VALID_TABS: readonly SocialsTab[] = ['accounts', 'posts', 'checkin'];

interface CheckinDraftRow {
  m1: string;
  m2: string;
  m3: string;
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

  const changeTab = (next: SocialsTab) => {
    const p = new URLSearchParams(searchParams);
    if (next === 'accounts') p.delete('tab');
    else p.set('tab', next);
    setSearchParams(p, { replace: true });
  };

  const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatformId>('all');
  const [postStatusFilter, setPostStatusFilter] = useState<'all' | SocialPostStatus>('all');
  const [searchText, setSearchText] = useState('');

  // Account dialogs & sheet
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [addAccountPresetPlatform, setAddAccountPresetPlatform] =
    useState<SocialPlatformId | null>(null);
  const [editingAccount, setEditingAccount] = useState<SocialAccountView | null>(null);
  const [detailAccountId, setDetailAccountId] = useState<string | null>(null);
  const [armedDeleteAccId, setArmedDeleteAccId] = useState<string | null>(null);
  const [openMenuAccId, setOpenMenuAccId] = useState<string | null>(null);

  // Campaign / post dialogs
  const [campaignDialogOpen, setCampaignDialogOpen] = useState(false);
  const [campaignDefaults, setCampaignDefaults] = useState<{
    platforms?: SocialPlatformId[];
    title?: string;
    caption?: string;
    sourceIdeaId?: string | null;
  }>({});
  const [editingMetricsPostId, setEditingMetricsPostId] = useState<string | null>(null);
  const [postMetricDraft, setPostMetricDraft] = useState({ url: '', views: '0', likes: '0', comments: '0' });
  const [editingPost, setEditingPost] = useState<SocialPostItem | null>(null);
  const [editPostDraft, setEditPostDraft] = useState<{
    title: string;
    platform: SocialPlatformId;
    accountId: string;
    format: SocialPostFormat;
    status: SocialPostStatus;
    scheduledDateVn: string;
    scheduledTime: string;
    captionDraft: string;
    tagsText: string;
  }>({
    title: '',
    platform: 'youtube',
    accountId: '',
    format: 'video',
    status: 'idea',
    scheduledDateVn: '',
    scheduledTime: '',
    captionDraft: '',
    tagsText: ''
  });
  const [armedDeletePostId, setArmedDeletePostId] = useState<string | null>(null);

  // Batch Check-in state (tracks dirty accountIds so auto-sync updates untouched rows)
  const [checkinDate, setCheckinDate] = useState(todayVn);
  const [checkinDrafts, setCheckinDrafts] = useState<Record<string, CheckinDraftRow>>({});
  const [dirtyCheckinIds, setDirtyCheckinIds] = useState<Record<string, boolean>>({});

  // Sync incoming navigation prefill from ContentPage ("Đẩy sang Mạng xã hội")
  useEffect(() => {
    const st = location.state as {
      campaignPrefill?: { title: string; caption?: string; sourceIdeaId?: string | null };
    } | null;
    if (st?.campaignPrefill?.title) {
      setCampaignDefaults({
        title: st.campaignPrefill.title,
        caption: st.campaignPrefill.caption ?? '',
        sourceIdeaId: st.campaignPrefill.sourceIdeaId ?? null,
        platforms: ['youtube', 'tiktok', 'threads', 'facebook']
      });
      setCampaignDialogOpen(true);
      changeTab('posts');
      navigate(location.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Deep-link from CommandPalette (?account=<id> or ?q=<search>)
  useEffect(() => {
    const accParam = searchParams.get('account');
    const qParam = searchParams.get('q');
    if (!accParam && !qParam) return;
    if (accParam) {
      setPlatformFilter('all');
      setDetailAccountId(accParam);
    }
    if (qParam) {
      setSearchText(qParam);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('account');
    next.delete('q');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // Contextual Mobile FAB handler
  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      if (activeTab === 'posts') {
        setCampaignDefaults(
          platformFilter !== 'all' ? { platforms: [platformFilter] } : {}
        );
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
            m3: String(acc.metricTertiary)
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

  const hasDiscordWebhook = useMemo(
    () => accounts.some((a) => a.platform === 'discord' && a.hasCredential),
    [accounts]
  );

  const filteredAccounts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (platformFilter !== 'all' && acc.platform !== platformFilter) return false;
      if (q) {
        const hay = `${acc.displayName} ${acc.handle} ${acc.bioNote} ${SOCIAL_PLATFORMS[acc.platform].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, platformFilter, searchText]);

  const filteredPosts = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return posts.filter((p) => {
      if (platformFilter !== 'all' && p.platform !== platformFilter) return false;
      if (postStatusFilter !== 'all' && p.status !== postStatusFilter) return false;
      if (q) {
        const hay = `${p.title} ${p.captionDraft} ${p.tags.join(' ')} ${SOCIAL_PLATFORMS[p.platform].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, platformFilter, postStatusFilter, searchText]);

  const detailAccount = useMemo(
    () => (detailAccountId ? accounts.find((a) => a.id === detailAccountId) ?? null : null),
    [accounts, detailAccountId]
  );

  const detailPosts = useMemo(() => {
    if (!detailAccount) return [];
    return posts.filter(
      (p) => p.accountId === detailAccount.id || (p.accountId === null && p.platform === detailAccount.platform)
    );
  }, [detailAccount, posts]);

  const activeAccountsForCheckin = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return accounts.filter((a) => {
      if (a.status === 'archived') return false;
      if (platformFilter !== 'all' && a.platform !== platformFilter) return false;
      if (q) {
        const hay = `${a.displayName} ${a.handle} ${SOCIAL_PLATFORMS[a.platform].label}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, platformFilter, searchText]);

  const handleSaveCheckinBatch = () => {
    const entries = activeAccountsForCheckin.map((acc) => {
      const row = checkinDrafts[acc.id];
      const toNum = (s: string | undefined, fallback: number) =>
        s !== undefined ? Math.max(0, Math.floor(Number(s.replace(/[^\d]/g, '')) || 0)) : fallback;
      return {
        accountId: acc.id,
        metricPrimary: toNum(row?.m1, acc.metricPrimary),
        metricSecondary: toNum(row?.m2, acc.metricSecondary),
        metricTertiary: toNum(row?.m3, acc.metricTertiary)
      };
    });
    if (entries.length === 0) return;
    batchCheckin.mutate(
      { dateVn: checkinDate, entries },
      {
        onSuccess: () => {
          setDirtyCheckinIds({});
        }
      }
    );
  };

  const openAddAccount = (preset?: SocialPlatformId) => {
    setEditingAccount(null);
    setAddAccountPresetPlatform(preset ?? null);
    setAccountDialogOpen(true);
  };

  const openEditPostDialog = (post: SocialPostItem) => {
    setEditingPost(post);
    setEditPostDraft({
      title: post.title,
      platform: post.platform,
      accountId: post.accountId ?? '',
      format: post.format,
      status: post.status,
      scheduledDateVn: post.scheduledDateVn ?? '',
      scheduledTime: post.scheduledTime ?? '',
      captionDraft: post.captionDraft,
      tagsText: post.tags.join(', ')
    });
  };

  const handleSaveEditPost = (e: FormEvent) => {
    e.preventDefault();
    if (!editingPost) return;
    const cleanTitle = editPostDraft.title.trim();
    if (!cleanTitle) {
      toast.error('Tiêu đề bài đăng không được để trống.');
      return;
    }
    const cleanTags = editPostDraft.tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#/, '').slice(0, 32))
      .filter(Boolean)
      .slice(0, 10);
    updatePost.mutate(
      {
        id: editingPost.id,
        payload: {
          title: cleanTitle,
          platform: editPostDraft.platform,
          accountId: editPostDraft.accountId || null,
          format: editPostDraft.format,
          status: editPostDraft.status,
          scheduledDateVn: editPostDraft.scheduledDateVn || null,
          scheduledTime: editPostDraft.scheduledTime.trim() || null,
          captionDraft: editPostDraft.captionDraft.trim(),
          tags: cleanTags
        }
      },
      {
        onSuccess: () => {
          toast.success('Đã cập nhật bài đăng.');
          setEditingPost(null);
        }
      }
    );
  };

  const openNewCampaign = (platforms?: SocialPlatformId[]) => {
    setCampaignDefaults({
      platforms:
        platforms ?? (platformFilter !== 'all' ? [platformFilter] : ['youtube', 'tiktok', 'threads'])
    });
    setCampaignDialogOpen(true);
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
    <div className="space-y-6">
      {/* Hero Bento Banner */}
      <header className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-4 sm:p-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-surface/85 dark:bg-surface-2/75 border border-border/80 px-2.5 py-0.5 text-[11px] font-medium text-ink-secondary">
            <Share2 className="size-3.5 text-accent" aria-hidden="true" />
            <span>Trạm 10 Nền Tảng · YouTube · TikTok · Meta · Discord · GitHub</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-none">
            Mạng xã hội
          </h1>
          <p className="hidden sm:block text-sm text-ink-secondary max-w-2xl">
            Quản lý hồ sơ, chỉ số tăng trưởng, đồng bộ tự động (GitHub, YouTube, Reddit, Discord) và ma trận tái chế bài đăng đa nền tảng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Đồng bộ tất cả kênh tự động"
            title="Đồng bộ tất cả kênh tự động (GitHub, YouTube, Reddit, Discord)"
            disabled={syncAll.isPending}
            onClick={() => syncAll.mutate()}
            className="min-h-10 min-w-10 sm:min-h-9 sm:min-w-9"
          >
            <RefreshCw
              className={cn('size-4', syncAll.isPending && 'animate-spin')}
              aria-hidden="true"
            />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => changeTab('checkin')}
            className="hidden sm:inline-flex min-h-10 sm:min-h-9"
          >
            <CheckSquare className="size-3.5 text-accent" aria-hidden="true" />
            <span>Check-in 10s</span>
          </Button>
          <Button
            type="button"
            onClick={() => (activeTab === 'posts' ? openNewCampaign() : openAddAccount())}
            className="min-h-10 sm:min-h-9"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{activeTab === 'posts' ? 'Chiến dịch 1→10' : 'Thêm tài khoản'}</span>
          </Button>
        </div>
      </header>

      {/* 4 Clickable Bento KPI StatTiles */}
      <section aria-label="Tổng quan 10 nền tảng" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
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
          value={summary.staleAccountsCount > 0 ? summary.staleAccountsCount : `${summary.publishedThisWeekCount}`}
          hint={
            summary.staleAccountsCount > 0
              ? 'Quá chu kỳ nhắc đăng bài'
              : 'Đều tay trong tuần này'
          }
          icon={summary.staleAccountsCount > 0 ? <AlertTriangle className="size-3.5" /> : <BarChart3 className="size-3.5" />}
          tone={summary.staleAccountsCount > 0 ? 'warning' : 'success'}
          onClick={() => changeTab(summary.staleAccountsCount > 0 ? 'accounts' : 'posts')}
        />
      </section>

      {/* 10-Platform Interactive Bento Strip */}
      <section aria-label="Bộ lọc 10 nền tảng" className="space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none scroll-fade-x pb-1">
          <button
            type="button"
            aria-pressed={platformFilter === 'all'}
            onClick={() => setPlatformFilter('all')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-xl border px-3 min-h-11 sm:min-h-9 text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0',
              platformFilter === 'all'
                ? 'border-accent bg-accent text-accent-fg shadow-xs font-semibold'
                : 'border-border/85 bg-surface/85 text-ink-secondary hover:text-ink hover:bg-surface'
            )}
          >
            <span>Tất cả 10 hãng</span>
            <span className="font-mono text-[10px] opacity-85">({accounts.length})</span>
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
                  'inline-flex items-center gap-1.5 rounded-xl border px-2.5 min-h-11 sm:min-h-9 text-xs font-medium whitespace-nowrap transition-all cursor-pointer shrink-0',
                  active
                    ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold shadow-2xs ring-1 ring-accent/30'
                    : 'border-border/85 bg-surface/80 text-ink-secondary hover:text-ink hover:bg-surface'
                )}
              >
                <PlatformIcon platform={p.id} className="size-3.5 shrink-0" />
                <span>{p.label}</span>
                {count > 0 && (
                  <span className="font-mono text-[10px] rounded-full bg-surface-2 px-1.5 py-px text-ink-secondary">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {isError ? (
        <ErrorState
          title="Không tải được dữ liệu Mạng xã hội"
          description={error instanceof Error ? error.message : 'Kết nối tạm gián đoạn.'}
          onRetry={() => void refetch()}
        />
      ) : (
        <Tabs value={activeTab} onValueChange={(v) => changeTab(v as SocialsTab)} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex">
              <TabsTrigger value="accounts" className="text-xs sm:text-sm">
                Kênh ({filteredAccounts.length})
              </TabsTrigger>
              <TabsTrigger value="posts" className="text-xs sm:text-sm">
                Lịch &amp; Bài ({filteredPosts.length})
              </TabsTrigger>
              <TabsTrigger value="checkin" className="text-xs sm:text-sm">
                Check-in 10s
              </TabsTrigger>
            </TabsList>

            <div className="flex items-center gap-2 sm:w-64">
              <Input
                aria-label="Tìm kênh hoặc bài đăng"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Lọc nhanh tên kênh, @handle, bài…"
                className="h-11 sm:h-9 text-base sm:text-sm"
              />
            </div>
          </div>

          {/* ── TAB 1: KÊNH & HỒ SƠ 10 NỀN TẢNG ── */}
          <TabsContent value="accounts" className="space-y-4">
            {isLoading ? (
              <div className="grid gap-3.5 md:grid-cols-2">
                <Skeleton className="h-52 rounded-[var(--radius-lg)]" />
                <Skeleton className="h-52 rounded-[var(--radius-lg)]" />
              </div>
            ) : filteredAccounts.length === 0 ? (
              <Card>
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
                        : 'Thêm các kênh YouTube, TikTok, Facebook, Instagram, Discord, Threads, LinkedIn, Reddit, GitHub, Pinterest của bạn để theo dõi tập trung tại 1 chỗ.'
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
              <div className="grid gap-4 md:grid-cols-2">
                {filteredAccounts.map((acc) => {
                  const meta = SOCIAL_PLATFORMS[acc.platform];
                  const canAutoSync = meta.syncTier !== 'manual_checkin';
                  const goalPct =
                    acc.monthlyGoalTarget && acc.monthlyGoalTarget > 0
                      ? Math.min(100, Math.round((acc.metricPrimary / acc.monthlyGoalTarget) * 100))
                      : null;
                  const isSyncingThis =
                    syncAccount.isPending && syncAccount.variables === acc.id;

                  return (
                    <Card key={acc.id} className="bento-card-interactive min-w-0">
                      <CardContent className="p-4 sm:p-5 space-y-3.5">
                        {/* Top identity row */}
                        <div className="flex items-start justify-between gap-2.5">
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
                                className="size-11 rounded-2xl object-cover border border-border shrink-0"
                              />
                            ) : (
                              <span className="size-11 rounded-2xl bg-accent-soft/85 text-accent-soft-fg border border-accent/25 flex items-center justify-center shrink-0">
                                <PlatformIcon platform={acc.platform} className="size-5" />
                              </span>
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <PlatformPill platform={acc.platform} size="xs" />
                                <span className="text-[10px] font-medium text-ink-muted">
                                  {SOCIAL_ROLE_LABELS[acc.role]}
                                </span>
                                {acc.isStaleToPost && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] bg-status-warning-soft text-status-warning-fg border-status-warning/35"
                                  >
                                    Chưa đăng {acc.daysSinceLastPost} ngày
                                  </Badge>
                                )}
                              </div>
                              <h2 className="font-display text-lg font-semibold text-ink leading-tight truncate group-hover:text-accent transition-colors">
                                {acc.displayName}
                              </h2>
                              <p className="font-mono text-[11px] text-ink-muted truncate">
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
                            <PopoverContent align="end" className="w-44 p-1.5 space-y-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuAccId(null);
                                  setDetailAccountId(acc.id);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 min-h-9 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer"
                              >
                                <BarChart3 className="size-3.5 text-ink-muted" />
                                <span>Xem chi tiết &amp; biểu đồ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuAccId(null);
                                  setEditingAccount(acc);
                                  setAccountDialogOpen(true);
                                }}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 min-h-9 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer"
                              >
                                <Pencil className="size-3.5 text-ink-muted" />
                                <span>Sửa cấu hình</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAccountStep(acc.id)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 min-h-9 text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                                <span>
                                  {armedDeleteAccId === acc.id ? 'Bấm lần nữa để xoá' : 'Xoá tài khoản'}
                                </span>
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>

                        {/* 3 Platform Metrics */}
                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-xl border border-accent/25 bg-accent-soft/35 px-2.5 py-2">
                            <p className="text-[10px] font-medium text-ink-muted truncate">
                              {meta.metrics.primary}
                            </p>
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="font-display text-lg font-semibold tabular-nums text-ink">
                                {formatCompactNumberVi(acc.metricPrimary)}
                              </span>
                              {acc.deltaPrimary7d !== null && acc.deltaPrimary7d !== 0 && (
                                <span
                                  className={cn(
                                    'font-mono text-[10px] font-semibold tabular-nums',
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
                          <div className="rounded-xl border border-border/75 bg-surface-2/55 px-2.5 py-2">
                            <p className="text-[10px] font-medium text-ink-muted truncate">
                              {meta.metrics.secondary}
                            </p>
                            <span className="font-display text-lg font-semibold tabular-nums text-ink">
                              {formatCompactNumberVi(acc.metricSecondary)}
                            </span>
                          </div>
                          <div className="rounded-xl border border-border/75 bg-surface-2/55 px-2.5 py-2">
                            <p className="text-[10px] font-medium text-ink-muted truncate">
                              {meta.metrics.tertiary}
                            </p>
                            <span className="font-display text-lg font-semibold tabular-nums text-ink">
                              {formatCompactNumberVi(acc.metricTertiary)}
                            </span>
                          </div>
                        </div>

                        {/* Monthly goal progress bar (if configured) */}
                        {goalPct !== null && acc.monthlyGoalTarget && (
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-ink-secondary truncate">
                                {acc.monthlyGoalLabel || `Mục tiêu ${meta.metrics.primary}`}
                              </span>
                              <span className="font-mono font-semibold text-accent tabular-nums shrink-0">
                                {goalPct}%
                              </span>
                            </div>
                            <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-accent transition-all duration-260"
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
                          <p className="text-[11px] text-status-warning-fg bg-status-warning-soft/50 rounded-lg px-2.5 py-1.5">
                            {acc.lastSyncError}
                          </p>
                        )}

                        {/* Card Action Footer */}
                        <div className="pt-2 border-t border-border/65 flex flex-wrap items-center justify-between gap-1.5">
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
                            {canAutoSync && (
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
                                <span>Đồng bộ</span>
                              </Button>
                            )}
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
                                      className="inline-flex h-7 max-sm:min-h-10 items-center gap-1 rounded-lg border border-border/80 bg-surface px-2 text-[11px] font-medium text-ink-secondary hover:text-ink hover:border-border-strong transition-colors"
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
                                      className="inline-flex h-7 max-sm:min-h-10 items-center gap-1 rounded-lg border border-border/80 bg-surface px-2 text-[11px] font-medium text-ink-secondary hover:text-ink hover:border-border-strong transition-colors"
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

            {/* Quick cross-workspace bridges */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-ink-muted">
              <span>Liên kết nhanh:</span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/content'))}
              >
                <Video className="size-3 text-accent" aria-hidden="true" />
                <span>Dàn ý &amp; YouTube Radar</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/calendar'))}
              >
                <CalendarDays className="size-3 text-accent" aria-hidden="true" />
                <span>Lịch đăng bài</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => startTransition(() => navigate('/cv'))}
              >
                <Briefcase className="size-3 text-accent" aria-hidden="true" />
                <span>Hồ sơ CV (LinkedIn/GitHub)</span>
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Button>
            </div>
          </TabsContent>

          {/* ── TAB 2: LỊCH ĐĂNG & MA TRẬN TÁI CHẾ 1 -> 10 ── */}
          <TabsContent value="posts" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái bài đăng">
                {(['all', 'idea', 'drafting', 'scheduled', 'published'] as const).map((st) => {
                  const active = postStatusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPostStatusFilter(st)}
                      className={cn(
                        'rounded-xl border px-3 min-h-8 text-xs font-medium cursor-pointer transition-all',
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

              <Button type="button" size="sm" onClick={() => openNewCampaign()}>
                <Layers className="size-3.5" aria-hidden="true" />
                <span>Tạo chiến dịch 1→10</span>
              </Button>
            </div>

            {filteredPosts.length === 0 ? (
              <Card>
                <CardContent className="py-8">
                  <EmptyState
                    icon={<Layers className="size-6" />}
                    title="Chưa có bài đăng hoặc chiến dịch nào"
                    description="Tạo 1 chủ đề rồi tick các nền tảng muốn phát (VD: YouTube + TikTok + Threads + Facebook + Discord) để theo dõi lịch đăng và tái chế gọn gàng."
                    action={
                      <Button type="button" onClick={() => openNewCampaign()}>
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tạo chiến dịch đầu tiên</span>
                      </Button>
                    }
                  />
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {filteredPosts.map((post) => {
                  const isEditingMetrics = editingMetricsPostId === post.id;
                  return (
                    <Card key={post.id} className="min-w-0">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            {post.thumbnailUrl && (
                              <img
                                src={post.thumbnailUrl}
                                alt={post.title}
                                referrerPolicy="no-referrer"
                                className="w-20 aspect-video rounded-xl object-cover border border-border shrink-0"
                              />
                            )}
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <PlatformPill platform={post.platform} size="xs" />
                                <Badge variant="outline" className="text-[10px]">
                                  {SOCIAL_POST_FORMAT_LABELS[post.format]}
                                </Badge>
                                {post.campaignGroupId && (
                                  <Badge variant="secondary" className="text-[10px]">
                                    Chiến dịch đa nền tảng
                                  </Badge>
                                )}
                                {post.scheduledDateVn && (
                                  <span className="font-mono text-[11px] text-ink-secondary">
                                    {formatDdMmVn(post.scheduledDateVn)}
                                    {post.scheduledTime ? ` · ${post.scheduledTime}` : ''}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-semibold text-ink leading-snug break-words">
                                {post.title}
                              </h3>
                              {post.captionDraft && (
                                <p className="text-xs text-ink-secondary line-clamp-2">
                                  {post.captionDraft}
                                </p>
                              )}
                              {(post.views > 0 || post.likes > 0 || post.comments > 0) && (
                                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-ink-secondary pt-0.5">
                                  <span>{formatCompactNumberVi(post.views)} xem</span>
                                  <span>·</span>
                                  <span>{formatCompactNumberVi(post.likes)} thích</span>
                                  <span>·</span>
                                  <span>{formatCompactNumberVi(post.comments)} bình luận</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Status selector + actions */}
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

                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              aria-label={`Sửa bài ${post.title}`}
                              onClick={() => openEditPostDialog(post)}
                            >
                              <Pencil className="size-3" aria-hidden="true" />
                              <span className="hidden sm:inline">Sửa</span>
                            </Button>

                            <Button
                              type="button"
                              size="xs"
                              variant={isEditingMetrics ? 'secondary' : 'outline'}
                              onClick={() => {
                                if (isEditingMetrics) {
                                  setEditingMetricsPostId(null);
                                } else {
                                  setEditingMetricsPostId(post.id);
                                  setPostMetricDraft({
                                    url: post.postUrl ?? '',
                                    views: String(post.views),
                                    likes: String(post.likes),
                                    comments: String(post.comments)
                                  });
                                }
                              }}
                            >
                              <BarChart3 className="size-3" aria-hidden="true" />
                              <span>Link/Số</span>
                            </Button>

                            {(() => {
                              const safePostHref = sanitizeHttpUrl(post.postUrl);
                              return safePostHref ? (
                                <a
                                  href={safePostHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Mở link bài ${post.title}`}
                                  className="inline-flex size-7 max-sm:min-h-10 max-sm:min-w-10 items-center justify-center rounded-lg border border-border bg-surface text-ink-secondary hover:text-ink"
                                >
                                  <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                              ) : null;
                            })()}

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

                        {/* Inline Link & 48h Metrics Editor */}
                        {isEditingMetrics && (
                          <div className="rounded-2xl border border-border/80 bg-surface-2/55 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                            <div className="sm:col-span-5 space-y-1">
                              <Label
                                htmlFor={`post-url-${post.id}`}
                                className="text-[11px] font-medium text-ink-muted block"
                              >
                                Link bài đã đăng (tự kéo ảnh bìa YT/TikTok/Reddit)
                              </Label>
                              <Input
                                id={`post-url-${post.id}`}
                                value={postMetricDraft.url}
                                onChange={(e) =>
                                  setPostMetricDraft((d) => ({ ...d, url: e.target.value }))
                                }
                                placeholder="https://..."
                                className="h-8 text-xs bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-2 space-y-1">
                              <Label
                                htmlFor={`post-views-${post.id}`}
                                className="text-[11px] font-medium text-ink-muted block"
                              >
                                Lượt xem
                              </Label>
                              <Input
                                id={`post-views-${post.id}`}
                                inputMode="numeric"
                                value={postMetricDraft.views}
                                onChange={(e) =>
                                  setPostMetricDraft((d) => ({ ...d, views: e.target.value }))
                                }
                                className="h-8 text-xs font-mono bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-2 space-y-1">
                              <Label
                                htmlFor={`post-likes-${post.id}`}
                                className="text-[11px] font-medium text-ink-muted block"
                              >
                                Thích
                              </Label>
                              <Input
                                id={`post-likes-${post.id}`}
                                inputMode="numeric"
                                value={postMetricDraft.likes}
                                onChange={(e) =>
                                  setPostMetricDraft((d) => ({ ...d, likes: e.target.value }))
                                }
                                className="h-8 text-xs font-mono bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-1 space-y-1">
                              <Label
                                htmlFor={`post-cmt-${post.id}`}
                                className="text-[11px] font-medium text-ink-muted block"
                              >
                                Cmt
                              </Label>
                              <Input
                                id={`post-cmt-${post.id}`}
                                inputMode="numeric"
                                value={postMetricDraft.comments}
                                onChange={(e) =>
                                  setPostMetricDraft((d) => ({ ...d, comments: e.target.value }))
                                }
                                className="h-8 text-xs font-mono bg-surface"
                              />
                            </div>
                            <div className="sm:col-span-2 flex justify-end">
                              <Button
                                type="button"
                                size="sm"
                                className="w-full h-8"
                                disabled={updatePost.isPending}
                                onClick={() => {
                                  const toN = (s: string) =>
                                    Math.max(0, Math.floor(Number(s.replace(/[^\d]/g, '')) || 0));
                                  updatePost.mutate(
                                    {
                                      id: post.id,
                                      payload: {
                                        postUrl: postMetricDraft.url.trim() || null,
                                        views: toN(postMetricDraft.views),
                                        likes: toN(postMetricDraft.likes),
                                        comments: toN(postMetricDraft.comments)
                                      }
                                    },
                                    { onSuccess: () => setEditingMetricsPostId(null) }
                                  );
                                }}
                              >
                                <Check className="size-3.5" aria-hidden="true" />
                                <span>Lưu</span>
                              </Button>
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* ── TAB 3: BẢNG CHECK-IN NHANH 10 GIÂY ── */}
          <TabsContent value="checkin" className="space-y-4">
            <Card>
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <h2 className="font-display text-lg font-semibold text-ink">
                      Bảng Check-in số liệu nhanh (10 giây)
                    </h2>
                    <p className="text-xs text-ink-secondary">
                      Dùng mỗi cuối tuần cho TikTok, Facebook, Instagram, Threads, LinkedIn, Pinterest (hoặc ghi bổ sung bất kỳ kênh nào) — tự vẽ biểu đồ tăng trưởng theo ngày.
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
                  <div className="space-y-2.5">
                    {activeAccountsForCheckin.map((acc) => {
                      const meta = SOCIAL_PLATFORMS[acc.platform];
                      const row = checkinDrafts[acc.id] ?? {
                        m1: String(acc.metricPrimary),
                        m2: String(acc.metricSecondary),
                        m3: String(acc.metricTertiary)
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
                          className="rounded-2xl border border-border/80 bg-surface-2/40 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                        >
                          <div className="lg:col-span-4 flex items-center gap-2.5 min-w-0">
                            <PlatformPill platform={acc.platform} size="xs" />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">
                                {acc.displayName}
                              </p>
                              <p className="font-mono text-[11px] text-ink-muted truncate">
                                {acc.handle || meta.syncBadge}
                              </p>
                            </div>
                          </div>
                          <div className="lg:col-span-8 grid grid-cols-3 gap-2">
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m1-${acc.id}`}
                                className="text-[10px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.primary}
                              </Label>
                              <Input
                                id={`checkin-m1-${acc.id}`}
                                inputMode="numeric"
                                value={row.m1}
                                onChange={(e) => updateRow('m1', e.target.value)}
                                className="h-9 font-mono text-xs bg-surface"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m2-${acc.id}`}
                                className="text-[10px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.secondary}
                              </Label>
                              <Input
                                id={`checkin-m2-${acc.id}`}
                                inputMode="numeric"
                                value={row.m2}
                                onChange={(e) => updateRow('m2', e.target.value)}
                                className="h-9 font-mono text-xs bg-surface"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label
                                htmlFor={`checkin-m3-${acc.id}`}
                                className="text-[10px] font-medium text-ink-muted block truncate"
                              >
                                {meta.metrics.tertiary}
                              </Label>
                              <Input
                                id={`checkin-m3-${acc.id}`}
                                inputMode="numeric"
                                value={row.m3}
                                onChange={(e) => updateRow('m3', e.target.value)}
                                className="h-9 font-mono text-xs bg-surface"
                              />
                            </div>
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

      {/* Edit Post Dialog */}
      <Dialog
        open={editingPost !== null}
        onOpenChange={(open) => {
          if (!open) setEditingPost(null);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Sửa bài đăng</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEditPost} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-post-title">Tiêu đề bài đăng *</Label>
              <Input
                id="edit-post-title"
                required
                maxLength={180}
                value={editPostDraft.title}
                onChange={(e) =>
                  setEditPostDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-post-platform">Nền tảng</Label>
                <Select
                  id="edit-post-platform"
                  value={editPostDraft.platform}
                  onChange={(e) => {
                    const nextPlat = e.target.value as SocialPlatformId;
                    const matchingAcc = accounts.find(
                      (a) => a.platform === nextPlat && a.status !== 'archived'
                    );
                    setEditPostDraft((prev) => ({
                      ...prev,
                      platform: nextPlat,
                      format: SOCIAL_PLATFORMS[nextPlat].defaultFormat,
                      accountId: matchingAcc?.id ?? ''
                    }));
                  }}
                >
                  {SOCIAL_PLATFORM_LIST.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-post-account">Kênh gắn kết</Label>
                <Select
                  id="edit-post-account"
                  value={editPostDraft.accountId}
                  onChange={(e) =>
                    setEditPostDraft((prev) => ({ ...prev, accountId: e.target.value }))
                  }
                >
                  <option value="">Không chỉ định kênh cụ thể</option>
                  {accounts
                    .filter((a) => a.platform === editPostDraft.platform && a.status !== 'archived')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.displayName} {a.handle ? `(${a.handle})` : ''}
                      </option>
                    ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-post-format">Định dạng</Label>
                <Select
                  id="edit-post-format"
                  value={editPostDraft.format}
                  onChange={(e) =>
                    setEditPostDraft((prev) => ({
                      ...prev,
                      format: e.target.value as SocialPostFormat
                    }))
                  }
                >
                  {Object.entries(SOCIAL_POST_FORMAT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-post-status">Trạng thái</Label>
                <Select
                  id="edit-post-status"
                  value={editPostDraft.status}
                  onChange={(e) =>
                    setEditPostDraft((prev) => ({
                      ...prev,
                      status: e.target.value as SocialPostStatus
                    }))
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-post-date">Ngày đăng dự kiến</Label>
                <Input
                  id="edit-post-date"
                  type="date"
                  value={editPostDraft.scheduledDateVn}
                  onChange={(e) =>
                    setEditPostDraft((prev) => ({ ...prev, scheduledDateVn: e.target.value }))
                  }
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-post-time">Giờ đăng</Label>
                <Input
                  id="edit-post-time"
                  type="time"
                  value={editPostDraft.scheduledTime}
                  onChange={(e) =>
                    setEditPostDraft((prev) => ({ ...prev, scheduledTime: e.target.value }))
                  }
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-post-caption">Caption / Ghi chú nội dung</Label>
              <Textarea
                id="edit-post-caption"
                rows={3}
                maxLength={2000}
                value={editPostDraft.captionDraft}
                placeholder="Nội dung nháp, hook mở đầu, CTA…"
                onChange={(e) =>
                  setEditPostDraft((prev) => ({ ...prev, captionDraft: e.target.value }))
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-post-tags">Hashtag / Thẻ (ngăn cách bằng dấu phẩy)</Label>
              <Input
                id="edit-post-tags"
                value={editPostDraft.tagsText}
                placeholder="VD: danang, vlog, coding"
                onChange={(e) =>
                  setEditPostDraft((prev) => ({ ...prev, tagsText: e.target.value }))
                }
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditingPost(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={updatePost.isPending || !editPostDraft.title.trim()}>
                {updatePost.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Campaign 1 -> 10 Repurpose Dialog */}
      <SocialCampaignDialog
        open={campaignDialogOpen}
        onOpenChange={setCampaignDialogOpen}
        defaultPlatforms={campaignDefaults.platforms}
        initialTitle={campaignDefaults.title}
        initialCaption={campaignDefaults.caption}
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

      {/* Account Detail Drawer with Growth Chart & Synced Feed */}
      <SocialDetailSheet
        account={detailAccount}
        snapshots={detailAccount ? (snapshotsByAccount[detailAccount.id] ?? []) : []}
        posts={detailPosts}
        syncing={syncAccount.isPending && syncAccount.variables === detailAccount?.id}
        onClose={() => setDetailAccountId(null)}
        onSync={(id) => syncAccount.mutate(id)}
        onEdit={(acc) => {
          setEditingAccount(acc);
          setAccountDialogOpen(true);
        }}
        onCreatePost={(acc) => {
          setDetailAccountId(null);
          openNewCampaign([acc.platform]);
        }}
      />
    </div>
  );
}
