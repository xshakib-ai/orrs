import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, CreditCard, Eye, Ticket, XCircle } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function MyBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const navigate = useNavigate();

  async function loadBookings() {
    setLoading(true);
    try {
      const data = await apiRequest('/bookings/my');
      setBookings(data.bookings);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBookings();
  }, []);

  async function handleCancel(pnr) {
    if (!window.confirm(`Cancel reservation PNR ${pnr}?`)) return;
    setError('');
    setMessage('');
    try {
      const data = await apiRequest(`/bookings/${pnr}/cancel`, { method: 'POST' });
      setMessage(data.message);
      await loadBookings();
    } catch (err) {
      setError(err.message);
    }
  }

  const filtered = bookings.filter((b) => (filter === 'ALL' ? true : b.booking_status === filter));

  function badgeClass(status) {
    if (status === 'CONFIRMED') return 'badge-success';
    if (status === 'CANCELLED' || status === 'FAILED') return 'badge-danger';
    return 'badge-warning';
  }

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
        <h2>
          <Ticket size={22} style={{ verticalAlign: 'middle', marginRight: 8 }} />
          My Booking History
        </h2>
        <Link to="/" className="btn btn-primary btn-sm">
          Book New Ticket
        </Link>
      </div>

      <div className="tabs">
        {['ALL', 'CONFIRMED', 'PENDING_PAYMENT', 'CANCELLED', 'FAILED'].map((tab) => (
          <button
            key={tab}
            type="button"
            className={`tab-btn ${filter === tab ? 'active' : ''}`}
            onClick={() => setFilter(tab)}
          >
            {tab.replace('_', ' ')}
          </button>
        ))}
      </div>

      {error && (
        <div className="alert alert-error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {message && (
        <div className="alert alert-success">
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {loading ? (
        <div className="card">Loading your bookings...</div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <p style={{ color: 'var(--text-muted)' }}>No bookings found in this category.</p>
        </div>
      ) : (
        filtered.map((b) => (
          <div key={b.id} className="train-card">
            <div className="train-header">
              <div>
                <strong>PNR: {b.pnr}</strong> •{' '}
                <span className="train-title">
                  {b.train_number} — {b.train_name}
                </span>
              </div>
              <span className={`badge ${badgeClass(b.booking_status)}`}>{b.booking_status}</span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 12,
                padding: '12px 0'
              }}
            >
              <div>
                <strong>
                  {b.source_code} → {b.dest_code}
                </strong>{' '}
                • Journey Date: <strong>{b.journey_date}</strong> • Class: <strong>{b.class_code}</strong>
                <div className="station-meta">
                  Passengers: {b.passengers.map((p) => `${p.name} (${p.seat_number || '-'})`).join(', ')}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>₹{b.total_fare}</div>
                {b.payment?.payment_status === 'REFUNDED' && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--success)' }}>
                    Refunded: ₹{b.payment.refund_amount}
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Link to={`/pnr?pnr=${b.pnr}`} className="btn btn-outline btn-sm">
                <Eye size={14} /> View Details
              </Link>
              {(b.booking_status === 'PENDING_PAYMENT' || b.booking_status === 'FAILED') && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => navigate('/book', { state: { existingBooking: b } })}
                >
                  <CreditCard size={14} /> Complete Payment
                </button>
              )}
              {(b.booking_status === 'CONFIRMED' || b.booking_status === 'PENDING_PAYMENT') && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => handleCancel(b.pnr)}>
                  <XCircle size={14} /> Cancel Ticket
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
