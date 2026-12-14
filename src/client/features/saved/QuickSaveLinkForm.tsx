import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BookmarkPlus, Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SAVED_LINK_PLATFORM_LABEL, parseSocialLink } from '../../../shared/link-parse';
import { CategoryPicker } from './CategoryPicker';
import { announceSavedLink } from './feedback';
import { useCreateSavedLink, useCreateSavedLinkList, useSavedLinks } from './queries';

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
  const createList = useCreateSavedLinkList();
  const [url, setUrl] = useState(initialUrl);
  const [note, setNote] = useState('');
  const [listIds, setListIds] = useState<string[]>([]);

  const parsed = url.trim() ? parseSocialLink(url) : null;

  const toggleCategory = (id: string) => {
    setListIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const createAndSelectCategory = (name: string) => {
    createList.mutate(name, {
      onSuccess: (res) => {
        setListIds((prev) => (prev.includes(res.list.id) ? prev : [...prev, res.list.id]));
      }
    });
  };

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
        <Label htmlFor="qc-link-url">Link</Label>
        <Input
          id="qc-link-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Dán link YouTube, Facebook hoặc TikTok…"
          autoFocus
        />
        {url.trim() && (
          <p className={cn('text-xs', parsed ? 'text-ink-muted' : 'text-status-danger-fg')}>
            {parsed
              ? `Nhận ra: ${SAVED_LINK_PLATFORM_LABEL[parsed.platform]}.`
              : 'Link cần bắt đầu bằng https://'}
          </p>
        )}
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink">Thể loại</legend>
        <CategoryPicker
          inputId="qc-link-new-cat"
          lists={lists}
          selectedIds={listIds}
          creating={createList.isPending}
          onToggle={toggleCategory}
          onCreateAndSelect={createAndSelectCategory}
        />
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="qc-link-note">Ghi chú (tuỳ chọn)</Label>
        <Textarea
          id="qc-link-note"
          value={note}
          maxLength={280}
          rows={2}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú ngắn…"
        />
      </div>

      <Button type="submit" className="h-10 w-full" disabled={!parsed || createLink.isPending}>
        {createLink.isPending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : (
          <BookmarkPlus aria-hidden="true" />
        )}
        {createLink.isPending ? 'Đang lưu…' : 'Lưu vào Đã lưu'}
      </Button>
    </form>
  );
}
