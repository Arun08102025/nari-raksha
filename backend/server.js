const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env'), override: true });

const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const { GoogleGenAI } = require('@google/genai');
const pool = require('./db');

const app = express();
const PORT = Number(process.env.PORT || 5000);

app.use(cors());
app.use(express.json({ limit: '15mb' }));

app.use((req, res, next) => {
  console.log(`[${new Date().toLocaleTimeString()}] ${req.method} ${req.url}`);
  next();
});

const memoryCitizens = [];
const memorySosAlerts = [];
const memoryReports = [];
const memoryBroadcasts = [];
const sosStatusOverrides = {};
const reportMediaStore = {};
const fallbackPhoneOtps = new Map();

// Police Stations Registry for Nearest-Station Routing
const POLICE_STATIONS = [
  {
    code: 'BLR-CUBBON',
    name: 'Cubbon Park Police Station',
    district: 'Bengaluru Urban',
    lat: 12.9763,
    lng: 77.5929,
    phone: '080-22942530',
  },
  {
    code: 'BLR-KORAMANGALA',
    name: 'Koramangala Police Station',
    district: 'Bengaluru Urban',
    lat: 12.9352,
    lng: 77.6245,
    phone: '080-22942566',
  },
  {
    code: 'BLR-INDIRANAGAR',
    name: 'Indiranagar Police Station',
    district: 'Bengaluru Urban',
    lat: 12.9784,
    lng: 77.6408,
    phone: '080-22942544',
  },
  {
    code: 'BLR-MALLESHWARAM',
    name: 'Malleshwaram Police Station',
    district: 'Bengaluru Urban',
    lat: 13.0035,
    lng: 77.571,
    phone: '080-22942577',
  },
  {
    code: 'BLR-HEGGANAHALLI',
    name: 'Rajagopal Nagar / Hegganahalli PS',
    district: 'Bengaluru Urban',
    lat: 13.0012,
    lng: 77.5089,
    phone: '080-22942589',
  },
  {
    code: 'BLR-WHITEFIELD',
    name: 'Whitefield Police Station',
    district: 'Bengaluru Urban',
    lat: 12.9698,
    lng: 77.7499,
    phone: '080-22942595',
  },
  {
    code: 'BLR-ELECTRONIC-CITY',
    name: 'Electronic City Police Station',
    district: 'Bengaluru Urban',
    lat: 12.8452,
    lng: 77.6602,
    phone: '080-22943466',
  },
  {
    code: 'BGK-TOWN',
    name: 'Bagalkot Town Police Station',
    district: 'Bagalkot',
    lat: 16.1691,
    lng: 75.6615,
    phone: '08354-220333',
  },
];

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function findNearestPoliceStation(lat, lng, district = 'Bengaluru Urban') {
  const numLat = Number(lat);
  const numLng = Number(lng);
  const hasValidGps =
    Number.isFinite(numLat) && Number.isFinite(numLng) && (numLat !== 0 || numLng !== 0);

  if (!hasValidGps) {
    const byDistrict =
      POLICE_STATIONS.find((s) =>
        s.district.toLowerCase().includes(String(district || '').toLowerCase())
      ) || POLICE_STATIONS[0];
    return {
      ...byDistrict,
      distanceKm: null,
      routingMethod: 'district_fallback',
    };
  }

  let best = POLICE_STATIONS[0];
  let bestDist = haversineKm(numLat, numLng, best.lat, best.lng);

  for (let i = 1; i < POLICE_STATIONS.length; i += 1) {
    const candidate = POLICE_STATIONS[i];
    const dist = haversineKm(numLat, numLng, candidate.lat, candidate.lng);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }

  return {
    ...best,
    distanceKm: bestDist,
    routingMethod: 'gps_haversine',
  };
}

const geminiApiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '').trim();
const isValidKeyFormat =
  geminiApiKey.startsWith('AIza') || geminiApiKey.startsWith('AQ.');
const ai = isValidKeyFormat ? new GoogleGenAI({ apiKey: geminiApiKey }) : null;

function createMailTransporter() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  if (!user || !pass) return null;

  return nodemailer.createTransport({
    service: 'gmail',
    auth: { user, pass },
  });
}

async function notifyTrustedContactsOnSos({
  trustedContacts,
  emergencyContactMessage,
  alias,
  district,
  stateName,
  lat,
  lng,
  locationUrl,
  nearestStation,
}) {
  const contacts = Array.isArray(trustedContacts) ? trustedContacts : [];
  const phones = [];
  const emails = [];

  for (const item of contacts) {
    if (!item || typeof item !== 'object') continue;
    const digits = String(item.phone || item.mobile || item.contactNumber || '')
      .replace(/\D/g, '')
      .slice(-10);
    if (digits.length === 10 && !phones.includes(digits)) {
      phones.push(digits);
    }
    const addr = String(item.email || '').trim().toLowerCase();
    if (addr && addr.includes('@') && !emails.includes(addr)) {
      emails.push(addr);
    }
  }

  const mapsLink =
    locationUrl ||
    (lat !== null && lng !== null
      ? `https://maps.google.com/?q=${lat},${lng}`
      : `https://maps.google.com/?q=${encodeURIComponent(district)}`);

  const message =
    String(emergencyContactMessage || '').trim() ||
    `Nari Raksha SOS from ${alias} in ${district}, ${stateName}. Police have been informed (${nearestStation.name}, ${nearestStation.phone}). Live location: ${mapsLink}`;

  const smsResults = [];
  const fast2SmsKey = (process.env.FAST2SMS_API_KEY || '').trim();

  if (phones.length > 0 && fast2SmsKey) {
    try {
      const f2sRes = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2SmsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message,
          language: 'english',
          flash: 0,
          numbers: phones.join(','),
        }),
      });
      const f2sData = await f2sRes.json();
      smsResults.push({
        provider: 'fast2sms',
        ok: Boolean(f2sRes.ok && f2sData.return),
        recipients: phones,
        detail: f2sData.message || f2sData.request_id || null,
      });
    } catch (err) {
      smsResults.push({
        provider: 'fast2sms',
        ok: false,
        recipients: phones,
        detail: err.message,
      });
    }
  } else if (phones.length > 0) {
    console.log(
      `[Nari Raksha SOS SMS Fallback] FAST2SMS_API_KEY not set. Would SMS ${phones.join(', ')}: ${message}`
    );
    smsResults.push({
      provider: 'fallback_log',
      ok: false,
      recipients: phones,
      detail: 'FAST2SMS_API_KEY not configured in backend/.env',
    });
  }

  const transporter = createMailTransporter();
  let emailSentCount = 0;
  if (emails.length > 0 && transporter) {
    try {
      await transporter.sendMail({
        from: `"Nari Raksha SOS" <${process.env.SMTP_USER}>`,
        to: emails.join(','),
        subject: `SOS Alert: ${alias} — Police Informed`,
        text: message,
      });
      emailSentCount = emails.length;
    } catch (err) {
      console.warn('[Nari Raksha SOS Email Warning]', err.message);
    }
  }

  return {
    totalContacts: contacts.length,
    phonesTargeted: phones.length,
    emailsTargeted: emails.length,
    emailSentCount,
    smsResults,
  };
}

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({
      ok: true,
      db: 'connected',
      aiConfigured: Boolean(ai),
      keyFormatValid: isValidKeyFormat,
      timestamp: new Date().toISOString(),
    });
  } catch {
    return res.json({
      ok: true,
      db: 'fallback_memory',
      aiConfigured: Boolean(ai),
      keyFormatValid: isValidKeyFormat,
      timestamp: new Date().toISOString(),
    });
  }
});

// Register or Sign In Citizen with Phone Number and/or Gmail
app.post('/api/auth/citizen', async (req, res) => {
  try {
    const mode = String(req.body?.mode || 'signin').trim().toLowerCase();
    const fullName = String(req.body?.fullName || '').trim();
    const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const alias = String(req.body?.alias || 'Guardian-100').trim();
    const district = String(req.body?.district || 'Bengaluru Urban').trim();
    const stateName = String(req.body?.stateName || 'Karnataka').trim();

    if (!phone && !email) {
      return res.status(400).json({ ok: false, error: 'Phone number or Gmail is required.' });
    }
    if (phone && phone.length !== 10) {
      return res.status(400).json({ ok: false, error: 'Enter a valid 10-digit mobile number.' });
    }
    if (email && !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Enter a valid Gmail address.' });
    }

    const existing = memoryCitizens.find(
      (c) => (phone && c.phone === phone) || (email && c.email === email)
    );

    if (mode === 'signup') {
      if (existing) {
        return res.status(409).json({
          ok: false,
          error: 'Account already exists with this phone or Gmail. Switch to Sign In.',
        });
      }
      const created = {
        id: `cit-${Date.now()}`,
        fullName: fullName || alias,
        phone,
        email,
        alias,
        district,
        stateName,
        createdAt: new Date().toISOString(),
      };
      memoryCitizens.unshift(created);
      console.log('[Nari Raksha Citizen Sign Up]', created.id, phone || email);
      return res.status(201).json({ ok: true, citizen: created });
    }

    const citizen = existing || {
      id: `cit-${Date.now()}`,
      fullName: fullName || alias,
      phone,
      email,
      alias,
      district,
      stateName,
      createdAt: new Date().toISOString(),
    };
    if (!existing) memoryCitizens.unshift(citizen);

    console.log('[Nari Raksha Citizen Sign In]', citizen.id, phone || email);
    return res.json({ ok: true, citizen });
  } catch (err) {
    console.error('[Nari Raksha Citizen Auth Error]', err);
    return res.status(500).json({ ok: false, error: 'Citizen authentication failed.' });
  }
});

app.get('/api/auth/citizens', (req, res) => {
  return res.json({ ok: true, citizens: memoryCitizens });
});

// Send 6-digit OTP to Gmail account
app.post('/api/auth/google-otp', async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const alias = String(req.body?.alias || 'Guardian-100').trim();

    if (!email || !email.includes('@')) {
      return res.status(400).json({ ok: false, error: 'Valid Google email is required' });
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    const transporter = createMailTransporter();

    if (!transporter) {
      console.log(`[Nari Raksha OTP] SMTP not configured. Fallback OTP for ${email}: ${otp}`);
      return res.json({
        ok: true,
        emailSent: false,
        otp,
        message: 'Fallback OTP generated (set SMTP_USER & SMTP_PASS in backend/.env for real Gmail delivery).',
      });
    }

    await transporter.sendMail({
      from: `"Nari Raksha" <${process.env.SMTP_USER}>`,
      to: email,
      subject: 'Your Nari Raksha Verification OTP',
      text: `Hello ${alias},\n\nYour 6-digit Nari Raksha verification OTP is: ${otp}\n\nEnter this code in the app to complete verification.`,
    });

    console.log(`[Nari Raksha OTP] Sent email to ${email}`);
    return res.json({
      ok: true,
      emailSent: true,
      otp,
      message: `OTP sent to ${email}`,
    });
  } catch (err) {
    console.error('[Nari Raksha OTP Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to send OTP email' });
  }
});

// Send Real Phone SMS OTP via Fast2SMS Smart OTP (with devOtp fallback if unconfigured/rejected)
app.post('/api/auth/phone-otp/send', async (req, res) => {
  try {
    const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    if (phone.length !== 10) {
      return res.status(400).json({ ok: false, error: 'Enter a valid 10-digit Indian mobile number.' });
    }

    const apiKey = (process.env.FAST2SMS_API_KEY || '').trim();
    const otpId = (process.env.FAST2SMS_OTP_ID || '').trim();

    if (!apiKey || !otpId) {
      const devOtp = String(Math.floor(100000 + Math.random() * 900000));
      fallbackPhoneOtps.set(phone, { otp: devOtp, expiresAt: Date.now() + 10 * 60 * 1000 });
      console.log(`[Phone OTP Fallback] ${phone}: ${devOtp}`);
      return res.json({
        ok: true,
        smsSent: false,
        devOtp,
        message: 'Fallback OTP generated (set FAST2SMS_API_KEY and FAST2SMS_OTP_ID in backend/.env for live SMS).',
      });
    }

    const f2sRes = await fetch('https://www.fast2sms.com/dev/otp/send', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mobile: phone,
        otp_id: otpId,
        otp_length: 6,
        otp_expiry: 10,
      }),
    });

    const data = await f2sRes.json();
    if (!f2sRes.ok || !data.return) {
      const devOtp = String(Math.floor(100000 + Math.random() * 900000));
      fallbackPhoneOtps.set(phone, { otp: devOtp, expiresAt: Date.now() + 10 * 60 * 1000 });
      console.warn(
        `[Fast2SMS Warning] ${data.message || 'Gateway rejected request'} -> Using fallback OTP ${devOtp}`
      );
      return res.json({
        ok: true,
        smsSent: false,
        devOtp,
        warning: data.message || 'Fast2SMS gateway rejected request; using fallback OTP.',
      });
    }

    fallbackPhoneOtps.delete(phone);
    console.log(`[Phone OTP Sent] +91 ${phone} | Request ID: ${data.request_id}`);
    return res.json({
      ok: true,
      smsSent: true,
      requestId: data.request_id,
      message: `Real 6-digit SMS OTP sent to +91 ${phone}`,
    });
  } catch (err) {
    console.error('[Phone OTP Send Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to send SMS OTP.' });
  }
});

// Verify Real Phone SMS OTP via Fast2SMS (or fallback store)
app.post('/api/auth/phone-otp/verify', async (req, res) => {
  try {
    const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);
    const otp = String(req.body?.otp || '').trim();

    if (phone.length !== 10 || otp.length !== 6) {
      return res.status(400).json({ ok: false, error: 'Enter a 10-digit phone number and 6-digit OTP.' });
    }

    const localEntry = fallbackPhoneOtps.get(phone);
    if (localEntry) {
      if (Date.now() > localEntry.expiresAt || localEntry.otp !== otp) {
        return res.status(401).json({ ok: false, error: 'Invalid or expired OTP.' });
      }
      fallbackPhoneOtps.delete(phone);
      return res.json({ ok: true, verified: true, mode: 'fallback' });
    }

    const apiKey = (process.env.FAST2SMS_API_KEY || '').trim();
    if (!apiKey) {
      return res.json({ ok: true, verified: true, mode: 'fallback' });
    }

    const verifyRes = await fetch('https://www.fast2sms.com/dev/otp/verify', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ mobile: phone, otp }),
    });

    const data = await verifyRes.json();
    if (!verifyRes.ok || !data.return) {
      return res.status(401).json({
        ok: false,
        error: data.message || 'Invalid or expired SMS OTP.',
      });
    }

    return res.json({ ok: true, verified: true });
  } catch (err) {
    console.error('[Phone OTP Verify Error]', err);
    return res.status(500).json({ ok: false, error: 'Failed to verify SMS OTP.' });
  }
});

// Admin / Control Room Login
app.post('/api/auth/admin', (req, res) => {
  const adminId = String(req.body?.adminId || '').trim();
  const passcode = String(req.body?.passcode || '').trim();
  const role = String(req.body?.role || 'Police Control Room').trim();

  const expectedId = (process.env.ADMIN_ID || 'NR-ADMIN-112').trim();
  const expectedPass = (process.env.ADMIN_PASSCODE || 'NariRaksha@2026').trim();

  if (adminId !== expectedId || passcode !== expectedPass) {
    return res.status(401).json({ ok: false, error: 'Invalid Admin ID or Passcode.' });
  }

  return res.json({
    ok: true,
    admin: {
      adminId,
      role,
      jurisdiction: 'Bengaluru Urban, Karnataka',
      loggedInAt: new Date().toISOString(),
    },
  });
});

// List Police Stations
app.get('/api/police-stations', (req, res) => {
  return res.json({ ok: true, stations: POLICE_STATIONS });
});

// Admin Broadcast Advisories
app.post('/api/admin/broadcast', (req, res) => {
  const title = String(req.body?.title || '').trim();
  const message = String(req.body?.message || '').trim();
  const district = String(req.body?.district || 'Bengaluru Urban').trim();
  const severity = String(req.body?.severity || 'high').trim();

  if (!title || !message) {
    return res.status(400).json({ ok: false, error: 'Broadcast title and message are required.' });
  }

  const item = {
    id: `bcast-${Date.now()}`,
    title,
    message,
    district,
    severity,
    createdAt: new Date().toISOString(),
  };
  memoryBroadcasts.unshift(item);
  console.log('[Nari Raksha Admin Broadcast]', item.id, title);
  return res.status(201).json({ ok: true, broadcast: item });
});

app.get('/api/admin/broadcasts', (req, res) => {
  return res.json({ ok: true, broadcasts: memoryBroadcasts });
});

// Trigger SOS -> Automatically route to Nearest Police Station, notify trusted contacts, & save
app.post('/api/sos/trigger', async (req, res) => {
  const {
    alias = 'Guardian-100',
    mode,
    triggerType,
    latitude,
    longitude,
    lat,
    lng,
    district = 'Bengaluru Urban',
    stateName = 'Karnataka',
    batteryLevel = null,
    trustedContacts = [],
    locationUrl = null,
    emergencyContactMessage = null,
  } = req.body || {};

  const resolvedMode = mode || triggerType || 'countdown_sos';
  const resolvedLat = latitude !== undefined ? latitude : lat ?? null;
  const resolvedLng = longitude !== undefined ? longitude : lng ?? null;
  const nearestStation = findNearestPoliceStation(resolvedLat, resolvedLng, district);

  const contactNotifications = await notifyTrustedContactsOnSos({
    trustedContacts,
    emergencyContactMessage,
    alias,
    district,
    stateName,
    lat: resolvedLat,
    lng: resolvedLng,
    locationUrl,
    nearestStation,
  });

  try {
    const result = await pool.query(
      `INSERT INTO sos_alerts (user_alias, trigger_type, latitude, longitude, district, state_name, battery_level, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'active')
       RETURNING *`,
      [alias, resolvedMode, resolvedLat, resolvedLng, district, stateName, batteryLevel]
    );
    const row = result.rows[0];
    const enriched = {
      ...row,
      nearestStation,
      contactNotifications,
    };
    console.log(
      '[Nari Raksha SOS -> Supabase]',
      row.id,
      '-> Assigned:',
      nearestStation.name,
      nearestStation.distanceKm !== null ? `(${nearestStation.distanceKm} km)` : ''
    );
    return res.status(201).json({
      ok: true,
      alertId: String(row.id),
      nearestStation,
      contactNotifications,
      alert: enriched,
    });
  } catch (err) {
    const fallback = {
      id: `sos-${Date.now()}`,
      alias,
      mode: resolvedMode,
      latitude: resolvedLat,
      longitude: resolvedLng,
      district,
      stateName,
      status: 'active',
      nearestStation,
      contactNotifications,
      receivedAt: new Date().toISOString(),
    };
    memorySosAlerts.unshift(fallback);
    console.log(
      '[Nari Raksha SOS -> Memory Fallback]',
      fallback.id,
      '-> Assigned:',
      nearestStation.name,
      err.message
    );
    return res.status(201).json({
      ok: true,
      alertId: fallback.id,
      nearestStation,
      contactNotifications,
      alert: fallback,
    });
  }
});

// Get SOS Alerts enriched with Nearest Police Station & current status
app.get('/api/sos/alerts', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM sos_alerts ORDER BY id DESC LIMIT 50');
    const enriched = result.rows.map((row) => {
      const idStr = String(row.id);
      const nearestStation = findNearestPoliceStation(
        row.latitude,
        row.longitude,
        row.district || 'Bengaluru Urban'
      );
      return {
        ...row,
        status: sosStatusOverrides[idStr] || row.status || 'active',
        nearestStation,
      };
    });
    return res.json({ ok: true, alerts: enriched });
  } catch {
    const enrichedMemory = memorySosAlerts.map((item) => {
      const idStr = String(item.id);
      return {
        ...item,
        status: sosStatusOverrides[idStr] || item.status || 'active',
        nearestStation:
          item.nearestStation ||
          findNearestPoliceStation(item.latitude, item.longitude, item.district),
      };
    });
    return res.json({ ok: true, alerts: enrichedMemory });
  }
});

// Update SOS Alert Status (dispatched / resolved)
app.patch('/api/sos/alerts/:id/status', async (req, res) => {
  const id = String(req.params.id || '').trim();
  const status = String(req.body?.status || '').trim().toLowerCase();
  if (!id || !status) {
    return res.status(400).json({ ok: false, error: 'Alert ID and status are required.' });
  }

  sosStatusOverrides[id] = status;
  const memItem = memorySosAlerts.find((a) => String(a.id) === id);
  if (memItem) memItem.status = status;

  try {
    await pool.query('UPDATE sos_alerts SET status = $1 WHERE id::text = $2', [status, id]);
  } catch {
    // Keep memory override if DB update fails
  }

  console.log(`[Nari Raksha SOS Status] #${id} -> ${status}`);
  return res.json({ ok: true, id, status });
});

// Safety & Transit Feed Reports -> Supabase safety_reports + media metadata
app.post('/api/reports', async (req, res) => {
  const {
    authorAlias = 'Guardian-100',
    category = 'hazard',
    district = 'Bengaluru Urban',
    stateName = 'Karnataka',
    approxArea = 'Approx. Area',
    notes = '',
    mediaUrl = null,
    mediaUri = null,
    mediaBase64 = null,
    mediaType = null,
    latitude = null,
    longitude = null,
  } = req.body || {};

  const resolvedMedia = mediaUrl || mediaBase64 || mediaUri || null;
  const resolvedMediaType =
    mediaType ||
    (typeof resolvedMedia === 'string' &&
    (/\.(mp4|mov|webm|m4v|mkv)(\?|$)/i.test(resolvedMedia) ||
      resolvedMedia.startsWith('data:video/') ||
      String(notes).toLowerCase().includes('video'))
      ? 'video'
      : resolvedMedia
      ? 'image'
      : null);

  try {
    const result = await pool.query(
      `INSERT INTO safety_reports (author_alias, category, district, state_name, approx_area, notes)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [authorAlias, category, district, stateName, approxArea, notes]
    );
    const row = result.rows[0];
    const idStr = String(row.id);
    if (resolvedMedia || latitude !== null || longitude !== null) {
      reportMediaStore[idStr] = {
        mediaUrl: resolvedMedia,
        mediaType: resolvedMediaType,
        latitude,
        longitude,
      };
    }
    const enriched = {
      ...row,
      ...(reportMediaStore[idStr] || {}),
    };
    console.log('[Nari Raksha Report -> Supabase]', row.id, resolvedMediaType || 'text-only');
    return res.status(201).json({ ok: true, reportId: idStr, report: enriched });
  } catch (err) {
    const fallback = {
      id: `rep-${Date.now()}`,
      authorAlias,
      category,
      district,
      stateName,
      approxArea,
      notes,
      mediaUrl: resolvedMedia,
      mediaType: resolvedMediaType,
      latitude,
      longitude,
      createdAt: new Date().toISOString(),
    };
    memoryReports.unshift(fallback);
    console.log('[Nari Raksha Report -> Memory Fallback]', fallback.id, err.message);
    return res.status(201).json({ ok: true, reportId: fallback.id, report: fallback });
  }
});

app.get('/api/reports', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM safety_reports ORDER BY id DESC LIMIT 50');
    const enriched = result.rows.map((row) => ({
      ...row,
      ...(reportMediaStore[String(row.id)] || {}),
    }));
    return res.json({ ok: true, reports: enriched });
  } catch {
    return res.json({ ok: true, reports: memoryReports });
  }
});

// Sakshi AI chat endpoint
app.post('/api/sakshi/chat', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const alias = String(req.body?.alias || 'Guardian-100').trim();
    const district = String(req.body?.district || 'Bengaluru Urban').trim();
    const stateName = String(req.body?.stateName || 'Karnataka').trim();
    const lang = String(req.body?.lang || 'en').trim();
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];

    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message is required' });
    }

    if (!ai) {
      const reason = !geminiApiKey
        ? 'GEMINI_API_KEY is missing in backend/.env.'
        : 'GEMINI_API_KEY in backend/.env is not set to a valid key format.';
      return res.status(503).json({
        ok: false,
        reply: `Sakshi AI setup issue: ${reason} If you are in danger in ${district}, call 112 or hold SOS.`,
      });
    }

    const systemInstruction = [
      'You are Sakshi AI, a calm, clear, practical personal safety companion inside the Nari Raksha mobile app.',
      `The user is currently in ${district}, ${stateName} and uses alias "${alias}".`,
      `Respond clearly and concisely in language code "${lang}" (en = English, kn = Kannada, hi = Hindi).`,
      'Prioritize practical safety steps, de-escalation, and safe transit advice, and remind the user to call 112 or trigger Nari Raksha SOS if in immediate danger.',
    ].join(' ');

    const contents = [
      ...history
        .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
        .map((item) => ({
          role: item.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(item.text).trim() }],
        })),
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    const response = await ai.models.generateContent({
      model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
      contents,
      config: {
        systemInstruction,
      },
    });

    const replyText =
      response?.text?.trim() ||
      'I am here with you. Move toward a well-lit public place or trigger SOS if you feel unsafe.';

    return res.json({
      ok: true,
      reply: replyText,
    });
  } catch (err) {
    console.error('[Sakshi AI Error]', err);
    return res.status(500).json({
      ok: false,
      reply: `Sakshi AI error: ${err?.message || 'Unable to reach Gemini API'}. Call 112 if urgent.`,
    });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Nari Raksha backend running on http://0.0.0.0:${PORT}`);
  console.log(`Police stations loaded: ${POLICE_STATIONS.length}`);
});
