import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Run a standalone copy outside the checkout: no node_modules or user history.
const windows = process.platform === 'win32';
const name = windows ? 'sikill.exe' : 'sikill';
const target = Bun.argv[2];
if (target) {
  const os = windows ? 'windows' : process.platform === 'darwin' ? 'macos' : process.platform;
  const libc = process.platform === 'linux' ? (await Bun.file('/etc/alpine-release').exists() ? '-musl' : '-gnu') : '';
  assert.equal(target, `${os}-${process.arch}${libc}`, 'The artifact must match its native runner');
}
const notices = await readdir('dist/licenses');
assert(notices.includes('LICENSE-OPENTUI') && notices.some(n => n.startsWith('LICENSE') && n !== 'LICENSE-OPENTUI'));
assert.equal(await Bun.file('dist/LICENSE').text(), await Bun.file('LICENSE').text());
const dir = await mkdtemp(join(tmpdir(), 'sikill smoke '));
const binary = join(dir, name);
const sessions = join(dir, 'sessions');
const skills = join(dir, 'skills');
const inputs = ['--sessions', sessions, '--skills', skills, '--db', join(dir, 'stats.sqlite')];

function run(...args: string[]) {
  const result = Bun.spawnSync([binary, ...args], { cwd: dir, timeout: 15_000 });
  assert.equal(result.exitCode, 0, result.stderr.toString());
  return result.stdout.toString();
}

async function checkTerminal(cols: number, rows: number) {
  let output = '';
  let quit = false;
  const proc = Bun.spawn([binary, ...inputs, '--no-motion'], {
    cwd: dir, env: { ...process.env, TERM: 'xterm-256color' }, timeout: 15_000, killSignal: 'SIGKILL',
    terminal: {
      cols, rows,
      data(terminal, chunk) {
        output += Buffer.from(chunk).toString();
        if (!quit && Bun.stripANSI(output).includes('audit')) {
          quit = true;
          terminal.write('q');
        }
      },
    },
  });
  const code = await proc.exited;
  proc.terminal?.close();
  assert(quit && code === 0, `Dashboard ${cols}x${rows}: ${Bun.stripANSI(output).slice(-1000)}`);
  console.log(`Dashboard ${cols}x${rows}: rendered audit and quit`);
}

try {
  await copyFile(join('dist', name), binary);
  const source = Bun.spawnSync([process.execPath, 'src/cli.ts', '--help']);
  assert.equal(source.exitCode, 0, source.stderr.toString());
  assert.equal(run('--help'), source.stdout.toString());
  await mkdir(sessions);
  for (const skill of ['audit', 'format']) {
    await mkdir(join(skills, skill), { recursive: true });
    await writeFile(join(skills, skill, 'SKILL.md'), `# ${skill}`);
  }
  const timestamp = new Date().toISOString();
  const records = [
    { type: 'session', id: 'demo', cwd: '/example/demo', timestamp },
    {
      type: 'custom_message', customType: 'skill-prompt', attribution: 'user', id: 'one', parentId: null,
      timestamp, display: true, content: 'Review the example.', details: { name: 'audit', path: join(skills, 'audit', 'SKILL.md') }
    },
  ];
  await writeFile(join(sessions, 'demo.jsonl'), records.map(row => JSON.stringify(row)).join('\n'));
  for (const agent of ['omp', 'warp']) {
    const args = agent === 'omp' ? inputs : [...inputs, '--agent', agent];
    const report = JSON.parse(run(...args, '--json'));
    assert.equal(report.warnings, 0);
    assert.equal(report.main[0].name, 'audit');
    assert.deepEqual(report.main[0].refs, [agent === 'omp' ? 'demo' : 'warp:demo']);
    assert.equal(report.unused[0].name, 'format');
    const [status] = JSON.parse(run(...args, '--agents', '--json'));
    assert.deepEqual([status.id, status.status, status.sessions, status.loads], [agent, 'observed', 1, 1]);
  }
  console.log(`${process.platform} ${process.arch}: CLI help, SQLite cache, OMP and Warp imports passed`);
  // Bun's PTY API is POSIX-only. The renderer tests also run on Windows.
  if (!windows) {
    await checkTerminal(80, 24);
    await checkTerminal(36, 11);
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
