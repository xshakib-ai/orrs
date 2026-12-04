# Online Railway Reservation System

An academic full-stack web application built according to the Software Requirements Specification (SRS) and Software Project Management Plan (SPMP) using **React**, **Node.js**, **Express.js**, and **SQLite**.

## Tech Stack
- **Frontend:** React 18, React Router, Vite, Lucide Icons
- **Backend:** Node.js, Express.js, JWT Authentication, `bcryptjs`
- **Database:** SQLite (`node:sqlite` built-in `DatabaseSync`) with transactional seat inventory locking

## Implemented Features (SRS)
1. **User Management:** Secure registration, login/logout, role-based access (`passenger` / `admin`), and admin user enable/disable controls.
2. **Train Search:** Search by source station, destination station, and journey date, with station swap, popular routes, and validation.
3. **Train Schedule & Seat Availability:** Full route/stoppage modal, travel duration, distance-based class fares, and live class-wise seat availability.
4. **Passenger Management:** Add/remove 1–6 passengers per booking with name, age, gender, and berth preference validation.
5. **Ticket Booking:** Atomic SQLite transactions (`BEGIN IMMEDIATE`) to prevent double-booking, allocate coach/seat numbers (e.g., `B1-1`), and generate a unique 10-digit PNR.
6. **Simulated Payment Processing:** Academic demonstration payment supporting UPI, Debit Card, Credit Card, and Net Banking with both **Success** and **Failure** simulation (failed payments release held seats).
7. **Ticket Cancellation:** Cancel eligible reservations, automatically restore seat inventory, and record a simulated refund.
8. **PNR Status & Booking History:** 10-digit PNR enquiry with printable ticket view and filterable user booking history.
9. **Administrator Panel:** Dashboard metrics, train & route CRUD, station management, user management, all reservations overview, and system monitoring logs.

## Demo Accounts
- **Passenger:** `passenger@railway.demo` / `Passenger@123`
- **Administrator:** `admin@railway.demo` / `Admin@123`

## Running the Application

### 1. Start the Backend Server (port 5000)
```bash
npm run dev:server
```
*(In production mode, `npm start` also serves the built React app from `client/dist` on `http://localhost:5000`.)*

### 2. Start the Frontend Dev Server (port 5173)
```bash
npm run dev:client
```

### 3. Run API Integration Tests
```bash
node --test server/tests/api.test.js
```

## Production Configuration
Set a strong `JWT_SECRET` environment variable before starting the server in production. The development server generates a temporary signing key automatically.
