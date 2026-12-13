// Integration test: builds and starts the real Next.js app against a local mock of
// Supabase (Auth + PostgREST) and checks that GET /api/advertising/orders returns fresh
// data on every request (no Data Cache), including the getUser(token) validation.
//
// Run with: npm run test:cache   (slow: performs a production build in a temp copy,
// so it never touches the developer's .next directory). Not part of `npm test`.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const USER_ID = '0ef4a235-d283-4602-89c5-1ed7144078b7';

const hits = { auth: 0, orders: 0, campaigns: 0 };
let orderRows = [];
let upstream;
let nextProcess;
let workDir;
let appPort;
let nextLog = '';

const makeOrder = (id, createdAt, status) => ({
  id,
  campaign_id: `campaign-${id}`,
  package_id: 'in_app_banner',
  client_type: 'salon_w_aplikacji',
  duration_days: 7,
  amount_net_minor: 10000,
  amount_total_minor: 12300,
  currency: 'PLN',
  status,
  stripe_checkout_session_id: null,
  paid_at: status === 'paid' ? createdAt : null,
  created_at: createdAt,
});

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });

async function startUpstream() {
  upstream = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    res.setHeader('content-type', 'application/json');
    if (url.pathname === '/auth/v1/user') {
      hits.auth += 1;
      return res.end(JSON.stringify({
        id: USER_ID, aud: 'authenticated', role: 'authenticated', email: 'owner@example.test',
        app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z',
      }));
    }
    if (url.pathname === '/rest/v1/ad_orders') {
      hits.orders += 1;
      assert.equal(url.searchParams.get('advertiser_user_id'), `eq.${USER_ID}`);
      return res.end(JSON.stringify(orderRows));
    }
    if (url.pathname === '/rest/v1/ad_campaigns') {
      hits.campaigns += 1;
      return res.end(JSON.stringify(orderRows.map((o) => ({
        id: o.campaign_id, title: 'Test lumar', placement: 'salon_catalog',
        placement_slot: 'featured_profile', status: 'pending_review',
        starts_at: null, ends_at: null, created_at: o.created_at,
      }))));
    }
    res.statusCode = 404;
    res.end('{}');
  });
  await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
  return upstream.address().port;
}

function prepareAppCopy() {
  workDir = mkdtempSync(path.join(tmpdir(), 'lumar-orders-cache-'));
  const skip = new Set(['node_modules', '.next', '.git', 'tests', 'supabase', 'docs', 'scripts']);
  const trackedRaw = execFileSync('git', ['ls-files', '-z'], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
  const trackedFiles = new Set();
  const trackedDirs = new Set();

  for (const entry of trackedRaw.split('\0')) {
    if (!entry) continue;
    const relFile = entry.split('/').join(path.sep);
    trackedFiles.add(relFile);
    let dir = path.dirname(relFile);
    while (dir && dir !== '.') {
      trackedDirs.add(dir);
      dir = path.dirname(dir);
    }
  }

  const isBlockedEnvFile = (filePath) => {
    const base = path.basename(filePath);
    return base === '.env.local' || /^\.env\..*\.local$/.test(base);
  };

  cpSync(repoRoot, workDir, {
    recursive: true,
    filter: (source) => {
      const rel = path.relative(repoRoot, source);
      if (!rel) return true;
      if (skip.has(rel.split(path.sep)[0])) return false;
      if (isBlockedEnvFile(rel)) return false;
      return trackedDirs.has(rel) || trackedFiles.has(rel);
    },
  });
  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  symlinkSync(path.join(repoRoot, 'node_modules'), path.join(workDir, 'node_modules'), linkType);
}

async function waitForServer(port) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${port}/`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error(`Next server did not start. Log:\n${nextLog}`);
}

const getOrders = async () => {
  const response = await fetch(`http://127.0.0.1:${appPort}/api/advertising/orders`, {
    headers: { authorization: 'Bearer test-user-token' },
  });
  return { status: response.status, body: await response.json() };
};

before(async () => {
  assert.ok(existsSync(path.join(repoRoot, 'node_modules', 'next')), 'run npm ci first');
  const upstreamPort = await startUpstream();
  const env = {
    ...process.env,
    NODE_ENV: 'production',
    NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${upstreamPort}`,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key',
    NEXT_TELEMETRY_DISABLED: '1',
  };
  delete env.LUMAR_PLATFORM_ADMIN_USER_IDS;

  prepareAppCopy();
  const nextBin = path.join(repoRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const build = spawnSync(process.execPath, [nextBin, 'build'], { cwd: workDir, env, encoding: 'utf8' });
  assert.equal(build.status, 0, `next build failed:\n${build.stdout}\n${build.stderr}`);

  appPort = await freePort();
  nextProcess = spawn(process.execPath, [nextBin, 'start', '-p', String(appPort)], { cwd: workDir, env });
  nextProcess.stdout.on('data', (chunk) => { nextLog += chunk; });
  nextProcess.stderr.on('data', (chunk) => { nextLog += chunk; });
  await waitForServer(appPort);
}, { timeout: 300_000 });



after(async () => {
  let cleanupError = null;
  let nextClosed = false;
  let upstreamClosed = false;

  const isProcessRunning = (proc) =>
    Boolean(proc && proc.exitCode === null && proc.signalCode === null);

  const waitForProcessExit = (proc, timeoutMs) =>
    new Promise((resolve) => {
      if (!isProcessRunning(proc)) {
        resolve(true);
        return;
      }

      let settled = false;
      let timerId = null;

      const finish = (exited) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        proc.removeListener('exit', onExit);
        resolve(exited);
      };

      const onExit = () => finish(true);

      timerId = setTimeout(() => {
        finish(!isProcessRunning(proc));
      }, timeoutMs);

      proc.once('exit', onExit);

      if (!isProcessRunning(proc)) finish(true);
    });

  const closeUpstreamAsync = (server, timeoutMs = 3000) => {
    if (!server || typeof server.close !== 'function') {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let settled = false;
      let timerId = null;

      const finish = (closedCleanly, err = null) => {
        if (settled) return;
        settled = true;
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
        if (err && err.code !== 'ERR_SERVER_NOT_RUNNING' && !cleanupError) {
          cleanupError = err;
        }
        resolve(closedCleanly);
      };

      timerId = setTimeout(() => finish(false), timeoutMs);

      try {
        server.close((err) => {
          if (!err || err.code === 'ERR_SERVER_NOT_RUNNING') {
            finish(true);
          } else {
            finish(false, err);
          }
        });
        server.closeAllConnections?.();
      } catch (err) {
        if (err?.code === 'ERR_SERVER_NOT_RUNNING') {
          finish(true);
        } else {
          finish(false, err);
        }
      }
    });
  };

  try {
    if (!isProcessRunning(nextProcess)) {
      nextClosed = true;
    } else if (process.platform === 'win32') {
      const pid = nextProcess.pid;

      if (!pid) {
        cleanupError = new Error(
          'Cleanup aborted: nextProcess has no PID on Windows while still running.'
        );
      } else {
        const exitPromise = waitForProcessExit(nextProcess, 3000);
        const killResult = spawnSync(
          'taskkill',
          ['/PID', String(pid), '/T', '/F'],
          { stdio: 'ignore' }
        );

        await exitPromise;

        if (!isProcessRunning(nextProcess)) {
          nextClosed = true;
        } else {
          const detail = killResult.error
            ? `taskkill error: ${killResult.error.message}`
            : `taskkill status: ${killResult.status ?? 'unknown'}`;

          cleanupError = new Error(
            `Cleanup aborted: nextProcess did not exit within 3000ms (${detail}).`
          );
        }
      }
    } else {
      try {
        if (isProcessRunning(nextProcess)) {
          nextProcess.kill('SIGTERM');
        }
      } catch (err) {
        if (err?.code !== 'ESRCH') cleanupError = err;
      }

      if (!cleanupError) {
        await waitForProcessExit(nextProcess, 3000);
      }

      if (!cleanupError && isProcessRunning(nextProcess)) {
        try {
          nextProcess.kill('SIGKILL');
        } catch (err) {
          if (err?.code !== 'ESRCH') cleanupError = err;
        }

        if (!cleanupError) {
          await waitForProcessExit(nextProcess, 2000);
        }
      }

      if (!cleanupError) {
        if (isProcessRunning(nextProcess)) {
          cleanupError = new Error(
            'Cleanup aborted: nextProcess did not exit after SIGTERM/SIGKILL.'
          );
        } else {
          nextClosed = true;
        }
      }
    }
  } catch (err) {
    if (!cleanupError) cleanupError = err;
  } finally {
    upstreamClosed = await closeUpstreamAsync(upstream, 3000);

    if (!upstreamClosed && !cleanupError) {
      cleanupError = new Error(
        'Cleanup aborted: upstream server did not close within 3000ms.'
      );
    }
  }

  if (!cleanupError && nextClosed && upstreamClosed && workDir) {
    const junctionPath = path.join(workDir, 'node_modules');

    try {
      rmSync(junctionPath, { force: true });
    } catch (err) {
      if (err?.code !== 'ENOENT') throw err;
    }

    rmSync(workDir, {
      recursive: true,
      force: true,
      maxRetries: 3,
      retryDelay: 100,
    });
  }

  if (cleanupError) throw cleanupError;
});


test('a newly created order is returned by the very next request (no Data Cache)', async () => {
  orderRows = [makeOrder('9d0e1399-old', '2026-11-28T12:12:30Z', 'pending')];

  const first = await getOrders();
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.orders.map((order) => order.id), ['9d0e1399-old']);

  // The new (paid) order appears in the database after the first request.
  orderRows = [makeOrder('3f26879d-new', '2026-11-30T11:42:01Z', 'paid'), ...orderRows];

  const second = await getOrders();
  assert.equal(second.status, 200);
  assert.deepEqual(
    second.body.orders.map((order) => order.id),
    ['3f26879d-new', '9d0e1399-old'],
    'the new order must be listed on the next request',
  );
  assert.equal(second.body.orders[0].paymentStatus, 'paid');
});

test('every request validates the token and queries the database (nothing served from cache)', async () => {
  const before = { ...hits };
  await getOrders();
  await getOrders();
  assert.equal(hits.auth - before.auth, 2, 'getUser(token) must reach Supabase Auth on every request');
  assert.equal(hits.orders - before.orders, 2, 'ad_orders must be queried on every request');
  assert.equal(hits.campaigns - before.campaigns, 2, 'ad_campaigns must be queried on every request');
});
