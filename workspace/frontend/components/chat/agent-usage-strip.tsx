'use client';

import { useEffect, useState } from 'react';
import { Progress } from '@/components/ui/progress';
import { WithTooltip } from '@/components/ui/with-tooltip';
import { AgentAvatar } from '@/components/agents/agent-avatar';
import { agentLabel } from '@/lib/helpers';
import { useT } from '@/lib/i18n';
import { getActiveLocale } from '@/lib/i18n/active-locale';
import type { WorkspaceAgent } from '@/lib/types';
import { cn } from '@/lib/utils';

/** `2d 3h`, `2h 5m`, `5m`: the two largest units, rounded up so it never reads 0m early. */
export function compactDuration(seconds: number): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const parts = days ? [`${days}d`, hours && `${hours}h`] : hours ? [`${hours}h`, rest && `${rest}m`] : [`${rest}m`];
  return parts.filter(Boolean).join(' ');
}

const windowName = (minutes: number) => (minutes % 1440 === 0 ? `${minutes / 1440}d` : compactDuration(minutes * 60));

/** One agent's plan windows: how much is left and when each resets. */
export function AgentUsageWindows({ agent }: { agent: WorkspaceAgent }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now() / 1000), 30000);
    return () => clearInterval(timer);
  }, []);
  const usage = agent.usageLimits;
  if (!usage) return null;
  const time = (seconds: number) => new Date(seconds * 1000).toLocaleString(getActiveLocale(), { dateStyle: 'medium', timeStyle: 'short' });

  return usage.windows.map(limit => {
    const left = limit.resets_at === null ? null : limit.resets_at - now;
    // Past its reset the last reading no longer holds; the next one is minutes away.
    const reset = left !== null && left <= 0;
    const remaining = 100 - Math.round(limit.used_percent);
    const details = [
      limit.resets_at !== null && t('planUsage.resetsAt', { time: time(limit.resets_at) }),
      t('planUsage.checkedAt', { time: time(usage.checked_at) }),
    ].filter(Boolean).join(' · ');
    return (
      <WithTooltip key={limit.minutes} label={details}>
        <span tabIndex={0} className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground tabular-nums">
          {windowName(limit.minutes)}
          {reset ? t('planUsage.reset') : <>
            <Progress value={remaining} aria-label={`${agentLabel(agent)} ${windowName(limit.minutes)}`}
              className={cn('w-12', remaining <= 10 ? '[&>*]:bg-destructive' : remaining <= 25 && '[&>*]:bg-warning')} />
            <span className={cn('font-medium', remaining <= 10 ? 'text-destructive' : remaining <= 25 && 'text-warning')}>{t('planUsage.left', { percent: remaining })}</span>
            {left !== null && <span>{t('planUsage.resetsIn', { time: compactDuration(left) })}</span>}
          </>}
        </span>
      </WithTooltip>
    );
  });
}

/** The plan usage of every agent in the thread, kept in sight above the message box. */
export function AgentUsageStrip({ agents, participants }: { agents: WorkspaceAgent[]; participants: string[] }) {
  const shown = agents.filter(agent => participants.includes(agent.agentName) && agent.usageLimits?.windows.length);
  if (!shown.length) return null;
  return (
    <div data-agent-usage className="flex flex-wrap gap-x-5 gap-y-1 px-1 pb-1.5">
      {shown.map(agent => (
        <div key={agent.agentName} className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="flex items-center gap-1 text-xs font-medium">
            <AgentAvatar name={agent.agentName} size={16} />{agentLabel(agent)}
          </span>
          <AgentUsageWindows agent={agent} />
        </div>
      ))}
    </div>
  );
}
