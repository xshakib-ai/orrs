import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient } from '@libsql/client';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../data');
const dbPath = process.env.DB_PATH || path.join(dataDir, 'railway.db');
const databaseUrl = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (process.env.NODE_ENV === 'production' && (!databaseUrl || !authToken)) {
  throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set in production.');
}

if (!databaseUrl && !fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const client = createClient(
  databaseUrl
    ? { url: databaseUrl, authToken }
    : { url: pathToFileURL(dbPath).href }
);
const transactionContext = new AsyncLocalStorage();

function activeClient() {
  return transactionContext.getStore() || client;
}

function normalizeValue(value) {
  return typeof value === 'bigint' ? Number(value) : value;
}

function toRow(result, row) {
  if (!row) return null;
  return Object.fromEntries(
    result.columns.map((column, index) => [column, normalizeValue(row[index])])
  );
}

const db = {
  prepare(sql) {
    return {
      async get(...args) {
        const result = await activeClient().execute({ sql, args });
        return toRow(result, result.rows[0]);
      },
      async all(...args) {
        const result = await activeClient().execute({ sql, args });
        return result.rows.map((row) => toRow(result, row));
      },
      async run(...args) {
        const result = await activeClient().execute({ sql, args });
        return {
          lastInsertRowid: result.lastInsertRowid == null ? null : Number(result.lastInsertRowid),
          changes: Number(result.rowsAffected)
        };
      }
    };
  }
};

export async function initSchema() {
  await client.execute('PRAGMA foreign_keys = ON;');
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      mobile TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'passenger' CHECK (role IN ('passenger', 'admin')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_number TEXT NOT NULL UNIQUE,
      train_name TEXT NOT NULL,
      train_type TEXT NOT NULL DEFAULT 'Express',
      running_days TEXT NOT NULL DEFAULT 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS train_stops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_id INTEGER NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
      station_id INTEGER NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
      stop_order INTEGER NOT NULL,
      arrival_time TEXT,
      departure_time TEXT,
      day_number INTEGER NOT NULL DEFAULT 1,
      distance_km INTEGER NOT NULL DEFAULT 0,
      UNIQUE(train_id, stop_order),
      UNIQUE(train_id, station_id)
    );

    CREATE TABLE IF NOT EXISTS train_classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_id INTEGER NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
      class_code TEXT NOT NULL,
      class_name TEXT NOT NULL,
      total_seats INTEGER NOT NULL,
      base_fare REAL NOT NULL,
      fare_per_km REAL NOT NULL DEFAULT 1.0,
      UNIQUE(train_id, class_code)
    );

    CREATE TABLE IF NOT EXISTS seat_inventory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      train_id INTEGER NOT NULL REFERENCES trains(id) ON DELETE CASCADE,
      journey_date TEXT NOT NULL,
      class_code TEXT NOT NULL,
      available_seats INTEGER NOT NULL,
      next_seat_number INTEGER NOT NULL DEFAULT 1,
      UNIQUE(train_id, journey_date, class_code)
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pnr TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL REFERENCES users(id),
      train_id INTEGER NOT NULL REFERENCES trains(id),
      source_station_id INTEGER NOT NULL REFERENCES stations(id),
      dest_station_id INTEGER NOT NULL REFERENCES stations(id),
      journey_date TEXT NOT NULL,
      class_code TEXT NOT NULL,
      total_fare REAL NOT NULL,
      booking_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT'
        CHECK (booking_status IN ('PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'FAILED')),
      booked_at TEXT NOT NULL DEFAULT (datetime('now')),
      cancelled_at TEXT
    );

    CREATE TABLE IF NOT EXISTS passengers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
      berth_preference TEXT DEFAULT 'No Preference',
      seat_number TEXT,
      passenger_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (passenger_status IN ('PENDING', 'CONFIRMED', 'CANCELLED'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
      amount REAL NOT NULL,
      payment_method TEXT NOT NULL,
      transaction_ref TEXT NOT NULL UNIQUE,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('PAID', 'FAILED', 'REFUNDED')),
      refund_amount REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS system_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      level TEXT NOT NULL CHECK (level IN ('INFO', 'WARN', 'ERROR')),
      module TEXT NOT NULL,
      message TEXT NOT NULL,
      user_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

export async function logSystem(level, module, message, userId = null) {
  try {
    await db.prepare(
      'INSERT INTO system_logs (level, module, message, user_id) VALUES (?, ?, ?, ?)'
    ).run(level, module, message, userId);
  } catch (err) {
    console.error('Failed to write system log:', err);
  }
}

export async function withTransaction(fn) {
  const transaction = await client.transaction('write');
  try {
    const result = await transactionContext.run(transaction, fn);
    await transaction.commit();
    return result;
  } catch (err) {
    try {
      await transaction.rollback();
    } catch (rollbackError) {
      console.error('Failed to roll back database transaction:', rollbackError);
    }
    throw err;
  }
}

export async function closeDatabase() {
  await client.close();
}

export default db;
