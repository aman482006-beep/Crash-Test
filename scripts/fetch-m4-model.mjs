import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_URL = 'https://raw.githubusercontent.com/lukaizj/car-mod-saas/2a4cbf3b06769d7dff84bfdd3d1f445ef672be1a/public/models/bmw-m4.web.glb';
const EXPECTED_SHA256 = '1a072ff0aee180b1c13d60c0ae47c93e7c151240c532b60101449a651531b3e1';
const EXPECTED_BYTES = 3_886_832;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = resolve(ROOT, 'public/models/bmw-m4.web.glb');

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

try {
  const existing = await readFile(TARGET);
  if (existing.byteLength === EXPECTED_BYTES && sha256(existing) === EXPECTED_SHA256) {
    console.log('BMW M4 model already present and checksum verified.');
    process.exit(0);
  }
} catch {
  // Clean checkout: fetch the pinned model below.
}

let response;
let lastDownloadFailure = 'unknown network error';
const transientStatuses = new Set([408, 429, 500, 502, 503, 504]);
for (let attempt = 1; attempt <= 4; attempt++) {
  try {
    const candidate = await fetch(MODEL_URL, { redirect: 'follow', signal: AbortSignal.timeout(30000) });
    if (candidate.ok) {
      response = candidate;
      break;
    }
    lastDownloadFailure = 'HTTP ' + candidate.status;
    if (!transientStatuses.has(candidate.status)) {
      throw new Error('BMW M4 model download failed with non-retryable ' + lastDownloadFailure);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('non-retryable')) throw error;
    lastDownloadFailure = error instanceof Error ? error.message : String(error);
  }
  if (attempt < 4) {
    const delayMs = 500 * (2 ** (attempt - 1));
    console.warn('BMW M4 model download attempt ' + attempt + ' failed (' + lastDownloadFailure + '); retrying in ' + delayMs + 'ms.');
    await new Promise(resolve => setTimeout(resolve, delayMs));
  }
}
if (!response) throw new Error('BMW M4 model download failed after 4 attempts: ' + lastDownloadFailure);
const model = Buffer.from(await response.arrayBuffer());
if (model.byteLength !== EXPECTED_BYTES) throw new Error('BMW M4 model size mismatch: ' + model.byteLength);
const actualHash = sha256(model);
if (actualHash !== EXPECTED_SHA256) throw new Error('BMW M4 model checksum mismatch: ' + actualHash);
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, model);
console.log('Downloaded and verified BMW M4 web model (' + model.byteLength + ' bytes).');
