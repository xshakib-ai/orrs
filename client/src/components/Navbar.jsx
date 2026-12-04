import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Train, Search, Ticket, Shield, LogOut, User, FileSearch } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/');
  }

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand">
          <span className="brand-badge">
            <Train size={20} />
          </span>
          <span>RailReserve</span>
        </Link>

        <nav className="nav-links">
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Search size={15} /> Search Trains
            </span>
          </NavLink>
          <NavLink to="/pnr" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <FileSearch size={15} /> PNR Status
            </span>
          </NavLink>
          {user && (
            <NavLink to="/bookings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Ticket size={15} /> My Bookings
              </span>
            </NavLink>
          )}
          {user?.role === 'admin' && (
            <NavLink to="/admin" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Shield size={15} /> Admin Panel
              </span>
            </NavLink>
          )}
        </nav>

        <div className="nav-user">
          {user ? (
            <>
              <span className="user-pill">
                <User size={14} />
                {user.name} ({user.role})
              </span>
              <button className="btn btn-outline btn-sm" onClick={handleLogout}>
                <LogOut size={14} /> Logout
              </button>
            </>
          ) : (
            <Link to="/auth" className="btn btn-primary btn-sm">
              Login / Register
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
