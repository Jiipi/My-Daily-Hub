import { useMemo, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { SavedLinkList } from '../../../shared/types';
import { getUnusedSuggestedCategories } from './categories';

interface CategoryPickerProps {
  inputId: string;
  lists: SavedLinkList[];
  selectedIds: string[];
  creating?: boolean;
  compact?: boolean;
  onToggle: (listId: string) => void;
  onCreateAndSelect: (name: string) => void;
}

export function CategoryPicker({
  inputId,
  lists,
  selectedIds,
  creating = false,
  compact = false,
  onToggle,
  onCreateAndSelect
}: CategoryPickerProps) {
  const [newName, setNewName] = useState('');
  const unusedSuggestions = useMemo(() => getUnusedSuggestedCategories(lists), [lists]);

  const handleSubmitNew = () => {
    const clean = newName.trim();
    if (!clean || creating) return;
    const existing = lists.find((l) => l.name.toLowerCase() === clean.toLowerCase());
    if (existing) {
      if (!selectedIds.includes(existing.id)) onToggle(existing.id);
      setNewName('');
      return;
    }
    onCreateAndSelect(clean);
    setNewName('');
  };

  return (
    <div className="space-y-2">
      {(lists.length > 0 || unusedSuggestions.length > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {lists.map((list) => {
            const active = selectedIds.includes(list.id);
            return (
              <button
                key={list.id}
                type="button"
                aria-pressed={active}
                onClick={() => onToggle(list.id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors',
                  compact ? 'min-h-8' : 'min-h-9',
                  active
                    ? 'border-accent bg-accent-soft text-accent-soft-fg'
                    : 'border-border bg-surface text-ink-secondary hover:text-ink'
                )}
              >
                {active && <Check className="size-3 shrink-0" aria-hidden="true" />}
                <span className="max-w-36 truncate">{list.name}</span>
              </button>
            );
          })}

          {unusedSuggestions.map((name) => (
            <button
              key={name}
              type="button"
              disabled={creating}
              onClick={() => onCreateAndSelect(name)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1 rounded-md border border-dashed border-border bg-surface px-2.5 text-xs font-medium text-ink-muted transition-colors hover:border-accent hover:text-ink disabled:opacity-50',
                compact ? 'min-h-8' : 'min-h-9'
              )}
            >
              <Plus className="size-3 shrink-0" aria-hidden="true" />
              <span>{name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-1.5">
        <Label htmlFor={inputId} className="sr-only">
          Tạo thể loại mới
        </Label>
        <Input
          id={inputId}
          value={newName}
          maxLength={40}
          placeholder="Thể loại khác…"
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleSubmitNew();
            }
          }}
          className={compact ? 'h-8 text-xs' : 'h-9 text-sm'}
        />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={cn('shrink-0', compact ? 'h-8 px-2.5 text-xs' : 'h-9')}
          disabled={!newName.trim() || creating}
          onClick={handleSubmitNew}
        >
          <Plus className="size-3.5" aria-hidden="true" />
          <span>Tạo</span>
        </Button>
      </div>
    </div>
  );
}
