/**
 * Shared harness for the frontend test suites.
 *
 * Boots the real Express API (server/src/server.js) as a child process, waits
 * for /health, installs the browser globals js/api.js needs (localStorage,
 * window, location) and returns the live API client.
 *
 * Requires a migrated database:  cd server && npx prisma migrate deploy
 */
'use strict';

const { spawn, execFileSync } = require('child_process');
const path = require('path');

const SERVER_DIR = path.join(__dirname, '..', 'server');
const PORT = Number(process.env.TEST_API_PORT || 5099);
const BASE_URL = `http://127.0.0.1:${PORT}/api/v1`;

const store = {};

function installBrowserStubs() {
  global.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  global.window = global;
  global.location = {
    href: `http://127.0.0.1:${PORT}/student/dashboard.html`,
    pathname: '/student/dashboard.html',
    search: '',
    assign(h) { this.href = h; },
    replace(h) { this.href = h; }
  };
  return store;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHealth(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/health`);
      const body = await res.json();
      if (res.ok && body.data && body.data.database === 'up') return true;
      lastError = new Error(`health returned ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await sleep(250);
  }
  throw new Error(`API did not become healthy in ${timeoutMs}ms: ${lastError && lastError.message}`);
}

/** Re-seed so every run starts from the same demo world. */
function seedDatabase() {
  try {
    execFileSync(process.execPath, ['prisma/seed.js'], {
      cwd: SERVER_DIR,
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: 'development' }
    });
  } catch (err) {
    const detail = (err.stderr && err.stderr.toString()) || err.message;
    throw new Error(
      'Could not seed the database. Run `cd server && npx prisma migrate deploy` first.\n' + detail
    );
  }
}

async function startServer({ seed = true } = {}) {
  if (seed) seedDatabase();

  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: SERVER_DIR,
    env: { ...process.env, PORT: String(PORT), NODE_ENV: 'development', LOG_LEVEL: 'silent' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });

  try {
    await waitForHealth();
  } catch (err) {
    child.kill('SIGKILL');
    throw new Error(`${err.message}\nServer stderr:\n${stderr}`);
  }

  return child;
}

function stopServer(child) {
  return new Promise((resolve) => {
    if (!child || child.killed) return resolve();
    child.once('exit', () => resolve());
    child.kill('SIGTERM');
    setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      resolve();
    }, 5000).unref();
  });
}

/** Load config.js + api.js with the API pointed at the test server. */
function loadApiClient() {
  const configPath = path.join(__dirname, '..', 'js', 'config.js');
  const apiPath = path.join(__dirname, '..', 'js', 'api.js');

  delete require.cache[require.resolve(configPath)];
  delete require.cache[require.resolve(apiPath)];

  global.CONFIG = require(configPath);
  global.CONFIG.API_BASE_URL = BASE_URL;

  const { API } = require(apiPath);
  global.API = API;
  return API;
}

module.exports = {
  BASE_URL,
  PORT,
  store,
  sleep,
  installBrowserStubs,
  startServer,
  stopServer,
  loadApiClient,
  seedDatabase
};
