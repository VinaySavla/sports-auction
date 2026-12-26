import { db, readState } from '../src/lib/store.ts';
import { seed } from '../src/lib/seed.ts';

if (!process.argv.includes('--confirm') || process.env.NODE_ENV === 'production') {
  console.error('Local samples only. Run npm run demo:reset -- --confirm to discard sample auction progress.');
  process.exitCode = 1;
} else if (!readState().sampleData) {
  console.error('Refusing to replace a workspace containing real data.');
  process.exitCode = 1;
} else {
  const s = seed();
  s.version = readState().version + 1;
  db().prepare('UPDATE auction SET data=? WHERE id=1').run(JSON.stringify(s));
  console.log('Sample auctions restored. Admin password is unchanged. Refresh the browser.');
}
db().close();
