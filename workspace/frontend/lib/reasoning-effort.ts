import type { AgentCatalogModel } from './types';
import type { TranslateFn } from './i18n';

const EFFORT_KEYS = {
  minimal: 'agents.effortMinimal',
  low: 'agents.effortLow',
  medium: 'agents.effortMedium',
  high: 'agents.effortHigh',
  xhigh: 'agents.effortXhigh',
  max: 'agents.effortMax',
  ultra: 'agents.effortUltra',
  persistent: 'agents.effortPersistent',
} as const;

/** An effort level's name; one the workspace has not heard of yet is shown as the CLI spells it. */
export function effortLabel(t: TranslateFn, level: string): string {
  return level in EFFORT_KEYS ? t(EFFORT_KEYS[level as keyof typeof EFFORT_KEYS]) : level;
}

/**
 * The reasoning effort levels to offer for `modelId`, from what the agent's
 * CLI reported for each model. With no model picked: the levels of the CLI's
 * default model where it names one, otherwise only the levels every reported
 * model accepts, so the choice is valid whichever model the CLI lands on.
 */
export function effortLevelsFor(models: AgentCatalogModel[] | null, modelId: string): string[] {
  if (!models?.length) return [];
  if (modelId) return models.find((m) => m.id === modelId)?.efforts ?? [];
  const cliDefault = models.find((m) => m.cliDefault);
  if (cliDefault) return cliDefault.efforts ?? [];
  const lists = models.map((m) => m.efforts ?? []).filter((efforts) => efforts.length);
  if (!lists.length) return [];
  return lists[0].filter((level) => lists.every((efforts) => efforts.includes(level)));
}
