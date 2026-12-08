import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const MAX_STATIC_BYTES = 25 * 1024 * 1024; // 25 MiB per static asset sanity cap

function walkFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

// 1. Enforce Privacy Airlock Boundary: only src/server/ai/* may import @google/genai
const srcFiles = walkFiles(path.join(ROOT, 'src'));
const allowedAiPrefix = path.normalize(path.join(ROOT, 'src', 'server', 'ai')) + path.sep;

for (const file of srcFiles) {
  if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue;
  const content = fs.readFileSync(file, 'utf8');
  if (content.includes('@google/genai') && !path.normalize(file).startsWith(allowedAiPrefix)) {
    console.error(`[PRIVACY_AIRLOCK_VIOLATION] Direct @google/genai import forbidden outside src/server/ai: ${file}`);
    process.exit(1);
  }
}

// 2. Check dist static assets stay strictly <= 25 MiB if dist exists
const distClientDir = path.join(ROOT, 'dist', 'client');
if (fs.existsSync(distClientDir)) {
  for (const file of walkFiles(distClientDir)) {
    const stat = fs.statSync(file);
    if (stat.size > MAX_STATIC_BYTES) {
      console.error(`[ASSET_LIMIT_EXCEEDED] File exceeds 25 MiB static asset cap (${stat.size} bytes): ${file}`);
      process.exit(1);
    }
  }
}

console.log('Architecture & Privacy Airlock boundary checks passed.');
