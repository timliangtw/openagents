import type { AgentCatalogModel, ThreadAgentRuntimeSettings } from './types';
import { effortLevelsFor } from './reasoning-effort';

/** An agent in the thread whose model can be set, with what it runs on now. */
export interface ModelCommandAgent {
  name: string;
  label: string;
  /** The agent's own model, used when the thread sets none. */
  defaultModel: string | null;
  settings: ThreadAgentRuntimeSettings;
  models: AgentCatalogModel[];
}

export type ModelCommandOption =
  | { kind: 'agent'; agent: ModelCommandAgent; draft: string }
  | { kind: 'model'; model: AgentCatalogModel | null; current: boolean; draft: string }
  | { kind: 'effort'; effort: string | null; keep: boolean; agent: ModelCommandAgent; settings: ThreadAgentRuntimeSettings };

export interface ModelCommandState {
  step: 'agent' | 'model' | 'effort';
  agent?: ModelCommandAgent;
  options: ModelCommandOption[];
}

export const isModelCommand = (text: string) => /^\/model(\s|$)/.test(text);

/** "/", "/m", "/mod"…: the command is still being typed. */
export const isModelCommandPrefix = (text: string) => text.startsWith('/') && text !== '/model' && '/model'.startsWith(text);

/** The draft one menu level up, or null on the first level. */
export function modelCommandBack(text: string): string | null {
  const words = text.trimEnd().split(/\s+/);
  if (!isModelCommand(text) || words.length < 2) return null;
  // A half-typed word is part of the open level; the one before it was the choice.
  const chosen = /\s$/.test(text) ? words.length - 1 : words.length - 2;
  return chosen < 1 ? null : `${words.slice(0, chosen).join(' ')} `;
}

/** Entries containing `query`, whole matches first, then those starting with it. */
function matching<T>(items: T[], query: string, names: (item: T) => string[]): T[] {
  const wanted = query.toLowerCase();
  const rank = (item: T) => {
    const values = names(item).map(name => name.toLowerCase());
    if (values.includes(wanted)) return 0;
    if (values.some(value => value.startsWith(wanted))) return 1;
    return values.some(value => value.includes(wanted)) ? 2 : 3;
  };
  if (!wanted) return items;
  return items.map(item => ({ item, rank: rank(item) })).filter(entry => entry.rank < 3)
    .sort((a, b) => a.rank - b.rank).map(entry => entry.item);
}

/**
 * What `/model @agent model effort` offers for the word being typed. The text
 * is the only state, so a pasted command behaves like one picked row by row.
 */
export function modelCommandState(text: string, agents: ModelCommandAgent[]): ModelCommandState {
  const words = text.replace(/^\/model\s*/, '').split(/\s+/);
  // With one agent there is nothing to choose: open on its models.
  if (agents.length === 1 && !words[0].startsWith('@')) words.unshift(`@${agents[0].name}`);
  const [agentWord = '', modelWord = '', effortWord = ''] = words;
  const typedAgent = agentWord.replace(/^@/, '');
  if (words.length === 1) {
    return {
      step: 'agent',
      options: matching(agents, typedAgent, agent => [agent.name, agent.label])
        .map(agent => ({ kind: 'agent', agent, draft: `/model @${agent.name} ` })),
    };
  }

  const agent = agents.find(candidate => candidate.name.toLowerCase() === typedAgent.toLowerCase());
  if (!agent) return { step: 'agent', options: [] };
  if (words.length === 2) {
    const models: (AgentCatalogModel | null)[] = [null, ...agent.models];
    return {
      step: 'model',
      agent,
      options: matching(models, modelWord, model => (model ? [model.id, model.label || ''] : ['default'])).map(model => ({
        kind: 'model', model, current: (model?.id ?? null) === agent.settings.model,
        draft: `/model @${agent.name} ${model?.id ?? 'default'} `,
      })),
    };
  }

  const model = agent.models.find(candidate => candidate.id.toLowerCase() === modelWord.toLowerCase());
  if (!model && modelWord.toLowerCase() !== 'default') return { step: 'model', agent, options: [] };
  if (words.length > 3) return { step: 'effort', agent, options: [] };
  const levels = effortLevelsFor(agent.models, model?.id || agent.defaultModel || '');
  const current = agent.settings.reasoning_effort;
  // As in the CLI, changing the model keeps the effort where the new model has it: Enter on the first row.
  const kept = current && levels.includes(current) ? current : null;
  const efforts = [kept, ...[null, ...levels].filter(level => level !== kept)];
  return {
    step: 'effort',
    agent,
    options: matching(efforts, effortWord, effort => [effort ?? 'default']).map(effort => ({
      kind: 'effort', effort, keep: effort === kept, agent,
      settings: { model: model?.id ?? null, reasoning_effort: effort },
    })),
  };
}
