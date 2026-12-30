'use client';

import * as React from 'react';
import { toast } from 'sonner';
import { workspaceApi } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { effortLabel } from '@/lib/reasoning-effort';
import { isModelCommand, isModelCommandPrefix, modelCommandBack, modelCommandState, type ModelCommandAgent, type ModelCommandOption } from '@/lib/model-command';
import type { WorkspaceAgent } from '@/lib/types';

/** The `/model` command in the message box: its menu, keys and saving. The command is never sent as a message. */
export function useModelCommand({ conversationId, message, agents, setDraft }: {
  conversationId: string | null;
  message: string;
  agents: WorkspaceAgent[];
  setDraft: (draft: string) => void;
}) {
  const t = useT();
  const supported = !!conversationId && !conversationId.startsWith('dm:');
  const typingName = supported && isModelCommandPrefix(message);
  const active = supported && (typingName || isModelCommand(message));
  const [loaded, setLoaded] = React.useState<{ channel: string; agents: ModelCommandAgent[] } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [picked, setPicked] = React.useState({ message: '', index: 0 });
  const agentsRef = React.useRef(agents); agentsRef.current = agents;

  React.useEffect(() => {
    if (!active || !conversationId) return;
    let live = true;
    setFailed(false);
    setLoaded(null);
    (async () => {
      const participants = await workspaceApi.getChannelParticipants(conversationId);
      const found = await Promise.all(participants.agents.map(async (participant) => {
        const profile = agentsRef.current.find(agent => agent.agentName === participant.agent_name);
        const type = profile?.agentType;
        if (!participant.runtime_settings || (type !== 'claude' && type !== 'codex')) return null;
        const catalog = await workspaceApi.getAgentCatalogDetail(type);
        return {
          name: participant.agent_name,
          label: participant.display_name || participant.agent_name,
          defaultModel: profile?.model ?? null,
          settings: participant.runtime_settings,
          models: (catalog.models || []).filter(model => (model.category ?? 'chat') === 'chat'),
        };
      }));
      if (live) setLoaded({ channel: conversationId, agents: found.filter(agent => agent !== null) });
    })().catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [active, conversationId]);

  const ready = loaded && loaded.channel === conversationId ? loaded.agents : null;
  const state = React.useMemo(
    () => (active && !typingName && ready ? modelCommandState(message, ready) : null),
    [active, typingName, ready, message],
  );
  const options = state?.options ?? [];
  // The highlight belongs to one text: typing on starts again at the best match.
  const index = picked.message === message ? Math.min(picked.index, Math.max(0, options.length - 1)) : 0;

  async function pick(option: ModelCommandOption) {
    if (option.kind !== 'effort') { setDraft(option.draft); return; }
    if (!conversationId || saving) return;
    setSaving(true);
    try {
      const saved = await workspaceApi.updateThreadAgentRuntime(conversationId, option.agent.name, option.settings);
      const model = option.agent.models.find(item => item.id === saved.model);
      toast.success(t('modelCommand.saved', {
        agent: option.agent.label,
        model: model?.label || saved.model || t('threadSettings.runtimeDefault'),
        effort: saved.reasoning_effort ? effortLabel(t, saved.reasoning_effort) : t('agents.effortDefault'),
      }));
      setDraft('');
    } catch {
      toast.error(t('threadSettings.runtimeSaveFailed'));
    } finally {
      setSaving(false);
    }
  }

  /** Enter, Tab or Send: take the highlighted row. */
  function submit() {
    if (typingName) setDraft('/model ');
    else if (options[index]) void pick(options[index]);
  }

  // With one agent its level is skipped, so the models are the top.
  const previous = state && (state.step === 'model' && ready?.length === 1 ? null : modelCommandBack(message));
  function back() { if (previous && !saving) setDraft(previous); }

  /** Whether the key was the menu's. */
  function onKey(event: React.KeyboardEvent): boolean {
    if (!active || event.shiftKey) return false;
    if (event.key === 'Enter' || event.key === 'Tab') submit();
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (options.length) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setPicked({ message, index: (index + step + options.length) % options.length });
      }
    } else if (event.key === 'Escape') setDraft('');
    // Right after a choice, Backspace undoes the choice rather than one letter of it.
    else if (event.key === 'Backspace' && previous && message.endsWith(' ')
      && !(event.target instanceof HTMLTextAreaElement && event.target.selectionStart !== event.target.value.length)) back();
    else return false;
    event.preventDefault();
    return true;
  }

  return { active, typingName, loading: active && !typingName && !ready && !failed, failed, saving, state, index, canGoBack: !!previous, back, pick, submit, onKey };
}
