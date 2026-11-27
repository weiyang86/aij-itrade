import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const child = spawnSync(process.execPath, ['--test', '-r', 'ts-node/register', 'apps/api/src/plugins/aij-notification/smtp/smtp-notification-provider.test.ts'], {
  cwd: process.cwd(), env: { ...process.env, TS_NODE_PROJECT: resolve('apps/api/src/plugins/aij-notification/smtp/tsconfig.json') }, stdio: 'inherit'
});
process.exitCode = child.status ?? 1;
