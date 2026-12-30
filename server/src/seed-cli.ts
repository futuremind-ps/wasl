import { openDb } from './db.js';
import { seedDemo } from './seed.js';
const db = openDb(process.env.DATABASE_PATH || 'data/wasl.db');
console.log(seedDemo(db) ? 'Seeded demo company وصل إكسبريس (demo@wasl.app / demo1234)' : 'Database already has data — nothing seeded.');
