import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const wasmSrcDir = path.join(
  rootDir,
  'client',
  'node_modules',
  '@mediapipe',
  'tasks-vision',
  'wasm'
);
const wasmDestDir = path.join(rootDir, 'client', 'public', 'wasm');

const modelUrl =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const modelDestDir = path.join(rootDir, 'client', 'public', 'models');
const modelDestPath = path.join(modelDestDir, 'face_landmarker.task');

function copyWasmFiles() {
  if (!fs.existsSync(wasmSrcDir)) {
    throw new Error(
      `MediaPipe WASM directory not found at ${wasmSrcDir}. Please run "npm install --prefix client" first.`
    );
  }
  fs.mkdirSync(wasmDestDir, { recursive: true });
  const entries = fs.readdirSync(wasmSrcDir);
  let copied = 0;
  for (const entry of entries) {
    const src = path.join(wasmSrcDir, entry);
    const dest = path.join(wasmDestDir, entry);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dest);
      copied += 1;
    }
  }
  console.log(`[setup-assets] Copied ${copied} MediaPipe WASM files -> ${wasmDestDir}`);
}

async function downloadModel() {
  fs.mkdirSync(modelDestDir, { recursive: true });
  if (fs.existsSync(modelDestPath)) {
    const size = fs.statSync(modelDestPath).size;
    if (size > 1_000_000) {
      console.log(
        `[setup-assets] face_landmarker.task already present (${(size / 1024 / 1024).toFixed(2)} MB), skipping download.`
      );
      return;
    }
    console.log('[setup-assets] Existing model file looks incomplete, re-downloading...');
  }

  console.log(`[setup-assets] Downloading face_landmarker.task from ${modelUrl} ...`);
  const res = await fetch(modelUrl);
  if (!res.ok) {
    throw new Error(`Failed to download face_landmarker.task: HTTP ${res.status} ${res.statusText}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.byteLength <= 1_000_000) {
    throw new Error(`Downloaded model file is unexpectedly small (${buffer.byteLength} bytes).`);
  }
  fs.writeFileSync(modelDestPath, buffer);
  console.log(
    `[setup-assets] Saved face_landmarker.task (${(buffer.byteLength / 1024 / 1024).toFixed(2)} MB) -> ${modelDestPath}`
  );
}

async function main() {
  copyWasmFiles();
  await downloadModel();
  console.log('[setup-assets] Done.');
}

main().catch((err) => {
  console.error('[setup-assets] ERROR:', err);
  process.exit(1);
});
