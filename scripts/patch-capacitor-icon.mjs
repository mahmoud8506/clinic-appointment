// The android project is not in the repo: CI runs `cap add android`, which copies
// Capacitor's own template. So the clinic icon is planted in that template here,
// after install and before the android project is created — the project then
// comes out with the AuraOB icon already in place.
import { cpSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const source = 'resources/auraob-icon/res';
const template = 'node_modules/@capacitor/android/template/app/src/main/res';

if (!existsSync(source)) {
  console.log('[icon] no icon folder, nothing to do');
  process.exit(0);
}
if (!existsSync(template)) {
  console.log('[icon] capacitor template not found at', template);
  process.exit(0);
}

let copied = 0;
for (const folder of readdirSync(source)) {
  const from = join(source, folder);
  if (!statSync(from).isDirectory()) continue;
  const to = join(template, folder);
  cpSync(from, to, { recursive: true });
  copied += readdirSync(from).length;
}
console.log(`[icon] planted ${copied} files into the android template`);
