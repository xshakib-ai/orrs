import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

// Use an isolated temporary SQLite database for tests
const tmpDb = path.join(os.tmpdir(), `railway-test-${Date.now()}.db`);
process.env.DB_PATH = tmpDb;

const { createApp } = await import('../src/index.js');
const { closeDatabase } = await import('../src/db/database.js');

let server;
let baseUrl;
let passengerToken;
let adminToken;
let createdPnr;

function todayDateStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

test.before(async () => {
  const app = await createApp();
  await new Promise((resolve) => {
    server = app.listen(0, () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await closeDatabase();
  for (const suffix of ['', '-wal', '-shm']) {
    if (fs.existsSync(tmpDb + suffix)) {
      try {
        fs.unlinkSync(tmpDb + suffix);
      } catch {
        // ignore cleanup lock on Windows
      }
    }
  }
});

test('1. Health check and seeded stations', async () => {
  const health = await fetch(`${baseUrl}/health`).then((r) => r.json());
  assert.equal(health.status, 'ok');

  const stRes = await fetch(`${baseUrl}/stations`).then((r) => r.json());
  assert.ok(stRes.stations.length >= 10);
});

test('2. User registration, duplicate check, and login', async () => {
  const regRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test Passenger',
      email: 'testuser@example.com',
      mobile: '9988776655',
      password: 'Password123'
    })
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.ok(regData.token);
  passengerToken = regData.token;

  // Duplicate email should fail with 409
  const dupRes = await fetch(`${baseUrl}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Test Passenger',
      email: 'testuser@example.com',
      mobile: '9988776655',
      password: 'Password123'
    })
  });
  assert.equal(dupRes.status, 409);

  // Admin login
  const adminRes = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@railway.demo',
      password: 'Admin@123'
    })
  });
  assert.equal(adminRes.status, 200);
  const adminData = await adminRes.json();
  adminToken = adminData.token;
  assert.equal(adminData.user.role, 'admin');
});

test('3. Train search validation and results', async () => {
  const date = todayDateStr();
  const badRes = await fetch(`${baseUrl}/trains/search?source=HWH&destination=HWH&date=${date}`);
  assert.equal(badRes.status, 400);

  const pastRes = await fetch(`${baseUrl}/trains/search?source=HWH&destination=NDLS&date=2020-01-01`);
  assert.equal(pastRes.status, 400);

  const okRes = await fetch(`${baseUrl}/trains/search?source=HWH&destination=NDLS&date=${date}`);
  assert.equal(okRes.status, 200);
  const data = await okRes.json();
  assert.ok(data.trains.length >= 1);
  assert.equal(data.trains[0].train_number, '12301');
});

test('4. Booking, simulated payment failure & success, PNR lookup, and cancellation', async () => {
  const date = todayDateStr();
  const searchData = await fetch(`${baseUrl}/trains/search?source=HWH&destination=NDLS&date=${date}`).then((r) =>
    r.json()
  );
  const train = searchData.trains[0];
  const cls = train.classes.find((c) => c.class_code === '3A');
  const initialSeats = cls.available_seats;

  // Create booking for 2 passengers
  const bookRes = await fetch(`${baseUrl}/bookings`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${passengerToken}`
    },
    body: JSON.stringify({
      trainId: train.id,
      sourceCode: 'HWH',
      destCode: 'NDLS',
      journeyDate: date,
      classCode: '3A',
      passengers: [
        { name: 'Rahul Sharma', age: 28, gender: 'Male', berth_preference: 'Lower' },
        { name: 'Priya Sharma', age: 26, gender: 'Female', berth_preference: 'Lower' }
      ]
    })
  });
  assert.equal(bookRes.status, 201);
  const bookData = await bookRes.json();
  createdPnr = bookData.booking.pnr;
  assert.equal(bookData.booking.booking_status, 'PENDING_PAYMENT');
  assert.equal(bookData.booking.passengers.length, 2);

  // Simulate payment failure -> releases seats
  const failPayRes = await fetch(`${baseUrl}/bookings/${createdPnr}/pay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${passengerToken}`
    },
    body: JSON.stringify({ paymentMethod: 'UPI', simulateOutcome: 'FAIL' })
  });
  assert.equal(failPayRes.status, 402);

  // Retry payment with success -> re-reserves seats & confirms
  const okPayRes = await fetch(`${baseUrl}/bookings/${createdPnr}/pay`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${passengerToken}`
    },
    body: JSON.stringify({ paymentMethod: 'UPI', simulateOutcome: 'SUCCESS' })
  });
  assert.equal(okPayRes.status, 200);
  const okPayData = await okPayRes.json();
  assert.equal(okPayData.booking.booking_status, 'CONFIRMED');
  assert.equal(okPayData.booking.payment.payment_status, 'PAID');

  // Check seats decremented by 2
  const availAfterBook = await fetch(
    `${baseUrl}/trains/${train.id}/availability?source=HWH&destination=NDLS&date=${date}&classCode=3A`
  ).then((r) => r.json());
  assert.equal(availAfterBook.available_seats, initialSeats - 2);

  // PNR status check
  const pnrRes = await fetch(`${baseUrl}/bookings/pnr/${createdPnr}`);
  assert.equal(pnrRes.status, 200);
  const pnrData = await pnrRes.json();
  assert.equal(pnrData.booking.pnr, createdPnr);

  // Cancel ticket -> restores seats & marks REFUNDED
  const cancelRes = await fetch(`${baseUrl}/bookings/${createdPnr}/cancel`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${passengerToken}` }
  });
  assert.equal(cancelRes.status, 200);
  const cancelData = await cancelRes.json();
  assert.equal(cancelData.booking.booking_status, 'CANCELLED');
  assert.equal(cancelData.booking.payment.payment_status, 'REFUNDED');

  const availAfterCancel = await fetch(
    `${baseUrl}/trains/${train.id}/availability?source=HWH&destination=NDLS&date=${date}&classCode=3A`
  ).then((r) => r.json());
  assert.equal(availAfterCancel.available_seats, initialSeats);
});

test('5. Admin RBAC and train/station management', async () => {
  // Passenger should be rejected from admin endpoints
  const forbiddenRes = await fetch(`${baseUrl}/admin/stats`, {
    headers: { Authorization: `Bearer ${passengerToken}` }
  });
  assert.equal(forbiddenRes.status, 403);

  // Admin can view stats
  const statsRes = await fetch(`${baseUrl}/admin/stats`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  assert.equal(statsRes.status, 200);
  const statsData = await statsRes.json();
  assert.ok(statsData.stats.totalTrains >= 8);
});
