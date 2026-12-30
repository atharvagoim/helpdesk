// Run the whole app with a throwaway in-memory database: no Atlas account or .env needed.
import { randomBytes } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import { connectDb } from '../server/db.js';
import { seed } from './seed-data.js';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri('helpdesk');
process.env.JWT_SECRET ||= randomBytes(32).toString('hex');
process.env.DEMO_SWITCH ||= 'true';
const password = process.env.SEED_PASSWORD || 'demo-pass-123';

await connectDb();
await seed(password);
console.log(`Demo logins (password: ${password}): neha@example.com, ravi@example.com, admin@example.com`);
await import('../server/index.js');
