import express from 'express';
import db from '../db/database.js';
import {
  calculateDuration,
  calculateFare,
  getDayOfWeekShort,
  isValidFutureOrTodayDate
} from '../utils/helpers.js';

const router = express.Router();

// List all stations
router.get('/stations', async (_req, res) => {
  const stations = await db.prepare('SELECT id, code, name, city, state FROM stations ORDER BY city, name').all();
  res.json({ stations });
});

// Search trains between source and destination on a given date
router.get('/trains/search', async (req, res) => {
  const { source, destination, date } = req.query;

  if (!source || !destination || !date) {
    return res.status(400).json({ error: 'Source station, destination station, and journey date are required.' });
  }

  const srcCode = String(source).trim().toUpperCase();
  const destCode = String(destination).trim().toUpperCase();

  if (srcCode === destCode) {
    return res.status(400).json({ error: 'Source and destination stations cannot be the same.' });
  }

  if (!isValidFutureOrTodayDate(String(date))) {
    return res.status(400).json({ error: 'Please select a valid journey date (today or a future date).' });
  }

  const srcStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(srcCode);
  const destStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(destCode);

  if (!srcStation || !destStation) {
    return res.status(404).json({ error: 'Selected source or destination station was not found.' });
  }

  const dayShort = getDayOfWeekShort(String(date));

  const matchingRows = await db
    .prepare(
      `
      SELECT
        t.id,
        t.train_number,
        t.train_name,
        t.train_type,
        t.running_days,
        s1.stop_order AS src_order,
        s1.departure_time AS departure_time,
        s1.day_number AS dep_day,
        s1.distance_km AS src_distance,
        s2.stop_order AS dest_order,
        s2.arrival_time AS arrival_time,
        s2.day_number AS arr_day,
        s2.distance_km AS dest_distance
      FROM trains t
      JOIN train_stops s1 ON s1.train_id = t.id AND s1.station_id = ?
      JOIN train_stops s2 ON s2.train_id = t.id AND s2.station_id = ?
      WHERE t.is_active = 1 AND s1.stop_order < s2.stop_order
      ORDER BY s1.departure_time
    `
    )
    .all(srcStation.id, destStation.id);

  const trains = [];
  for (const row of matchingRows) {
    const runningDays = row.running_days.split(',').map((d) => d.trim());
    if (!runningDays.includes(dayShort)) {
      continue;
    }

    const distanceKm = row.dest_distance - row.src_distance;
    const duration = calculateDuration(row.departure_time, row.dep_day, row.arrival_time, row.arr_day);

    const classes = await db
      .prepare('SELECT class_code, class_name, total_seats, base_fare, fare_per_km FROM train_classes WHERE train_id = ?')
      .all(row.id);

    const classesWithAvailability = [];
    for (const cls of classes) {
      const inv = await db
        .prepare(
          'SELECT available_seats FROM seat_inventory WHERE train_id = ? AND journey_date = ? AND class_code = ?'
        )
        .get(row.id, String(date), cls.class_code);

      classesWithAvailability.push({
        class_code: cls.class_code,
        class_name: cls.class_name,
        total_seats: cls.total_seats,
        available_seats: inv ? inv.available_seats : cls.total_seats,
        fare: calculateFare(cls.base_fare, cls.fare_per_km, distanceKm)
      });
    }

    trains.push({
      id: row.id,
      train_number: row.train_number,
      train_name: row.train_name,
      train_type: row.train_type,
      running_days: runningDays,
      source: srcStation,
      destination: destStation,
      departure_time: row.departure_time,
      arrival_time: row.arrival_time,
      dep_day: row.dep_day,
      arr_day: row.arr_day,
      duration,
      distance_km: distanceKm,
      journey_date: String(date),
      classes: classesWithAvailability
    });
  }

  return res.json({
    source: srcStation,
    destination: destStation,
    journey_date: String(date),
    trains
  });
});

// View full schedule and route for a train
router.get('/trains/:id/schedule', async (req, res) => {
  const trainId = Number(req.params.id);
  const train = Number.isInteger(trainId)
    ? await db.prepare('SELECT * FROM trains WHERE id = ?').get(trainId)
    : await db.prepare('SELECT * FROM trains WHERE train_number = ?').get(req.params.id);

  if (!train) {
    return res.status(404).json({ error: 'Train not found.' });
  }

  const stops = await db
    .prepare(
      `
      SELECT ts.stop_order, ts.arrival_time, ts.departure_time, ts.day_number, ts.distance_km,
             st.id AS station_id, st.code, st.name, st.city, st.state
      FROM train_stops ts
      JOIN stations st ON st.id = ts.station_id
      WHERE ts.train_id = ?
      ORDER BY ts.stop_order
    `
    )
    .all(train.id);

  const classes = await db
    .prepare('SELECT class_code, class_name, total_seats, base_fare, fare_per_km FROM train_classes WHERE train_id = ?')
    .all(train.id);

  return res.json({
    train: {
      ...train,
      running_days: train.running_days.split(',').map((d) => d.trim())
    },
    stops,
    classes
  });
});

// Check availability & fare for a specific train, route, date, and class
router.get('/trains/:id/availability', async (req, res) => {
  const trainId = Number(req.params.id);
  const { source, destination, date, classCode } = req.query;

  if (!source || !destination || !date || !classCode) {
    return res.status(400).json({ error: 'Train ID, source, destination, date, and classCode are required.' });
  }

  if (!isValidFutureOrTodayDate(String(date))) {
    return res.status(400).json({ error: 'Invalid journey date.' });
  }

  const train = await db.prepare('SELECT * FROM trains WHERE id = ? AND is_active = 1').get(trainId);
  if (!train) {
    return res.status(404).json({ error: 'Train not found or inactive.' });
  }

  const srcStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(String(source).toUpperCase());
  const destStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(String(destination).toUpperCase());
  if (!srcStation || !destStation) {
    return res.status(404).json({ error: 'Invalid source or destination station.' });
  }

  const s1 = await db
    .prepare('SELECT * FROM train_stops WHERE train_id = ? AND station_id = ?')
    .get(train.id, srcStation.id);
  const s2 = await db
    .prepare('SELECT * FROM train_stops WHERE train_id = ? AND station_id = ?')
    .get(train.id, destStation.id);

  if (!s1 || !s2 || s1.stop_order >= s2.stop_order) {
    return res.status(400).json({ error: 'This train does not operate on the selected route direction.' });
  }

  const cls = await db
    .prepare('SELECT * FROM train_classes WHERE train_id = ? AND class_code = ?')
    .get(train.id, String(classCode).toUpperCase());
  if (!cls) {
    return res.status(404).json({ error: 'Selected travel class is not available on this train.' });
  }

  const inv = await db
    .prepare('SELECT available_seats FROM seat_inventory WHERE train_id = ? AND journey_date = ? AND class_code = ?')
    .get(train.id, String(date), cls.class_code);

  const distanceKm = s2.distance_km - s1.distance_km;
  const farePerPassenger = calculateFare(cls.base_fare, cls.fare_per_km, distanceKm);

  return res.json({
    train_id: train.id,
    train_number: train.train_number,
    train_name: train.train_name,
    source: srcStation,
    destination: destStation,
    departure_time: s1.departure_time,
    arrival_time: s2.arrival_time,
    duration: calculateDuration(s1.departure_time, s1.day_number, s2.arrival_time, s2.day_number),
    journey_date: String(date),
    class_code: cls.class_code,
    class_name: cls.class_name,
    available_seats: inv ? inv.available_seats : cls.total_seats,
    total_seats: cls.total_seats,
    fare_per_passenger: farePerPassenger
  });
});

export default router;
