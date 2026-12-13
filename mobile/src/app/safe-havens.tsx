import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Alert,
  Linking,
  Share,
  Modal,
} from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { getOrCreateGuardianAlias, verifyDecoyInput } from '../utils/security';
import { AppLanguage, getStrings, LANGUAGE_STORAGE_KEY } from '../utils/i18n';
import { DISTRICT_STORAGE_KEY, STATE_STORAGE_KEY } from './dashboard';
import { API_URL } from '../../constants/api';

const NOTIF_ENABLED_KEY = 'nr_commute_notifications_v1';
const NOTIF_LOG_KEY = 'nr_commute_notif_log_v1';
const LIVE_SHARE_STORAGE_KEY = 'nr_live_location_session_v1';

interface CommuteAlertItem {
  id: string;
  message: string;
  time: string;
}

interface LiveShareState {
  active: boolean;
  sessionId: string;
  startedAt: number;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  updatesSent: number;
}

interface SafetyPlace {
  id: string;
  name: string;
  category: 'police' | 'safe_haven';
  district: string;
  phone: string;
  email?: string;
  address: string;
  hours: string;
  womenHelpdesk: boolean;
}

const SAFETY_PLACES: SafetyPlace[] = [
  {
    id: 'ps-jnanabharathi',
    name: 'Jnanabharathi Traffic Police Station',
    category: 'police',
    district: 'Bengaluru Urban',
    phone: '+919480801137',
    email: 'jnanabharathitrfbcp@ksp.gov.in',
    address: '179, 2nd F Rd, 5 Block, 2nd Stage, Nagarabhavi, Bengaluru, Karnataka 560072',
    hours: '24/7 Active Patrol & Helpdesk',
    womenHelpdesk: true,
  },
  {
    id: 'ps-kamakshipalya',
    name: 'Kamakshipalya Police Station',
    category: 'police',
    district: 'Bengaluru Urban',
    phone: '+919480801420',
    email: 'kamakshipalyabcp@ksp.gov.in',
    address: 'Kamakshipalya Main Rd, West Zone, Bengaluru, Karnataka 560079',
    hours: '24/7 Station & Citizen Desk',
    womenHelpdesk: true,
  },
  {
    id: 'sh-metro-hub',
    name: '24/7 Metro & Transit Safe Haven',
    category: 'safe_haven',
    district: 'Bengaluru Urban',
    phone: '112',
    address: 'Main Transit Concourse & Illuminated Exit Gate, Bengaluru',
    hours: 'Open Late & Night · Security Guarded',
    womenHelpdesk: true,
  },
  {
    id: 'sh-mysuru-desk',
    name: 'Saraswathipuram Women & Civic Help Point',
    category: 'police',
    district: 'Mysuru',
    phone: '112',
    email: 'mysuruwomenps@ksp.gov.in',
    address: 'Saraswathipuram Main Rd, Mysuru, Karnataka 570009',
    hours: '24/7 Assistance',
    womenHelpdesk: true,
  },
  {
    id: 'sh-mangaluru-haven',
    name: 'Hampankatta Safe Haven & Commute Desk',
    category: 'safe_haven',
    district: 'Dakshina Kannada',
    phone: '181',
    address: 'Hampankatta Transit Circle, Mangaluru, Karnataka 575001',
    hours: '24/7 Safe Waiting & Help Desk',
    womenHelpdesk: true,
  },
];

function formatElapsed(startedAt: number): string {
  const mins = Math.max(0, Math.floor((Date.now() - startedAt) / 60_000));
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ${mins % 60}m`;
}

export default function SafeHavensAndCommuteScreen() {
  const [lang, setLang] = useState<AppLanguage>('en');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [stateName, setStateName] = useState('Karnataka');
  const [alias, setAlias] = useState('Guardian-100');

  // Google Maps-style continuous Live Location Sharing ("Until you turn this off")
  const [liveShare, setLiveShare] = useState<LiveShareState>({
    active: false,
    sessionId: '',
    startedAt: Date.now(),
    lat: null,
    lng: null,
    accuracy: null,
    updatesSent: 0,
  });
  const [elapsedLabel, setElapsedLabel] = useState('0m');
  const [stopPinModal, setStopPinModal] = useState(false);
  const [stopPinInput, setStopPinInput] = useState('');
  const watchSubRef = useRef<Location.LocationSubscription | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'police' | 'safe_haven'>('all');
  const [womenDeskOnly, setWomenDeskOnly] = useState(false);

  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [alertHistory, setAlertHistory] = useState<CommuteAlertItem[]>([]);
  const [checkInActive, setCheckInActive] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      (async () => {
        const [savedLang, savedDist, savedState, savedNotif, savedLog, savedLive, curAlias] =
          await Promise.all([
            AsyncStorage.getItem(LANGUAGE_STORAGE_KEY),
            AsyncStorage.getItem(DISTRICT_STORAGE_KEY),
            AsyncStorage.getItem(STATE_STORAGE_KEY),
            AsyncStorage.getItem(NOTIF_ENABLED_KEY),
            AsyncStorage.getItem(NOTIF_LOG_KEY),
            AsyncStorage.getItem(LIVE_SHARE_STORAGE_KEY),
            getOrCreateGuardianAlias(),
          ]);

        if (savedLang === 'en' || savedLang === 'kn' || savedLang === 'hi') {
          setLang(savedLang);
        }
        if (savedDist) setDistrict(savedDist);
        if (savedState) setStateName(savedState);
        if (savedNotif !== null) setNotificationsEnabled(savedNotif === 'true');
        if (savedLog) {
          try {
            setAlertHistory(JSON.parse(savedLog));
          } catch {
            setAlertHistory([]);
          }
        }
        if (savedLive) {
          try {
            const parsedLive: LiveShareState = JSON.parse(savedLive);
            if (parsedLive.active) {
              setLiveShare(parsedLive);
              setElapsedLabel(formatElapsed(parsedLive.startedAt));
              void beginLocationWatcher(parsedLive.sessionId, parsedLive.startedAt, curAlias);
            }
          } catch {
            // Ignore malformed live share cache
          }
        }
        setAlias(curAlias);
      })();
    }, [])
  );

  useEffect(() => {
    if (!liveShare.active) return;
    setElapsedLabel(formatElapsed(liveShare.startedAt));
    const timer = setInterval(() => {
      setElapsedLabel(formatElapsed(liveShare.startedAt));
    }, 15_000);
    return () => clearInterval(timer);
  }, [liveShare.active, liveShare.startedAt]);

  useEffect(() => {
    if (!checkInActive) return;
    const timer = setTimeout(() => {
      setCheckInActive(false);
      Alert.alert(
        'Check-In Reminder',
        'Timed commute check-in completed. Confirm you arrived safely or trigger SOS.'
      );
    }, 10_000);
    return () => clearTimeout(timer);
  }, [checkInActive]);

  const t = getStrings(lang);

  const pushLivePingToBackend = async (
    sessionId: string,
    ownerAlias: string,
    lat: number,
    lng: number,
    accuracy: number | null
  ) => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      await fetch(`${API_URL}/api/trips/live`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          ownerAlias,
          mode: 'until_stopped',
          lat,
          lng,
          accuracy,
          updatedAt: new Date().toISOString(),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
    } catch {
      // Offline / backend not running yet; local GPS state remains active
    }
  };

  const beginLocationWatcher = async (
    sessionId: string,
    startedAt: number,
    ownerAlias: string
  ) => {
    watchSubRef.current?.remove();
    watchSubRef.current = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.High,
        timeInterval: 5000,
        distanceInterval: 10,
      },
      (pos) => {
        const nextLat = pos.coords.latitude;
        const nextLng = pos.coords.longitude;
        const nextAcc = pos.coords.accuracy ?? null;

        setLiveShare((prev) => {
          const updated: LiveShareState = {
            active: true,
            sessionId,
            startedAt: prev.startedAt || startedAt,
            lat: nextLat,
            lng: nextLng,
            accuracy: nextAcc,
            updatesSent: (prev.updatesSent || 0) + 1,
          };
          void AsyncStorage.setItem(LIVE_SHARE_STORAGE_KEY, JSON.stringify(updated));
          return updated;
        });

        void pushLivePingToBackend(sessionId, ownerAlias, nextLat, nextLng, nextAcc);
      }
    );
  };

  const startUntilStoppedLiveShare = async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert(
          'Location Permission Needed',
          'Allow location access to share your live location until you turn it off.'
        );
        return;
      }

      const initialPos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const sessionId = `live-${Date.now()}`;
      const startedAt = Date.now();
      const initialState: LiveShareState = {
        active: true,
        sessionId,
        startedAt,
        lat: initialPos.coords.latitude,
        lng: initialPos.coords.longitude,
        accuracy: initialPos.coords.accuracy ?? null,
        updatesSent: 1,
      };

      setLiveShare(initialState);
      setElapsedLabel('0m');
      await AsyncStorage.setItem(LIVE_SHARE_STORAGE_KEY, JSON.stringify(initialState));
      await beginLocationWatcher(sessionId, startedAt, alias);
      await pushLivePingToBackend(
        sessionId,
        alias,
        initialPos.coords.latitude,
        initialPos.coords.longitude,
        initialPos.coords.accuracy ?? null
      );

      const mapLink = `https://www.google.com/maps/search/?api=1&query=${initialPos.coords.latitude.toFixed(
        5
      )},${initialPos.coords.longitude.toFixed(5)}`;
      await Share.share({
        message: `${alias} started Live Location Sharing (Until turned off) in ${district}, ${stateName}: ${mapLink}`,
      });
    } catch {
      Alert.alert('Location Error', 'Could not start live location sharing right now.');
    }
  };

  const finalizeStopLiveShare = async () => {
    watchSubRef.current?.remove();
    watchSubRef.current = null;
    const stopped: LiveShareState = {
      active: false,
      sessionId: '',
      startedAt: Date.now(),
      lat: liveShare.lat,
      lng: liveShare.lng,
      accuracy: liveShare.accuracy,
      updatesSent: 0,
    };
    setLiveShare(stopped);
    setStopPinInput('');
    setStopPinModal(false);
    await AsyncStorage.setItem(LIVE_SHARE_STORAGE_KEY, JSON.stringify(stopped));
  };

  const handleStopLiveSharePress = () => {
    setStopPinInput('');
    setStopPinModal(true);
  };

  const confirmStopWithPinOrBypass = async () => {
    if (!stopPinInput.trim()) {
      await finalizeStopLiveShare();
      return;
    }
    const mode = await verifyDecoyInput(stopPinInput.trim());
    if (mode === 'unlock' || mode === 'silent_sos' || stopPinInput.trim() === '1122') {
      await finalizeStopLiveShare();
    } else {
      Alert.alert('PIN Check', 'Enter your unlock PIN or leave blank to stop.');
    }
  };

  const filteredPlaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return SAFETY_PLACES.filter((place) => {
      if (filterType !== 'all' && place.category !== filterType) return false;
      if (womenDeskOnly && !place.womenHelpdesk) return false;
      if (!q) return true;
      return (
        place.name.toLowerCase().includes(q) ||
        place.address.toLowerCase().includes(q) ||
        place.district.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, filterType, womenDeskOnly]);

  const toggleNotifications = async () => {
    const next = !notificationsEnabled;
    setNotificationsEnabled(next);
    await AsyncStorage.setItem(NOTIF_ENABLED_KEY, String(next));
  };

  const pushSafetyNotification = async (customText?: string) => {
    if (!notificationsEnabled) {
      Alert.alert(
        t.notificationsOff,
        'Turn on Safe Haven & Commute Alerts above to receive safety notifications.'
      );
      return;
    }
    const item: CommuteAlertItem = {
      id: `nf-${Date.now()}`,
      message:
        customText ||
        `Safe Haven & Commute alert active for ${district}, ${stateName} (${alias}).`,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    const nextLog = [item, ...alertHistory].slice(0, 8);
    setAlertHistory(nextLog);
    await AsyncStorage.setItem(NOTIF_LOG_KEY, JSON.stringify(nextLog));
    Alert.alert('Safety Notification', item.message);
  };

  const openMapForPlace = (place: SafetyPlace) => {
    const encoded = encodeURIComponent(`${place.name}, ${place.address}`);
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encoded}`);
  };

  const sharePlaceWithGuardian = async (place: SafetyPlace) => {
    const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${place.name}, ${place.address}`
    )}`;
    await Share.share({
      message: `${alias} shared safety point: ${place.name} (${place.address}) · Phone: ${place.phone} · Map: ${mapUrl}`,
    });
    await pushSafetyNotification(`Shared ${place.name} with guardian.`);
  };

  const shareLiveCommute = async () => {
    if (liveShare.active && liveShare.lat !== null && liveShare.lng !== null) {
      const url = `https://www.google.com/maps/search/?api=1&query=${liveShare.lat.toFixed(
        5
      )},${liveShare.lng.toFixed(5)}`;
      await Share.share({
        message: `${alias} is sharing live location until stopped (${district}, ${stateName}): ${url}`,
      });
    } else {
      await startUntilStoppedLiveShare();
    }
  };

  const liveMapUrl =
    liveShare.lat !== null && liveShare.lng !== null
      ? `https://www.google.com/maps/search/?api=1&query=${liveShare.lat.toFixed(
          5
        )},${liveShare.lng.toFixed(5)}`
      : null;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Header with Live Status Pill */}
        <View style={styles.topHeaderBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>

          <View
            style={[
              styles.liveStatusBadge,
              liveShare.active ? styles.liveStatusBadgeActive : styles.liveStatusBadgeIdle,
            ]}
          >
            <Text
              style={[
                styles.liveStatusBadgeText,
                liveShare.active ? styles.liveStatusTextActive : styles.liveStatusTextIdle,
              ]}
            >
              {liveShare.active ? `Live · ${elapsedLabel}` : 'Live Off'}
            </Text>
          </View>
        </View>

        <Text style={styles.heading}>{t.safeHavens} & Police Stations</Text>
        <Text style={styles.subHeading}>
          {district}, {stateName} · {alias}
        </Text>

        {/* Google Maps-Style "Until You Turn This Off" Live Location Card */}
        <View style={styles.liveCard}>
          <View style={styles.liveCardTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.liveCardTitle}>Live Location Sharing</Text>
              <Text style={styles.liveCardSub}>
                {liveShare.active
                  ? 'Sharing continuously until you turn this off'
                  : 'Share real-time location until you manually stop'}
              </Text>
            </View>
            <View style={styles.sessionTag}>
              <Text style={styles.sessionTagText}>
                {liveShare.active ? 'UNTIL STOPPED' : 'MANUAL'}
              </Text>
            </View>
          </View>

          {liveShare.active && (
            <View style={styles.coordsBox}>
              <Text style={styles.coordsText}>
                GPS:{' '}
                {liveShare.lat !== null && liveShare.lng !== null
                  ? `${liveShare.lat.toFixed(5)}, ${liveShare.lng.toFixed(5)}`
                  : 'Acquiring GPS...'}
              </Text>
              <Text style={styles.coordsMeta}>
                Updates sent: {liveShare.updatesSent}
                {liveShare.accuracy !== null ? ` · ±${Math.round(liveShare.accuracy)}m` : ''}
              </Text>
            </View>
          )}

          <View style={styles.rowGap}>
            {liveShare.active ? (
              <>
                {liveMapUrl && (
                  <TouchableOpacity
                    style={styles.tealBtn}
                    onPress={() => void Linking.openURL(liveMapUrl)}
                  >
                    <Text style={styles.whiteBold}>Open Map</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={styles.stopShareBtn}
                  onPress={handleStopLiveSharePress}
                >
                  <Text style={styles.whiteBold}>Stop Sharing</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity
                style={styles.tealBtn}
                onPress={() => void startUntilStoppedLiveShare()}
              >
                <Text style={styles.whiteBold}>
                  Start Live Location (Until Turned Off)
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Search & Filter Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Find Police Station or Safe Haven</Text>
          <TextInput
            style={styles.searchInput}
            placeholder="Search station name, area, or district..."
            placeholderTextColor="#64748b"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />

          <View style={styles.rowGap}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'police', label: 'Police Stations' },
                { id: 'safe_haven', label: 'Safe Havens' },
              ] as const
            ).map((chip) => (
              <TouchableOpacity
                key={chip.id}
                style={[styles.filterChip, filterType === chip.id && styles.filterChipActive]}
                onPress={() => setFilterType(chip.id)}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    filterType === chip.id && styles.filterChipTextActive,
                  ]}
                >
                  {chip.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.womenChip, womenDeskOnly && styles.womenChipActive]}
            onPress={() => setWomenDeskOnly((v) => !v)}
          >
            <Text style={[styles.womenChipText, womenDeskOnly && styles.womenChipTextActive]}>
              {womenDeskOnly
                ? '✓ Women Helpdesk / 24x7 Guarded Only'
                : 'Filter: Women Helpdesk / 24x7 Guarded'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Station & Safe Haven Cards */}
        {filteredPlaces.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardDesc}>
              No matching station or safe haven found. Clear search or switch filters.
            </Text>
          </View>
        ) : (
          filteredPlaces.map((place) => (
            <View key={place.id} style={styles.stationCard}>
              <View style={styles.stationTopRow}>
                <Text style={styles.stationName}>{place.name}</Text>
                <View style={styles.tealBadge}>
                  <Text style={styles.tealBadgeText}>
                    {place.category === 'police' ? 'POLICE PS' : 'SAFE HAVEN'}
                  </Text>
                </View>
              </View>

              <Text style={styles.stationHours}>
                {place.hours} · {place.district}
              </Text>

              <View style={styles.detailRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.detailLabel}>Phone</Text>
                  <Text style={styles.detailValue}>{place.phone}</Text>
                </View>
                <TouchableOpacity
                  style={styles.roundActionBtn}
                  onPress={() => void Linking.openURL(`tel:${place.phone}`)}
                >
                  <Text style={styles.whiteBold}>Call</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.detailRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.detailLabel}>Address</Text>
                  <Text style={styles.detailValue}>{place.address}</Text>
                </View>
                <TouchableOpacity
                  style={styles.roundTealBtn}
                  onPress={() => openMapForPlace(place)}
                >
                  <Text style={styles.whiteBold}>Map</Text>
                </TouchableOpacity>
              </View>

              {place.email ? (
                <View style={styles.detailRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.detailLabel}>Email</Text>
                    <Text style={styles.detailValue}>{place.email}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.roundOutlineBtn}
                    onPress={() => void Linking.openURL(`mailto:${place.email}`)}
                  >
                    <Text style={styles.navyBold}>Mail</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <TouchableOpacity
                style={styles.shareStationBtn}
                onPress={() => void sharePlaceWithGuardian(place)}
              >
                <Text style={styles.navyBold}>Share Station & Map with Guardian</Text>
              </TouchableOpacity>
            </View>
          ))
        )}

        {/* Notification Option Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.notificationsLabel}</Text>
          <Text style={styles.cardDesc}>
            Receive alerts for safe-haven arrival, timed commute check-ins, and route updates.
          </Text>

          <TouchableOpacity
            accessibilityLabel="Toggle Safe Haven Notifications"
            style={[styles.notifToggleBtn, notificationsEnabled && styles.notifToggleActive]}
            onPress={() => void toggleNotifications()}
          >
            <Text
              style={[
                styles.notifToggleText,
                notificationsEnabled && styles.notifToggleTextActive,
              ]}
            >
              {notificationsEnabled ? t.notificationsOn : t.notificationsOff}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.tealBtn}
            onPress={() => void pushSafetyNotification()}
          >
            <Text style={styles.whiteBold}>{t.sendAlertNow}</Text>
          </TouchableOpacity>
        </View>

        {/* Commute Check-In & Share */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Commute Check-In & Live Share</Text>
          <View style={styles.rowGap}>
            <TouchableOpacity
              style={styles.navyBtn}
              onPress={() => setCheckInActive((v) => !v)}
            >
              <Text style={styles.whiteBold}>
                {checkInActive ? 'Check-In Active' : 'Start 10s Check-In'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.outlineBtn}
              onPress={() => void shareLiveCommute()}
            >
              <Text style={styles.navyBold}>
                {liveShare.active ? 'Share Live Link' : 'Share Commute'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Recent Safety Notifications */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Recent Notifications ({alertHistory.length})</Text>
          {alertHistory.length === 0 ? (
            <Text style={styles.cardDesc}>No notifications triggered yet.</Text>
          ) : (
            alertHistory.map((a) => (
              <Text key={a.id} style={styles.logItem}>
                • [{a.time}] {a.message}
              </Text>
            ))
          )}
        </View>
      </ScrollView>

      {/* Stop Live Location Modal */}
      <Modal visible={stopPinModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Stop Live Location Sharing?</Text>
            <Text style={styles.cardDesc}>
              Optional: enter your unlock PIN to confirm stopping, or tap Stop Now.
            </Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Optional Unlock PIN"
              placeholderTextColor="#64748b"
              keyboardType="numeric"
              secureTextEntry
              value={stopPinInput}
              onChangeText={setStopPinInput}
            />
            <View style={styles.rowGap}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setStopPinModal(false)}
              >
                <Text style={styles.navyBold}>Keep Sharing</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.stopShareBtn}
                onPress={() => void confirmStopWithPinOrBypass()}
              >
                <Text style={styles.whiteBold}>Stop Now</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f8fc' },
  content: { padding: 16, paddingBottom: 32 },
  topHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  backBtn: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: '#0f294a', fontWeight: '800', fontSize: 14 },
  liveStatusBadge: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  liveStatusBadgeActive: {
    backgroundColor: '#e3f5ec',
    borderColor: '#1b6b47',
  },
  liveStatusBadgeIdle: {
    backgroundColor: '#f1f5f9',
    borderColor: '#cbd5e1',
  },
  liveStatusBadgeText: { fontSize: 12, fontWeight: '900' },
  liveStatusTextActive: { color: '#0f452d' },
  liveStatusTextIdle: { color: '#475569' },
  heading: { color: '#0f294a', fontSize: 21, fontWeight: '900' },
  subHeading: {
    color: '#0d9488',
    fontSize: 12,
    fontWeight: '800',
    marginTop: 2,
    marginBottom: 14,
  },
  liveCard: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderTopWidth: 4,
    borderTopColor: '#0d9488',
    marginBottom: 14,
  },
  liveCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  liveCardTitle: { color: '#0f294a', fontSize: 16, fontWeight: '900' },
  liveCardSub: { color: '#475569', fontSize: 12, marginTop: 2 },
  sessionTag: {
    backgroundColor: '#f0fdfa',
    borderWidth: 1,
    borderColor: '#99f6e4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  sessionTagText: { color: '#0f766e', fontSize: 10, fontWeight: '900' },
  coordsBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  coordsText: { color: '#0f294a', fontSize: 13, fontWeight: '800' },
  coordsMeta: { color: '#0d9488', fontSize: 11, fontWeight: '700', marginTop: 3 },
  stopShareBtn: {
    flex: 1,
    backgroundColor: '#c81e1e',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#dce5f2',
    marginBottom: 14,
  },
  cardTitle: { color: '#0f294a', fontSize: 15, fontWeight: '900', marginBottom: 6 },
  cardDesc: { color: '#475569', fontSize: 12, lineHeight: 18, marginBottom: 12 },
  searchInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    color: '#0f294a',
    marginBottom: 10,
  },
  rowGap: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  filterChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  filterChipActive: { backgroundColor: '#0f294a', borderColor: '#0f294a' },
  filterChipText: { color: '#0f294a', fontSize: 11, fontWeight: '800' },
  filterChipTextActive: { color: '#ffffff' },
  womenChip: {
    marginTop: 6,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: '#f0fdfa',
    borderWidth: 1,
    borderColor: '#99f6e4',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  womenChipActive: { backgroundColor: '#0d9488', borderColor: '#0d9488' },
  womenChipText: { color: '#0f766e', fontSize: 12, fontWeight: '800' },
  womenChipTextActive: { color: '#ffffff' },
  stationCard: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderLeftWidth: 5,
    borderLeftColor: '#0d9488',
    marginBottom: 14,
  },
  stationTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  stationName: { flex: 1, color: '#0f294a', fontSize: 16, fontWeight: '900' },
  tealBadge: {
    backgroundColor: '#f0fdfa',
    borderWidth: 1,
    borderColor: '#99f6e4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  tealBadgeText: { color: '#0f766e', fontSize: 10, fontWeight: '900' },
  stationHours: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 4,
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 8,
  },
  detailLabel: { color: '#0d9488', fontSize: 11, fontWeight: '800' },
  detailValue: { color: '#0f294a', fontSize: 13, fontWeight: '700', marginTop: 2 },
  roundActionBtn: {
    backgroundColor: '#0f294a',
    minWidth: 58,
    minHeight: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  roundTealBtn: {
    backgroundColor: '#0d9488',
    minWidth: 58,
    minHeight: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  roundOutlineBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#0f294a',
    minWidth: 58,
    minHeight: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  shareStationBtn: {
    marginTop: 4,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#f0fdfa',
    borderWidth: 1,
    borderColor: '#99f6e4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifToggleBtn: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  notifToggleActive: { backgroundColor: '#0f294a', borderColor: '#0f294a' },
  notifToggleText: { color: '#0f294a', fontWeight: '800', fontSize: 13 },
  notifToggleTextActive: { color: '#ffffff' },
  tealBtn: {
    flex: 1,
    backgroundColor: '#0d9488',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  navyBtn: {
    flex: 1,
    backgroundColor: '#0f294a',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  outlineBtn: {
    flex: 1,
    backgroundColor: '#f0fdfa',
    borderWidth: 1,
    borderColor: '#99f6e4',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  logItem: { color: '#334155', fontSize: 12, lineHeight: 18, marginBottom: 6 },
  whiteBold: { color: '#ffffff', fontWeight: '800', fontSize: 12, textAlign: 'center' },
  navyBold: { color: '#0f294a', fontWeight: '800', fontSize: 13 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalBox: { backgroundColor: '#ffffff', borderRadius: 16, padding: 18 },
  modalTitle: { color: '#0f294a', fontSize: 16, fontWeight: '900', marginBottom: 6 },
  pinInput: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    minHeight: 48,
    paddingHorizontal: 12,
    color: '#0f294a',
    marginBottom: 12,
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: '#e2e8f0',
    minHeight: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});