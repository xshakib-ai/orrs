import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Printer, Search, XCircle } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function PnrStatusPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPnr = searchParams.get('pnr') || '';
  const [pnrInput, setPnrInput] = useState(initialPnr);
  const [booking, setBooking] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const { user } = useAuth();

  async function lookupPnr(targetPnr) {
    if (!targetPnr) return;
    setError('');
    setMessage('');
    setLoading(true);
    try {
      const data = await apiRequest(`/bookings/pnr/${encodeURIComponent(targetPnr.trim())}`);
      setBooking(data.booking);
    } catch (err) {
      setBooking(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialPnr) {
      lookupPnr(initialPnr);
    }
  }, [initialPnr]);

  function handleSubmit(e) {
    e.preventDefault();
    setSearchParams({ pnr: pnrInput.trim() });
    lookupPnr(pnrInput.trim());
  }

  async function handleCancel() {
    if (!booking) return;
    if (!window.confirm(`Are you sure you want to cancel ticket PNR ${booking.pnr}?`)) return;
    setError('');
    setMessage('');
    try {
      const data = await apiRequest(`/bookings/${booking.pnr}/cancel`, { method: 'POST' });
      setBooking(data.booking);
      setMessage(data.message);
    } catch (err) {
      setError(err.message);
    }
  }

  function statusBadgeClass(status) {
    if (status === 'CONFIRMED' || status === 'PAID') return 'badge-success';
    if (status === 'CANCELLED' || status === 'FAILED') return 'badge-danger';
    return 'badge-warning';
  }

  const canCancel =
    booking &&
    user &&
    (booking.user_id === user.id || user.role === 'admin') &&
    (booking.booking_status === 'CONFIRMED' || booking.booking_status === 'PENDING_PAYMENT');

  return (
    <div className="container" style={{ maxWidth: 880 }}>
      <div className="card no-print" style={{ marginBottom: 24 }}>
        <h2 style={{ marginBottom: 12 }}>PNR Status Enquiry</h2>
        <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <input
            type="text"
            className="input"
            style={{ flex: 1, minWidth: 240 }}
            placeholder="Enter 10-digit PNR number"
            value={pnrInput}
            onChange={(e) => setPnrInput(e.target.value)}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            <Search size={17} /> {loading ? 'Checking...' : 'Check Status'}
          </button>
        </form>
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

      {booking && (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 700 }}>PNR NUMBER</div>
              <h2 style={{ fontSize: '1.5rem' }}>{booking.pnr}</h2>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <span className={`badge ${statusBadgeClass(booking.booking_status)}`}>
                {booking.booking_status}
              </span>
              <button type="button" className="btn btn-outline btn-sm no-print" onClick={() => window.print()}>
                <Printer size={15} /> Print Ticket
              </button>
              {canCancel && (
                <button type="button" className="btn btn-danger btn-sm no-print" onClick={handleCancel}>
                  <XCircle size={15} /> Cancel Ticket
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 12,
              padding: 14,
              background: '#f8fafc',
              borderRadius: 10,
              marginBottom: 18
            }}
          >
            <div>
              <div className="station-meta">Train</div>
              <strong>
                {booking.train_number} — {booking.train_name}
              </strong>
            </div>
            <div>
              <div className="station-meta">From → To</div>
              <strong>
                {booking.source_code} ({booking.departure_time}) → {booking.dest_code} ({booking.arrival_time})
              </strong>
            </div>
            <div>
              <div className="station-meta">Journey Date</div>
              <strong>{booking.journey_date}</strong>
            </div>
            <div>
              <div className="station-meta">Class & Fare</div>
              <strong>
                {booking.class_code} • ₹{booking.total_fare}
              </strong>
            </div>
          </div>

          <h4 style={{ marginBottom: 10 }}>Passenger Details</h4>
          <div className="table-wrap" style={{ marginBottom: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Name</th>
                  <th>Age</th>
                  <th>Gender</th>
                  <th>Berth Pref</th>
                  <th>Seat Number</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {booking.passengers.map((p, idx) => (
                  <tr key={p.id}>
                    <td>{idx + 1}</td>
                    <td>{p.name}</td>
                    <td>{p.age}</td>
                    <td>{p.gender}</td>
                    <td>{p.berth_preference}</td>
                    <td>
                      <strong>{p.seat_number || '-'}</strong>
                    </td>
                    <td>
                      <span className={`badge ${statusBadgeClass(p.passenger_status)}`}>
                        {p.passenger_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {booking.payment && (
            <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>
              <strong>Payment:</strong> {booking.payment.payment_status} via {booking.payment.payment_method} (Ref:{' '}
              {booking.payment.transaction_ref})
              {booking.payment.payment_status === 'REFUNDED' &&
                ` • Simulated Refund: ₹${booking.payment.refund_amount}`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
