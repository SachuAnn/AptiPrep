import { app } from './app.js';
import { db } from './db.js';
import { config } from './config.js';
import { sweepExpiredAttempts } from './proctored.js';

await db.$connect();
let sweeping = false;
async function sweep() {
  if (sweeping) return;
  sweeping = true;
  try { await sweepExpiredAttempts(); }
  catch (error) { console.error('Assigned test expiry sweep failed:', error.message); }
  finally { sweeping = false; }
}
await sweep();
const sweepInterval = setInterval(sweep, 15_000);
sweepInterval.unref();
const server = app.listen(config.port, config.host, () => console.log(`AptiPrep API: http://${config.host}:${config.port}`));
function shutdown() {
  clearInterval(sweepInterval);
  server.close(async () => { await db.$disconnect(); process.exit(0); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
