// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChatInput } from './chat-input';
import { AgentUsageStrip, compactDuration } from './agent-usage-strip';
import { workspaceApi } from '@/lib/api';
import type { WorkspaceAgent } from '@/lib/types';

vi.mock('@/lib/workspace-context', () => ({ useWorkspace: () => ({
  workspace: { workspaceId: 'workspace' }, currentUser: { id: 'me@example.com' }, pendingApprovalsByAgent: {}, sessions: [],
}) }));
vi.mock('@/hooks/use-team-roster', () => ({ useTeamRoster: () => [] }));
vi.mock('@/lib/i18n', () => ({
  useT: () => (key: string, params?: Record<string, unknown>) => (params ? `${key} ${Object.values(params).join(' ')}` : key),
  useFormatters: () => ({ formatFileSize: (n: number) => `${n} B` }),
}));
vi.mock('@/components/ui/with-tooltip', () => ({ WithTooltip: ({ children }: { children: React.ReactNode }) => children }));
vi.mock('@/lib/api', () => ({ workspaceApi: {
  getChannelParticipants: vi.fn(), getAgentCatalogDetail: vi.fn(), updateThreadAgentRuntime: vi.fn(),
  isConfigured: () => true, currentWorkspaceId: () => 'workspace',
} }));
vi.mock('@/lib/openagents-auth-context', () => ({ useOpenAgentsAuth: () => ({ idToken: 'id' }) }));
vi.stubGlobal('React', React);
vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);

const agents = ['claude', 'codex'].map(agentName => ({ agentName, agentType: agentName, status: 'online', role: 'worker', model: null }) as WorkspaceAgent);
const catalogs: Record<string, unknown> = {
  claude: { models: [
    { id: 'claude-opus-5', label: 'Opus 5', efforts: ['low', 'high'] },
    { id: 'opus', label: 'Opus 5.6', efforts: ['low', 'high', 'xhigh'] },
    { id: 'haiku', label: 'Haiku', efforts: [] },
  ] },
  codex: { models: [{ id: 'gpt', label: 'GPT', efforts: ['low', 'ultra'] }, { id: 'gpt-image', category: 'image' }] },
};
let root: Root;
const send = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(workspaceApi.getChannelParticipants).mockResolvedValue({
    channel: 'thread', humans: [], agents: [
      { agent_name: 'claude', request_access: 'yes', runtime_settings: { model: 'claude-opus-5', reasoning_effort: 'high' } },
      { agent_name: 'codex', request_access: 'yes', runtime_settings: { model: null, reasoning_effort: null } },
    ],
  } as unknown as Awaited<ReturnType<typeof workspaceApi.getChannelParticipants>>);
  vi.mocked(workspaceApi.getAgentCatalogDetail).mockImplementation(async type => catalogs[type] as never);
  vi.mocked(workspaceApi.updateThreadAgentRuntime).mockImplementation(async (_channel, _agent, settings) => settings);
  const host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ''; });

const textarea = () => document.querySelector('textarea')!;
const rows = () => [...document.querySelectorAll('[data-model-menu] [data-active]')].map(row => row.textContent);
async function type(text: string, conversationId = 'thread') {
  await act(async () => root.render(React.createElement(ChatInput, { conversationId, onSend: send, agents })));
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea(), text);
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const press = (key: string) => act(async () => { textarea().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });

it('walks from / to agent, model and effort with the keyboard', async () => {
  await type('/');
  await press('Enter');
  expect(textarea().value).toBe('/model ');
  expect(rows()).toHaveLength(2);
  await press('ArrowDown'); await press('Enter');
  expect(textarea().value).toBe('/model @codex ');
  expect(rows()).toHaveLength(2); // the default and GPT, not the image model
  await press('ArrowDown'); await press('Enter');
  await press('ArrowDown'); await press('ArrowDown'); await press('Enter');
  expect(workspaceApi.updateThreadAgentRuntime).toHaveBeenCalledWith('thread', 'codex', { model: 'gpt', reasoning_effort: 'ultra' });
  expect(textarea().value).toBe('');
  expect(send).not.toHaveBeenCalled();
});

it('opens on the agents as soon as /model is typed and steps back a level at a time', async () => {
  await type('/model');
  expect(rows()[0]).toContain('claude');
  await press('Enter'); await press('ArrowDown'); await press('Enter');
  expect(textarea().value).toBe('/model @claude claude-opus-5 ');
  await press('Backspace');
  expect(textarea().value).toBe('/model @claude ');
  await press('Backspace');
  expect(textarea().value).toBe('/model ');
});

it('opens on the models when the thread has one agent', async () => {
  vi.mocked(workspaceApi.getChannelParticipants).mockResolvedValue({ channel: 'thread', humans: [], agents: [
    { agent_name: 'claude', request_access: 'yes', runtime_settings: { model: null, reasoning_effort: null } },
  ] } as unknown as Awaited<ReturnType<typeof workspaceApi.getChannelParticipants>>);
  await type('/model');
  expect(rows()).toHaveLength(4);
  await press('ArrowDown'); await press('Enter'); await press('Enter');
  expect(workspaceApi.updateThreadAgentRuntime).toHaveBeenCalledWith('thread', 'claude', { model: 'claude-opus-5', reasoning_effort: null });
});

it('runs a command typed in one go', async () => {
  await type('/model @claude opus high');
  await press('Enter');
  expect(workspaceApi.updateThreadAgentRuntime).toHaveBeenCalledWith('thread', 'claude', { model: 'opus', reasoning_effort: 'high' });
});

it('puts a whole model id first and keeps the effort only where the model has it', async () => {
  await type('/model @claude opus');
  expect(rows()[0]).toContain('Opus 5.6');
  await type('/model @claude opus '); await press('Enter');
  expect(workspaceApi.updateThreadAgentRuntime).toHaveBeenLastCalledWith('thread', 'claude', { model: 'opus', reasoning_effort: 'high' });
  await type('/model @claude haiku '); await press('Enter');
  expect(workspaceApi.updateThreadAgentRuntime).toHaveBeenLastCalledWith('thread', 'claude', { model: 'haiku', reasoning_effort: null });
});

it('neither saves nor sends a command that matches nothing', async () => {
  for (const text of ['/model @nobody opus', '/model @claude gpt ', '/model @claude opus ultra']) {
    await type(text); await press('Enter');
    expect(textarea().value).toBe(text);
  }
  expect(workspaceApi.updateThreadAgentRuntime).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

it('keeps the command when saving fails', async () => {
  vi.mocked(workspaceApi.updateThreadAgentRuntime).mockRejectedValue(new Error('no'));
  await type('/model @claude opus high'); await press('Enter');
  expect(textarea().value).toBe('/model @claude opus high');
});

it('sends other messages as before', async () => {
  for (const text of ['/models are fun', 'see /model', '/home/tim/work']) {
    await type(text); await press('Enter');
    expect(send).toHaveBeenLastCalledWith(text, [], [], []);
  }
});

it('shows usage and time to reset for the agents in the thread only', async () => {
  const now = Date.now() / 1000;
  const withUsage = agents.map(agent => ({ ...agent, usageLimits: { checked_at: now, windows: [
    { minutes: 300, used_percent: 91, resets_at: now + 7500 },
    { minutes: 10080, used_percent: 24, resets_at: now - 5 },
  ] } }));
  await act(async () => root.render(React.createElement(AgentUsageStrip, { agents: withUsage, participants: ['codex'] })));
  const text = document.querySelector('[data-agent-usage]')!.textContent!;
  expect(text).toContain('codex'); expect(text).not.toContain('claude');
  expect(text).toMatch(/5hplanUsage\.left 9planUsage\.resetsIn 2h 5m/);
  expect(text).toContain('7dplanUsage.reset'); expect(text).not.toContain('left 76');
});

it('formats the time left', () => {
  expect([20, 3600, 7500, 86400, 190800].map(compactDuration)).toEqual(['1m', '1h', '2h 5m', '1d', '2d 5h']);
});
