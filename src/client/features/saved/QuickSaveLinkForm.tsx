import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BookmarkPlus, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SAVED_LINK_PLATFORM_LABEL, parseSocialLink } from '../../../shared/link-parse';
import { announceSavedLink } from './feedback';
import { useCreateSavedLink, useSavedLinks } from './queries';

interface QuickSaveLinkFormProps {
  initialUrl?: string;
  titleHint?: string;
  onDone: () => void;
}

/** Tab "Lưu link" trong Thêm nhanh: nhận link chia sẻ từ app hoặc dán tay */
export function QuickSaveLinkForm({ initialUrl = '', titleHint, onDone }: QuickSaveLinkFormProps) {
  const navigate = useNavigate();
  const { lists } = useSavedLinks();
  const createLink = useCreateSavedLink();
  const [url, setUrl] = useState(initialUrl);
  const [note, setNote] = useState('');
  const [listIds, setListIds] = useState<string[]>([]);

  const parsed = url.trim() ? parseSocialLink(url) : null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    createLink.mutate(
      {
        url: url.trim(),
        titleHint: initialUrl && url.trim() === initialUrl ? titleHint : undefined,
        note: note.trim() || null,
        listIds
      },
      {
        onSuccess: (res) => {
          announceSavedLink(res, (id) => navigate(`/saved?highlight=${encodeURIComponent(id)}`));
          onDone();
        }
      }
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="qc-link-url">Link YouTube, Facebook hoặc TikTok</Label>
        <Input
          id="qc-link-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Dán link vào đây"
          autoFocus
        />
        {url.trim() && (
          <p className={cn('text-xs', parsed ? 'text-ink-muted' : 'text-status-danger-fg')}>
            {parsed
              ? `Nhận ra: ${SAVED_LINK_PLATFORM_LABEL[parsed.platform]}. Tên bài và ảnh bìa sẽ tự lấy.`
              : 'Chưa nhận ra link. Hãy dán link bắt đầu bằng https://'}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="qc-link-note">Ghi chú (không bắt buộc)</Label>
        <Textarea
          id="qc-link-note"
          value={note}
          maxLength={280}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Vì sao lưu, đoạn hay ở phút nào…"
        />
      </div>

      {lists.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium text-ink">Thêm vào danh sách</legend>
          <div className="flex flex-wrap gap-1.5">
            {lists.map((list) => {
              const active = listIds.includes(list.id);
              return (
                <button
                  key={list.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setListIds((prev) => (active ? prev.filter((x) => x !== list.id) : [...prev, list.id]))
                  }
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
        </fieldset>
      )}

      <Button type="submit" className="h-10 w-full" disabled={!parsed || createLink.isPending}>
        {createLink.isPending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <BookmarkPlus aria-hidden="true" />
        )}
        {createLink.isPending ? 'Đang lấy tên và ảnh bìa…' : 'Lưu vào Đã lưu'}
      </Button>
    </form>
  );
}
