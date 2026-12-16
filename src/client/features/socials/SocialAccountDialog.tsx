import React, { useEffect, useState } from 'react';
import { ChevronDown, Link2, Lock, Sparkles } from 'lucide-react';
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
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  parseSocialProfileUrl,
  SOCIAL_PLATFORM_LIST,
  SOCIAL_PLATFORMS,
  SOCIAL_ROLE_LABELS,
  SOCIAL_STATUS_LABELS
} from '../../../shared/social-platforms';
import type {
  SocialAccountRole,
  SocialAccountStatus,
  SocialAccountView,
  SocialPlatformId
} from '../../../shared/types';
import { PlatformIcon } from './PlatformBadge';

interface SocialAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: SocialAccountView | null;
  defaultPlatform?: SocialPlatformId;
  submitting: boolean;
  onSubmitCreate: (payload: {
    platform: SocialPlatformId;
    displayName: string;
    handle: string;
    profileUrl?: string | null;
    studioUrl?: string | null;
    role: SocialAccountRole;
    status: SocialAccountStatus;
    bioNote: string;
    postingCadenceDays: number;
    monthlyGoalLabel?: string | null;
    monthlyGoalTarget?: number | null;
    metricPrimary: number;
    metricSecondary: number;
    metricTertiary: number;
    credential?: string | null;
  }) => void;
  onSubmitUpdate: (
    id: string,
    payload: {
      displayName: string;
      handle: string;
      profileUrl?: string | null;
      studioUrl?: string | null;
      role: SocialAccountRole;
      status: SocialAccountStatus;
      bioNote: string;
      postingCadenceDays: number;
      monthlyGoalLabel?: string | null;
      monthlyGoalTarget?: number | null;
      metricPrimary: number;
      metricSecondary: number;
      metricTertiary: number;
      credential?: string | null;
      clearCredential?: boolean;
    }
  ) => void;
}

export function SocialAccountDialog({
  open,
  onOpenChange,
  editing,
  defaultPlatform = 'youtube',
  submitting,
  onSubmitCreate,
  onSubmitUpdate
}: SocialAccountDialogProps) {
  const [quickLink, setQuickLink] = useState('');
  const [platform, setPlatform] = useState<SocialPlatformId>(defaultPlatform);
  const [displayName, setDisplayName] = useState('');
  const [handle, setHandle] = useState('');
  const [profileUrl, setProfileUrl] = useState('');
  const [studioUrl, setStudioUrl] = useState('');
  const [role, setRole] = useState<SocialAccountRole>('primary');
  const [status, setStatus] = useState<SocialAccountStatus>('active');
  const [bioNote, setBioNote] = useState('');
  const [cadenceDays, setCadenceDays] = useState('7');
  const [goalLabel, setGoalLabel] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [metricPrimary, setMetricPrimary] = useState('0');
  const [metricSecondary, setMetricSecondary] = useState('0');
  const [metricTertiary, setMetricTertiary] = useState('0');
  const [credential, setCredential] = useState('');
  const [clearCredential, setClearCredential] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuickLink('');
    setCredential('');
    setClearCredential(false);
    if (editing) {
      setPlatform(editing.platform);
      setDisplayName(editing.displayName);
      setHandle(editing.handle);
      setProfileUrl(editing.profileUrl);
      setStudioUrl(editing.studioUrl ?? '');
      setRole(editing.role);
      setStatus(editing.status);
      setBioNote(editing.bioNote);
      setCadenceDays(String(editing.postingCadenceDays));
      setGoalLabel(editing.monthlyGoalLabel ?? '');
      setGoalTarget(editing.monthlyGoalTarget !== null ? String(editing.monthlyGoalTarget) : '');
      setMetricPrimary(String(editing.metricPrimary));
      setMetricSecondary(String(editing.metricSecondary));
      setMetricTertiary(String(editing.metricTertiary));
    } else {
      setPlatform(defaultPlatform);
      setDisplayName('');
      setHandle('');
      setProfileUrl('');
      setStudioUrl('');
      setRole('primary');
      setStatus('active');
      setBioNote('');
      setCadenceDays('7');
      setGoalLabel('');
      setGoalTarget('');
      setMetricPrimary('0');
      setMetricSecondary('0');
      setMetricTertiary('0');
    }
  }, [open, editing, defaultPlatform]);

  const meta = SOCIAL_PLATFORMS[platform];

  const handleParseQuickLink = (val: string) => {
    setQuickLink(val);
    const parsed = parseSocialProfileUrl(val);
    if (!parsed) return;
    if (!editing) setPlatform(parsed.platform);
    setHandle(parsed.handle);
    setProfileUrl(parsed.profileUrl);
    if (!displayName.trim()) {
      setDisplayName(parsed.displayNameHint);
    }
  };

  const toInt = (raw: string) => Math.max(0, Math.floor(Number(raw.replace(/[^\d]/g, '')) || 0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    const cadence = Math.max(1, Math.min(90, Number(cadenceDays) || 7));
    const parsedTarget = goalTarget.trim() ? toInt(goalTarget) : null;

    if (editing) {
      onSubmitUpdate(editing.id, {
        displayName: displayName.trim(),
        handle: handle.trim(),
        profileUrl: profileUrl.trim() || null,
        studioUrl: studioUrl.trim() || null,
        role,
        status,
        bioNote: bioNote.trim(),
        postingCadenceDays: cadence,
        monthlyGoalLabel: goalLabel.trim() || null,
        monthlyGoalTarget: parsedTarget,
        metricPrimary: toInt(metricPrimary),
        metricSecondary: toInt(metricSecondary),
        metricTertiary: toInt(metricTertiary),
        credential: credential.trim() || null,
        clearCredential
      });
    } else {
      onSubmitCreate({
        platform,
        displayName: displayName.trim(),
        handle: handle.trim(),
        profileUrl: profileUrl.trim() || null,
        studioUrl: studioUrl.trim() || null,
        role,
        status,
        bioNote: bioNote.trim(),
        postingCadenceDays: cadence,
        monthlyGoalLabel: goalLabel.trim() || null,
        monthlyGoalTarget: parsedTarget,
        metricPrimary: toInt(metricPrimary),
        metricSecondary: toInt(metricSecondary),
        metricTertiary: toInt(metricTertiary),
        credential: credential.trim() || null
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl flex items-center gap-2">
            <PlatformIcon platform={platform} className="size-5 text-accent" />
            <span>{editing ? `Sửa kênh ${meta.label}` : 'Thêm tài khoản / kênh mới'}</span>
          </DialogTitle>
          <DialogDescription>
            Hỗ trợ đủ 10 nền tảng. Dán link trang cá nhân để tự nhận hãng và tách @handle nhanh.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Smart URL Paste Bar (Create mode) */}
          {!editing && (
            <div className="rounded-2xl border border-accent/30 bg-accent-soft/35 p-3 space-y-1.5">
              <Label htmlFor="social-quick-url" className="text-xs font-semibold text-accent-soft-fg flex items-center gap-1.5">
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Dán nhanh link profile (tự điền hãng &amp; @handle)</span>
              </Label>
              <Input
                id="social-quick-url"
                value={quickLink}
                onChange={(e) => handleParseQuickLink(e.target.value)}
                placeholder="VD: https://github.com/tenban · https://youtube.com/@kenh · https://discord.gg/ma"
                className="bg-surface"
              />
            </div>
          )}

          {/* Platform & Role */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="social-platform">Nền tảng</Label>
              <Select
                id="social-platform"
                value={platform}
                disabled={Boolean(editing)}
                onChange={(e) => setPlatform(e.target.value as SocialPlatformId)}
              >
                {SOCIAL_PLATFORM_LIST.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.syncBadge})
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="social-role">Vai trò</Label>
              <Select
                id="social-role"
                value={role}
                onChange={(e) => setRole(e.target.value as SocialAccountRole)}
              >
                {Object.entries(SOCIAL_ROLE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <p className="text-[11px] text-ink-secondary rounded-xl bg-surface-2/70 border border-border/75 px-3 py-2">
            {meta.syncHint}
          </p>

          {/* Name & Handle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="social-display-name">Tên kênh / Tài khoản *</Label>
              <Input
                id="social-display-name"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={`VD: ${meta.label} Chính`}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="social-handle">Handle / Username / Mã mời</Label>
              <Input
                id="social-handle"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder={meta.handlePlaceholder}
              />
            </div>
          </div>

          {/* 3 Platform-Specific Metrics */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-ink">Chỉ số hiện tại ({meta.label})</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="social-m1" className="text-[11px] text-ink-muted truncate block">
                  {meta.metrics.primary}
                </Label>
                <Input
                  id="social-m1"
                  inputMode="numeric"
                  value={metricPrimary}
                  onChange={(e) => setMetricPrimary(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="social-m2" className="text-[11px] text-ink-muted truncate block">
                  {meta.metrics.secondary}
                </Label>
                <Input
                  id="social-m2"
                  inputMode="numeric"
                  value={metricSecondary}
                  onChange={(e) => setMetricSecondary(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="social-m3" className="text-[11px] text-ink-muted truncate block">
                  {meta.metrics.tertiary}
                </Label>
                <Input
                  id="social-m3"
                  inputMode="numeric"
                  value={metricTertiary}
                  onChange={(e) => setMetricTertiary(e.target.value)}
                  className="font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Collapsible Optional & Advanced Fields */}
          <details
            open={Boolean(editing) || platform === 'discord'}
            className="group rounded-2xl border border-border/85 bg-surface-2/40"
          >
            <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between px-3.5 text-xs font-medium text-ink-secondary hover:text-ink">
              <span>Tuỳ chọn nâng cao (Link Studio, mục tiêu, ghi chú, API/Webhook)</span>
              <ChevronDown
                className="size-3.5 shrink-0 transition-transform duration-180 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="space-y-3.5 border-t border-border/80 p-3.5">
              {/* URLs */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="social-profile-url" className="inline-flex items-center gap-1 text-xs">
                    <Link2 className="size-3" aria-hidden="true" />
                    <span>Link trang (tự tạo nếu để trống)</span>
                  </Label>
                  <Input
                    id="social-profile-url"
                    value={profileUrl}
                    onChange={(e) => setProfileUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="social-studio-url" className="text-xs">
                    Link Studio / Quản trị
                  </Label>
                  <Input
                    id="social-studio-url"
                    value={studioUrl}
                    onChange={(e) => setStudioUrl(e.target.value)}
                    placeholder={meta.defaultStudioUrl}
                  />
                </div>
              </div>

              {/* Goal, Status & Cadence */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label htmlFor="social-status" className="text-xs">
                    Trạng thái
                  </Label>
                  <Select
                    id="social-status"
                    selectSize="sm"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SocialAccountStatus)}
                  >
                    {Object.entries(SOCIAL_STATUS_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="social-cadence" className="text-xs">
                    Nhắc đăng sau (ngày)
                  </Label>
                  <Input
                    id="social-cadence"
                    type="number"
                    min={1}
                    max={90}
                    value={cadenceDays}
                    onChange={(e) => setCadenceDays(e.target.value)}
                    className="h-9 sm:h-8 font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="social-goal-target" className="text-xs">
                    Mục tiêu {meta.metrics.primary}
                  </Label>
                  <Input
                    id="social-goal-target"
                    inputMode="numeric"
                    value={goalTarget}
                    onChange={(e) => setGoalTarget(e.target.value)}
                    placeholder="VD: 1000"
                    className="h-9 sm:h-8 font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="social-goal-label" className="text-xs">
                  Tên cột mốc mục tiêu (tuỳ chọn)
                </Label>
                <Input
                  id="social-goal-label"
                  value={goalLabel}
                  onChange={(e) => setGoalLabel(e.target.value)}
                  placeholder="VD: Đạt 1.000 người đăng ký bật kiếm tiền"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="social-bio" className="text-xs">
                  Định vị kênh / Ghi chú chiến lược
                </Label>
                <Textarea
                  id="social-bio"
                  rows={2}
                  value={bioNote}
                  onChange={(e) => setBioNote(e.target.value)}
                  placeholder="Chủ đề chính, giờ vàng đăng bài, ghi chú hashtag…"
                />
              </div>

              {/* Optional Encrypted Credential (GitHub PAT / YouTube API Key / Discord Webhook) */}
              {meta.credentialLabel && (
                <div className="rounded-xl border border-border/90 bg-surface p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="social-cred"
                      className="text-xs font-semibold text-ink flex items-center gap-1.5"
                    >
                      <Lock className="size-3.5 text-status-success" aria-hidden="true" />
                      <span>{meta.credentialLabel}</span>
                    </Label>
                    {editing?.hasCredential && (
                      <span className="font-mono text-[10px] text-status-success-fg">
                        Đã lưu: {editing.credentialHint}
                      </span>
                    )}
                  </div>
                  <Input
                    id="social-cred"
                    type="password"
                    autoComplete="off"
                    value={credential}
                    onChange={(e) => {
                      setCredential(e.target.value);
                      if (clearCredential) setClearCredential(false);
                    }}
                    placeholder={
                      editing?.hasCredential
                        ? 'Nhập mới để thay thế, hoặc bỏ trống để giữ nguyên'
                        : (meta.credentialPlaceholder ?? '')
                    }
                    className="bg-surface"
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>Mã hoá AES-256-GCM trong SQLite, không bao giờ gửi ngược ra trình duyệt.</span>
                    {editing?.hasCredential && (
                      <button
                        type="button"
                        onClick={() => setClearCredential((c) => !c)}
                        className="text-status-danger-fg font-medium hover:underline cursor-pointer shrink-0"
                      >
                        {clearCredential ? 'Hoàn tác xoá khoá' : 'Xoá khoá đã lưu'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </details>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Huỷ
            </Button>
            <Button type="submit" disabled={submitting || !displayName.trim()}>
              {submitting ? 'Đang lưu…' : editing ? 'Lưu thay đổi' : 'Thêm tài khoản'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
