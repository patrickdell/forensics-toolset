/**
 * sunsolve.js — Sun position solver / shadow-consistency check
 *
 * Computes solar azimuth and altitude for a given date/time/location entirely
 * client-side (no API call — same low-precision solar position formulas used
 * by public sun-position calculators), then optionally checks whether a shadow
 * vector drawn in the Shadows tab is consistent with the sun's predicted
 * position at a candidate location and time.
 */

import { img, getExifData } from './app.js';
import { getVectors } from './shadow.js';
import { flattenExif } from './utils.js';

export function initSunSolve() {
  document.getElementById('sunsolve-calc-btn').addEventListener('click', calculate);
  document.getElementById('sunsolve-refresh-btn').addEventListener('click', populateFromExif);
  document.getElementById('sunsolve-vector-select').addEventListener('change', calculate);
  document.getElementById('sunsolve-heading-input').addEventListener('input', calculate);

  // Refresh vector list every time this tab is opened (vectors may have changed
  // since the panel was last shown, and re-populating on fts:loaded alone would
  // miss vectors drawn after the image loaded).
  document.querySelectorAll('[data-tab="sunsolve"]').forEach(btn => {
    btn.addEventListener('click', refreshVectorList);
  });

  document.addEventListener('fts:loaded', setupSunSolve);
}

function setupSunSolve() {
  const controlsEl = document.getElementById('sunsolve-controls');
  const statusEl = document.getElementById('sunsolve-status');

  if (!img.file) {
    controlsEl.style.display = 'none';
    statusEl.style.display = 'block';
    return;
  }

  controlsEl.style.display = 'block';
  statusEl.style.display = 'none';
  populateFromExif();
}

/** Pre-fill date/time/lat/lon/UTC-offset/camera-heading from EXIF when present. */
function populateFromExif() {
  if (!img.arrayBuffer) return;

  const exifData = getExifData();
  const flat = flattenExif(exifData);

  const dateInput = document.getElementById('sunsolve-date');
  const timeInput = document.getElementById('sunsolve-time');
  const offsetInput = document.getElementById('sunsolve-offset');
  const latInput = document.getElementById('sunsolve-lat');
  const lonInput = document.getElementById('sunsolve-lon');
  const headingInput = document.getElementById('sunsolve-heading-input');
  const noteEl = document.getElementById('sunsolve-exif-note');

  const notes = [];

  // EXIF DateTimeOriginal format: "YYYY:MM:DD HH:MM:SS"
  const dto = flat['exif.DateTimeOriginal'];
  const m = typeof dto === 'string' && dto.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (m) {
    dateInput.value = `${m[1]}-${m[2]}-${m[3]}`;
    timeInput.value = `${m[4]}:${m[5]}`;
    notes.push('date/time from EXIF DateTimeOriginal');
  }

  const offsetStr = flat['exif.OffsetTimeOriginal'];
  const om = typeof offsetStr === 'string' && offsetStr.match(/^([+-])(\d{2}):(\d{2})/);
  if (om) {
    const sign = om[1] === '-' ? -1 : 1;
    offsetInput.value = sign * (Number(om[2]) + Number(om[3]) / 60);
    notes.push('UTC offset from EXIF OffsetTimeOriginal');
  }

  const gpsLat = exifData.gps?.Latitude;
  const gpsLon = exifData.gps?.Longitude;
  if (typeof gpsLat === 'number' && typeof gpsLon === 'number' && !(gpsLat === 0 && gpsLon === 0)) {
    latInput.value = gpsLat.toFixed(6);
    lonInput.value = gpsLon.toFixed(6);
    notes.push('coordinates from embedded GPS');
  }

  const heading = flat['exif.GPSImgDirection'];
  if (heading !== undefined && heading !== null && heading !== '') {
    const h = parseFloat(heading);
    if (!Number.isNaN(h)) {
      headingInput.value = h.toFixed(1);
      notes.push('camera heading from EXIF GPSImgDirection');
    }
  }

  noteEl.textContent = notes.length
    ? `Auto-filled: ${notes.join('; ')}. All fields are editable — try candidate locations/times to test alternatives.`
    : 'No usable EXIF date, GPS, or heading found — enter values manually to test a candidate location and time.';

  refreshVectorList();
  calculate();
}

function refreshVectorList() {
  const select = document.getElementById('sunsolve-vector-select');
  const vectors = getVectors();
  const prevValue = select.value;

  select.innerHTML = '<option value="">— none selected —</option>';
  vectors.forEach((v, idx) => {
    const displayAngle = v.angle < 0 ? v.angle + 360 : v.angle;
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `Vector ${idx + 1} — ${displayAngle.toFixed(1)}° in frame`;
    select.appendChild(opt);
  });

  if (vectors.some((_, idx) => String(idx) === prevValue)) {
    select.value = prevValue;
  }
}

// ── Solar position (low-precision formulas, standard astronomical model) ──────
const RAD = Math.PI / 180;
const DAY_MS = 1000 * 60 * 60 * 24;
const J1970 = 2440588;
const J2000 = 2451545;
const OBLIQUITY = RAD * 23.4397;

function toJulianDay(dateUtcMs) {
  return dateUtcMs / DAY_MS - 0.5 + J1970;
}
function toDaysSinceJ2000(dateUtcMs) {
  return toJulianDay(dateUtcMs) - J2000;
}
function solarMeanAnomaly(d) {
  return RAD * (357.5291 + 0.98560028 * d);
}
function eclipticLongitude(M) {
  const centerCorrection = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  const perihelion = RAD * 102.9372;
  return M + centerCorrection + perihelion + Math.PI;
}
function declination(eclipticLon) {
  return Math.asin(Math.sin(eclipticLon) * Math.sin(OBLIQUITY));
}
function rightAscension(eclipticLon) {
  return Math.atan2(Math.sin(eclipticLon) * Math.cos(OBLIQUITY), Math.cos(eclipticLon));
}
function siderealTime(d, lonWestRad) {
  return RAD * (280.16 + 360.9856235 * d) - lonWestRad;
}

/**
 * Sun position for a given instant (UTC ms) and location.
 * Returns { azimuth, altitude } in degrees.
 * azimuth: standard compass bearing, 0=N, 90=E, 180=S, 270=W.
 * altitude: degrees above horizon (negative = below horizon, i.e. sun not up).
 */
function sunPosition(dateUtcMs, latDeg, lonDeg) {
  const d = toDaysSinceJ2000(dateUtcMs);
  const M = solarMeanAnomaly(d);
  const L = eclipticLongitude(M);
  const dec = declination(L);
  const ra = rightAscension(L);

  const lonWest = RAD * -lonDeg;
  const phi = RAD * latDeg;
  const hourAngle = siderealTime(d, lonWest) - ra;

  const altitude = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(hourAngle));
  // Raw azimuth is measured from south, positive toward west; convert to compass bearing (0=N).
  const azimuthFromSouth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi));
  const azimuth = (azimuthFromSouth / RAD + 180 + 360) % 360;

  return { azimuth, altitude: altitude / RAD };
}

function calculate() {
  const resultEl = document.getElementById('sunsolve-result');
  const consistencyEl = document.getElementById('sunsolve-consistency');

  const date = document.getElementById('sunsolve-date').value;
  const time = document.getElementById('sunsolve-time').value;
  const offset = parseFloat(document.getElementById('sunsolve-offset').value);
  const lat = parseFloat(document.getElementById('sunsolve-lat').value);
  const lon = parseFloat(document.getElementById('sunsolve-lon').value);

  if (!date || !time || Number.isNaN(offset) || Number.isNaN(lat) || Number.isNaN(lon)) {
    resultEl.style.display = 'none';
    consistencyEl.style.display = 'none';
    return;
  }

  const [y, mo, da] = date.split('-').map(Number);
  const [hh, mi] = time.split(':').map(Number);
  const localMs = Date.UTC(y, mo - 1, da, hh, mi, 0);
  const utcMs = localMs - offset * 3600000;

  const { azimuth, altitude } = sunPosition(utcMs, lat, lon);
  const shadowBearing = (azimuth + 180) % 360;

  resultEl.style.display = 'block';
  document.getElementById('sunsolve-azimuth').textContent = azimuth.toFixed(1) + '°';
  document.getElementById('sunsolve-altitude').textContent = altitude.toFixed(1) + '°';
  document.getElementById('sunsolve-shadow-bearing').textContent = shadowBearing.toFixed(1) + '°';
  document.getElementById('sunsolve-daylight-note').textContent =
    altitude <= 0
      ? '⚠️ Sun is below the horizon at this date/time/location — no direct shadow would be visible.'
      : '';

  // Optional consistency check against a drawn shadow vector + known camera heading
  const vectorIdx = document.getElementById('sunsolve-vector-select').value;
  const headingRaw = document.getElementById('sunsolve-heading-input').value;
  const heading = parseFloat(headingRaw);

  if (vectorIdx === '' || Number.isNaN(heading)) {
    consistencyEl.style.display = 'none';
    return;
  }

  const vectors = getVectors();
  const vector = vectors[Number(vectorIdx)];
  if (!vector) {
    consistencyEl.style.display = 'none';
    return;
  }

  // Approximation: maps the vector's in-frame angle to a compass bearing assuming
  // the camera points at `heading` toward the top-centre of the frame. Reasonably
  // accurate for a shadow near the frame's vertical centre with a normal-ish lens;
  // degrades toward frame edges, wide/fisheye lenses, and steep camera tilt.
  const imageAngle = vector.angle; // atan2(dy,dx): 0=right, 90=down, -90=up (screen coords)
  const derivedBearing = (heading + imageAngle + 90 + 360 * 4) % 360;

  let delta = Math.abs(derivedBearing - shadowBearing) % 360;
  if (delta > 180) delta = 360 - delta;

  consistencyEl.style.display = 'block';
  document.getElementById('sunsolve-derived-bearing').textContent = derivedBearing.toFixed(1) + '°';
  document.getElementById('sunsolve-delta').textContent = delta.toFixed(1) + '°';

  const badge = document.getElementById('sunsolve-consistency-badge');
  badge.className = 'flag-badge';
  if (delta <= 15) {
    badge.classList.add('green');
    badge.textContent = '✓ Consistent with claimed location/time';
  } else if (delta <= 30) {
    badge.classList.add('yellow');
    badge.textContent = '⚡ Borderline — within lens/measurement approximation error';
  } else {
    badge.classList.add('red');
    badge.textContent = '⚠️ Inconsistent with claimed location/time';
  }
}
