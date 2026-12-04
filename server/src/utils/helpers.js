import crypto from 'node:crypto';

export function generatePNR() {
  // 10-digit numeric PNR starting with 2-9
  const first = String(crypto.randomInt(2, 10));
  const rest = String(crypto.randomInt(100000000, 999999999));
  return first + rest;
}

export function generateTransactionRef() {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `TXN${Date.now().toString().slice(-6)}${rand}`;
}

export function calculateFare(baseFare, farePerKm, distanceKm) {
  const dist = Math.max(distanceKm, 50);
  return Math.round(baseFare + dist * farePerKm);
}

export function calculateDuration(depTime, depDay, arrTime, arrDay) {
  if (!depTime || !arrTime) return 'N/A';
  const [dh, dm] = depTime.split(':').map(Number);
  const [ah, am] = arrTime.split(':').map(Number);
  const totalDepMins = (depDay - 1) * 1440 + dh * 60 + dm;
  const totalArrMins = (arrDay - 1) * 1440 + ah * 60 + am;
  const diff = totalArrMins - totalDepMins;
  if (diff < 0) return 'N/A';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

export function formatSeatNumber(classCode, seatIndex) {
  const coachPrefixMap = {
    '1A': 'H',
    '2A': 'A',
    '3A': 'B',
    'SL': 'S',
    'CC': 'C',
    'EC': 'E',
    '2S': 'D'
  };
  const prefix = coachPrefixMap[classCode] || 'G';
  const seatsPerCoach = classCode === '1A' ? 24 : 72;
  const coachNum = Math.floor((seatIndex - 1) / seatsPerCoach) + 1;
  const seatInCoach = ((seatIndex - 1) % seatsPerCoach) + 1;
  return `${prefix}${coachNum}-${seatInCoach}`;
}

export function isValidFutureOrTodayDate(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const inputDate = new Date(y, m - 1, d);
  if (
    inputDate.getFullYear() !== y ||
    inputDate.getMonth() !== m - 1 ||
    inputDate.getDate() !== d
  ) {
    return false;
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return inputDate >= today;
}

export function getDayOfWeekShort(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][date.getDay()];
}
