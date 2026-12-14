import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, ChevronUp, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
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
    setShowGuide(!editingAccount);
  }, [open, editingAccount?.id]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const hasCookie =
      mode === 'raw'
        ? cookieRaw.trim().length > 0
        : ltuidV2.trim().length > 0 || ltokenV2.trim().length > 0;

    if (!editingAccount && !hasCookie) {
      toast.error('Hãy dán chuỗi Cookie HoYoLAB hoặc điền ltuid_v2 & ltoken_v2.');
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
            {editingAccount
              ? `Cập nhật tài khoản: ${editingAccount.label}`
              : 'Kết nối tài khoản HoYoLAB (Genshin Impact)'}
          </DialogTitle>
          <DialogDescription>
            {editingAccount
              ? 'Đổi tên gợi nhớ hoặc dán bộ Cookie HoYoLAB mới nếu phiên cũ đã hết hạn.'
              : 'Tự nhận diện nhân vật, Nhựa Nguyên Chất thời gian thực, Ủy thác, Tiền Động Ấm và toàn bộ Nhân vật từ Chiến tích HoYoLAB.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="genshin-label-input" className="text-xs font-medium">
              Tên gợi nhớ tài khoản (tuỳ chọn)
            </Label>
            <Input
              id="genshin-label-input"
              value={label}
              maxLength={60}
              placeholder="VD: Acc Chính Asia (để trống sẽ tự lấy tên trong game)"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink">
                {editingAccount ? 'Cookie HoYoLAB mới (bỏ trống nếu chỉ đổi tên)' : 'Cookie HoYoLAB'}
              </span>
              <div className="inline-flex rounded-lg border border-border bg-surface-2 p-0.5">
                <button
                  type="button"
                  onClick={() => setMode('raw')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    mode === 'raw' ? 'bg-surface text-ink shadow-xs' : 'text-ink-muted hover:text-ink'
                  )}
                >
                  Dán chuỗi / JSON
                </button>
                <button
                  type="button"
                  onClick={() => setMode('fields')}
                  className={cn(
                    'cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors',
                    mode === 'fields'
                      ? 'bg-surface text-ink shadow-xs'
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
                  placeholder="Dán: ltoken_v2=v2_...; ltuid_v2=12345678; ltmid_v2=... (hoặc dán nguyên chuỗi Cookie từ DevTools / JSON Cookie-Editor)"
                  onChange={(e) => setCookieRaw(e.target.value)}
                  className="font-mono text-xs"
                />
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltuid" className="text-xs font-medium">
                    ltuid_v2 (HoYoLAB ID số)
                  </Label>
                  <Input
                    id="genshin-ltuid"
                    value={ltuidV2}
                    placeholder="VD: 123456789"
                    onChange={(e) => setLtuidV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltoken" className="text-xs font-medium">
                    ltoken_v2 (chuỗi v2_…)
                  </Label>
                  <Input
                    id="genshin-ltoken"
                    type="password"
                    value={ltokenV2}
                    placeholder="v2_CAISD..."
                    onChange={(e) => setLtokenV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="genshin-ltmid" className="text-xs font-medium">
                    ltmid_v2 (khuyên điền thêm nếu có)
                  </Label>
                  <Input
                    id="genshin-ltmid"
                    value={ltmidV2}
                    placeholder="VD: 1abc2def3g_hy"
                    onChange={(e) => setLtmidV2(e.target.value)}
                    className="font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Hướng dẫn lấy cookie nhanh & cam kết bảo mật */}
          <div className="rounded-lg border border-border bg-surface-2/60 p-2.5 text-xs">
            <button
              type="button"
              onClick={() => setShowGuide((prev) => !prev)}
              aria-expanded={showGuide}
              className="flex w-full cursor-pointer items-center justify-between gap-2 text-left font-medium text-ink"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-accent" aria-hidden="true" />
                Cách lấy cookie HoYoLAB trong 30 giây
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
                  Đăng nhập vào <strong className="text-ink">hoyolab.com</strong> bằng trình duyệt Chrome/Edge và mở mục{' '}
                  <strong className="text-ink">Chiến tích (Battle Chronicle)</strong>.
                </li>
                <li>
                  Bấm <kbd className="rounded border border-border bg-surface px-1 font-mono text-[11px]">F12</kbd> → chọn thẻ{' '}
                  <strong className="text-ink">Application</strong> → <strong className="text-ink">Cookies</strong> →{' '}
                  <code className="font-mono text-[11px]">https://www.hoyolab.com</code>.
                </li>
                <li>
                  Chép giá trị của <code className="font-mono text-[11px]">ltuid_v2</code>,{' '}
                  <code className="font-mono text-[11px]">ltoken_v2</code> (và{' '}
                  <code className="font-mono text-[11px]">ltmid_v2</code> nếu có) rồi dán vào ô trên.
                </li>
                <li>
                  Trong Cài đặt Chiến tích HoYoLAB, hãy bật <strong className="text-ink">Ghi chú thời gian thực</strong> để đọc được Nhựa.
                </li>
              </ol>
            )}

            <p className="mt-2 flex items-start gap-1.5 border-t border-border/60 pt-2 text-[11px] text-ink-muted">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>
                Cookie được mã hoá AES-256-GCM trên VPS riêng của bạn và chỉ có quyền đọc thông tin HoYoLAB (không thể đăng nhập game).
              </span>
            </p>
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
              {editingAccount ? 'Lưu & Đồng bộ' : 'Kết nối HoYoLAB'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
