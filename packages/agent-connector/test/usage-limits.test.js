'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const BaseAdapter = require('../src/adapters/base');
const { CODEX_USAGE, askCli, claudeUsage, codexUsage } = require('../src/usage-limits');

const cli = script => spawn(process.execPath, ['-e', script], { stdio: ['pipe', 'pipe', 'ignore'] });

test('both CLIs report the same window shape', () => {
  assert.deepEqual(claudeUsage({ rate_limits_available: true, rate_limits: {
    five_hour: { utilization: 16, resets_at: '2026-12-30T10:30:00+00:00' }, seven_day: { utilization: 0, resets_at: null },
  } }), [{ minutes: 300, used_percent: 16, resets_at: 1798626600 }, { minutes: 10080, used_percent: 0, resets_at: null }]);
  assert.deepEqual(codexUsage({ rateLimits: {
    primary: { usedPercent: 91, windowDurationMins: 300, resetsAt: 1798632156 }, secondary: null,
  } }), [{ minutes: 300, used_percent: 91, resets_at: 1798632156 }]);
});

test('an account without plan limits is empty, a failed lookup is an error', () => {
  assert.deepEqual(claudeUsage({ rate_limits_available: false, rate_limits: null }), []);
  assert.throws(() => claudeUsage({ rate_limits_available: true, rate_limits: null }));
});

test('the answer is found among other output and the process is ended', async () => {
  const proc = cli(`console.log('noise'); console.log('{"id":1,"result":{}}');
    console.log(JSON.stringify({id:2,result:{rateLimits:{primary:{usedPercent:5,windowDurationMins:300,resetsAt:9}}}}));
    setInterval(() => {}, 1000)`);
  const closed = new Promise(resolve => proc.on('close', resolve));
  assert.deepEqual(await askCli(proc, CODEX_USAGE), [{ minutes: 300, used_percent: 5, resets_at: 9 }]);
  await closed;
});

test('a CLI that exits, refuses or stays silent is an error', async () => {
  await assert.rejects(askCli(cli('process.exit(3)'), CODEX_USAGE), /exited \(3\)/);
  await assert.rejects(askCli(cli(`console.log('{"id":2,"error":{"message":"signed out"}}'); setInterval(() => {}, 1000)`), CODEX_USAGE), /signed out/);
  await assert.rejects(askCli(cli('setInterval(() => {}, 1000)'), CODEX_USAGE, 50), /timed out/);
});

test('a failed read keeps the last usage for the heartbeat', async () => {
  const adapter = new BaseAdapter({ workspaceId: 'w', agentName: 'codex', agentType: 'codex' });
  adapter._log = () => {};
  assert.equal('usage_limits' in adapter.presenceFields(), false);
  adapter.readUsageLimits = async () => [{ minutes: 300, used_percent: 5, resets_at: 9 }];
  await adapter._refreshUsageLimits();
  const { usage_limits: reported } = adapter.presenceFields();
  assert.equal(reported.windows[0].used_percent, 5);
  adapter.readUsageLimits = async () => { throw new Error('offline'); };
  await adapter._refreshUsageLimits();
  assert.equal(adapter.presenceFields().usage_limits, reported);
});
