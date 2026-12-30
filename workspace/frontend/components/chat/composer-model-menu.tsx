'use client';

import * as React from 'react';
import { Check, ChevronLeft } from 'lucide-react';
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item';
import { Spinner } from '@/components/ui/spinner';
import { AgentAvatar } from '@/components/agents/agent-avatar';
import { useT } from '@/lib/i18n';
import { effortLabel } from '@/lib/reasoning-effort';
import type { ModelCommandAgent, ModelCommandOption } from '@/lib/model-command';
import type { useModelCommand } from './use-model-command';

const STEP_TITLES = {
  agent: 'modelCommand.pickAgent',
  model: 'modelCommand.pickModel',
  effort: 'modelCommand.pickEffort',
} as const;

function Row({ active, onPick, children }: { active: boolean; onPick: () => void; children: React.ReactNode }) {
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => { if (active) ref.current?.scrollIntoView?.({ block: 'nearest' }); }, [active]);
  return (
    <Item asChild size="xs" data-active={active} className="cursor-pointer text-left hover:bg-muted data-[active=true]:bg-muted">
      {/* mousedown (not click) so the textarea keeps focus and the caret. */}
      <button ref={ref} type="button" onMouseDown={(event) => { event.preventDefault(); onPick(); }}>{children}</button>
    </Item>
  );
}

/** The `/model` picker above the composer; keyboard navigation stays in the textarea. */
export function ComposerModelMenu({ command }: { command: ReturnType<typeof useModelCommand> }) {
  const t = useT();
  const { state } = command;

  function runsOn({ settings, models, defaultModel }: ModelCommandAgent) {
    const id = settings.model || defaultModel;
    const model = models.find(item => item.id === id)?.label || id || t('threadSettings.runtimeDefault');
    return `${model} · ${settings.reasoning_effort ? effortLabel(t, settings.reasoning_effort) : t('agents.effortDefault')}`;
  }

  function content(option: ModelCommandOption) {
    if (option.kind === 'agent') {
      return <>
        <ItemMedia><AgentAvatar name={option.agent.name} size={24} /></ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>{option.agent.label}</ItemTitle>
          <ItemDescription className="truncate">{runsOn(option.agent)}</ItemDescription>
        </ItemContent>
      </>;
    }
    const title = option.kind === 'model'
      ? (option.model ? option.model.label || option.model.id : t('threadSettings.runtimeDefault'))
      : (option.effort ? effortLabel(t, option.effort) : t('agents.effortDefault'));
    const typed = option.kind === 'model' ? option.model?.id ?? 'default' : option.effort ?? 'default';
    return <>
      <ItemContent className="min-w-0"><ItemTitle>{title}</ItemTitle></ItemContent>
      <ItemActions className="text-xs text-muted-foreground">
        <span className="font-mono">{typed}</span>
        {(option.kind === 'model' ? option.current : option.keep) && <Check className="size-3.5 text-foreground" aria-label={t('modelCommand.current')} />}
      </ItemActions>
    </>;
  }

  return (
    <div data-model-menu className="absolute inset-x-0 bottom-full z-50 mb-2 flex max-h-70 flex-col gap-0.5 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
      {command.typingName ? (
        <Row active onPick={command.submit}>
          <ItemContent>
            <ItemTitle className="font-mono">/model</ItemTitle>
            <ItemDescription>{t('modelCommand.hint')}</ItemDescription>
          </ItemContent>
        </Row>
      ) : command.loading ? <div className="p-2"><Spinner /></div>
        : command.failed ? <p className="p-2 text-sm text-destructive">{t('modelCommand.loadFailed')}</p>
        : state && <>
          <div className="flex items-center gap-2 px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {command.canGoBack && (
              <button type="button" className="-ml-1 rounded p-0.5 hover:bg-muted hover:text-foreground" aria-label={t('common.back')}
                onMouseDown={(event) => { event.preventDefault(); command.back(); }}><ChevronLeft className="size-3.5" /></button>
            )}
            {state.step !== 'agent' && state.agent && <span className="text-foreground">{state.agent.label}</span>}
            {t(STEP_TITLES[state.step])}
            {command.saving && <Spinner className="size-3" />}
          </div>
          {state.options.length === 0 && <p className="px-2.5 py-1 text-sm">{t('modelCommand.noMatch')}</p>}
          {state.options.map((option, index) => (
            <Row key={index} active={index === command.index} onPick={() => void command.pick(option)}>{content(option)}</Row>
          ))}
        </>}
    </div>
  );
}
