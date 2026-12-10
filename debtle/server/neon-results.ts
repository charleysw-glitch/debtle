import { neon } from '@neondatabase/serverless';
import { createResultsStore } from './results-store.js';

export function neonResultsStore(connectionString: string) {
  const sql = neon(connectionString, { fetchOptions: { signal: undefined } });
  return createResultsStore({
    query: ({ text, params }) => sql.query(text, params, { fetchOptions: { signal: AbortSignal.timeout(8000) } }),
    transaction: statements => sql.transaction(statements.map(({ text, params }) => sql.query(text, params)), {
      isolationLevel: 'ReadCommitted', fetchOptions: { signal: AbortSignal.timeout(8000) },
    }),
  });
}
