import React, { useState } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Plus,
  Trash2,
  UserCheck,
  XCircle
} from 'lucide-react';
import { apiRequest } from '../api/client';

const EMPTY_PASSENGER = { name: '', age: '', gender: 'Male', berth_preference: 'No Preference' };

export default function BookingPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { train, cls, existingBooking } = location.state || {};

  const [passengers, setPassengers] = useState([{ ...EMPTY_PASSENGER }]);
  const [booking, setBooking] = useState(existingBooking || null);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [step, setStep] = useState(
    existingBooking ? (existingBooking.booking_status === 'CONFIRMED' ? 'confirmed' : 'payment') : 'passengers'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!train && !booking) {
    return (
      <div className="container">
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <h3>No Journey Selected</h3>
          <p style={{ color: 'var(--text-muted)', margin: '8px 0 18px' }}>
            Please search for a train and select a travel class to begin booking.
          </p>
          <Link to="/" className="btn btn-primary">
            Search Trains
          </Link>
        </div>
      </div>
    );
  }

  function updatePassenger(idx, field, value) {
    setPassengers((prev) => prev.map((p, i) => (i === idx ? { ...p, [field]: value } : p)));
  }

  function addPassenger() {
    if (passengers.length >= 6) return;
    setPassengers((prev) => [...prev, { ...EMPTY_PASSENGER }]);
  }

  function removePassenger(idx) {
    if (passengers.length <= 1) return;
    setPassengers((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleCreateBooking(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest('/bookings', {
        method: 'POST',
        body: JSON.stringify({
          trainId: train.id,
          sourceCode: train.source.code,
          destCode: train.destination.code,
          journeyDate: train.journey_date,
          classCode: cls.class_code,
          passengers: passengers.map((p) => ({
            ...p,
            age: Number(p.age)
          }))
        })
      });
      setBooking(data.booking);
      setStep('payment');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handlePayment(simulateOutcome) {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest(`/bookings/${booking.pnr}/pay`, {
        method: 'POST',
        body: JSON.stringify({
          paymentMethod,
          simulateOutcome
        })
      });
      setBooking(data.booking);
      setStep('confirmed');
    } catch (err) {
      if (err.data?.booking) {
        setBooking(err.data.booking);
      }
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const totalFare = booking ? booking.total_fare : cls.fare * passengers.length;

  return (
    <div className="container">
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 340px', gap: 24, alignItems: 'start' }}>
        <div>
          {error && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {step === 'passengers' && (
            <form className="card" onSubmit={handleCreateBooking}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2>
                  <UserCheck size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
                  Passenger Details
                </h2>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={addPassenger}
                  disabled={passengers.length >= 6 || passengers.length >= cls.available_seats}
                >
                  <Plus size={15} /> Add Passenger ({passengers.length}/6)
                </button>
              </div>

              {passengers.map((p, idx) => (
                <div
                  key={idx}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: 16,
                    marginBottom: 14,
                    background: '#f8fafc'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                    <strong>Passenger {idx + 1}</strong>
                    {passengers.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => removePassenger(idx)}
                      >
                        <Trash2 size={14} /> Remove
                      </button>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1.2fr', gap: 12 }}>
                    <div className="field">
                      <label>Full Name</label>
                      <input
                        type="text"
                        className="input"
                        placeholder="Passenger Name"
                        value={p.name}
                        onChange={(e) => updatePassenger(idx, 'name', e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Age</label>
                      <input
                        type="number"
                        className="input"
                        min={1}
                        max={120}
                        placeholder="Age"
                        value={p.age}
                        onChange={(e) => updatePassenger(idx, 'age', e.target.value)}
                        required
                      />
                    </div>
                    <div className="field">
                      <label>Gender</label>
                      <select
                        className="select"
                        value={p.gender}
                        onChange={(e) => updatePassenger(idx, 'gender', e.target.value)}
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="field">
                      <label>Berth Preference</label>
                      <select
                        className="select"
                        value={p.berth_preference}
                        onChange={(e) => updatePassenger(idx, 'berth_preference', e.target.value)}
                      >
                        <option value="No Preference">No Preference</option>
                        <option value="Lower">Lower</option>
                        <option value="Middle">Middle</option>
                        <option value="Upper">Upper</option>
                        <option value="Side Lower">Side Lower</option>
                        <option value="Side Upper">Side Upper</option>
                      </select>
                    </div>
                  </div>
                </div>
              ))}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 18 }}>
                <button type="button" className="btn btn-outline" onClick={() => navigate('/')}>
                  Back to Search
                </button>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? 'Reserving Seats...' : 'Proceed to Demonstration Payment'}
                </button>
              </div>
            </form>
          )}

          {step === 'payment' && booking && (
            <div className="card">
              <h2>
                <CreditCard size={20} style={{ verticalAlign: 'middle', marginRight: 8 }} />
                Demonstration Payment
              </h2>
              <div className="alert alert-warning" style={{ marginTop: 12 }}>
                <AlertCircle size={18} />
                <span>
                  Academic Prototype Notice: This is a simulated payment process. Do not enter real card or bank credentials.
                </span>
              </div>

              <div style={{ marginBottom: 16 }}>
                <strong>PNR Generated:</strong>{' '}
                <span className="badge badge-navy" style={{ fontSize: '0.95rem' }}>
                  {booking.pnr}
                </span>{' '}
                • Status: <span className="badge badge-warning">{booking.booking_status}</span>
              </div>

              <div className="field" style={{ marginBottom: 18 }}>
                <label>Select Payment Method</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                  {[
                    { id: 'UPI', label: 'UPI (Demo)' },
                    { id: 'DEBIT_CARD', label: 'Debit Card (Demo)' },
                    { id: 'CREDIT_CARD', label: 'Credit Card (Demo)' },
                    { id: 'NET_BANKING', label: 'Net Banking (Demo)' }
                  ].map((m) => (
                    <label
                      key={m.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        padding: 12,
                        border: `2px solid ${paymentMethod === m.id ? 'var(--navy)' : 'var(--border)'}`,
                        borderRadius: 8,
                        cursor: 'pointer',
                        background: paymentMethod === m.id ? '#f1f5f9' : '#fff',
                        textTransform: 'none',
                        color: 'var(--text)'
                      }}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={paymentMethod === m.id}
                        onChange={() => setPaymentMethod(m.id)}
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={loading}
                  onClick={() => handlePayment('SUCCESS')}
                >
                  <CheckCircle2 size={17} />
                  {loading ? 'Processing...' : `Simulate Payment Success (₹${booking.total_fare})`}
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={loading}
                  onClick={() => handlePayment('FAIL')}
                >
                  <XCircle size={17} />
                  Simulate Payment Failure
                </button>
              </div>
            </div>
          )}

          {step === 'confirmed' && booking && (
            <div className="card">
              <div className="alert alert-success">
                <CheckCircle2 size={20} />
                <span>
                  <strong>Booking Confirmed!</strong> Your PNR is <strong>{booking.pnr}</strong>.
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
                <div>
                  <h3>
                    {booking.train_number} — {booking.train_name}
                  </h3>
                  <p style={{ color: 'var(--text-muted)' }}>
                    {booking.source_name} ({booking.source_code}) → {booking.dest_name} ({booking.dest_code}) •{' '}
                    {booking.journey_date} • Class {booking.class_code}
                  </p>
                </div>
                <div>
                  <span className="badge badge-success">{booking.booking_status}</span>
                </div>
              </div>

              <div className="table-wrap" style={{ marginBottom: 16 }}>
                <table>
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Passenger</th>
                      <th>Age / Gender</th>
                      <th>Allocated Seat</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {booking.passengers.map((p, idx) => (
                      <tr key={p.id}>
                        <td>{idx + 1}</td>
                        <td>{p.name}</td>
                        <td>
                          {p.age} / {p.gender}
                        </td>
                        <td>
                          <strong>{p.seat_number}</strong>
                        </td>
                        <td>
                          <span className="badge badge-success">{p.passenger_status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {booking.payment && (
                <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: 18 }}>
                  Payment Reference: <strong>{booking.payment.transaction_ref}</strong> • Method:{' '}
                  {booking.payment.payment_method} • Paid: ₹{booking.payment.amount}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <Link to={`/pnr?pnr=${booking.pnr}`} className="btn btn-navy">
                  View / Print Ticket
                </Link>
                <Link to="/bookings" className="btn btn-outline">
                  Go to My Bookings
                </Link>
              </div>
            </div>
          )}
        </div>

        <aside className="card">
          <h3 style={{ marginBottom: 12 }}>Journey Summary</h3>
          <div style={{ fontSize: '0.92rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div>
              <strong>Train:</strong>{' '}
              {booking ? `${booking.train_number} ${booking.train_name}` : `${train.train_number} ${train.train_name}`}
            </div>
            <div>
              <strong>Route:</strong>{' '}
              {booking
                ? `${booking.source_code} → ${booking.dest_code}`
                : `${train.source.code} → ${train.destination.code}`}
            </div>
            <div>
              <strong>Date:</strong> {booking ? booking.journey_date : train.journey_date}
            </div>
            <div>
              <strong>Class:</strong> {booking ? booking.class_code : `${cls.class_code} (${cls.class_name})`}
            </div>
            <div>
              <strong>Passengers:</strong> {booking ? booking.passengers.length : passengers.length}
            </div>
            <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '6px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.1rem', fontWeight: 800 }}>
              <span>Total Fare</span>
              <span>₹{totalFare}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
