import express from 'express';
import db, { logSystem, withTransaction } from '../db/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import {
  calculateDuration,
  calculateFare,
  formatSeatNumber,
  generatePNR,
  generateTransactionRef,
  getDayOfWeekShort,
  isValidFutureOrTodayDate
} from '../utils/helpers.js';

const router = express.Router();

async function getFullBookingByPnr(pnr) {
  const booking = await db
    .prepare(
      `
      SELECT b.*,
             t.train_number, t.train_name, t.train_type,
             s1.code AS source_code, s1.name AS source_name, s1.city AS source_city,
             s2.code AS dest_code, s2.name AS dest_name, s2.city AS dest_city,
             ts1.departure_time, ts1.day_number AS dep_day,
             ts2.arrival_time, ts2.day_number AS arr_day,
             u.name AS user_name, u.email AS user_email
      FROM bookings b
      JOIN trains t ON t.id = b.train_id
      JOIN stations s1 ON s1.id = b.source_station_id
      JOIN stations s2 ON s2.id = b.dest_station_id
      LEFT JOIN train_stops ts1 ON ts1.train_id = b.train_id AND ts1.station_id = b.source_station_id
      LEFT JOIN train_stops ts2 ON ts2.train_id = b.train_id AND ts2.station_id = b.dest_station_id
      JOIN users u ON u.id = b.user_id
      WHERE b.pnr = ?
    `
    )
    .get(pnr);

  if (!booking) return null;

  const passengers = await db
    .prepare('SELECT id, name, age, gender, berth_preference, seat_number, passenger_status FROM passengers WHERE booking_id = ? ORDER BY id')
    .all(booking.id);

  const payment = await db
    .prepare('SELECT id, amount, payment_method, transaction_ref, payment_status, refund_amount, created_at FROM payments WHERE booking_id = ? ORDER BY id DESC LIMIT 1')
    .get(booking.id);

  return {
    ...booking,
    duration: calculateDuration(booking.departure_time, booking.dep_day || 1, booking.arrival_time, booking.arr_day || 1),
    passengers,
    payment: payment || null
  };
}

// Create a reservation (PENDING_PAYMENT until simulated payment succeeds)
router.post('/bookings', requireAuth, async (req, res) => {
  const { trainId, sourceCode, destCode, journeyDate, classCode, passengers } = req.body || {};

  if (!trainId || !sourceCode || !destCode || !journeyDate || !classCode) {
    return res.status(400).json({ error: 'Missing required journey details.' });
  }

  if (!isValidFutureOrTodayDate(String(journeyDate))) {
    return res.status(400).json({ error: 'Invalid journey date. Cannot book for a past date.' });
  }

  if (!Array.isArray(passengers) || passengers.length === 0) {
    return res.status(400).json({ error: 'At least one passenger is required.' });
  }

  if (passengers.length > 6) {
    return res.status(400).json({ error: 'Maximum 6 passengers are allowed per booking.' });
  }

  for (let i = 0; i < passengers.length; i++) {
    const p = passengers[i];
    if (!p.name || !String(p.name).trim()) {
      return res.status(400).json({ error: `Passenger ${i + 1}: Name is required.` });
    }
    const age = Number(p.age);
    if (!Number.isInteger(age) || age < 1 || age > 120) {
      return res.status(400).json({ error: `Passenger ${i + 1}: Age must be between 1 and 120.` });
    }
    if (!['Male', 'Female', 'Other'].includes(p.gender)) {
      return res.status(400).json({ error: `Passenger ${i + 1}: Valid gender (Male, Female, Other) is required.` });
    }
  }

  try {
    const pnr = await withTransaction(async () => {
      const train = await db.prepare('SELECT * FROM trains WHERE id = ? AND is_active = 1').get(Number(trainId));
      if (!train) {
        const err = new Error('Selected train not found or is currently inactive.');
        err.status = 404;
        throw err;
      }

      const dayShort = getDayOfWeekShort(String(journeyDate));
      const runningDays = train.running_days.split(',').map((d) => d.trim());
      if (!runningDays.includes(dayShort)) {
        const err = new Error(`This train does not run on ${dayShort}.`);
        err.status = 400;
        throw err;
      }

      const srcStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(String(sourceCode).toUpperCase());
      const destStation = await db.prepare('SELECT * FROM stations WHERE code = ?').get(String(destCode).toUpperCase());
      if (!srcStation || !destStation) {
        const err = new Error('Invalid source or destination station.');
        err.status = 404;
        throw err;
      }

      const s1 = await db
        .prepare('SELECT * FROM train_stops WHERE train_id = ? AND station_id = ?')
        .get(train.id, srcStation.id);
      const s2 = await db
        .prepare('SELECT * FROM train_stops WHERE train_id = ? AND station_id = ?')
        .get(train.id, destStation.id);

      if (!s1 || !s2 || s1.stop_order >= s2.stop_order) {
        const err = new Error('Invalid route for the selected train.');
        err.status = 400;
        throw err;
      }

      const cls = await db
        .prepare('SELECT * FROM train_classes WHERE train_id = ? AND class_code = ?')
        .get(train.id, String(classCode).toUpperCase());
      if (!cls) {
        const err = new Error('Selected travel class is not available on this train.');
        err.status = 404;
        throw err;
      }

      // Ensure seat_inventory row exists for this train/date/class
      let inv = await db
        .prepare('SELECT * FROM seat_inventory WHERE train_id = ? AND journey_date = ? AND class_code = ?')
        .get(train.id, String(journeyDate), cls.class_code);

      if (!inv) {
        await db.prepare(
          'INSERT INTO seat_inventory (train_id, journey_date, class_code, available_seats, next_seat_number) VALUES (?, ?, ?, ?, 1)'
        ).run(train.id, String(journeyDate), cls.class_code, cls.total_seats);

        inv = await db
          .prepare('SELECT * FROM seat_inventory WHERE train_id = ? AND journey_date = ? AND class_code = ?')
          .get(train.id, String(journeyDate), cls.class_code);
      }

      if (inv.available_seats < passengers.length) {
        const err = new Error(
          `Only ${inv.available_seats} seat(s) available in ${cls.class_code}, but ${passengers.length} requested.`
        );
        err.status = 409;
        throw err;
      }

      const distanceKm = s2.distance_km - s1.distance_km;
      const farePerPassenger = calculateFare(cls.base_fare, cls.fare_per_km, distanceKm);
      const totalFare = farePerPassenger * passengers.length;

      let generatedPnr = generatePNR();
      while (await db.prepare('SELECT id FROM bookings WHERE pnr = ?').get(generatedPnr)) {
        generatedPnr = generatePNR();
      }

      const bookingRes = await db
        .prepare(
          `INSERT INTO bookings (pnr, user_id, train_id, source_station_id, dest_station_id, journey_date, class_code, total_fare, booking_status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_PAYMENT')`
        )
        .run(
          generatedPnr,
          req.user.id,
          train.id,
          srcStation.id,
          destStation.id,
          String(journeyDate),
          cls.class_code,
          totalFare
        );

      const bookingId = Number(bookingRes.lastInsertRowid);

      // Reserve seats immediately during checkout so no two users get the same seat
      let seatIdx = inv.next_seat_number;
      const insertPassenger = db.prepare(
        `INSERT INTO passengers (booking_id, name, age, gender, berth_preference, seat_number, passenger_status)
         VALUES (?, ?, ?, ?, ?, ?, 'PENDING')`
      );

      for (const p of passengers) {
        const seatLabel = formatSeatNumber(cls.class_code, seatIdx);
        seatIdx += 1;
        await insertPassenger.run(
          bookingId,
          String(p.name).trim(),
          Number(p.age),
          p.gender,
          p.berth_preference || 'No Preference',
          seatLabel
        );
      }

      await db.prepare(
        'UPDATE seat_inventory SET available_seats = available_seats - ?, next_seat_number = ? WHERE id = ?'
      ).run(passengers.length, seatIdx, inv.id);

      return generatedPnr;
    });

    const fullBooking = await getFullBookingByPnr(pnr);
    await logSystem('INFO', 'booking', `Booking created (PENDING_PAYMENT) PNR ${pnr}`, req.user.id);
    return res.status(201).json({
      message: 'Reservation initiated. Complete demonstration payment to confirm your ticket.',
      booking: fullBooking
    });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) {
      await logSystem('ERROR', 'booking', err.message, req.user.id);
    }
    return res.status(status).json({ error: err.message || 'Failed to create booking.' });
  }
});

// Simulated payment endpoint (supports 'SUCCESS' or 'FAIL')
router.post('/bookings/:pnr/pay', requireAuth, async (req, res) => {
  const { pnr } = req.params;
  const { paymentMethod, simulateOutcome = 'SUCCESS' } = req.body || {};

  const allowedMethods = ['UPI', 'DEBIT_CARD', 'CREDIT_CARD', 'NET_BANKING'];
  if (!paymentMethod || !allowedMethods.includes(paymentMethod)) {
    return res.status(400).json({ error: 'Please select a valid demonstration payment method.' });
  }

  try {
    const result = await withTransaction(async () => {
      const booking = await db.prepare('SELECT * FROM bookings WHERE pnr = ?').get(pnr);
      if (!booking) {
        const err = new Error('Booking not found.');
        err.status = 404;
        throw err;
      }

      if (booking.user_id !== req.user.id && req.user.role !== 'admin') {
        const err = new Error('You are not authorised to pay for this booking.');
        err.status = 403;
        throw err;
      }

      if (booking.booking_status === 'CONFIRMED') {
        const err = new Error('This booking is already confirmed and paid.');
        err.status = 400;
        throw err;
      }

      if (booking.booking_status === 'CANCELLED') {
        const err = new Error('Cannot process payment for a cancelled booking.');
        err.status = 400;
        throw err;
      }

      const txnRef = generateTransactionRef();
      const passengerCount = (await db
        .prepare('SELECT COUNT(*) AS count FROM passengers WHERE booking_id = ?')
        .get(booking.id)).count;

      if (simulateOutcome === 'FAIL') {
        await db.prepare(
          `INSERT INTO payments (booking_id, amount, payment_method, transaction_ref, payment_status)
           VALUES (?, ?, ?, ?, 'FAILED')`
        ).run(booking.id, booking.total_fare, paymentMethod, txnRef);

        // If previously PENDING_PAYMENT, release the held seats back to inventory
        if (booking.booking_status === 'PENDING_PAYMENT') {
          await db.prepare(
            'UPDATE seat_inventory SET available_seats = available_seats + ? WHERE train_id = ? AND journey_date = ? AND class_code = ?'
          ).run(passengerCount, booking.train_id, booking.journey_date, booking.class_code);
        }

        await db.prepare("UPDATE bookings SET booking_status = 'FAILED' WHERE id = ?").run(booking.id);
        return { success: false, txnRef };
      }

      // If retrying from FAILED, re-check and deduct seats
      if (booking.booking_status === 'FAILED') {
        const inv = await db
          .prepare('SELECT * FROM seat_inventory WHERE train_id = ? AND journey_date = ? AND class_code = ?')
          .get(booking.train_id, booking.journey_date, booking.class_code);
        if (!inv || inv.available_seats < passengerCount) {
          const err = new Error('Seats are no longer available for this train and class.');
          err.status = 409;
          throw err;
        }
        await db.prepare('UPDATE seat_inventory SET available_seats = available_seats - ? WHERE id = ?').run(
          passengerCount,
          inv.id
        );
      }

      await db.prepare(
        `INSERT INTO payments (booking_id, amount, payment_method, transaction_ref, payment_status)
         VALUES (?, ?, ?, ?, 'PAID')`
      ).run(booking.id, booking.total_fare, paymentMethod, txnRef);

      await db.prepare("UPDATE bookings SET booking_status = 'CONFIRMED' WHERE id = ?").run(booking.id);
      await db.prepare("UPDATE passengers SET passenger_status = 'CONFIRMED' WHERE booking_id = ?").run(booking.id);

      return { success: true, txnRef };
    });

    const fullBooking = await getFullBookingByPnr(pnr);
    if (!result.success) {
      await logSystem('WARN', 'payment', `Simulated payment failed for PNR ${pnr} (${result.txnRef})`, req.user.id);
      return res.status(402).json({
        error: 'Demonstration payment failed or was declined. No amount was charged.',
        booking: fullBooking
      });
    }

    await logSystem('INFO', 'payment', `Simulated payment succeeded for PNR ${pnr} (${result.txnRef})`, req.user.id);
    return res.json({
      message: 'Payment successful! Your railway ticket is confirmed.',
      booking: fullBooking
    });
  } catch (err) {
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || 'Payment processing error.' });
  }
});

// Logged-in user's booking history
router.get('/bookings/my', requireAuth, async (req, res) => {
  const rows = await db
    .prepare('SELECT pnr FROM bookings WHERE user_id = ? ORDER BY id DESC')
    .all(req.user.id);

  const bookings = await Promise.all(rows.map((r) => getFullBookingByPnr(r.pnr)));
  return res.json({ bookings });
});

// PNR status lookup
router.get('/bookings/pnr/:pnr', optionalAuth, async (req, res) => {
  const pnr = String(req.params.pnr).trim();
  if (!/^\d{10}$/.test(pnr)) {
    return res.status(400).json({ error: 'Invalid PNR format. PNR must be a 10-digit number.' });
  }

  const booking = await getFullBookingByPnr(pnr);
  if (!booking) {
    return res.status(404).json({ error: `No reservation found with PNR ${pnr}.` });
  }

  return res.json({ booking });
});

// Cancel an eligible booking
router.post('/bookings/:pnr/cancel', requireAuth, async (req, res) => {
  const { pnr } = req.params;

  try {
    await withTransaction(async () => {
      const booking = await db.prepare('SELECT * FROM bookings WHERE pnr = ?').get(pnr);
      if (!booking) {
        const err = new Error('Booking not found.');
        err.status = 404;
        throw err;
      }

      if (booking.user_id !== req.user.id && req.user.role !== 'admin') {
        const err = new Error('You are not authorised to cancel another user’s booking.');
        err.status = 403;
        throw err;
      }

      if (booking.booking_status === 'CANCELLED') {
        const err = new Error('This ticket has already been cancelled.');
        err.status = 400;
        throw err;
      }

      if (booking.booking_status === 'FAILED') {
        const err = new Error('Failed bookings cannot be cancelled.');
        err.status = 400;
        throw err;
      }

      if (!isValidFutureOrTodayDate(booking.journey_date)) {
        const err = new Error('Cancellation is not permitted for past journey dates.');
        err.status = 400;
        throw err;
      }

      const passengerCount = (await db
        .prepare('SELECT COUNT(*) AS count FROM passengers WHERE booking_id = ?')
        .get(booking.id)).count;

      // Restore seats to inventory
      await db.prepare(
        'UPDATE seat_inventory SET available_seats = available_seats + ? WHERE train_id = ? AND journey_date = ? AND class_code = ?'
      ).run(passengerCount, booking.train_id, booking.journey_date, booking.class_code);

      await db.prepare(
        "UPDATE bookings SET booking_status = 'CANCELLED', cancelled_at = datetime('now') WHERE id = ?"
      ).run(booking.id);

      await db.prepare("UPDATE passengers SET passenger_status = 'CANCELLED' WHERE booking_id = ?").run(booking.id);

      // Record simulated refund if payment was PAID
      const paidPayment = await db
        .prepare("SELECT * FROM payments WHERE booking_id = ? AND payment_status = 'PAID' ORDER BY id DESC LIMIT 1")
        .get(booking.id);

      if (paidPayment) {
        const refundAmount = Math.round(paidPayment.amount * 0.9); // 10% simulated cancellation fee
        await db.prepare("UPDATE payments SET payment_status = 'REFUNDED', refund_amount = ? WHERE id = ?").run(
          refundAmount,
          paidPayment.id
        );
      }
    });

    const fullBooking = await getFullBookingByPnr(pnr);
    await logSystem('INFO', 'cancellation', `Booking cancelled PNR ${pnr}`, req.user.id);
    return res.json({
      message: 'Ticket cancelled successfully. Seats have been released and simulated refund initiated.',
      booking: fullBooking
    });
  } catch (err) {
    const status = err.status || 500;
    return res.status(status).json({ error: err.message || 'Failed to cancel ticket.' });
  }
});

export default router;
