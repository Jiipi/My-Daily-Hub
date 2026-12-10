import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { ClipboardPaste, ImagePlus, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { compressCoverImage } from '@/lib/image-pipeline';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { SAVED_LINK_PLATFORM_LABEL } from '../../../shared/link-parse';
import type { SavedLink, SavedLinkList } from '../../../shared/types';
import { getUnusedSuggestedCategories } from './categories';
import { PLATFORM_TONE, type SavedLinkEditSection } from './SavedLinkCard';
import {
  useCreateSavedLinkList,
  useRefreshSavedLink,
  useRemoveSavedLinkThumbnail,
  useUpdateSavedLink,
  useUploadSavedLinkThumbnail
} from './queries';

const NOTE_MAX = 280;

interface SavedLinkEditDialogProps {
  link: SavedLink | null;
  section: SavedLinkEditSection;
  lists: SavedLinkList[];
  onOpenChange: (open: boolean) => void;
}

export function SavedLinkEditDialog({ link, section, lists, onOpenChange }: SavedLinkEditDialogProps) {
  const open = link !== null;
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [listIds, setListIds] = useState<string[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [newListName, setNewListName] = useState('');
  const [processingCover, setProcessingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverRef = useRef<HTMLDivElement | null>(null);
  const listsRef = useRef<HTMLFieldSetElement | null>(null);

  const updateLink = useUpdateSavedLink();
  const uploadCover = useUploadSavedLinkThumbnail();
  const removeCover = useRemoveSavedLinkThumbnail();
  const refresh = useRefreshSavedLink();
  const createList = useCreateSavedLinkList();

  useEffect(() => {
    if (!link) return;
    setTitle(link.title);
    setNote(link.note ?? '');
    setListIds(link.listIds);
    setIsFavorite(link.isFavorite);
    setNewListName('');
    const target = section === 'cover' ? coverRef : section === 'lists' ? listsRef : null;
    if (target) {
      window.setTimeout(() => target.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
    }
    // Chỉ nạp lại khi mở cho một mục khác, không ghi đè chữ đang gõ khi dữ liệu nền làm mới
  }, [link?.id, section]);

  if (!link) {
    return <Dialog open={false} onOpenChange={onOpenChange} />;
  }

  const coverBusy = processingCover || uploadCover.isPending;

  const uploadImage = async (blob: Blob) => {
    if (!blob.type.startsWith('image/')) {
      toast.error('Hãy chọn một file ảnh.');
      return;
    }
    setProcessingCover(true);
    try {
      const webp = await compressCoverImage(blob);
      uploadCover.mutate({ id: link.id, image: webp });
    } catch {
      toast.error('Không đọc được ảnh này. Hãy thử ảnh JPG hoặc PNG khác.');
    } finally {
      setProcessingCover(false);
    }
  };

  const handlePasteEvent = (e: ClipboardEvent<HTMLDivElement>) => {
    const item = Array.from(e.clipboardData.items).find((it) => it.type.startsWith('image/'));
    const file = item?.getAsFile();
    if (!file) return;
    e.preventDefault();
    void uploadImage(file);
  };

  const pasteFromClipboard = async () => {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) {
          await uploadImage(await item.getType(type));
          return;
        }
      }
      toast.info('Bộ nhớ tạm chưa có ảnh. Hãy chụp màn hình bài viết rồi bấm lại.');
    } catch {
      toast.info('Trình duyệt chưa cho đọc ảnh từ bộ nhớ tạm. Bấm vào khung ảnh rồi nhấn Ctrl+V, hoặc chọn file ảnh.');
    }
  };

  const toggleList = (id: string) => {
    setListIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const addList = () => {
    const name = newListName.trim();
    if (!name) return;
    const existing = lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!listIds.includes(existing.id)) setListIds((prev) => [...prev, existing.id]);
      setNewListName('');
      return;
    }
    createList.mutate(name, {
      onSuccess: (res) => {
        setListIds((prev) => [...prev, res.list.id]);
        setNewListName('');
      }
    });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast.error('Tên không được để trống.');
      return;
    }
    const patch: { title?: string; note?: string | null; isFavorite?: boolean; listIds?: string[] } = {};
    if (trimmedTitle !== link.title) patch.title = trimmedTitle;
    const nextNote = note.trim() || null;
    if (nextNote !== (link.note ?? null)) patch.note = nextNote;
    if (isFavorite !== link.isFavorite) patch.isFavorite = isFavorite;
    const sortedA = [...listIds].sort().join(',');
    const sortedB = [...link.listIds].sort().join(',');
    if (sortedA !== sortedB) patch.listIds = listIds;
    if (Object.keys(patch).length > 0) {
      updateLink.mutate({ id: link.id, patch });
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">Sửa mục đã lưu</DialogTitle>
          <DialogDescription className="truncate">{link.url}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="saved-edit-title">Tên</Label>
            <Input
              id="saved-edit-title"
              value={title}
              maxLength={200}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="saved-edit-note">Ghi chú</Label>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                {note.length}/{NOTE_MAX}
              </span>
            </div>
            <Textarea
              id="saved-edit-note"
              value={note}
              maxLength={NOTE_MAX}
              rows={2}
              placeholder="Vì sao lưu, đoạn hay ở phút nào…"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>

          <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-md border border-border bg-surface-2 px-3">
            <span className="text-sm text-ink">Yêu thích</span>
            <Switch checked={isFavorite} onCheckedChange={(checked) => setIsFavorite(checked)} />
          </label>

          <fieldset ref={listsRef} className="space-y-2">
            <legend className="text-sm font-medium text-ink">Thể loại</legend>
            {lists.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {lists.map((list) => {
                  const active = listIds.includes(list.id);
                  return (
                    <button
                      key={list.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleList(list.id)}
                      className={cn(
                        'min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:text-ink'
                      )}
                    >
                      {list.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">Chưa có thể loại nào. Chọn nhanh bên dưới hoặc tự đặt tên.</p>
            )}
            {getUnusedSuggestedCategories(lists).length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {getUnusedSuggestedCategories(lists).map((name) => (
                  <button
                    key={name}
                    type="button"
                    disabled={createList.isPending}
                    onClick={() =>
                      createList.mutate(name, {
                        onSuccess: (res) => {
                          setListIds((prev) => (prev.includes(res.list.id) ? prev : [...prev, res.list.id]));
                        }
                      })
                    }
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2 text-xs font-medium text-ink-muted hover:border-accent hover:text-ink disabled:opacity-50"
                  >
                    <Plus className="size-3" aria-hidden="true" />
                    {name}
                  </button>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Label htmlFor="saved-edit-new-list" className="sr-only">
                Tên thể loại mới
              </Label>
              <Input
                id="saved-edit-new-list"
                value={newListName}
                maxLength={40}
                placeholder="Tên thể loại mới (VD: Nhạc, Phim…)"
                onChange={(e) => setNewListName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addList();
                  }
                }}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-9 shrink-0"
                disabled={!newListName.trim() || createList.isPending}
                onClick={addList}
              >
                <Plus aria-hidden="true" />
                Tạo
              </Button>
            </div>
          </fieldset>

          <div ref={coverRef} className="space-y-2">
            <p className="text-sm font-medium text-ink">Ảnh bìa</p>
            <div
              tabIndex={0}
              role="group"
              aria-label="Khung ảnh bìa. Bấm vào rồi nhấn Ctrl+V để dán ảnh chụp màn hình."
              onPaste={handlePasteEvent}
              className="relative aspect-video overflow-hidden rounded-lg border border-dashed border-border-strong bg-surface-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {link.thumbnailUrl ? (
                <img
                  src={link.thumbnailUrl}
                  alt="Ảnh bìa hiện tại"
                  referrerPolicy="no-referrer"
                  className={cn('size-full object-cover', link.platform === 'tiktok' && 'object-top')}
                />
              ) : (
                <div
                  className={cn(
                    'flex size-full flex-col items-center justify-center gap-1 px-4 text-center',
                    PLATFORM_TONE[link.platform]
                  )}
                >
                  <span className="font-display text-base font-semibold">
                    {SAVED_LINK_PLATFORM_LABEL[link.platform]}
                  </span>
                  <span className="text-xs">Chụp màn hình bài viết rồi dán vào đây (Ctrl+V)</span>
                </div>
              )}
              {coverBusy && (
                <div className="absolute inset-0 flex items-center justify-center bg-bg/70" role="status">
                  <Loader2 className="size-5 animate-spin text-ink" aria-hidden="true" />
                  <span className="sr-only">Đang tải ảnh bìa</span>
                </div>
              )}
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void uploadImage(file);
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-9"
                disabled={coverBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus aria-hidden="true" />
                Chọn ảnh
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-9"
                disabled={coverBusy}
                onClick={() => void pasteFromClipboard()}
              >
                <ClipboardPaste aria-hidden="true" />
                Dán ảnh
              </Button>
              {link.platform !== 'other' && link.thumbnailSource !== 'manual' && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-9"
                  disabled={refresh.isPending}
                  onClick={() => refresh.mutate(link.id)}
                >
                  <RefreshCw className={cn(refresh.isPending && 'animate-spin')} aria-hidden="true" />
                  Lấy lại tự động
                </Button>
              )}
              {link.thumbnailUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-9 text-ink-muted"
                  disabled={removeCover.isPending}
                  onClick={() => removeCover.mutate(link.id)}
                >
                  <X aria-hidden="true" />
                  Gỡ ảnh
                </Button>
              )}
            </div>
          </div>

          <DialogFooter className="mx-0 mb-0 border-t-0 bg-transparent p-0">
            <Button type="button" variant="outline" className="min-h-10" onClick={() => onOpenChange(false)}>
              Huỷ
            </Button>
            <Button type="submit" className="min-h-10">
              Lưu thay đổi
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
