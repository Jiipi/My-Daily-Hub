import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PlannerTask, TodayBriefingResponse } from '../../../shared/types';

export interface NavBadgeInfo {
  count?: number;
  dotTone?: 'success' | 'warning' | 'danger';
}

/**
 * Passive navigation badges subscribed directly to TanStack Query's QueryCache
 * so overdue counts and wealth alerts update immediately without extra network fetches.
 */
export function usePassiveNavBadges(todayVn: string): Record<string, NavBadgeInfo> {
  const queryClient = useQueryClient();
  const [cacheRevision, setCacheRevision] = useState(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      const rootKey = event.query?.queryKey?.[0];
      if (rootKey === 'tasks' || rootKey === 'briefing') {
        queueMicrotask(() => {
          if (active) setCacheRevision((v) => v + 1);
        });
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [queryClient]);

  return useMemo(() => {
    const out: Record<string, NavBadgeInfo> = {};
    const taskCache = queryClient.getQueriesData<{ tasks: PlannerTask[] }>({ queryKey: ['tasks'] });
    const allTasks = taskCache.find(([, d]) => Array.isArray(d?.tasks))?.[1]?.tasks ?? [];
    const overdueCount = allTasks.filter(
      (t) =>
        t.status === 'todo' &&
        ((t.dueDateVn && t.dueDateVn < todayVn) ||
          (t.scheduledStart && t.scheduledStart.slice(0, 10) < todayVn))
    ).length;
    if (overdueCount > 0) {
      out.tasks = { count: overdueCount, dotTone: 'danger' };
    }

    const briefing = queryClient.getQueryData<TodayBriefingResponse>(['briefing', 'today', todayVn]);
    if (briefing?.conditionalCards?.length) {
      const hasDeal = briefing.conditionalCards.some((c) => c.type === 'game_deal');
      const hasWealthAlert = briefing.conditionalCards.some(
        (c) => c.type === 'cooling_expired' || c.type === 'maintenance_due'
      );
      if (hasDeal) out.wealth = { dotTone: 'success' };
      else if (hasWealthAlert) out.wealth = { dotTone: 'warning' };

      if (briefing.conditionalCards.some((c) => c.type === 'genshin_resin')) {
        out.genshin = { dotTone: 'warning' };
      }
      if (briefing.conditionalCards.some((c) => c.type === 'gdrive_quota')) {
        out.drive = { dotTone: 'danger' };
      }
      if (briefing.conditionalCards.some((c) => c.type === 'cv_followup')) {
        out.cv = { dotTone: 'warning' };
      }
    }
    return out;
  }, [queryClient, todayVn, cacheRevision]);
}
