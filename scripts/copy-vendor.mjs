import { copyFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/mqtt/dist/mqtt.min.js');
const dest = resolve(root, 'vendor/mqtt.min.js');
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log(`vendored mqtt.min.js (${statSync(dest).size} bytes)`);
