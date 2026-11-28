import EmbeddedPostgres from 'embedded-postgres';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(__dirname, '../.pgdata');

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'insurecore',
  password: 'insurecore_dev_pass',
  port: 5432,
  persistent: true,
});

async function start() {
  try {
    await pg.initialise();
  } catch {
    // Already initialised
  }
  await pg.start();
  try {
    await pg.createDatabase('insurecore');
  } catch {
    // Already exists
  }
  console.log('Embedded PostgreSQL running on postgresql://insurecore:insurecore_dev_pass@localhost:5432/insurecore');
  process.on('SIGINT', async () => {
    await pg.stop();
    process.exit(0);
  });
  process.on('SIGTERM', async () => {
    await pg.stop();
    process.exit(0);
  });
}

start().catch((err) => {
  console.error('Failed to start embedded PostgreSQL:', err);
  process.exit(1);
});
