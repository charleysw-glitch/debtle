import { readFile } from 'node:fs/promises';
import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) throw new Error('Set the server-only DATABASE_URL before running db:setup.');
const sql = neon(process.env.DATABASE_URL);
const source = await readFile(new URL('../migrations/001_daily_results.sql', import.meta.url), 'utf8');
const statements = source.split(';').map(s => s.trim()).filter(Boolean);
await sql.transaction(statements.map(s => sql.query(s)), { fetchOptions: { signal: AbortSignal.timeout(20000) } });
console.log('Daily results tables are ready. No existing result data was changed.');
