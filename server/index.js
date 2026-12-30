import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import app from './app.js';

// Local server. On Vercel, api/index.js is used instead.
const dist = path.resolve('client/dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  // A file from an older build must be a clear 404, not the HTML page.
  app.use('/assets', (_req, res) => res.status(404).end());
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API on http://localhost:${port}`));
