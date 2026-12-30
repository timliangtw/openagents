'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const BaseAdapter = require('../src/adapters/base');

function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'oa-thread-dir-')));
  const originalFlag = process.env.OPENAGENTS_CHANNEL_RUNTIME_SETTINGS;
  process.env.OPENAGENTS_CHANNEL_RUNTIME_SETTINGS = '1';
  t.after(() => {
    if (originalFlag === undefined) delete process.env.OPENAGENTS_CHANNEL_RUNTIME_SETTINGS;
    else process.env.OPENAGENTS_CHANNEL_RUNTIME_SETTINGS = originalFlag;
    fs.rmSync(root, { recursive: true, force: true });
  });
  const folders = Object.fromEntries(['first', 'second'].map(name => {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    return [name, directory];
  }));

  const adapter = new BaseAdapter({
    workspaceId: 'workspace-test', agentName: 'codex', agentType: 'codex', workingDir: root,
  });
  adapter._sessionsFile = path.join(root, 'sessions.json');
  adapter.client = {
    getThreadAgentRuntime: async (_workspace, channel) => ({ working_directory: folders[channel] }),
  };
  return { adapter, folders, root };
}

test('simultaneous channel turns retain independent working directories', async t => {
  const { adapter, folders, root } = setup(t);
  adapter._handleMessage = async ({ sessionId }) => {
    await delay(sessionId === 'first' ? 15 : 3);
    assert.equal(adapter.workingDir, folders[sessionId] || root);
    return adapter.workingDir;
  };
  assert.deepEqual(await Promise.all(['first', 'second', 'default'].map(
    channel => adapter._runThreadMessage(channel, { sessionId: channel }),
  )), [folders.first, folders.second, root]);
  assert.equal(adapter.workingDir, root);
});

test('an unavailable override stops the turn instead of using the agent default', async t => {
  const { adapter, folders, root } = setup(t);
  const missing = path.join(root, 'missing');
  folders.first = missing;
  adapter._handleMessage = () => assert.fail('agent ran in a different directory');
  const errors = [];
  adapter.sendError = async (...args) => errors.push(args);
  await adapter._runThreadMessage('first', { sessionId: 'first' });
  assert.match(errors[0][1], /working directory is unavailable/);
  assert.equal(fs.existsSync(missing), false);
});

test('persisted CLI sessions are tied to the working directory used to start them', async t => {
  const { adapter, folders, root } = setup(t);
  adapter._handleMessage = async () => adapter._rememberSessionDirectory('first', 'session');
  await adapter._runThreadMessage('first', { sessionId: 'first' });
  adapter._sessionDirectories = null;
  adapter._handleMessage = async () => adapter._sessionDirectoryChanged('first', 'session');
  assert.equal(await adapter._runThreadMessage('first', { sessionId: 'first' }), false);
  folders.first = root;
  assert.equal(await adapter._runThreadMessage('first', { sessionId: 'first' }), true);
});
