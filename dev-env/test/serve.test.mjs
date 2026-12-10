import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const serverScript = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../src/server/serve.mjs'
);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, child) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error('server exited before /health answered');
    }
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // The server is still binding.
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
  }
  throw new Error('timed out waiting for /health');
}

test('static files answer a full GET, a byte range, and an unsatisfiable range', async () => {
  const corpus = fs.mkdtempSync(path.join(os.tmpdir(), 'org-dev-env-serve-'));
  fs.mkdirSync(path.join(corpus, 'media'));
  const payload = Buffer.from('abcdefghijklmnopqrstuvwxyz');
  fs.writeFileSync(path.join(corpus, 'media', 'tone.wav'), payload);
  fs.writeFileSync(
    path.join(corpus, 'manifest.json'),
    JSON.stringify({ feeds: [], seed: 1, size: 'tiny' })
  );
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [serverScript], {
    env: {
      ...process.env,
      DEV_ENV_CORPUS_DIR: corpus,
      DEV_ENV_PORT: String(port),
    },
    stdio: 'ignore',
  });

  try {
    await waitForHealth(baseUrl, child);

    const full = await fetch(`${baseUrl}/media/tone.wav`);
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.equal(Buffer.from(await full.arrayBuffer()).toString(), payload.toString());

    const slice = await fetch(`${baseUrl}/media/tone.wav`, {
      headers: { Range: 'bytes=0-3' },
    });
    assert.equal(slice.status, 206);
    assert.equal(slice.headers.get('content-range'), `bytes 0-3/${payload.length}`);
    assert.equal(slice.headers.get('content-length'), '4');
    assert.equal(Buffer.from(await slice.arrayBuffer()).toString(), 'abcd');

    const unsatisfiable = await fetch(`${baseUrl}/media/tone.wav`, {
      headers: { Range: 'bytes=100-200' },
    });
    assert.equal(unsatisfiable.status, 416);
    assert.equal(unsatisfiable.headers.get('content-range'), `bytes */${payload.length}`);
  } finally {
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      if (child.exitCode !== null) {
        resolve();
        return;
      }
      child.on('exit', resolve);
    });
    fs.rmSync(corpus, { recursive: true, force: true });
  }
});
