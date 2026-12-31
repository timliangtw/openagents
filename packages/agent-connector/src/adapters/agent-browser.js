'use strict';

const fs = require('node:fs');
const path = require('node:path');

/** Only a device that opts in can attach a signed-in browser. */
async function browserMode(adapter, channel) {
  if (adapter.agentEnv?.OPENAGENTS_LOCAL_BROWSER_ENABLED !== '1') return null;
  if (adapter._effectiveMode(channel) === 'guest') return 'workspace';
  try {
    const settings = await adapter.client.getAgentBrowserSettings(adapter.workspaceId, adapter.agentName, adapter.token);
    return settings.mode === 'chrome' ? 'chrome' : 'workspace';
  } catch (error) {
    if (error.status !== 404) adapter._log('Could not load browser settings; using the Workspace browser.', 'warn');
    return 'workspace';
  }
}

function codexBrowserArgs(env) {
  const entry = env.OPENAGENTS_PLAYWRIGHT_MCP;
  if (!entry || !path.isAbsolute(entry) || !fs.existsSync(entry)) {
    throw new Error('Local Chrome requires a Playwright MCP executable on this device. Set OPENAGENTS_PLAYWRIGHT_MCP to its absolute CLI path.');
  }
  const key = 'mcp_servers.openagents_local_browser';
  const args = [entry, '--extension'];
  if (env.OPENAGENTS_CHROME_PROFILE) args.push('--profile-dir-name', env.OPENAGENTS_CHROME_PROFILE);
  return [
    '-c', `${key}.command=${JSON.stringify(process.execPath)}`,
    '-c', `${key}.args=${JSON.stringify(args)}`,
  ];
}

module.exports = { browserMode, codexBrowserArgs };
