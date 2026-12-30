import { openDb } from './db.js';
import { createApp } from './app.js';
import { seedDemo } from './seed.js';

const port = Number(process.env.PORT || 4000);
const dbPath = process.env.DATABASE_PATH || 'data/wasl.db';
const db = openDb(dbPath);
if (process.env.SEED_DEMO !== '0') {
  if (seedDemo(db)) console.log('[wasl] demo company seeded (demo@wasl.app)');
}
createApp(db).listen(port, () => console.log(`[wasl] API listening on http://localhost:${port}`));
