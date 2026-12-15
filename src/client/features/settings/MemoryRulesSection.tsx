import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api';
import type { LearnedRule, LearnedRuleDomain } from '../../../shared/types';

export const MEMORY_KEYS = {
  all: ['memory'] as const,
  overview: () => ['memory', 'overview'] as const
};

const DOMAIN_LABELS: Record<LearnedRuleDomain, string> = {
  outfit: 'Trang phục',
  content: 'Nội dung',
  entertainment: 'Giải trí',
  general: 'Chung'
};

const DOMAIN_ORDER: LearnedRuleDomain[] = ['outfit', 'content', 'entertainment', 'general'];

const CHIP =
  'inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors duration-120';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink hover:border-border-strong';

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function MemoryRulesSection() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [newDomain, setNewDomain] = useState<LearnedRuleDomain>('outfit');
  const [newRuleText, setNewRuleText] = useState('');
  const [domainFilter, setDomainFilter] = useState<'all' | LearnedRuleDomain>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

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
      setFormOpen(false);
      toast.success('Đã thêm quy tắc.');
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể thêm quy tắc.');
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
        active?: boolean;
      };
    }) => api.updateLearnedRule(id, patch),
    onSuccess: (_res, vars) => {
      if (vars.patch.ruleText !== undefined) {
        setEditingId(null);
        toast.success('Đã cập nhật quy tắc.');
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
      setConfirmDeleteId(null);
      toast.success('Đã xoá quy tắc.');
      invalidateMemory();
    },
    onError: (err) => {
      if (!isUnauthorizedError(err)) {
        toast.error(err instanceof Error ? err.message : 'Không thể xoá quy tắc.');
      }
    }
  });

  const data = overviewQuery.data;
  const rules = data?.rules ?? [];

  const domainCounts = useMemo(() => {
    const counts: Record<LearnedRuleDomain, number> = {
      outfit: 0,
      content: 0,
      entertainment: 0,
      general: 0
    };
    for (const r of rules) {
      counts[r.domain] = (counts[r.domain] ?? 0) + 1;
    }
    return counts;
  }, [rules]);

  const filteredRules = useMemo(
    () => (domainFilter === 'all' ? rules : rules.filter((r) => r.domain === domainFilter)),
    [rules, domainFilter]
  );

  const handleAddRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (newRuleText.trim().length < 4) {
      toast.error('Nội dung cần ít nhất 4 ký tự.');
      return;
    }
    createMutation.mutate({
      domain: newDomain,
      ruleText: newRuleText.trim(),
      pinnedByUser: true
    });
  };

  const startEdit = (rule: LearnedRule) => {
    setConfirmDeleteId(null);
    setEditingId(rule.id);
    setEditDraft(rule.ruleText);
  };

  const commitEdit = (ruleId: string) => {
    if (editDraft.trim().length < 4) {
      toast.error('Nội dung cần ít nhất 4 ký tự.');
      return;
    }
    updateMutation.mutate({
      id: ruleId,
      patch: { ruleText: editDraft.trim() }
    });
  };

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <span>Quy tắc cá nhân</span>
          <span className="font-mono text-xs font-normal tabular-nums text-ink-muted">
            {data?.activeCount ?? 0}/{data?.maxActiveRules ?? 20}
          </span>
        </CardTitle>

        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => setFormOpen((v) => !v)}
          className="min-h-10 sm:min-h-9 shrink-0"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>{formOpen ? 'Đóng' : 'Thêm quy tắc'}</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {formOpen && (
          <form
            onSubmit={handleAddRule}
            className="rounded-lg border border-border bg-bg p-3 space-y-2.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-3 space-y-1">
                <Label htmlFor="mem-domain" className="text-xs">
                  Mục
                </Label>
                <Select
                  id="mem-domain"
                  selectSize="sm"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value as LearnedRuleDomain)}
                >
                  <option value="outfit">Trang phục</option>
                  <option value="content">Nội dung</option>
                  <option value="entertainment">Giải trí</option>
                  <option value="general">Chung</option>
                </Select>
              </div>
              <div className="sm:col-span-7 space-y-1">
                <Label htmlFor="mem-rule-text" className="text-xs">
                  Nội dung
                </Label>
                <Input
                  id="mem-rule-text"
                  value={newRuleText}
                  onChange={(e) => setNewRuleText(e.target.value)}
                  placeholder="VD: Trời >34°C ưu tiên áo linen hoặc polo thoáng…"
                  maxLength={240}
                  className="text-xs h-10 sm:h-8"
                  autoFocus
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={createMutation.isPending}
                  className="min-h-10 sm:min-h-8 w-full"
                >
                  Lưu
                </Button>
              </div>
            </div>
          </form>
        )}

        {/* Bộ lọc theo nhóm quy tắc */}
        {!overviewQuery.isLoading && !overviewQuery.isError && rules.length > 0 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Lọc quy tắc theo mục"
          >
            <button
              type="button"
              aria-pressed={domainFilter === 'all'}
              onClick={() => setDomainFilter('all')}
              className={cn(CHIP, domainFilter === 'all' ? CHIP_ON : CHIP_OFF)}
            >
              <span>Tất cả</span>
              <span className="font-mono text-[10px] opacity-80">({rules.length})</span>
            </button>
            {DOMAIN_ORDER.map((dom) => {
              const active = domainFilter === dom;
              return (
                <button
                  key={dom}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDomainFilter(dom)}
                  className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                >
                  <span>{DOMAIN_LABELS[dom]}</span>
                  <span className="font-mono text-[10px] opacity-80">({domainCounts[dom]})</span>
                </button>
              );
            })}
          </div>
        )}

        {overviewQuery.isLoading ? (
          <div className="space-y-2" aria-busy="true" aria-label="Đang tải quy tắc cá nhân">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
        ) : overviewQuery.isError ? (
          <ErrorState
            compact
            title="Không tải được quy tắc cá nhân"
            onRetry={() => void overviewQuery.refetch()}
          />
        ) : rules.length === 0 ? (
          <EmptyState
            compact
            icon={<BookOpen className="size-4" />}
            title="Chưa có quy tắc nào"
            description="Ghim các nguyên tắc về trang phục, nội dung hoặc thói quen để gợi ý hằng ngày đúng gu hơn."
          />
        ) : filteredRules.length === 0 ? (
          <EmptyState
            compact
            icon={<BookOpen className="size-4" />}
            title={`Chưa có quy tắc nào trong mục "${DOMAIN_LABELS[domainFilter as LearnedRuleDomain]}"`}
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setDomainFilter('all')}
              >
                Xem tất cả
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden">
            {filteredRules.map((rule) => {
              const isEditing = editingId === rule.id;
              const isConfirmingDelete = confirmDeleteId === rule.id;

              return (
                <li key={rule.id} className="bg-surface px-3 py-2.5 space-y-2">
                  {isEditing ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <Input
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitEdit(rule.id);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setEditingId(null);
                          }
                        }}
                        maxLength={240}
                        aria-label="Sửa nội dung quy tắc"
                        className="h-10 sm:h-8 text-xs flex-1"
                        autoFocus
                      />
                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <Button
                          type="button"
                          size="xs"
                          disabled={updateMutation.isPending}
                          onClick={() => commitEdit(rule.id)}
                          className="min-h-10 sm:min-h-8 px-3"
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          <span>Lưu</span>
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label="Huỷ sửa"
                          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                          onClick={() => setEditingId(null)}
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                        <Badge variant="outline" className="text-[10px] shrink-0 mt-0.5 sm:mt-0">
                          {DOMAIN_LABELS[rule.domain]}
                        </Badge>
                        <p
                          className={cn(
                            'text-xs leading-relaxed min-w-0 break-words',
                            rule.active ? 'text-ink' : 'text-ink-muted line-through'
                          )}
                        >
                          {rule.ruleText}
                        </p>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0 border-t border-border/50 pt-2 sm:border-t-0 sm:pt-0">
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
                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="xs"
                              variant="destructive"
                              disabled={deleteMutation.isPending}
                              onClick={() => deleteMutation.mutate(rule.id)}
                              className="min-h-10 sm:min-h-8 px-2.5 text-xs"
                            >
                              Xoá thật?
                            </Button>
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-10 sm:min-h-8 px-2 text-xs"
                            >
                              Huỷ
                            </Button>
                          </div>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              disabled={updateMutation.isPending || deleteMutation.isPending}
                              aria-label="Sửa quy tắc"
                              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8"
                              onClick={() => startEdit(rule)}
                            >
                              <Edit3 className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              size="icon-xs"
                              variant="ghost"
                              disabled={updateMutation.isPending || deleteMutation.isPending}
                              aria-label="Xoá quy tắc"
                              className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg"
                              onClick={() => setConfirmDeleteId(rule.id)}
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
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
