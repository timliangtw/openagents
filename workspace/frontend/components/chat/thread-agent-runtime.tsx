'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { effortLevelsFor } from '@/lib/reasoning-effort';
import type { AgentCatalogModel, ThreadAgentRuntimeSettings } from '@/lib/types';

const EFFORTS = [
  ['low', 'agents.effortLow'],
  ['medium', 'agents.effortMedium'],
  ['high', 'agents.effortHigh'],
] as const;

const selectClass = 'h-8 w-full rounded-md border bg-background px-2 text-sm disabled:opacity-60';

export function ThreadAgentRuntime({ channel, name, label, type, agentModel, settings, onSaved }: {
  channel: string;
  name: string;
  label: string;
  type: 'claude' | 'codex';
  agentModel: string | null | undefined;
  settings: ThreadAgentRuntimeSettings;
  onSaved: (settings: ThreadAgentRuntimeSettings) => void;
}) {
  const t = useT();
  const [models, setModels] = useState<AgentCatalogModel[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [model, setModel] = useState(settings.model || '');
  const [effort, setEffort] = useState<NonNullable<ThreadAgentRuntimeSettings['reasoning_effort']> | ''>(settings.reasoning_effort || '');

  useEffect(() => {
    let active = true;
    workspaceApi.getAgentCatalogDetail(type)
      .then(catalog => {
        if (active) setModels((catalog.models || []).filter(item => (item.category ?? 'chat') === 'chat'));
      })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [type]);

  if (loadFailed) return <p className="text-sm text-destructive">{t('threadSettings.runtimeModelsUnavailable')}</p>;
  if (models === null) return <Spinner />;
  const levels = effortLevelsFor(models, model || agentModel || '');
  const changed = (model || null) !== settings.model || (effort || null) !== settings.reasoning_effort;

  async function save() {
    setSaving(true);
    try {
      const saved = await workspaceApi.updateThreadAgentRuntime(channel, name, {
        model: model || null,
        reasoning_effort: effort || null,
      });
      onSaved(saved);
      toast.success(t('threadSettings.runtimeSaved'));
    } catch {
      toast.error(t('threadSettings.runtimeSaveFailed'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid w-full gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
      <label className="min-w-0 space-y-1 text-xs">
        <span>{t('agents.fieldModel')}</span>
        <select className={selectClass} aria-label={`${label} ${t('agents.fieldModel')}`} value={model} disabled={saving}
          onChange={event => {
            const next = event.target.value;
            setModel(next);
            if (effort && !effortLevelsFor(models, next || agentModel || '').includes(effort)) setEffort('');
          }}>
          <option value="">{t('threadSettings.runtimeDefault')}</option>
          {model && !models.some(item => item.id === model) && <option value={model}>{model}</option>}
          {models.map(item => <option key={item.id} value={item.id}>{item.label || item.id}</option>)}
        </select>
      </label>
      <label className="min-w-0 space-y-1 text-xs">
        <span>{t('agents.fieldEffort')}</span>
        <select className={selectClass} aria-label={`${label} ${t('agents.fieldEffort')}`} value={effort} disabled={saving}
          onChange={event => setEffort(event.target.value as typeof effort)}>
          <option value="">{t('threadSettings.runtimeDefault')}</option>
          {EFFORTS.filter(([value]) => levels.includes(value) || value === effort).map(([value, key]) => (
            <option key={value} value={value} disabled={!levels.includes(value)}>{t(key)}</option>
          ))}
        </select>
      </label>
      <Button size="sm" disabled={saving || !changed || (!!effort && !levels.includes(effort))}
        aria-label={`${t('common.save')} ${label}`} onClick={() => void save()}>
        {saving && <Spinner />}{t('common.save')}
      </Button>
    </div>
  );
}
