import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';

interface LocalEventLogItem {
  id: string;
  metric: string;
  recordedAt: string;
}

const SAFE_METRICS_KEY = 'nr_safe_metrics_log';

function sanitizeTextInput(input: unknown, maxLength = 500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/on\w+\s*=/gi, '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(1, maxLength));
}

async function trackSafeMetric(
  metric: string,
  meta: Record<string, unknown> = {}
): Promise<void> {
  const cleanMetric = sanitizeTextInput(metric, 80);
  if (!cleanMetric) return;

  try {
    const raw = await AsyncStorage.getItem(SAFE_METRICS_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    const existing = Array.isArray(parsed) ? parsed : [];
    const next = [
      {
        metric: cleanMetric,
        meta,
        recordedAt: new Date().toISOString(),
      },
      ...existing,
    ].slice(0, 100);

    await AsyncStorage.setItem(SAFE_METRICS_KEY, JSON.stringify(next));
  } catch {
    // Non-blocking telemetry helper
  }
}

export default function TrustAndSafetyScreen() {
  const [feedback, setFeedback] = useState<string>('');
  const [submittedNote, setSubmittedNote] = useState<string | null>(null);
  const [events, setEvents] = useState<LocalEventLogItem[]>([]);

  const recordEvent = useCallback(async (metricName: string, meta?: Record<string, unknown>) => {
    const nowIso = new Date().toISOString();
    const item: LocalEventLogItem = {
      id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      metric: metricName,
      recordedAt: nowIso,
    };
    setEvents((prev) => [item, ...prev].slice(0, 15));
    try {
      await trackSafeMetric(metricName, meta);
    } catch {
      // Ignore non-blocking metric errors
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void (async () => {
        if (!active) return;
        await recordEvent('trust_screen_opened');
      })();
      return () => {
        active = false;
      };
    }, [recordEvent])
  );

  const handleSubmitCheck = () => {
    const clean = sanitizeTextInput(feedback, 240);
    if (!clean) {
      Alert.alert('Input Empty', 'Enter a note or safety check message first.');
      return;
    }

    setSubmittedNote(clean);
    setFeedback('');
    void recordEvent('trust_safety_note_verified', { length: clean.length });
    Alert.alert('Verified', 'Your text was sanitized and logged safely on this device.');
  };

  const handleClearLog = () => {
    setEvents([]);
    setSubmittedNote(null);
    Alert.alert('Cleared', 'Local safety event list has been cleared.');
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Trust & Safety</Text>
            <Text style={styles.subtitle}>Privacy, Safeguards & Audit Log</Text>
          </View>
          <TouchableOpacity style={styles.clearBtn} onPress={handleClearLog}>
            <Text style={styles.clearBtnText}>Clear</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.cardHeading}>How Nari Raksha Protects You</Text>
            <Text style={styles.bullet}>
              • SOS alerts transmit your GPS coordinates, alias, and jurisdiction only when you trigger Live SOS or Silent Duress.
            </Text>
            <Text style={styles.bullet}>
              • Trusted guardians, last known GPS coordinates, and preferences are cached locally via AsyncStorage so SMS fallback works even with weak data.
            </Text>
            <Text style={styles.bullet}>
              • Police and control room actions in Admin require separate server-verified Admin ID and Passcode credentials.
            </Text>
            <Text style={styles.bullet}>
              • All user-entered text fields pass through input sanitization before storage or display.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardHeading}>Input Sanitization & Telemetry Check</Text>
            <Text style={styles.hint}>
              Type any note below to verify input sanitization and record a local safety event.
            </Text>
            <TextInput
              style={styles.input}
              value={feedback}
              onChangeText={setFeedback}
              placeholder="e.g., Check landmark near Indiranagar bus stop"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleSubmitCheck}>
              <Text style={styles.primaryBtnText}>Sanitize & Log Event</Text>
            </TouchableOpacity>
            {submittedNote ? (
              <Text style={styles.resultText}>Sanitized output: {submittedNote}</Text>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardHeading}>Recent Session Events ({events.length})</Text>
            {events.length === 0 ? (
              <Text style={styles.emptyText}>No safety events recorded in this session yet.</Text>
            ) : (
              events.map((ev) => (
                <View key={ev.id} style={styles.metricRow}>
                  <Text style={styles.metricName}>{ev.metric}</Text>
                  <Text style={styles.metricTime}>
                    {new Date(ev.recordedAt).toLocaleTimeString()}
                  </Text>
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const COSMIC_BG = '#0B0920';
const COSMIC_CARD = '#151030';
const COSMIC_SURFACE = '#201744';
const COSMIC_BORDER = '#4C2A85';
const ACCENT = '#7C3AED';
const ACCENT_GLOW = '#C084FC';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COSMIC_BG },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: COSMIC_BORDER,
  },
  backBtn: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: '#F8F5FF', fontWeight: '800', fontSize: 13 },
  headerCenter: { alignItems: 'center', flex: 1 },
  title: { color: '#F8F5FF', fontSize: 16, fontWeight: '900' },
  subtitle: { color: '#D8B4FE', fontSize: 11, fontWeight: '600' },
  clearBtn: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  clearBtnText: { color: '#E9D5FF', fontWeight: '800', fontSize: 12 },
  scrollContent: { padding: 14, gap: 14 },
  card: {
    backgroundColor: COSMIC_CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    padding: 16,
    gap: 10,
  },
  cardHeading: { fontSize: 16, fontWeight: '900', color: '#F8F5FF' },
  hint: { fontSize: 12, color: '#C4B5FD', lineHeight: 17 },
  bullet: { fontSize: 13, color: '#DDD6FE', lineHeight: 19 },
  input: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#F8F5FF',
  },
  primaryBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    borderRadius: 12,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  resultText: { fontSize: 12, fontWeight: '700', color: '#6EE7B7' },
  emptyText: { fontSize: 12, color: '#C4B5FD', fontStyle: 'italic' },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: '#3B246B',
  },
  metricName: { fontSize: 12, fontWeight: '800', color: '#F8F5FF', flex: 1 },
  metricTime: { fontSize: 11, color: '#C4B5FD', fontWeight: '600' },
});
