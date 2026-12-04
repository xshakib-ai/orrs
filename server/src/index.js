import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { seedDatabase } from './db/seed.js';
import { initSchema, logSystem } from './db/database.js';
import authRoutes from './routes/auth.js';
import trainRoutes from './routes/trains.js';
import bookingRoutes from './routes/bookings.js';
import adminRoutes from './routes/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function createApp({ seed = true } = {}) {
  if (seed) {
    await seedDatabase();
  } else {
    await initSchema();
  }

  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api', trainRoutes);
  app.use('/api', bookingRoutes);
  app.use('/api/admin', adminRoutes);

  // Serve built React frontend in production if available
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Global error handler
  app.use(async (err, _req, res, _next) => {
    console.error('Unhandled server error:', err);
    await logSystem('ERROR', 'server', err.message || 'Unhandled error');
    res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = process.env.PORT || 5000;
  const app = await createApp();
  app.listen(PORT, () => {
    console.log(`Railway Reservation Server running on http://localhost:${PORT}`);
  });
}
