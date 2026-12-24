// Runs the API (Backend, :4000) and the CRM (Frontend, :5174) together for
// local development. No dependencies — plain child_process — so nothing is
// installed at the repo root and Render's build is unaffected.
//
//   npm run dev          # both
//   npm run dev -- api   # only the API
//   npm run dev -- crm   # only the CRM
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IS_WIN = process.platform === 'win32';

const SERVICES = {
  api: { dir: 'Backend', color: '\x1b[36m' },   // cyan
  crm: { dir: 'Frontend', color: '\x1b[33m' },  // yellow
};
const RESET = '\x1b[0m';

const wanted = process.argv.slice(2).filter((a) => a in SERVICES);
const names = wanted.length ? wanted : Object.keys(SERVICES);

const children = names.map((name) => {
  const { dir, color } = SERVICES[name];
  // Single command string + shell:true: npm is npm.cmd on Windows, and Node 24
  // deprecates passing an args array through a shell.
  const child = spawn('npm run dev', {
    cwd: path.join(ROOT, dir),
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  const tag = `${color}[${name}]${RESET} `;
  const forward = (stream, out) => {
    let buf = '';
    stream.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) out.write(tag + line + '\n');
    });
  };
  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);
  child.on('exit', (code) => {
    process.stdout.write(`${tag}exited with code ${code}\n`);
  });
  return child;
});

function shutdown() {
  for (const child of children) {
    if (child.exitCode !== null) continue;
    // shell:true means cmd.exe → npm → node; /T kills the whole tree on Windows.
    if (IS_WIN) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(0), 500);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.stdout.write(`Starting ${names.join(' + ')} — Ctrl+C stops both.\n`);
