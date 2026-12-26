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

const response = await fetch(MODEL_URL, { redirect: 'follow' });
if (!response.ok) throw new Error('BMW M4 model download failed: HTTP ' + response.status);
const model = Buffer.from(await response.arrayBuffer());
if (model.byteLength !== EXPECTED_BYTES) throw new Error('BMW M4 model size mismatch: ' + model.byteLength);
const actualHash = sha256(model);
if (actualHash !== EXPECTED_SHA256) throw new Error('BMW M4 model checksum mismatch: ' + actualHash);
await mkdir(dirname(TARGET), { recursive: true });
await writeFile(TARGET, model);
console.log('Downloaded and verified BMW M4 web model (' + model.byteLength + ' bytes).');
