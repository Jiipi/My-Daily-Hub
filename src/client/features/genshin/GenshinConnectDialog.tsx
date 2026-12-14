import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import type { GenshinAccountView } from '../../../shared/types';
import { useConnectGenshinAccount, useUpdateGenshinAccount } from './queries';

type CookieInputMode = 'raw' | 'fields';

interface GenshinConnectDialogProps {
  open: boolean;
  editingAccount: GenshinAccountView | null;
  onOpenChange: (open: boolean) => void;
  onConnected?: (accounts: GenshinAccountView[]) => void;
}

export function GenshinConnectDialog({
  open,
  editingAccount,
  onOpenChange,
  onConnected
}: GenshinConnectDialogProps) {
  const [mode, setMode] = useState<CookieInputMode>('raw');
  const [label, setLabel] = useState('');
  const [cookieRaw, setCookieRaw] = useState('');
  const [ltuidV2, setLtuidV2] = useState('');
  const [ltokenV2, setLtokenV2] = useState('');
  const [ltmidV2, setLtmidV2] = useState('');
  const [showGuide, setShowGuide] = useState(false);

  const connectMutation = useConnectGenshinAccount();
  const updateMutation = useUpdateGenshinAccount();
  const busy = connectMutation.isPending || updateMutation.isPending;

  useEffect(() => {
    if (!open) return;
    setLabel(editingAccount?.label ?? '');
    setCookieRaw('');
    setLtuidV2('');
    setLtokenV2('');
    setLtmidV2('');
    setShowGuide(false);
  }, [open, editingAccount?.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const hasCookie =
      mode === 'raw'
        ? cookieRaw.trim().length > 0
        : ltuidV2.trim().length > 0 || ltokenV2.trim().length > 0;

    if (!editingAccount && !hasCookie) {
      toast.error('Dán chuỗi Cookie HoYoLAB hoặc điền ltuid_v2 & ltoken_v2.');
      return;
    }

    const cookiePayload =
      mode === 'raw'
        ? cookieRaw.trim()
          ? { cookieRaw: cookieRaw.trim() }
          : {}
        : {
            ...(ltuidV2.trim() ? { ltuidV2: ltuidV2.trim() } : {}),
            ...(ltokenV2.trim() ? { ltokenV2: ltokenV2.trim() } : {}),
            ...(ltmidV2.trim() ? { ltmidV2: ltmidV2.trim() } : {})
          };

    try {
      if (editingAccount) {
        const res = await updateMutation.mutateAsync({
          id: editingAccount.id,
          patch: {
            ...(label.trim() ? { label: label.trim() } : {}),
            ...cookiePayload
          }
        });
        onConnected?.([res.account]);
        onOpenChange(false);
      } else {
        const res = await connectMutation.mutateAsync({
          ...(label.trim() ? { label: label.trim() } : {}),
          ...cookiePayload
        });
        onConnected?.(res.accounts);
        onOpenChange(false);
      }
    } catch {
      // toast đã báo lỗi trong hook
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editingAccount ? `Cập nhật: ${editingAccount.label}` : 'Kết nối HoYoLAB'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="genshin-label-input" className="text-xs font-medium">
              Tên gợi nhớ (tuỳ chọn)
            </Label>
            <Input
              id="genshin-label-input"
              value={label}
              maxLength={60}
              placeholder="VD: Acc Chính Asia"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink">
                {editingAccount ? 'Cookie mới (bỏ trống nếu chỉ đổi tên)' : 'Cookie HoYoLAB'}
              </span>
              <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5">
                <button
                  type="button"
                  aria-pressed={mode === 'raw'}
                  onClick={() => setMode('raw')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    mode === 'raw'
                      ? 'border border-border bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  Dán chuỗi / JSON
                </button>
                <button
                  type="button"
                  aria-pressed={mode === 'fields'}
                  onClick={() => setMode('fields')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    mode === 'fields'
                      ? 'border border-border bg-surface text-ink'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  Điền từng khoá
                </button>
              </div>
            </div>

            {mode === 'raw' ? (
              <div className="space-y-1">
                <Label htmlFor="genshin-cookie-raw" className="sr-only">
                  Chuỗi Cookie HoYoLAB
                </Label>
                <Textarea
                  id="genshin-cookie-raw"
                  rows={3}
                  value={cookieRaw}
                  placeholder="ltoken_v2=…; ltuid_v2=…; ltmid_v2=…"
                  onChange={(e) => setCookieRaw(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltuid" className="text-xs font-medium">
                    ltuid_v2
                  </Label>
                  <Input
                    id="genshin-ltuid"
                    value={ltuidV2}
                    placeholder="123456789"
                    onChange={(e) => setLtuidV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltoken" className="text-xs font-medium">
                    ltoken_v2
                  </Label>
                  <Input
                    id="genshin-ltoken"
                    type="password"
                    value={ltokenV2}
                    placeholder="v2_…"
                    onChange={(e) => setLtokenV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltmid" className="text-xs font-medium">
                    ltmid_v2 (tuỳ chọn)
                  </Label>
                  <Input
                    id="genshin-ltmid"
                    value={ltmidV2}
                    placeholder="1abc2def3g_hy"
                    onChange={(e) => setLtmidV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-border bg-surface-2/60 p-2.5 text-xs">
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-expanded={showGuide}
              className="flex min-h-8 w-full cursor-pointer items-center justify-between gap-2 text-left font-medium text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-accent" aria-hidden="true" />
                Cách lấy cookie HoYoLAB
              </span>
              {showGuide ? (
                <ChevronUp className="size-4 text-ink-muted" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-4 text-ink-muted" aria-hidden="true" />
              )}
            </button>

            {showGuide && (
              <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed text-ink-secondary">
                <li>
                  Đăng nhập <strong className="text-ink">hoyolab.com</strong> và mở Chiến tích
                  (Battle Chronicle).
                </li>
                <li>
                  Nhấn <kbd className="rounded border border-border bg-surface px-1 font-mono text-[11px]">F12</kbd>{' '}
                  → Application → Cookies → <code className="font-mono text-[11px]">hoyolab.com</code>.
                </li>
                <li>
                  Chép <code className="font-mono text-[11px]">ltuid_v2</code>,{' '}
                  <code className="font-mono text-[11px]">ltoken_v2</code> (và{' '}
                  <code className="font-mono text-[11px]">ltmid_v2</code> nếu có) rồi dán ở trên.
                </li>
                <li>Bật Ghi chú thời gian thực trong Chiến tích để đọc Nhựa.</li>
              </ol>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              Huỷ
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {editingAccount ? 'Lưu & Đồng bộ' : 'Kết nối'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
