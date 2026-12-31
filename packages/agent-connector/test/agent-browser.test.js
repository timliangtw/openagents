'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { browserMode, codexBrowserArgs } = require('../src/adapters/agent-browser');

test('local browser selection requires a device opt-in and excludes shared guests', async () => {
  const adapter = {
    agentEnv: {},
    _effectiveMode: channel => channel === 'shared' ? 'guest' : 'execute',
    client: {
      getAgentBrowserSettings: async () => assert.fail('should not read browser settings'),
    },
  };
  assert.equal(await browserMode(adapter, 'normal'), null);
  adapter.agentEnv.OPENAGENTS_LOCAL_BROWSER_ENABLED = '1';
  assert.equal(await browserMode(adapter, 'shared'), 'workspace');
  adapter.client.getAgentBrowserSettings = async () => ({ mode: 'chrome' });
  assert.equal(await browserMode(adapter, 'normal'), 'chrome');
  adapter.client.getAgentBrowserSettings = async () => { throw Object.assign(new Error('missing route'), { status: 404 }); };
  assert.equal(await browserMode(adapter, 'normal'), 'workspace');
});

test('Codex receives a device-local Playwright MCP program only', () => {
  assert.throws(() => codexBrowserArgs({ OPENAGENTS_PLAYWRIGHT_MCP: 'relative/path' }), /absolute CLI path/);
  const args = codexBrowserArgs({ OPENAGENTS_PLAYWRIGHT_MCP: __filename, OPENAGENTS_CHROME_PROFILE: 'Profile 1' });
  assert.deepEqual(args, [
    '-c', `mcp_servers.openagents_local_browser.command=${JSON.stringify(process.execPath)}`,
    '-c', `mcp_servers.openagents_local_browser.args=${JSON.stringify([__filename, '--extension', '--profile-dir-name', 'Profile 1'])}`,
  ]);
});
