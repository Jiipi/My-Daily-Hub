import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, LocateFixed, Loader2, MapPin, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  VIETNAM_AREA_PRESETS,
  type WeatherLocationOption,
  type WeatherLocationSource
} from '../../../shared/city';

interface LocationPickerPopoverProps {
  currentName: string;
  currentSource?: WeatherLocationSource;
  compact?: boolean;
}

export function LocationPickerPopover({
  currentName,
  currentSource,
  compact = false
}: LocationPickerPopoverProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [locatingGps, setLocatingGps] = useState(false);

  useEffect(() => {
    const trimmed = queryText.trim();
    if (trimmed.length < 2) {
      setDebouncedQuery('');
      return;
    }
    const t = window.setTimeout(() => setDebouncedQuery(trimmed), 280);
    return () => window.clearTimeout(t);
  }, [queryText]);

  const searchQuery = useQuery({
    queryKey: ['weather-location-search', debouncedQuery],
    queryFn: () => api.searchWeatherLocations(debouncedQuery),
    enabled: open && debouncedQuery.length >= 2,
    staleTime: 10 * 60_000
  });

  const saveLocation = useMutation({
    mutationFn: api.updateWeatherLocation,
    onSuccess: (res) => {
      toast.success(`Đã đổi khu vực thời tiết sang ${res.location.name}`);
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['profile-dna'] });
      setOpen(false);
      setQueryText('');
      setDebouncedQuery('');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không cập nhật được vị trí.');
    }
  });

  const handleSelectOption = (opt: WeatherLocationOption, source: WeatherLocationSource) => {
    saveLocation.mutate({
      locationName: opt.name,
      latitude: opt.latitude,
      longitude: opt.longitude,
      locationSource: source,
      city: opt.presetCity
    });
  };

  const handleLocateGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      toast.error('Trình duyệt không hỗ trợ định vị GPS. Bạn hãy chọn khu vực bên dưới.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude, longitude } = pos.coords;
          const res = await api.reverseWeatherLocation(latitude, longitude);
          saveLocation.mutate({
            locationName: res.location.name,
            latitude,
            longitude,
            locationSource: 'gps',
            city: res.location.presetCity
          });
        } catch {
          toast.error('Không xác định được tên khu vực từ tọa độ GPS.');
        } finally {
          setLocatingGps(false);
        }
      },
      (err) => {
        setLocatingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          toast.error(
            'Trình duyệt đang chặn quyền Vị trí. Hãy bật quyền Vị trí trên thanh địa chỉ hoặc chọn khu vực bên dưới.'
          );
        } else {
          toast.error('Không lấy được tín hiệu định vị lúc này. Bạn hãy chọn nhanh khu vực bên dưới.');
        }
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 }
    );
  };

  const displayedResults =
    debouncedQuery.length >= 2 ? (searchQuery.data?.results ?? []) : VIETNAM_AREA_PRESETS;
  const busy = locatingGps || saveLocation.isPending;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Đổi vị trí thời tiết (hiện tại: ${currentName})`}
            className={cn(
              'inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-border bg-surface-2 px-2 text-xs font-medium text-ink transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg',
              compact ? 'min-h-11 sm:min-h-8 py-0.5' : 'min-h-11 sm:min-h-8 py-1'
            )}
          >
            <MapPin className="size-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span className="max-w-40 truncate">{currentName}</span>
            {currentSource === 'gps' && (
              <span className="hidden rounded bg-surface px-1 font-mono text-[10px] text-ink-muted sm:inline">
                GPS
              </span>
            )}
            <ChevronDown className="size-3 shrink-0 text-ink-muted" aria-hidden="true" />
          </button>
        }
      />
      <PopoverContent className="w-80 max-w-[calc(100vw-2rem)] space-y-3 p-3" align="start">
        <div className="space-y-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={handleLocateGps}
            className="w-full justify-center"
          >
            {locatingGps ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <LocateFixed className="size-4" aria-hidden="true" />
            )}
            <span>{locatingGps ? 'Đang lấy vị trí GPS…' : 'Định vị vị trí hiện tại (GPS)'}</span>
          </Button>

          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              aria-label="Tìm tỉnh, thành phố hoặc quận huyện"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Tìm quận, thành phố (VD: Thủ Đức, Hà Nội…)"
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-ink-muted">
            {debouncedQuery.length >= 2
              ? searchQuery.isFetching
                ? 'Đang tìm khu vực…'
                : 'Kết quả khu vực phù hợp'
              : 'Chọn nhanh khu vực phổ biến'}
          </p>

          {debouncedQuery.length >= 2 ? (
            displayedResults.length === 0 && !searchQuery.isFetching ? (
              <p className="rounded-md border border-dashed border-border p-3 text-center text-xs text-ink-muted">
                Không tìm thấy "{debouncedQuery}". Hãy thử tên tỉnh/thành phố lớn hơn.
              </p>
            ) : (
              <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
                {displayedResults.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleSelectOption(opt, 'search')}
                    className="flex min-h-11 sm:min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-transparent px-2.5 py-1.5 text-left text-xs text-ink hover:border-border hover:bg-surface-2"
                  >
                    <span className="truncate font-medium">{opt.name}</span>
                    <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                      {opt.latitude.toFixed(2)}, {opt.longitude.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            )
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {VIETNAM_AREA_PRESETS.map((opt) => {
                const active = opt.name.toLowerCase() === currentName.toLowerCase();
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={busy}
                    aria-pressed={active}
                    onClick={() => handleSelectOption(opt, 'preset')}
                    className={cn(
                      'min-h-11 sm:min-h-8 cursor-pointer rounded-md border px-2 text-xs font-medium transition-colors',
                      active
                        ? 'border-accent bg-accent-soft text-accent-soft-fg'
                        : 'border-border bg-surface text-ink-secondary hover:border-accent hover:text-ink'
                    )}
                  >
                    {opt.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
