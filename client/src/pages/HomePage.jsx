import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, Calendar, Clock, MapPin, Search, Train, AlertCircle } from 'lucide-react';
import { apiRequest } from '../api/client';
import { useAuth } from '../context/AuthContext';

function getTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function HomePage() {
  const [stations, setStations] = useState([]);
  const [source, setSource] = useState('HWH');
  const [destination, setDestination] = useState('NDLS');
  const [date, setDate] = useState(getTodayStr());
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [scheduleModal, setScheduleModal] = useState(null);

  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    apiRequest('/stations')
      .then((data) => setStations(data.stations))
      .catch(() => setError('Unable to load station list.'));
  }, []);

  async function handleSearch(e, overrideSrc, overrideDest) {
    if (e) e.preventDefault();
    const src = overrideSrc || source;
    const dest = overrideDest || destination;

    setError('');
    setLoading(true);
    try {
      const data = await apiRequest(
        `/trains/search?source=${encodeURIComponent(src)}&destination=${encodeURIComponent(dest)}&date=${encodeURIComponent(date)}`
      );
      setResults(data);
    } catch (err) {
      setResults(null);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function swapStations() {
    setSource(destination);
    setDestination(source);
  }

  async function openSchedule(trainId) {
    try {
      const data = await apiRequest(`/trains/${trainId}/schedule`);
      setScheduleModal(data);
    } catch (err) {
      setError(err.message);
    }
  }

  function handleBook(train, cls) {
    if (!user) {
      navigate('/auth', {
        state: {
          message: 'Please log in to continue with ticket booking.',
          redirectTo: '/book',
          bookingDraft: { train, cls }
        }
      });
      return;
    }

    navigate('/book', {
      state: { train, cls }
    });
  }

  const popularRoutes = [
    { label: 'Howrah → New Delhi', src: 'HWH', dest: 'NDLS' },
    { label: 'Patna → New Delhi', src: 'PNBE', dest: 'NDLS' },
    { label: 'New Delhi → Bhopal', src: 'NDLS', dest: 'BPL' },
    { label: 'Pune → Mumbai CSMT', src: 'PUNE', dest: 'CSMT' },
    { label: 'Chennai → Bengaluru', src: 'MAS', dest: 'SBC' }
  ];

  return (
    <div>
      <section className="hero">
        <div className="hero-inner">
          <h1>Online Railway Reservation System</h1>
          <p>
            Search trains, inspect live routes and schedules, check class-wise seat availability,
            and reserve your journey in seconds.
          </p>
        </div>
      </section>

      <div className="container">
        <form className="search-card" onSubmit={handleSearch}>
          <div className="search-grid">
            <div className="field">
              <label htmlFor="source-select">From Station</label>
              <select
                id="source-select"
                className="select"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                {stations.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.city} — {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="swap-btn"
              onClick={swapStations}
              title="Swap source and destination"
              aria-label="Swap stations"
            >
              <ArrowLeftRight size={18} />
            </button>

            <div className="field">
              <label htmlFor="dest-select">To Station</label>
              <select
                id="dest-select"
                className="select"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {stations.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.city} — {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="journey-date">Journey Date</label>
              <input
                id="journey-date"
                type="date"
                className="input"
                min={getTodayStr()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={loading}>
              <Search size={18} />
              {loading ? 'Searching...' : 'Search Trains'}
            </button>
          </div>

          <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Popular Routes:
            </span>
            {popularRoutes.map((r) => (
              <button
                key={r.label}
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setSource(r.src);
                  setDestination(r.dest);
                  handleSearch(null, r.src, r.dest);
                }}
              >
                {r.label}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="alert alert-error" style={{ marginTop: 20 }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {results && (
          <div style={{ marginTop: 28 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2>
                {results.source.city} ({results.source.code}) → {results.destination.city} ({results.destination.code})
              </h2>
              <span className="badge badge-navy">
                <Calendar size={13} style={{ marginRight: 5 }} /> {results.journey_date} • {results.trains.length} train(s)
              </span>
            </div>

            {results.trains.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 40 }}>
                <Train size={36} color="var(--text-muted)" style={{ marginBottom: 10 }} />
                <h3>No Direct Trains Found</h3>
                <p style={{ color: 'var(--text-muted)', marginTop: 6 }}>
                  No trains match this route and date. Try another station pair or one of the popular routes above.
                </p>
              </div>
            ) : (
              results.trains.map((train) => (
                <div key={train.id} className="train-card">
                  <div className="train-header">
                    <div>
                      <span className="train-title">
                        {train.train_number} — {train.train_name}
                      </span>
                      <span className="badge badge-navy" style={{ marginLeft: 10 }}>
                        {train.train_type}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => openSchedule(train.id)}
                    >
                      <MapPin size={14} /> View Schedule
                    </button>
                  </div>

                  <div className="train-route-row">
                    <div>
                      <div className="station-time">{train.departure_time}</div>
                      <div className="station-meta">
                        {train.source.name} ({train.source.code})
                      </div>
                    </div>

                    <div className="duration-line">
                      <Clock size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                      {train.duration} • {train.distance_km} km
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div className="station-time">{train.arrival_time}</div>
                      <div className="station-meta">
                        {train.destination.name} ({train.destination.code})
                      </div>
                    </div>
                  </div>

                  <div className="class-grid">
                    {train.classes.map((cls) => {
                      const available = cls.available_seats;
                      return (
                        <div key={cls.class_code} className="class-box">
                          <div className="class-box-top">
                            <span>
                              {cls.class_code} ({cls.class_name})
                            </span>
                            <span>₹{cls.fare}</span>
                          </div>
                          <div
                            style={{
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              color: available > 0 ? 'var(--success)' : 'var(--danger)'
                            }}
                          >
                            {available > 0 ? `AVAILABLE (${available} seats)` : 'NOT AVAILABLE'}
                          </div>
                          <button
                            type="button"
                            className="btn btn-navy btn-sm"
                            style={{ marginTop: 6 }}
                            disabled={available <= 0}
                            onClick={() => handleBook(train, cls)}
                          >
                            Book Now
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {scheduleModal && (
        <div className="modal-backdrop" onClick={() => setScheduleModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3>
                  {scheduleModal.train.train_number} — {scheduleModal.train.train_name}
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  Runs: {scheduleModal.train.running_days.join(', ')}
                </p>
              </div>
              <button className="btn btn-outline btn-sm" onClick={() => setScheduleModal(null)}>
                Close
              </button>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Station</th>
                    <th>Arrival</th>
                    <th>Departure</th>
                    <th>Day</th>
                    <th>Distance</th>
                  </tr>
                </thead>
                <tbody>
                  {scheduleModal.stops.map((s) => (
                    <tr key={s.stop_order}>
                      <td>{s.stop_order}</td>
                      <td>
                        <strong>{s.code}</strong> — {s.name} ({s.city})
                      </td>
                      <td>{s.arrival_time || 'Origin'}</td>
                      <td>{s.departure_time || 'Terminus'}</td>
                      <td>Day {s.day_number}</td>
                      <td>{s.distance_km} km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
