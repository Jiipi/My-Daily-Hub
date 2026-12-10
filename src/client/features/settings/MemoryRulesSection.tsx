import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  Brain,
  Check,
  Edit3,
  Loader2,
  Pin,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { LearnedRule, LearnedRuleDomain } from '../../../shared/types';

export const MEMORY_KEYS = {
  all: ['memory'] as const,
  overview: () => ['memory', 'overview'] as const
};

const DOMAIN_LABELS: Record<LearnedRuleDomain, string> = {
  outfit: 'Trang phục',
  content: 'Nội dung',
  entertainment: 'Giải trí',
  general: 'Tổng quan'
};

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function MemoryRulesSection() {
  const queryClient = useQueryClient();
  const [newDomain, setNewDomain] = useState<LearnedRuleDomain>('outfit');
  const [newRuleText, setNewRuleText] = useState('');
  const [newPinned, setNewPinned] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const overviewQuery = useQuery({
    queryKey: MEMORY_KEYS.overview(),
    queryFn: () => api.getMemoryOverview()
  });

  const invalidateMemory = () => {
    void queryClient.invalidateQueries({ queryKey: MEMORY_KEYS.all });
    void queryClient.invalidateQueries({ queryKey: ['briefing'] });
  };

  const createMutation = useMutation({
    mutationFn: (payload: { domain: LearnedRuleDomain; ruleText: string; pinnedByUser: boolean }) =>
      api.createLearnedRule(payload),
    onSuccess: () => {
      setNewRuleText('');
      toast.success('Đã thêm quy tắc vào bộ nhớ cá nhân.');
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm quy tắc mới.');
      }
    }
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      patch
    }: {
      id: string;
      patch: {
        ruleText?: string;
        pinnedByUser?: boolean;
        active?: boolean;
        confirmNow?: boolean;
      };
    }) => api.updateLearnedRule(id, patch),
    onSuccess: (_res, vars) => {
      if (vars.patch.confirmNow) {
        toast.success('Đã xác nhận lại quy tắc — đặt lại chu kỳ 90 ngày.');
      } else if (vars.patch.ruleText !== undefined) {
        setEditingId(null);
        toast.success('Đã cập nhật nội dung quy tắc.');
      }
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể cập nhật quy tắc.');
      }
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteLearnedRule(id),
    onSuccess: () => {
      toast.success('Đã xoá quy tắc khỏi bộ nhớ AI.');
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá quy tắc.');
      }
    }
  });

  const distillMutation = useMutation({
    mutationFn: () => api.distillMemoryRules(),
    onSuccess: (res) => {
      toast.success(
        `Đã tổng hợp ${res.distilledFeedbackCount} phản hồi → thêm ${res.addedRulesCount} quy tắc mới (${res.decayedRulesCount} quy tắc giảm ưu tiên sau 90 ngày).`
      );
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Tổng hợp quy tắc thất bại.');
      }
    }
  });

  const data = overviewQuery.data;
  const rules = data?.rules ?? [];

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (newRuleText.trim().length < 4) {
      toast.error('Nội dung quy tắc cần ít nhất 4 ký tự.');
      return;
    }
    createMutation.mutate({
      domain: newDomain,
      ruleText: newRuleText.trim(),
      pinnedByUser: newPinned
    });
  };

  const startEdit = (rule: LearnedRule) => {
    setEditingId(rule.id);
    setEditDraft(rule.ruleText);
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 min-w-0">
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <Brain className="size-4 text-accent" aria-hidden="true" />
            <span>Ghi nhớ thói quen cá nhân</span>
            <Badge variant="secondary" className="font-mono text-[11px] tabular-nums">
              {data?.activeCount ?? 0}/{data?.maxActiveRules ?? 20} quy tắc bật
            </Badge>
          </CardTitle>
          <CardDescription>
            Tổng hợp từ phản hồi 👍/👎 và Nhật ký 48h vào tối Chủ nhật (thông tin nhạy cảm luôn được ẩn trước khi gửi). Quy tắc không ghim quá 90 ngày sẽ tự giảm ưu tiên để tránh đóng khung thói quen cũ.
          </CardDescription>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={distillMutation.isPending}
          onClick={() => distillMutation.mutate()}
          className="shrink-0"
        >
          {distillMutation.isPending ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
          )}
          <span>Tổng hợp quy tắc tuần ngay</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Status strip */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md border border-border bg-surface-2 px-2.5 py-1 font-mono tabular-nums text-ink-secondary">
            {data?.undistilledFeedbackCount ?? 0} phản hồi chờ tổng hợp
          </span>
          {(data?.decayCandidatesCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md border border-status-warning/35 bg-status-warning-soft px-2.5 py-1 text-status-warning-fg font-medium">
              <AlertTriangle className="size-3.5" aria-hidden="true" />
              {data?.decayCandidatesCount} quy tắc &gt; 90 ngày cần rà soát
            </span>
          )}
          {data?.lastDistilledAt && (
            <span className="text-ink-muted">
              Lần tổng hợp gần nhất: {formatDdMmVn(data.lastDistilledAt.slice(0, 10))}
            </span>
          )}
        </div>

        {/* Add Rule Form */}
        <form
          onSubmit={handleAddRule}
          className="rounded-lg border border-border bg-bg p-3 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-3 space-y-1">
              <Label htmlFor="mem-domain" className="text-xs">
                Lĩnh vực
              </Label>
              <select
                id="mem-domain"
                value={newDomain}
                onChange={(e) => setNewDomain(e.target.value as LearnedRuleDomain)}
                className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
              >
                <option value="outfit">Trang phục &amp; phối đồ</option>
                <option value="content">Nội dung &amp; mở bài</option>
                <option value="entertainment">Giải trí buổi tối</option>
                <option value="general">Tổng quan sáng</option>
              </select>
            </div>
            <div className="sm:col-span-6 space-y-1">
              <Label htmlFor="mem-rule-text" className="text-xs">
                Quy tắc cá nhân (tối đa 240 ký tự)
              </Label>
              <Input
                id="mem-rule-text"
                value={newRuleText}
                onChange={(e) => setNewRuleText(e.target.value)}
                placeholder="VD: Ngày nắng >34°C luôn ưu tiên áo linen trắng kem hoặc polo thoáng..."
                maxLength={240}
                className="text-xs h-9"
              />
            </div>
            <div className="sm:col-span-3 flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer">
                <Switch
                  checked={newPinned}
                  onCheckedChange={(v) => setNewPinned(Boolean(v))}
                />
                <span>Ghim cố định</span>
              </label>
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending}
                className="h-9 shrink-0"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Thêm</span>
              </Button>
            </div>
          </div>
        </form>

        {/* Rules List */}
        {overviewQuery.isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-status-danger-fg">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              <span>Không tải được danh sách quy tắc cá nhân.</span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void overviewQuery.refetch()}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </div>
        ) : rules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-5 text-center text-xs text-ink-muted">
            Chưa có quy tắc nào được lưu. Hãy bấm 👍/👎 trên gợi ý phối đồ, nội dung hoặc giải trí rồi bấm &ldquo;Tổng hợp quy tắc tuần ngay&rdquo;, hoặc tự thêm quy tắc thủ công ở trên.
          </div>
        ) : (
          <ul className="space-y-2">
            {rules.map((rule) => {
              const isEditing = editingId === rule.id;
              return (
                <li
                  key={rule.id}
                  className="rounded-lg border border-border bg-surface p-3 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[11px]">
                        {DOMAIN_LABELS[rule.domain]}
                      </Badge>
                      <Badge
                        variant="secondary"
                        className="font-mono text-[10px] tabular-nums"
                      >
                        Trọng số {Math.round(rule.weight * 100)}%
                      </Badge>
                      {rule.pinnedByUser && (
                        <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/25 text-[10px]">
                          <Pin className="size-2.5" aria-hidden="true" />
                          <span>Đã ghim (luôn giữ)</span>
                        </Badge>
                      )}
                      {rule.isDecayCandidate && (
                        <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px]">
                          Quá {rule.daysSinceConfirmed} ngày · Gợi ý dọn
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {rule.isDecayCandidate && (
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={updateMutation.isPending || deleteMutation.isPending}
                          onClick={() =>
                            updateMutation.mutate({ id: rule.id, patch: { confirmNow: true } })
                          }
                        >
                          <Check className="size-3" aria-hidden="true" />
                          <span>Giữ lại</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon-xs"
                        variant={rule.pinnedByUser ? 'secondary' : 'ghost'}
                        disabled={updateMutation.isPending || deleteMutation.isPending}
                        title={rule.pinnedByUser ? 'Bỏ ghim quy tắc' : 'Ghim để giữ cố định quá 90 ngày'}
                        aria-label={rule.pinnedByUser ? 'Bỏ ghim quy tắc' : 'Ghim quy tắc'}
                        onClick={() =>
                          updateMutation.mutate({
                            id: rule.id,
                            patch: { pinnedByUser: !rule.pinnedByUser }
                          })
                        }
                      >
                        <Pin className="size-3" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={updateMutation.isPending || deleteMutation.isPending}
                        aria-label="Sửa quy tắc"
                        onClick={() => startEdit(rule)}
                      >
                        <Edit3 className="size-3" aria-hidden="true" />
                      </Button>
                      <Switch
                        aria-label={rule.active ? 'Tắt quy tắc' : 'Bật quy tắc'}
                        disabled={updateMutation.isPending || deleteMutation.isPending}
                        checked={rule.active}
                        onCheckedChange={(checked) =>
                          updateMutation.mutate({
                            id: rule.id,
                            patch: { active: Boolean(checked) }
                          })
                        }
                      />
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        disabled={updateMutation.isPending || deleteMutation.isPending}
                        aria-label="Xoá quy tắc"
                        className="text-ink-muted hover:text-status-danger-fg"
                        onClick={() => deleteMutation.mutate(rule.id)}
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <Input
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        maxLength={240}
                        className="h-8 text-xs"
                      />
                      <Button
                        type="button"
                        size="xs"
                        disabled={updateMutation.isPending}
                        onClick={() => {
                          if (editDraft.trim().length < 4) {
                            toast.error('Nội dung quy tắc cần ít nhất 4 ký tự.');
                            return;
                          }
                          updateMutation.mutate({
                            id: rule.id,
                            patch: { ruleText: editDraft.trim() }
                          });
                        }}
                      >
                        <Check className="size-3" aria-hidden="true" />
                        <span>Lưu</span>
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="size-3" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : (
                    <p
                      className={`text-xs leading-relaxed ${
                        rule.active ? 'text-ink' : 'text-ink-muted line-through'
                      }`}
                    >
                      {rule.ruleText}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
