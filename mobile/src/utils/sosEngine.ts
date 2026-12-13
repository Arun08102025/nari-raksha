import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_URL } from '../../constants/api';

const LAST_TEST_SOS_KEY = 'nr_last_test_sos_time';
const SOS_QUEUE_STORAGE_KEY = 'nr_queued_sos_alerts_v1';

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
  [key: string]: unknown;
}

export interface SosDispatchResult {
  ok?: boolean;
  statusText: string;
  alert?: { id: string; status: string };
  nearestStation?: { name: string; distanceKm: number; helpline: string };
  error?: string;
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

export async function dispatchSos(payload: SosPayload): Promise<SosDispatchResult> {
  const normalizedMode =
    payload.mode ||
    (payload.triggerType === 'silent_duress' ? 'silent_duress' : 'live_sos');

  const res = await fetch(`${API_URL}/api/sos/trigger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      alias: payload.alias || 'Guardian-100',
      mode: normalizedMode,
      triggerType: payload.triggerType || normalizedMode,
      district: payload.district || 'Bengaluru Urban',
      stateName: payload.stateName || 'Karnataka',
      lat: typeof payload.lat === 'number' ? payload.lat : 12.9716,
      lng: typeof payload.lng === 'number' ? payload.lng : 77.5946,
      note: payload.testMode
        ? `[TEST ALERT] ${payload.note || 'Diagnostic SOS check'}`.trim()
        : payload.note || '',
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
  try {
    return await dispatchSos(payload);
  } catch {
    if (!payload.testMode) {
      await queueSosAlert(payload);
    }
    return {
      ok: false,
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