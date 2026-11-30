// Starts a real copy of the server as a child process, on its own port and its
// own throwaway database, so test files never touch each other or the
// developer's real DATABASE/catering.sqlite. Shared by both tests/selenium/
// and tests/playwright/.

const { spawn, exec } = require('child_process');
const path = require('path');
const fs = require('fs');

const SERVER_ENTRY = path.join(__dirname, '..', '..', 'API', 'server.js');
const TMP_DIR = path.join(__dirname, '..', '.tmp');

async function waitForReady(baseUrl, proc, timeoutMs) {
  const start = Date.now();
  let lastError;
  while (Date.now() - start < timeoutMs) {
    if (proc.exitCode !== null) {
      throw new Error(`server process exited early (code ${proc.exitCode}). Last output:\n${proc.__output || ''}`);
    }
    try {
      const res = await fetch(`${baseUrl}/api/features`);
      if (res.ok) return;
    } catch (err) {
      lastError = err;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`server did not respond within ${timeoutMs}ms (${lastError}). Output so far:\n${proc.__output || ''}`);
}

function killTree(pid) {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      // plain proc.kill() can leave the HTTP listener bound on Windows; taskkill
      // with /T stops the whole process tree.
      exec(`taskkill /PID ${pid} /T /F`, () => resolve());
    } else {
      try {
        process.kill(pid, 'SIGKILL');
      } catch (err) {
        /* already gone */
      }
      resolve();
    }
  });
}

// name: a short, file-unique string used for the db filename and log prefix.
// port: a port not shared with any other test file (see support/ports.js).
// env: extra environment variables for this particular suite (e.g. CREW_PASSKEY).
// 60s default: generous enough for a one-time security-scan delay the first
// time a freshly installed binary (chromedriver.exe, better-sqlite3's native
// module) runs on a locked-down corporate machine — observed once at ~20s+ on
// a cold run, 1-2s on every run after.
async function startTestServer({ name, port, env = {}, readyTimeoutMs = 60000 }) {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const dbPath = path.join(TMP_DIR, `${name}.sqlite`);
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(dbPath + suffix, { force: true });
  }

  const proc = spawn(
    process.execPath,
    [SERVER_ENTRY],
    {
      cwd: path.join(__dirname, '..', '..'),
      env: {
        ...process.env,
        PORT: String(port),
        HOST: '127.0.0.1',
        DATABASE_PATH: dbPath,
        CREW_PASSKEY: '123490',
        ORDER_RATE_LIMIT: '5000', // tests fire many requests quickly; the real limit is tested separately
        AI_RATE_LIMIT: '5000',
        ...env,
      },
    }
  );
  proc.__output = '';
  proc.stdout.on('data', (chunk) => { proc.__output += chunk; });
  proc.stderr.on('data', (chunk) => { proc.__output += chunk; });

  const baseUrl = `http://127.0.0.1:${port}`;
  await waitForReady(baseUrl, proc, readyTimeoutMs);

  return {
    baseUrl,
    dbPath,
    async stop() {
      await killTree(proc.pid);
      // Windows can take a moment to release the file handle after the process
      // is killed; retry the cleanup instead of treating a transient lock as fatal.
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          for (const suffix of ['', '-wal', '-shm']) {
            fs.rmSync(dbPath + suffix, { force: true });
          }
          return;
        } catch (err) {
          if (err.code !== 'EBUSY' || attempt === 9) throw err;
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
    },
  };
}

module.exports = { startTestServer };
