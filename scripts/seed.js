import mongoose from 'mongoose';
import { connectDb } from '../server/db.js';
import { seed } from './seed-data.js';

const password = process.env.SEED_PASSWORD;
if (!password || password.length < 8) {
  console.error('Set SEED_PASSWORD (8+ characters) in .env first.');
  process.exit(1);
}
if (!process.argv.includes('--reset')) {
  console.error('This DELETES all users and tickets. Run: npm run seed -- --reset');
  process.exit(1);
}
await connectDb();
await seed(password);
await mongoose.disconnect();
console.log('Seeded demo users and tickets.');
