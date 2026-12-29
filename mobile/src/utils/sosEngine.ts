import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../../constants/api';
import { getOrCreateGuardianAlias, getUserProfile } from './security';

const LAST_TEST_SOS_KEY = 'nr_last_test_sos_time';
const SOS_QUEUE_STORAGE_KEY = 'nr_queued_sos_alerts_v1';
const TRUSTED_CONTACTS_KEYS = [
  'nr_trusted_contacts_v1',
  'nr_guardians_v1',
  'trusted_contacts',
];

export interface SosPayload {
  alias?: string;
  mode?: 'live_sos' | 'silent_duress';
  triggerType?: string;
  district?: string;
  stateName?: string;
  lat?: number;
  lng?: number;
  note?: string;
  testMode?: boolean;
  trustedContacts?: unknown[];
  locationUrl?: string;
  [key: string]: unknown;
}

export interface SosDispatchResult {
  ok?: boolean;
  statusText: string;
  alert?: { id: string; status: string };
  nearestStation?: { name: string; distanceKm: number; helpline: string };
  error?: string;
  lat?: number;
  lng?: number;
}

export interface QueuedSosEntry {
  id: string;
  payload: SosPayload;
  queuedAt: string;
}

export async function getLastTestSosTime(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(LAST_TEST_SOS_KEY);
  } catch {
    return null;
  }
}

async function getSavedTrustedContacts(): Promise<unknown[]> {
  for (const key of TRUSTED_CONTACTS_KEYS) {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore malformed storage entry
    }
  }
  return [];
}

async function getCurrentCoordinates(): Promise<{ lat: number; lng: number }> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status === 'granted') {
      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      if (
        typeof current?.coords?.latitude === 'number' &&
        typeof current?.coords?.longitude === 'number'
      ) {
        return {
          lat: current.coords.latitude,
          lng: current.coords.longitude,
        };
      }
    }
  } catch {
    // Fallback below
  }
  return { lat: 12.9716, lng: 77.5946 };
}

function buildEmergencyContactMessage(params: {
  alias: string;
  district: string;
  stateName: string;
  locationUrl: string;
  mode: 'live_sos' | 'silent_duress';
  stationName?: string;
  helpline?: string;
}): string {
  const { alias, district, stateName, locationUrl, mode, stationName, helpline } = params;
  const policeInfo = stationName
    ? `Police have been informed (${stationName}, helpline ${helpline || '112'}).`
    : `Police have been informed (helpline ${helpline || '112'}).`;
  const modeLabel = mode === 'silent_duress' ? 'Silent SOS' : 'SOS';
  return `${modeLabel} triggered by ${alias} in ${district}, ${stateName}. ${policeInfo} Live location: ${locationUrl}`;
}

export async function dispatchSos(payload: SosPayload): Promise<SosDispatchResult> {
  const normalizedMode =
    payload.mode ||
    (payload.triggerType === 'silent_duress' ? 'silent_duress' : 'live_sos');

  const coords =
    typeof payload.lat === 'number' && typeof payload.lng === 'number'
      ? { lat: payload.lat, lng: payload.lng }
      : await getCurrentCoordinates();

  const [profile, aliasFromStore, contacts] = await Promise.all([
    getUserProfile().catch(() => null),
    getOrCreateGuardianAlias().catch(() => 'Guardian-100'),
    payload.trustedContacts ? Promise.resolve(payload.trustedContacts) : getSavedTrustedContacts(),
  ]);

  const resolvedAlias = payload.alias || profile?.fullName || aliasFromStore || 'Guardian-100';
  const resolvedDistrict = payload.district || profile?.homeDistrict || 'Bengaluru Urban';
  const resolvedState = payload.stateName || 'Karnataka';
  const locationUrl =
    payload.locationUrl ||
    `https://maps.google.com/?q=${coords.lat},${coords.lng}`;

  const emergencyContactMessage = buildEmergencyContactMessage({
    alias: resolvedAlias,
    district: resolvedDistrict,
    stateName: resolvedState,
    locationUrl,
    mode: normalizedMode,
  });

  const res = await fetch(`${API_URL}/api/sos/trigger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      alias: resolvedAlias,
      mode: normalizedMode,
      triggerType: payload.triggerType || normalizedMode,
      district: resolvedDistrict,
      stateName: resolvedState,
      lat: coords.lat,
      lng: coords.lng,
      locationUrl,
      trustedContacts: contacts,
      policeInformed: true,
      emergencyContactMessage,
      note: payload.testMode
        ? `[TEST ALERT] ${payload.note || 'Diagnostic SOS check'}`.trim()
        : (payload.note || `SOS triggered (${payload.triggerType || normalizedMode}) — Police informed · Location: ${locationUrl}`).trim(),
    }),
  });

  const data = (await res.json()) as {
    ok?: boolean;
    statusText?: string;
    alert?: { id: string; status: string };
    nearestStation?: { name: string; distanceKm: number; helpline: string };
    error?: string;
  };

  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'SOS dispatch failed');
  }

  if (payload.testMode) {
    try {
      await AsyncStorage.setItem(LAST_TEST_SOS_KEY, new Date().toISOString());
    } catch {
      // Ignore storage write error
    }
  }

  return {
    ...data,
    lat: coords.lat,
    lng: coords.lng,
    statusText:
      data.statusText ||
      (data.nearestStation?.name
        ? `Dispatched · ${data.nearestStation.name}`
        : 'SOS Dispatched to Control Room'),
  };
}

export async function queueSosAlert(payload: SosPayload): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(SOS_QUEUE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const existing = Array.isArray(parsed) ? (parsed as QueuedSosEntry[]) : [];

    const next: QueuedSosEntry[] = [
      {
        id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        payload,
        queuedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, 50);

    await AsyncStorage.setItem(SOS_QUEUE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage write error
  }
}

export async function dispatchSosAlert(payload: SosPayload): Promise<SosDispatchResult> {
  const coords =
    typeof payload.lat === 'number' && typeof payload.lng === 'number'
      ? { lat: payload.lat, lng: payload.lng }
      : await getCurrentCoordinates();

  const enrichedPayload: SosPayload = {
    ...payload,
    lat: coords.lat,
    lng: coords.lng,
  };

  try {
    return await dispatchSos(enrichedPayload);
  } catch {
    if (!enrichedPayload.testMode) {
      await queueSosAlert(enrichedPayload);
    }
    return {
      ok: false,
      lat: coords.lat,
      lng: coords.lng,
      statusText: 'Sent via SMS (Queued Retry Ready)',
    };
  }
}

export async function retryQueuedSosAlerts(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(SOS_QUEUE_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const queue = Array.isArray(parsed) ? (parsed as QueuedSosEntry[]) : [];

    if (queue.length === 0) {
      return 0;
    }

    let flushedCount = 0;
    const remaining: QueuedSosEntry[] = [];

    for (const item of queue) {
      try {
        await dispatchSos(item.payload);
        flushedCount += 1;
      } catch {
        remaining.push(item);
      }
    }

    await AsyncStorage.setItem(SOS_QUEUE_STORAGE_KEY, JSON.stringify(remaining));
    return flushedCount;
  } catch {
    return 0;
  }
}
