import bcrypt from 'bcryptjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import db, { initSchema, withTransaction } from './database.js';

export async function seedDatabase() {
  await initSchema();
  await withTransaction(seedData);
}

async function seedData() {
  const existingUsers = await db.prepare('SELECT COUNT(*) as count FROM users').get();
  if (existingUsers.count > 0) return;

  console.log('Seeding Railway Reservation System database...');

  // 1. Seed Users (Admin + Sample Passenger)
  const insertUser = db.prepare(
    'INSERT INTO users (name, email, mobile, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?, 1)'
  );
  const isRemoteDatabase = Boolean(process.env.TURSO_DATABASE_URL);
  const adminEmail = process.env.ADMIN_EMAIL || (isRemoteDatabase ? '' : 'admin@railway.demo');
  const adminPassword = process.env.ADMIN_PASSWORD || (isRemoteDatabase ? '' : 'Admin@123');
  if (!adminEmail || !adminPassword) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set when seeding a remote database.');
  }
  const adminHash = bcrypt.hashSync(adminPassword, 10);
  await insertUser.run(
    process.env.ADMIN_NAME || 'Administrator',
    adminEmail.trim().toLowerCase(),
    process.env.ADMIN_MOBILE || '0000000000',
    adminHash,
    'admin'
  );
  if (!isRemoteDatabase) {
    const passengerHash = bcrypt.hashSync('Passenger@123', 10);
    await insertUser.run('Anand Kishor', 'passenger@railway.demo', '9876501234', passengerHash, 'passenger');
  }

  // 2. Seed Major Indian Railway Stations
  const stationsData = [
    ['HWH', 'Howrah Junction', 'Kolkata', 'West Bengal'],
    ['SDAH', 'Sealdah', 'Kolkata', 'West Bengal'],
    ['DHN', 'Dhanbad Junction', 'Dhanbad', 'Jharkhand'],
    ['GAYA', 'Gaya Junction', 'Gaya', 'Bihar'],
    ['DDU', 'Pt. Deen Dayal Upadhyaya Jn', 'Mughalsarai', 'Uttar Pradesh'],
    ['PRYJ', 'Prayagraj Junction', 'Prayagraj', 'Uttar Pradesh'],
    ['CNB', 'Kanpur Central', 'Kanpur', 'Uttar Pradesh'],
    ['NDLS', 'New Delhi', 'New Delhi', 'Delhi'],
    ['PNBE', 'Patna Junction', 'Patna', 'Bihar'],
    ['CSMT', 'Chhatrapati Shivaji Maharaj Terminus', 'Mumbai', 'Maharashtra'],
    ['PUNE', 'Pune Junction', 'Pune', 'Maharashtra'],
    ['SBC', 'KSR Bengaluru City Junction', 'Bengaluru', 'Karnataka'],
    ['MAS', 'MGR Chennai Central', 'Chennai', 'Tamil Nadu'],
    ['BPL', 'Bhopal Junction', 'Bhopal', 'Madhya Pradesh']
  ];

  const insertStation = db.prepare(
    'INSERT INTO stations (code, name, city, state) VALUES (?, ?, ?, ?)'
  );
  const stationIdByCode = {};
  for (const [code, name, city, state] of stationsData) {
    const res = await insertStation.run(code, name, city, state);
    stationIdByCode[code] = Number(res.lastInsertRowid);
  }

  // 3. Seed Trains, Stops, and Classes
  const trainsData = [
    {
      train_number: '12301',
      train_name: 'Howrah - New Delhi Rajdhani Express',
      train_type: 'Rajdhani',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'HWH', arr: null, dep: '16:50', day: 1, dist: 0 },
        { code: 'DHN', arr: '19:53', dep: '19:58', day: 1, dist: 259 },
        { code: 'GAYA', arr: '22:32', dep: '22:37', day: 1, dist: 458 },
        { code: 'DDU', arr: '00:50', dep: '01:00', day: 2, dist: 661 },
        { code: 'PRYJ', arr: '02:45', dep: '02:47', day: 2, dist: 814 },
        { code: 'CNB', arr: '04:50', dep: '04:55', day: 2, dist: 1009 },
        { code: 'NDLS', arr: '10:05', dep: null, day: 2, dist: 1450 }
      ],
      classes: [
        { code: '1A', name: 'First AC', seats: 24, base: 1200, perKm: 2.6 },
        { code: '2A', name: 'AC 2 Tier', seats: 48, base: 700, perKm: 1.6 },
        { code: '3A', name: 'AC 3 Tier', seats: 72, base: 450, perKm: 1.1 }
      ]
    },
    {
      train_number: '12309',
      train_name: 'Rajendra Nagar - New Delhi Tejas Rajdhani',
      train_type: 'Rajdhani',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'PNBE', arr: null, dep: '19:10', day: 1, dist: 0 },
        { code: 'DDU', arr: '22:12', dep: '22:22', day: 1, dist: 212 },
        { code: 'PRYJ', arr: '00:10', dep: '00:12', day: 2, dist: 365 },
        { code: 'CNB', arr: '02:15', dep: '02:20', day: 2, dist: 560 },
        { code: 'NDLS', arr: '07:40', dep: null, day: 2, dist: 1001 }
      ],
      classes: [
        { code: '1A', name: 'First AC', seats: 24, base: 1100, perKm: 2.5 },
        { code: '2A', name: 'AC 2 Tier', seats: 48, base: 650, perKm: 1.55 },
        { code: '3A', name: 'AC 3 Tier', seats: 72, base: 420, perKm: 1.05 }
      ]
    },
    {
      train_number: '12321',
      train_name: 'Howrah - Mumbai CSMT Mail',
      train_type: 'Superfast',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'HWH', arr: null, dep: '23:35', day: 1, dist: 0 },
        { code: 'DHN', arr: '03:40', dep: '03:45', day: 2, dist: 259 },
        { code: 'GAYA', arr: '06:50', dep: '06:55', day: 2, dist: 458 },
        { code: 'DDU', arr: '09:50', dep: '10:00', day: 2, dist: 661 },
        { code: 'PRYJ', arr: '12:20', dep: '12:25', day: 2, dist: 814 },
        { code: 'BPL', arr: '21:40', dep: '21:50', day: 2, dist: 1380 },
        { code: 'CSMT', arr: '11:25', dep: null, day: 3, dist: 2158 }
      ],
      classes: [
        { code: '2A', name: 'AC 2 Tier', seats: 40, base: 550, perKm: 1.3 },
        { code: '3A', name: 'AC 3 Tier', seats: 64, base: 350, perKm: 0.9 },
        { code: 'SL', name: 'Sleeper', seats: 120, base: 150, perKm: 0.42 }
      ]
    },
    {
      train_number: '12002',
      train_name: 'New Delhi - Bhopal Shatabdi Express',
      train_type: 'Shatabdi',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'NDLS', arr: null, dep: '06:00', day: 1, dist: 0 },
        { code: 'CNB', arr: '10:20', dep: '10:25', day: 1, dist: 440 },
        { code: 'BPL', arr: '14:25', dep: null, day: 1, dist: 707 }
      ],
      classes: [
        { code: 'EC', name: 'Executive Chair Car', seats: 40, base: 700, perKm: 2.1 },
        { code: 'CC', name: 'AC Chair Car', seats: 96, base: 400, perKm: 1.25 }
      ]
    },
    {
      train_number: '12628',
      train_name: 'Karnataka Express',
      train_type: 'Superfast',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'NDLS', arr: null, dep: '20:20', day: 1, dist: 0 },
        { code: 'BPL', arr: '06:25', dep: '06:35', day: 2, dist: 701 },
        { code: 'PUNE', arr: '19:15', dep: '19:25', day: 2, dist: 1590 },
        { code: 'SBC', arr: '12:00', dep: null, day: 3, dist: 2406 }
      ],
      classes: [
        { code: '1A', name: 'First AC', seats: 18, base: 950, perKm: 2.3 },
        { code: '2A', name: 'AC 2 Tier', seats: 44, base: 580, perKm: 1.35 },
        { code: '3A', name: 'AC 3 Tier', seats: 68, base: 360, perKm: 0.92 },
        { code: 'SL', name: 'Sleeper', seats: 140, base: 140, perKm: 0.4 }
      ]
    },
    {
      train_number: '12640',
      train_name: 'Brindavan Superfast Express',
      train_type: 'Superfast',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'MAS', arr: null, dep: '07:40', day: 1, dist: 0 },
        { code: 'SBC', arr: '13:40', dep: null, day: 1, dist: 362 }
      ],
      classes: [
        { code: 'CC', name: 'AC Chair Car', seats: 100, base: 250, perKm: 1.1 },
        { code: '2S', name: 'Second Sitting', seats: 160, base: 80, perKm: 0.35 }
      ]
    },
    {
      train_number: '12124',
      train_name: 'Deccan Queen Express',
      train_type: 'Superfast',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'PUNE', arr: null, dep: '07:15', day: 1, dist: 0 },
        { code: 'CSMT', arr: '10:25', dep: null, day: 1, dist: 192 }
      ],
      classes: [
        { code: 'CC', name: 'AC Chair Car', seats: 110, base: 200, perKm: 1.2 },
        { code: '2S', name: 'Second Sitting', seats: 180, base: 65, perKm: 0.4 }
      ]
    },
    {
      train_number: '12313',
      train_name: 'Sealdah - New Delhi Rajdhani Express',
      train_type: 'Rajdhani',
      running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      stops: [
        { code: 'SDAH', arr: null, dep: '16:50', day: 1, dist: 0 },
        { code: 'DHN', arr: '20:20', dep: '20:25', day: 1, dist: 263 },
        { code: 'GAYA', arr: '23:00', dep: '23:05', day: 1, dist: 462 },
        { code: 'DDU', arr: '01:15', dep: '01:25', day: 2, dist: 665 },
        { code: 'CNB', arr: '05:20', dep: '05:25', day: 2, dist: 1013 },
        { code: 'NDLS', arr: '10:50', dep: null, day: 2, dist: 1454 }
      ],
      classes: [
        { code: '1A', name: 'First AC', seats: 24, base: 1200, perKm: 2.6 },
        { code: '2A', name: 'AC 2 Tier', seats: 48, base: 700, perKm: 1.6 },
        { code: '3A', name: 'AC 3 Tier', seats: 72, base: 450, perKm: 1.1 }
      ]
    }
  ];

  const insertTrain = db.prepare(
    'INSERT INTO trains (train_number, train_name, train_type, running_days, is_active) VALUES (?, ?, ?, ?, 1)'
  );
  const insertStop = db.prepare(
    'INSERT INTO train_stops (train_id, station_id, stop_order, arrival_time, departure_time, day_number, distance_km) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const insertClass = db.prepare(
    'INSERT INTO train_classes (train_id, class_code, class_name, total_seats, base_fare, fare_per_km) VALUES (?, ?, ?, ?, ?, ?)'
  );

  for (const t of trainsData) {
    const res = await insertTrain.run(t.train_number, t.train_name, t.train_type, t.running_days);
    const trainId = Number(res.lastInsertRowid);

    for (const [idx, s] of t.stops.entries()) {
      await insertStop.run(
        trainId,
        stationIdByCode[s.code],
        idx + 1,
        s.arr,
        s.dep,
        s.day,
        s.dist
      );
    }

    for (const c of t.classes) {
      await insertClass.run(trainId, c.code, c.name, c.seats, c.base, c.perKm);
    }
  }

  await db.prepare(
    'INSERT INTO system_logs (level, module, message) VALUES (?, ?, ?)'
  ).run('INFO', 'seed', 'Initial database seeded with stations, trains, schedules, and administrator account.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await seedDatabase();
}
