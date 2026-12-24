// Checks what is committed, not what lies in the folder: a commit that needs an uncommitted file must not be pushed.
// Usage: node tools/check-commit.mjs [revision]
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const revision = process.argv[2] ?? 'HEAD';
mkdirSync(join(ROOT, '.work'), { recursive: true });
const copy = mkdtempSync(join(ROOT, '.work', 'commit-'));
const modules = join(copy, 'node_modules');

try {
  const archive = execFileSync('git', ['archive', revision], { cwd: ROOT, maxBuffer: 1 << 30 });
  execFileSync('tar', ['-xf', '-'], { cwd: copy, input: archive });
  symlinkSync(join(ROOT, 'node_modules'), modules, 'junction');
  const compiler = join(modules, 'typescript', 'bin', 'tsc');
  const { status } = spawnSync(process.execPath, [compiler, '--noEmit'], { cwd: copy, stdio: 'inherit' });
  console.log(status === 0 ? `${revision} compiles` : `REFUSED: ${revision} does not compile by itself`);
  process.exitCode = status === 0 ? 0 : 1;
} finally {
  // The link first, so that the modules themselves stay.
  unlinkSync(modules);
  rmSync(copy, { force: true, recursive: true });
}
