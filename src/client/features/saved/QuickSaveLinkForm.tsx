import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { BookmarkPlus, Check, Loader2, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SAVED_LINK_PLATFORM_LABEL, parseSocialLink } from '../../../shared/link-parse';
import { getUnusedSuggestedCategories } from './categories';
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
  const [newCategoryName, setNewCategoryName] = useState('');

  const parsed = url.trim() ? parseSocialLink(url) : null;
  const unusedSuggestions = useMemo(() => getUnusedSuggestedCategories(lists), [lists]);

  const toggleCategory = (id: string) => {
    setListIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const createAndSelectCategory = (rawName: string) => {
    const name = rawName.trim();
    if (!name || createList.isPending) return;
    const existing = lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      if (!listIds.includes(existing.id)) setListIds((prev) => [...prev, existing.id]);
      setNewCategoryName('');
      return;
    }
    createList.mutate(name, {
      onSuccess: (res) => {
        setListIds((prev) => (prev.includes(res.list.id) ? prev : [...prev, res.list.id]));
        setNewCategoryName('');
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

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-ink">Thể loại (không bắt buộc)</legend>
        <div className="flex flex-wrap gap-1.5">
          {lists.map((list) => {
            const active = listIds.includes(list.id);
            return (
              <button
                key={list.id}
                type="button"
                aria-pressed={active}
                onClick={() => toggleCategory(list.id)}
                className={cn(
                  'inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-accent-soft-fg'
                    : 'border-border bg-surface text-ink-secondary hover:text-ink'
                )}
              >
                {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
                {list.name}
              </button>
            );
          })}
          {unusedSuggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={createList.isPending}
              onClick={() => createAndSelectCategory(name)}
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink disabled:opacity-50"
            >
              <Plus className="size-3 shrink-0" aria-hidden="true" />
              {name}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Label htmlFor="qc-link-new-cat" className="sr-only">
            Thể loại mới
          </Label>
          <Input
            id="qc-link-new-cat"
            value={newCategoryName}
            maxLength={40}
            placeholder="Hoặc tự đặt thể loại khác…"
            onChange={(e) => setNewCategoryName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                createAndSelectCategory(newCategoryName);
              }
            }}
            className="h-9 text-sm"
          />
          <Button
            type="button"
            variant="outline"
            className="h-9 shrink-0"
            disabled={!newCategoryName.trim() || createList.isPending}
            onClick={() => createAndSelectCategory(newCategoryName)}
          >
            <Plus aria-hidden="true" />
            Tạo
          </Button>
        </div>
      </fieldset>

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
