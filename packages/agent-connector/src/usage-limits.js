'use strict';

// Reads the subscription usage windows (5 hours, 7 days) from the agent's own
// CLI. Both CLIs answer locally over stdio: no model turn, no tokens spent.

const READ_TIMEOUT_MS = 30000;

const CLAUDE_USAGE = {
  args: ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--no-session-persistence', '--strict-mcp-config'],
  requests: [{ type: 'control_request', request_id: 'usage', request: { subtype: 'get_usage' } }],
  answer(message) {
    if (message.type !== 'control_response' || message.response?.request_id !== 'usage') return undefined;
    if (message.response.subtype !== 'success') throw new Error(message.response.error || 'usage request refused');
    return claudeUsage(message.response.response);
  },
};

const CODEX_USAGE = {
  args: ['app-server'],
  requests: [
    { id: 1, method: 'initialize', params: { clientInfo: { name: 'openagents-connector', version: '1' } } },
    { method: 'initialized' },
    { id: 2, method: 'account/rateLimits/read' },
  ],
  answer(message) {
    if (message.id !== 2) return undefined;
    if (message.error) throw new Error(message.error.message || 'usage request refused');
    return codexUsage(message.result);
  },
};

function usageWindow(minutes, usedPercent, resetsAt) {
  if (!(minutes > 0) || !Number.isFinite(usedPercent)) return null;
  return {
    minutes,
    used_percent: Math.max(0, Math.min(100, usedPercent)),
    resets_at: Number.isFinite(resetsAt) ? Math.floor(resetsAt) : null,
  };
}

/** Claude Code's get_usage → windows; [] for an account without plan limits. */
function claudeUsage(data) {
  const limits = data?.rate_limits;
  if (!limits) {
    // Unavailable because the lookup failed is not the same as "no limits".
    if (data?.rate_limits_available) throw new Error('usage is temporarily unavailable');
    return [];
  }
  return [[300, limits.five_hour], [10080, limits.seven_day]]
    .map(([minutes, limit]) => limit && usageWindow(minutes, limit.utilization, Date.parse(limit.resets_at) / 1000))
    .filter(Boolean);
}

/** Codex's account/rateLimits/read → windows. */
function codexUsage(data) {
  return [data?.rateLimits?.primary, data?.rateLimits?.secondary]
    .map(limit => limit && usageWindow(limit.windowDurationMins, limit.usedPercent, limit.resetsAt ?? NaN))
    .filter(Boolean);
}

/** Send `requests` to a started CLI and resolve with the first answer; always ends the process. */
function askCli(proc, { requests, answer }, timeoutMs = READ_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    let buffer = '';
    let settled = false;
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { proc.kill(); } catch {}
      settle(value);
    };
    const timer = setTimeout(() => finish(reject, new Error('usage request timed out')), timeoutMs);
    proc.on('error', error => finish(reject, error));
    proc.on('close', code => finish(reject, new Error(`CLI exited (${code}) before reporting usage`)));
    proc.stdin.on('error', () => {});
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', chunk => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        let message;
        try { message = JSON.parse(line); } catch { continue; }
        try {
          const windows = message && answer(message);
          if (windows) return finish(resolve, windows);
        } catch (error) {
          return finish(reject, error);
        }
      }
    });
    for (const request of requests) proc.stdin.write(`${JSON.stringify(request)}\n`);
  });
}

module.exports = { CLAUDE_USAGE, CODEX_USAGE, askCli, claudeUsage, codexUsage };
