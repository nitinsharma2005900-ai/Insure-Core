import { spawn, execSync } from 'child_process';
import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function runCmd(cmd, args, cwd = rootDir) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: 'inherit', shell: true });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`));
    });
  });
}

async function waitForUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const pg = new EmbeddedPostgres({
    databaseDir: path.join(rootDir, '.pgdata'),
    user: 'insurecore',
    password: 'insurecore_dev_pass',
    port: 5432,
    persistent: true,
  });

  try {
    await pg.initialise();
  } catch {
    // already initialized
  }
  await pg.start();
  try {
    await pg.createDatabase('insurecore');
  } catch {
    // already exists
  }

  const children = [];
  try {
    console.log('=== 1. Pushing Prisma schema & Seeding PostgreSQL ===');
    await runCmd('npx', ['--workspace=apps/api', 'prisma', 'db', 'push', '--skip-generate']);
    await runCmd('npm', ['--workspace=apps/api', 'run', 'db:seed']);

    console.log('=== 2. Running Express API Supertest Suite ===');
    await runCmd('npm', ['--workspace=apps/api', 'run', 'test']);

    console.log('=== 3. Starting FastAPI Engine, Express API & Next.js Web ===');
    const engine = spawn('python', ['-m', 'uvicorn', 'app.main:app', '--port', '8000'], {
      cwd: path.join(rootDir, 'services/engine'),
      stdio: 'ignore',
      shell: true,
    });
    children.push(engine);

    const api = spawn('node', ['dist/server.js'], {
      cwd: path.join(rootDir, 'apps/api'),
      stdio: 'ignore',
      shell: true,
    });
    children.push(api);

    const web = spawn('npm', ['--workspace=apps/web', 'run', 'start'], {
      cwd: rootDir,
      stdio: 'ignore',
      shell: true,
    });
    children.push(web);

    await Promise.all([
      waitForUrl('http://localhost:8000/health'),
      waitForUrl('http://localhost:4000/ready'),
      waitForUrl('http://localhost:3000'),
    ]);

    console.log('=== 4. Running Playwright Browser E2E Suite ===');
    await runCmd('npm', ['--workspace=apps/web', 'run', 'test:e2e']);
    console.log('=== ALL VERIFICATIONS PASSED ===');
  } finally {
    for (const c of children) {
      try {
        if (process.platform === 'win32' && c.pid) {
          execSync(`taskkill /pid ${c.pid} /f /t`, { stdio: 'ignore' });
        } else {
          c.kill('SIGTERM');
        }
      } catch {
        // ignore
      }
    }
    await pg.stop().catch(() => {});
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
