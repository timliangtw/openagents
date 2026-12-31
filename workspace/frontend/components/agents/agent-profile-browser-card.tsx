'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { ProfileSection } from './agent-profile-section';

type BrowserMode = 'workspace' | 'chrome';

export function AgentBrowserCard({ agentName, agentType }: { agentName: string; agentType: 'claude' | 'codex' }) {
  const t = useT();
  const [mode, setMode] = useState<BrowserMode | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    workspaceApi.getAgentBrowserSettings(agentName, controller.signal).then(settings => {
      if (!controller.signal.aborted && settings.can_edit) setMode(settings.mode);
    }).catch(() => {});
    return () => controller.abort();
  }, [agentName]);

  async function update(next: BrowserMode) {
    if (pending || next === mode) return;
    setPending(true);
    try {
      await workspaceApi.setAgentBrowserMode(agentName, next);
      setMode(next);
      toast.success(t('agents.settingsSaved'));
    } catch {
      toast.error(t('agents.browserSaveFailed'));
    } finally {
      setPending(false);
    }
  }

  if (mode === null) return null;
  return (
    <ProfileSection title={t('agents.browserSource')}>
      <Select value={mode} onValueChange={value => { if (value === 'workspace' || value === 'chrome') void update(value); }} disabled={pending}>
        <SelectTrigger className="w-full" aria-label={t('agents.browserSource')}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="workspace">{t('agents.browserWorkspace')}</SelectItem>
          <SelectItem value="chrome">{t(agentType === 'claude' ? 'agents.browserClaudeChrome' : 'agents.browserPlaywrightChrome')}</SelectItem>
        </SelectContent>
      </Select>
      <p className="mt-2 text-xs text-muted-foreground">{t('agents.browserNextTurn')}</p>
    </ProfileSection>
  );
}
