import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Check, Edit3, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

function isUnauthorizedError(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { status?: number }).status === 401;
}

export function MemoryRulesSection() {
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [newDomain, setNewDomain] = useState<LearnedRuleDomain>('outfit');
  const [newRuleText, setNewRuleText] = useState('');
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
    setEditingId(rule.id);
    setEditDraft(rule.ruleText);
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
          className="min-h-9 shrink-0"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>{formOpen ? 'Đóng' : 'Thêm quy tắc'}</span>
        </Button>
      </CardHeader>

      <CardContent className="space-y-3">
        {formOpen && (
          <form onSubmit={handleAddRule} className="rounded-lg border border-border bg-bg p-3 space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-3 space-y-1">
                <Label htmlFor="mem-domain" className="text-xs">
                  Mục
                </Label>
                <select
                  id="mem-domain"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value as LearnedRuleDomain)}
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                >
                  <option value="outfit">Trang phục</option>
                  <option value="content">Nội dung</option>
                  <option value="entertainment">Giải trí</option>
                  <option value="general">Chung</option>
                </select>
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
                  className="text-xs h-9"
                  autoFocus
                />
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={createMutation.isPending}
                  className="h-9 w-full"
                >
                  Lưu
                </Button>
              </div>
            </div>
          </form>
        )}

        {overviewQuery.isError ? (
          <div className="rounded-lg border border-status-danger/35 bg-status-danger-soft/30 p-3 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-xs text-status-danger-fg">
              <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
              Không tải được quy tắc.
            </span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => void overviewQuery.refetch()}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              Thử lại
            </Button>
          </div>
        ) : rules.length === 0 ? (
          <p className="text-xs text-ink-muted py-2">Chưa có quy tắc nào.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border overflow-hidden">
            {rules.map((rule) => {
              const isEditing = editingId === rule.id;
              return (
                <li key={rule.id} className="bg-surface px-3 py-2.5 space-y-2">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <Input
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        maxLength={240}
                        aria-label="Sửa nội dung quy tắc"
                        className="h-8 text-xs flex-1"
                        autoFocus
                      />
                      <Button
                        type="button"
                        size="xs"
                        disabled={updateMutation.isPending}
                        onClick={() => {
                          if (editDraft.trim().length < 4) {
                            toast.error('Nội dung cần ít nhất 4 ký tự.');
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
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Huỷ sửa"
                        className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                        onClick={() => setEditingId(null)}
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <Badge variant="outline" className="text-[10px] shrink-0">
                          {DOMAIN_LABELS[rule.domain]}
                        </Badge>
                        <p
                          className={`text-xs leading-snug min-w-0 break-words ${
                            rule.active ? 'text-ink' : 'text-ink-muted line-through'
                          }`}
                        >
                          {rule.ruleText}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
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
                          aria-label="Sửa quy tắc"
                          className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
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
                          className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg"
                          onClick={() => deleteMutation.mutate(rule.id)}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </Button>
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
