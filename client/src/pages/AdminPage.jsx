import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Shield, Trash2 } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function AdminPage() {
  const [tab, setTab] = useState('trains');
  const [stats, setStats] = useState(null);
  const [trains, setTrains] = useState([]);
  const [stations, setStations] = useState([]);
  const [users, setUsers] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Add Station Form
  const [stForm, setStForm] = useState({ code: '', name: '', city: '', state: '' });

  // Add Train Form
  const [trainForm, setTrainForm] = useState({
    train_number: '',
    train_name: '',
    train_type: 'Superfast',
    source_code: 'HWH',
    source_dep: '08:00',
    dest_code: 'NDLS',
    dest_arr: '22:00',
    distance_km: '1450',
    class_code: '3A',
    class_name: 'AC 3 Tier',
    total_seats: '72',
    base_fare: '400',
    fare_per_km: '1.1'
  });

  async function loadAll() {
    try {
      const [sData, tData, stData, uData, bData, lData] = await Promise.all([
        apiRequest('/admin/stats'),
        apiRequest('/admin/trains'),
        apiRequest('/stations'),
        apiRequest('/admin/users'),
        apiRequest('/admin/bookings'),
        apiRequest('/admin/logs')
      ]);
      setStats(sData.stats);
      setTrains(tData.trains);
      setStations(stData.stations);
      setUsers(uData.users);
      setBookings(bData.bookings);
      setLogs(lData.logs);
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleAddStation(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const data = await apiRequest('/admin/stations', {
        method: 'POST',
        body: JSON.stringify(stForm)
      });
      setMessage(data.message);
      setStForm({ code: '', name: '', city: '', state: '' });
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleAddTrain(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const payload = {
        train_number: trainForm.train_number,
        train_name: trainForm.train_name,
        train_type: trainForm.train_type,
        running_days: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun',
        stops: [
          {
            station_code: trainForm.source_code,
            arrival_time: null,
            departure_time: trainForm.source_dep,
            day_number: 1,
            distance_km: 0
          },
          {
            station_code: trainForm.dest_code,
            arrival_time: trainForm.dest_arr,
            departure_time: null,
            day_number: 1,
            distance_km: Number(trainForm.distance_km)
          }
        ],
        classes: [
          {
            class_code: trainForm.class_code,
            class_name: trainForm.class_name,
            total_seats: Number(trainForm.total_seats),
            base_fare: Number(trainForm.base_fare),
            fare_per_km: Number(trainForm.fare_per_km)
          }
        ]
      };
      const data = await apiRequest('/admin/trains', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setMessage(data.message);
      setTrainForm((prev) => ({ ...prev, train_number: '', train_name: '' }));
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleTrainActive(train) {
    setError('');
    setMessage('');
    try {
      const data = await apiRequest(`/admin/trains/${train.id}`, {
        method: 'PUT',
        body: JSON.stringify({ is_active: train.is_active ? 0 : 1 })
      });
      setMessage(data.message);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteTrain(trainId) {
    if (!window.confirm('Delete or deactivate this train?')) return;
    setError('');
    setMessage('');
    try {
      const data = await apiRequest(`/admin/trains/${trainId}`, { method: 'DELETE' });
      setMessage(data.message);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleUserActive(u) {
    setError('');
    setMessage('');
    try {
      const data = await apiRequest(`/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: u.is_active ? 0 : 1 })
      });
      setMessage(data.message);
      loadAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="container">
      <h2 style={{ marginBottom: 16 }}>
        <Shield size={22} style={{ verticalAlign: 'middle', marginRight: 8 }} />
        Administrator Control Panel
      </h2>

      {stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 14,
            marginBottom: 22
          }}
        >
          {[
            { label: 'Total Trains', value: stats.totalTrains },
            { label: 'Stations', value: stats.totalStations },
            { label: 'Registered Users', value: stats.totalUsers },
            { label: 'Total Bookings', value: stats.totalBookings },
            { label: 'Confirmed Tickets', value: stats.confirmedBookings },
            { label: 'Demo Revenue', value: `₹${stats.revenue}` }
          ].map((s) => (
            <div key={s.label} className="card" style={{ padding: 16 }}>
              <div className="station-meta">{s.label}</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--navy)' }}>{s.value}</div>
            </div>
          ))}
        </div>
      )}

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

      <div className="tabs">
        {[
          { id: 'trains', label: 'Trains & Schedules' },
          { id: 'stations', label: 'Stations' },
          { id: 'users', label: 'Users' },
          { id: 'bookings', label: 'All Reservations' },
          { id: 'logs', label: 'System Logs' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            className={`tab-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'trains' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <form className="card" onSubmit={handleAddTrain}>
            <h3 style={{ marginBottom: 14 }}>Add New Train</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div className="field">
                <label>Train Number</label>
                <input
                  className="input"
                  placeholder="e.g. 12801"
                  value={trainForm.train_number}
                  onChange={(e) => setTrainForm({ ...trainForm, train_number: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Train Name</label>
                <input
                  className="input"
                  placeholder="e.g. Purushottam Express"
                  value={trainForm.train_name}
                  onChange={(e) => setTrainForm({ ...trainForm, train_name: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Train Type</label>
                <select
                  className="select"
                  value={trainForm.train_type}
                  onChange={(e) => setTrainForm({ ...trainForm, train_type: e.target.value })}
                >
                  <option value="Rajdhani">Rajdhani</option>
                  <option value="Shatabdi">Shatabdi</option>
                  <option value="Superfast">Superfast</option>
                  <option value="Express">Express</option>
                </select>
              </div>
              <div className="field">
                <label>Source Station</label>
                <select
                  className="select"
                  value={trainForm.source_code}
                  onChange={(e) => setTrainForm({ ...trainForm, source_code: e.target.value })}
                >
                  {stations.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.city}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Departure Time</label>
                <input
                  type="time"
                  className="input"
                  value={trainForm.source_dep}
                  onChange={(e) => setTrainForm({ ...trainForm, source_dep: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Destination Station</label>
                <select
                  className="select"
                  value={trainForm.dest_code}
                  onChange={(e) => setTrainForm({ ...trainForm, dest_code: e.target.value })}
                >
                  {stations.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.city}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Arrival Time</label>
                <input
                  type="time"
                  className="input"
                  value={trainForm.dest_arr}
                  onChange={(e) => setTrainForm({ ...trainForm, dest_arr: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Distance (km)</label>
                <input
                  type="number"
                  className="input"
                  value={trainForm.distance_km}
                  onChange={(e) => setTrainForm({ ...trainForm, distance_km: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Class Code</label>
                <input
                  className="input"
                  value={trainForm.class_code}
                  onChange={(e) => setTrainForm({ ...trainForm, class_code: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Class Name</label>
                <input
                  className="input"
                  value={trainForm.class_name}
                  onChange={(e) => setTrainForm({ ...trainForm, class_name: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Total Seats</label>
                <input
                  type="number"
                  className="input"
                  value={trainForm.total_seats}
                  onChange={(e) => setTrainForm({ ...trainForm, total_seats: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Base Fare (₹)</label>
                <input
                  type="number"
                  className="input"
                  value={trainForm.base_fare}
                  onChange={(e) => setTrainForm({ ...trainForm, base_fare: e.target.value })}
                  required
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 14 }}>
              <Plus size={16} /> Add Train
            </button>
          </form>

          <div className="card table-wrap">
            <h3 style={{ marginBottom: 12 }}>Existing Trains</h3>
            <table>
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Route</th>
                  <th>Classes</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {trains.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <strong>{t.train_number}</strong>
                    </td>
                    <td>{t.train_name}</td>
                    <td>{t.train_type}</td>
                    <td>{t.stops.map((s) => s.code).join(' → ')}</td>
                    <td>{t.classes.map((c) => `${c.class_code} (${c.total_seats})`).join(', ')}</td>
                    <td>
                      <span className={`badge ${t.is_active ? 'badge-success' : 'badge-danger'}`}>
                        {t.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => toggleTrainActive(t)}
                      >
                        {t.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => deleteTrain(t.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'stations' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <form className="card" onSubmit={handleAddStation}>
            <h3 style={{ marginBottom: 12 }}>Add Station</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
              <div className="field">
                <label>Station Code</label>
                <input
                  className="input"
                  placeholder="e.g. LKO"
                  value={stForm.code}
                  onChange={(e) => setStForm({ ...stForm, code: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>Station Name</label>
                <input
                  className="input"
                  placeholder="e.g. Lucknow Charbagh"
                  value={stForm.name}
                  onChange={(e) => setStForm({ ...stForm, name: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>City</label>
                <input
                  className="input"
                  placeholder="Lucknow"
                  value={stForm.city}
                  onChange={(e) => setStForm({ ...stForm, city: e.target.value })}
                  required
                />
              </div>
              <div className="field">
                <label>State</label>
                <input
                  className="input"
                  placeholder="Uttar Pradesh"
                  value={stForm.state}
                  onChange={(e) => setStForm({ ...stForm, state: e.target.value })}
                  required
                />
              </div>
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: 14 }}>
              <Plus size={16} /> Add Station
            </button>
          </form>

          <div className="card table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Name</th>
                  <th>City</th>
                  <th>State</th>
                </tr>
              </thead>
              <tbody>
                {stations.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.code}</strong>
                    </td>
                    <td>{s.name}</td>
                    <td>{s.city}</td>
                    <td>{s.state}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'users' && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Mobile</th>
                <th>Role</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.id}</td>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  <td>{u.mobile}</td>
                  <td>
                    <span className="badge badge-navy">{u.role}</span>
                  </td>
                  <td>
                    <span className={`badge ${u.is_active ? 'badge-success' : 'badge-danger'}`}>
                      {u.is_active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => toggleUserActive(u)}
                    >
                      {u.is_active ? 'Disable' : 'Enable'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'bookings' && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>PNR</th>
                <th>User</th>
                <th>Train</th>
                <th>Route</th>
                <th>Date</th>
                <th>Class</th>
                <th>Fare</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => (
                <tr key={b.id}>
                  <td>
                    <strong>{b.pnr}</strong>
                  </td>
                  <td>{b.user_name}</td>
                  <td>
                    {b.train_number} — {b.train_name}
                  </td>
                  <td>
                    {b.source_code} → {b.dest_code}
                  </td>
                  <td>{b.journey_date}</td>
                  <td>{b.class_code}</td>
                  <td>₹{b.total_fare}</td>
                  <td>
                    <span
                      className={`badge ${
                        b.booking_status === 'CONFIRMED'
                          ? 'badge-success'
                          : b.booking_status === 'CANCELLED' || b.booking_status === 'FAILED'
                            ? 'badge-danger'
                            : 'badge-warning'
                      }`}
                    >
                      {b.booking_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'logs' && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Level</th>
                <th>Module</th>
                <th>Message</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td>{l.created_at}</td>
                  <td>
                    <span
                      className={`badge ${
                        l.level === 'ERROR'
                          ? 'badge-danger'
                          : l.level === 'WARN'
                            ? 'badge-warning'
                            : 'badge-navy'
                      }`}
                    >
                      {l.level}
                    </span>
                  </td>
                  <td>{l.module}</td>
                  <td>{l.message}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
