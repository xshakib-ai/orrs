import express from 'express';
import db, { logSystem, withTransaction } from '../db/database.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';

const router = express.Router();

router.use(requireAuth, requireAdmin);

// Dashboard stats
router.get('/stats', async (_req, res) => {
  const [users, trains, stations, bookings, confirmed, revenueResult] = await Promise.all([
    db.prepare('SELECT COUNT(*) AS count FROM users').get(),
    db.prepare('SELECT COUNT(*) AS count FROM trains').get(),
    db.prepare('SELECT COUNT(*) AS count FROM stations').get(),
    db.prepare('SELECT COUNT(*) AS count FROM bookings').get(),
    db
      .prepare("SELECT COUNT(*) AS count FROM bookings WHERE booking_status = 'CONFIRMED'")
      .get(),
    db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE payment_status = 'PAID'")
      .get()
  ]);

  res.json({
    stats: {
      totalUsers: users.count,
      totalTrains: trains.count,
      totalStations: stations.count,
      totalBookings: bookings.count,
      confirmedBookings: confirmed.count,
      revenue: revenueResult.total
    }
  });
});

// User Management
router.get('/users', async (_req, res) => {
  const users = await db
    .prepare('SELECT id, name, email, mobile, role, is_active, created_at FROM users ORDER BY id DESC')
    .all();
  res.json({ users });
});

router.patch('/users/:id', async (req, res) => {
  const userId = Number(req.params.id);
  const { role, is_active } = req.body || {};

  const target = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (userId === req.user.id && is_active === 0) {
    return res.status(400).json({ error: 'You cannot disable your own administrator account.' });
  }

  const nextRole = role && ['passenger', 'admin'].includes(role) ? role : target.role;
  const nextActive = typeof is_active === 'number' || typeof is_active === 'boolean' ? (is_active ? 1 : 0) : target.is_active;

  await db.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(nextRole, nextActive, userId);
  const updated = await db
    .prepare('SELECT id, name, email, mobile, role, is_active, created_at FROM users WHERE id = ?')
    .get(userId);

  await logSystem('INFO', 'admin', `Updated user #${userId} (role=${nextRole}, active=${nextActive})`, req.user.id);
  res.json({ message: 'User account updated.', user: updated });
});

// Station Management
router.post('/stations', async (req, res) => {
  const { code, name, city, state } = req.body || {};
  if (!code || !name || !city || !state) {
    return res.status(400).json({ error: 'Station code, name, city, and state are required.' });
  }
  const codeNorm = String(code).trim().toUpperCase();
  const existing = await db.prepare('SELECT id FROM stations WHERE code = ?').get(codeNorm);
  if (existing) {
    return res.status(409).json({ error: `Station with code ${codeNorm} already exists.` });
  }

  const result = await db
    .prepare('INSERT INTO stations (code, name, city, state) VALUES (?, ?, ?, ?)')
    .run(codeNorm, name.trim(), city.trim(), state.trim());

  const station = await db.prepare('SELECT * FROM stations WHERE id = ?').get(result.lastInsertRowid);
  await logSystem('INFO', 'admin', `Added station ${codeNorm} (${name.trim()})`, req.user.id);
  res.status(201).json({ message: 'Station added.', station });
});

// Train Management: list all trains with stops and classes
router.get('/trains', async (_req, res) => {
  const trains = await db.prepare('SELECT * FROM trains ORDER BY train_number').all();
  const detailed = await Promise.all(trains.map(async (t) => {
    const stops = await db
      .prepare(
        `SELECT ts.*, st.code, st.name, st.city
         FROM train_stops ts
         JOIN stations st ON st.id = ts.station_id
         WHERE ts.train_id = ?
         ORDER BY ts.stop_order`
      )
      .all(t.id);

    const classes = await db.prepare('SELECT * FROM train_classes WHERE train_id = ?').all(t.id);
    return { ...t, stops, classes };
  }));

  res.json({ trains: detailed });
});

// Create a new train with stops & classes
router.post('/trains', async (req, res) => {
  const { train_number, train_name, train_type, running_days, stops, classes } = req.body || {};

  if (!train_number || !train_name || !Array.isArray(stops) || stops.length < 2 || !Array.isArray(classes) || classes.length === 0) {
    return res.status(400).json({
      error: 'Train number, train name, at least 2 route stops, and at least 1 travel class are required.'
    });
  }

  const numNorm = String(train_number).trim();
  if (await db.prepare('SELECT id FROM trains WHERE train_number = ?').get(numNorm)) {
    return res.status(409).json({ error: `Train number ${numNorm} already exists.` });
  }

  try {
    const trainId = await withTransaction(async () => {
      const resTrain = await db
        .prepare('INSERT INTO trains (train_number, train_name, train_type, running_days, is_active) VALUES (?, ?, ?, ?, 1)')
        .run(
          numNorm,
          String(train_name).trim(),
          train_type || 'Express',
          running_days || 'Mon,Tue,Wed,Thu,Fri,Sat,Sun'
        );
      const id = Number(resTrain.lastInsertRowid);

      const insertStop = db.prepare(
        'INSERT INTO train_stops (train_id, station_id, stop_order, arrival_time, departure_time, day_number, distance_km) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const [idx, s] of stops.entries()) {
        const station = await db.prepare('SELECT id FROM stations WHERE code = ?').get(String(s.station_code).toUpperCase());
        if (!station) {
          throw new Error(`Station code ${s.station_code} not found.`);
        }
        await insertStop.run(
          id,
          station.id,
          idx + 1,
          s.arrival_time || null,
          s.departure_time || null,
          Number(s.day_number) || 1,
          Number(s.distance_km) || 0
        );
      }

      const insertClass = db.prepare(
        'INSERT INTO train_classes (train_id, class_code, class_name, total_seats, base_fare, fare_per_km) VALUES (?, ?, ?, ?, ?, ?)'
      );
      for (const c of classes) {
        await insertClass.run(
          id,
          String(c.class_code).trim().toUpperCase(),
          String(c.class_name).trim(),
          Number(c.total_seats) || 60,
          Number(c.base_fare) || 200,
          Number(c.fare_per_km) || 1.0
        );
      }

      return id;
    });

    await logSystem('INFO', 'admin', `Created train ${numNorm} - ${train_name}`, req.user.id);
    const created = await db.prepare('SELECT * FROM trains WHERE id = ?').get(trainId);
    res.status(201).json({ message: 'Train created successfully.', train: created });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to create train.' });
  }
});

// Update train basic info / status / fares
router.put('/trains/:id', async (req, res) => {
  const trainId = Number(req.params.id);
  const existing = await db.prepare('SELECT * FROM trains WHERE id = ?').get(trainId);
  if (!existing) {
    return res.status(404).json({ error: 'Train not found.' });
  }

  const { train_name, train_type, running_days, is_active, classes } = req.body || {};

  try {
    await withTransaction(async () => {
      await db.prepare(
        'UPDATE trains SET train_name = ?, train_type = ?, running_days = ?, is_active = ? WHERE id = ?'
      ).run(
        train_name ? String(train_name).trim() : existing.train_name,
        train_type || existing.train_type,
        running_days || existing.running_days,
        typeof is_active === 'number' || typeof is_active === 'boolean' ? (is_active ? 1 : 0) : existing.is_active,
        trainId
      );

      if (Array.isArray(classes)) {
        for (const c of classes) {
          await db.prepare(
            'UPDATE train_classes SET total_seats = ?, base_fare = ?, fare_per_km = ? WHERE train_id = ? AND class_code = ?'
          ).run(Number(c.total_seats), Number(c.base_fare), Number(c.fare_per_km), trainId, c.class_code);
        }
      }
    });

    await logSystem('INFO', 'admin', `Updated train #${trainId}`, req.user.id);
    res.json({ message: 'Train updated successfully.' });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Failed to update train.' });
  }
});

// Delete train (only if no bookings exist; otherwise deactivate)
router.delete('/trains/:id', async (req, res) => {
  const trainId = Number(req.params.id);
  const train = await db.prepare('SELECT * FROM trains WHERE id = ?').get(trainId);
  if (!train) {
    return res.status(404).json({ error: 'Train not found.' });
  }

  const bookingCount = (await db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE train_id = ?').get(trainId)).count;
  if (bookingCount > 0) {
    await db.prepare('UPDATE trains SET is_active = 0 WHERE id = ?').run(trainId);
    await logSystem('INFO', 'admin', `Deactivated train ${train.train_number} (has existing bookings)`, req.user.id);
    return res.json({ message: 'Train has existing bookings, so it has been deactivated instead of deleted.' });
  }

  await db.prepare('DELETE FROM trains WHERE id = ?').run(trainId);
  await logSystem('INFO', 'admin', `Deleted train ${train.train_number}`, req.user.id);
  res.json({ message: 'Train deleted successfully.' });
});

// All bookings overview
router.get('/bookings', async (_req, res) => {
  const bookings = await db
    .prepare(
      `SELECT b.*, t.train_number, t.train_name,
              s1.code AS source_code, s2.code AS dest_code,
              u.name AS user_name, u.email AS user_email
       FROM bookings b
       JOIN trains t ON t.id = b.train_id
       JOIN stations s1 ON s1.id = b.source_station_id
       JOIN stations s2 ON s2.id = b.dest_station_id
       JOIN users u ON u.id = b.user_id
       ORDER BY b.id DESC
       LIMIT 100`
    )
    .all();

  res.json({ bookings });
});

// System monitoring logs
router.get('/logs', async (_req, res) => {
  const logs = await db
    .prepare('SELECT * FROM system_logs ORDER BY id DESC LIMIT 100')
    .all();
  res.json({ logs });
});

export default router;
