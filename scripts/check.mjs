import { spawn } from 'node:child_process';

const run = cmd => new Promise(done => spawn(cmd, { shell: true, stdio: 'inherit' }).on('close', done));
const codes = await Promise.all([run('npx tsc --noEmit'), run('npx vitest run')]);
process.exit(codes.some(c => c !== 0) ? 1 : 0);
