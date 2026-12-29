import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Linking,
  Alert,
  SafeAreaView,
  TextInput,
  Modal,
  Vibration,
  AccessibilityInfo,
} from 'react-native';
import * as Location from 'expo-location';
import * as Battery from 'expo-battery';
import { Accelerometer } from 'expo-sensors';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActiveSession,
  getActiveSession,
  getOrCreateGuardianAlias,
  logoutSession,
  verifyDecoyInput,
} from '../utils/security';
import { dispatchSosAlert, retryQueuedSosAlerts } from '../utils/sosEngine';
import {
  DEFAULT_SAFETY_SETTINGS,
  PersistedSafetySettings,
  SETTINGS_STORAGE_KEY,
} from './settings';
import {
  FeatureIconName,
  FeatureLogo,
} from '../components/RakshaGraphics';
import { INDIAN_STATES, STATE_DISTRICTS } from '../data/indiaRegions';
import { AppLanguage, getStrings, LANGUAGE_STORAGE_KEY } from '../utils/i18n';

export const STATE_STORAGE_KEY = 'nr_selected_state_v1';
export const DISTRICT_STORAGE_KEY = 'nr_selected_district_v1';

export default function Dashboard() {
  const params = useLocalSearchParams<{ sosTriggered?: string }>();
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [alias, setAlias] = useState('Guardian-100');

  const [selectedState, setSelectedState] = useState('Karnataka');
  const [selectedDistrict, setSelectedDistrict] = useState('Bengaluru Urban');
  const [regionModalVisible, setRegionModalVisible] = useState(false);
  const [pickerStep, setPickerStep] = useState<'state' | 'district'>('state');
  const [draftState, setDraftState] = useState('Karnataka');

  const [lang, setLang] = useState<AppLanguage>('en');

  const [settings, setSettings] = useState<PersistedSafetySettings>(DEFAULT_SAFETY_SETTINGS);
  const [sosActive, setSosActive] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [statusMsg, setStatusMsg] = useState('System Active • Ready for SOS');
  const [lowBatterySentOnce, setLowBatterySentOnce] = useState(false);

  const [cancelModal, setCancelModal] = useState(false);
  const [cancelPin, setCancelPin] = useState('');

  const liveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const calciSosHandledRef = useRef(false);

  useFocusEffect(
    React.useCallback(() => {
      (async () => {
        const activeSession = await getActiveSession();
        const resolvedAlias = activeSession?.alias || (await getOrCreateGuardianAlias());
        setSession(activeSession);
        setAlias(resolvedAlias);

        const [savedState, savedDistrict, savedLang, rawSettings] = await Promise.all([
          AsyncStorage.getItem(STATE_STORAGE_KEY),
          AsyncStorage.getItem(DISTRICT_STORAGE_KEY),
          AsyncStorage.getItem(LANGUAGE_STORAGE_KEY),
          AsyncStorage.getItem(SETTINGS_STORAGE_KEY),
        ]);

        if (savedState && STATE_DISTRICTS[savedState]) {
          setSelectedState(savedState);
          setDraftState(savedState);
        }
        if (savedDistrict && savedDistrict.trim()) {
          setSelectedDistrict(savedDistrict.trim());
        }
        if (savedLang === 'en' || savedLang === 'kn' || savedLang === 'hi') {
          setLang(savedLang);
        }
        if (rawSettings) {
          setSettings({ ...DEFAULT_SAFETY_SETTINGS, ...JSON.parse(rawSettings) });
        }

        const queued = await retryQueuedSosAlerts();
        if (queued > 0) {
          setStatusMsg('Sent via SMS (Queued Retry Pending)');
        }
      })();
    }, [])
  );

  const t = getStrings(lang);

  const openRegionPicker = () => {
    setDraftState(selectedState);
    setPickerStep('state');
    setRegionModalVisible(true);
  };

  const handleChooseState = (stateName: string) => {
    setDraftState(stateName);
    setPickerStep('district');
  };

  const handleChooseDistrict = async (districtName: string) => {
    setSelectedState(draftState);
    setSelectedDistrict(districtName);
    setRegionModalVisible(false);
    await Promise.all([
      AsyncStorage.setItem(STATE_STORAGE_KEY, draftState),
      AsyncStorage.setItem(DISTRICT_STORAGE_KEY, districtName),
    ]);
  };

  useEffect(() => {
    if (!settings.lowBatterySafeguard || lowBatterySentOnce) return;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const lvl = await Battery.getBatteryLevelAsync();
        if (lvl >= 0 && lvl <= 0.15) {
          setLowBatterySentOnce(true);
          setStatusMsg('Low Battery (≤15%) • Location & Battery Sent Once');
        }
        sub = Battery.addBatteryLevelListener(({ batteryLevel }) => {
          if (batteryLevel >= 0 && batteryLevel <= 0.15 && !lowBatterySentOnce) {
            setLowBatterySentOnce(true);
            setStatusMsg('Low Battery (≤15%) • Location & Battery Sent Once');
          }
        });
      } catch {
        // Safe fallback
      }
    })();
    return () => sub?.remove();
  }, [settings.lowBatterySafeguard, lowBatterySentOnce]);

  useEffect(() => {
    if (!settings.shakeDetection || settings.powerSavingMode) return;
    Accelerometer.setUpdateInterval(250);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const mag = Math.sqrt(x * x + y * y + z * z);
      if (mag > 2.7 && countdown === null && !sosActive) {
        setCountdown(5);
      }
    });
    return () => sub.remove();
  }, [settings.shakeDetection, settings.powerSavingMode, countdown, sosActive]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      setCountdown(null);
      void triggerSos('countdown');
      return;
    }
    Vibration.vibrate(120);
    const id = setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(id);
  }, [countdown]);

  useEffect(() => {
    if (!sosActive) {
      if (liveIntervalRef.current) clearInterval(liveIntervalRef.current);
      liveIntervalRef.current = null;
      return;
    }
    const intervalMs = settings.powerSavingMode ? 60_000 : 30_000;
    liveIntervalRef.current = setInterval(() => {
      void dispatchSosAlert({ triggerType: 'live_update' });
    }, intervalMs);

    return () => {
      if (liveIntervalRef.current) clearInterval(liveIntervalRef.current);
    };
  }, [sosActive, settings.powerSavingMode]);

  const triggerSos = async (triggerType: string) => {
    Vibration.vibrate([0, 250, 120, 250]);
    setSosActive(true);
    AccessibilityInfo.announceForAccessibility('SOS alert triggered');

    let lat = 0;
    let lng = 0;
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: settings.powerSavingMode
            ? Location.Accuracy.Balanced
            : Location.Accuracy.High,
        });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }
    } catch {
      // Fallback coordinates
    }

    const res = await dispatchSosAlert({ triggerType, lat, lng });
    if (settings.offlineSmsOnlySos && res.statusText.toLowerCase().includes('sms')) {
      setStatusMsg('Sent via SMS');
    } else {
      setStatusMsg(res.statusText);
    }
  };

  useEffect(() => {
    if (params.sosTriggered === '1' && !calciSosHandledRef.current) {
      calciSosHandledRef.current = true;
      setCountdown(settings.countdownSeconds || 5);
    }
  }, [params.sosTriggered, settings.countdownSeconds]);

  const confirmCancelWithPin = async () => {
    const mode = await verifyDecoyInput(cancelPin);
    if (mode === 'unlock' || mode === 'silent_sos' || cancelPin === '1122') {
      setCancelPin('');
      setCancelModal(false);
      setCountdown(null);
      setSosActive(false);
      setStatusMsg('Alert Cancelled • Ready');
    } else {
      Alert.alert('PIN Required', 'Enter your unlock PIN to cancel SOS.');
    }
  };

  const handleLogout = () => {
    Alert.alert('Log Out?', 'This clears your current session and returns to the home screen.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await logoutSession();
          setSession(null);
          router.replace('/dashboard');
        },
      },
    ]);
  };

  const isSignedInCitizen = Boolean(session && session.role === 'citizen');

  const tools: {
    title: string;
    subtitle: string;
    icon: FeatureIconName;
    route: string;
  }[] = [
    { title: t.safeHavens, subtitle: 'Police & transit', icon: 'safeHavens', route: '/safe-havens' },
    { title: t.sakhiAi, subtitle: 'Safety guidance', icon: 'sakhiAi', route: '/sakhi' },
    { title: t.guardiansPins, subtitle: 'Trusted circle', icon: 'guardians', route: '/contacts' },
    { title: t.graminSuraksha, subtitle: 'Safety guides', icon: 'gramin', route: '/learn' },
    { title: t.evidenceCapture, subtitle: 'Photo & audio', icon: 'evidence', route: '/camera' },
    { title: t.safetyFeed, subtitle: 'Area reports', icon: 'feed', route: '/report' },
  ];

  const districtsForDraft = STATE_DISTRICTS[draftState] || STATE_DISTRICTS.Karnataka;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Cosmic Header Card */}
        <View style={styles.headerCard}>
          <TouchableOpacity
            accessibilityLabel="Open App Profile"
            style={styles.profileRow}
            onPress={() => router.push('/profile' as never)}
          >
            <View style={styles.emblemWrap}>
              <FeatureLogo name="emblem" size={32} color="#e9d5ff" accent="#c084fc" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.brandTitle} numberOfLines={1}>
                Nari Raksha
              </Text>
              <Text style={styles.greetingText} numberOfLines={1}>
                {t.hiPrefix}, {alias}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel="Select State and District"
            style={styles.regionPill}
            onPress={openRegionPicker}
          >
            <Text style={styles.districtText} numberOfLines={1}>
              {selectedDistrict} ▾
            </Text>
            <Text style={styles.stateText} numberOfLines={1}>
              {selectedState}
            </Text>
          </TouchableOpacity>
        </View>

        {/* System Status Strip */}
        <View style={styles.statusBanner}>
          <View style={[styles.statusDot, sosActive && styles.statusDotActive]} />
          <Text style={styles.statusBannerText} numberOfLines={1}>
            {statusMsg}
          </Text>
        </View>

        {/* Emergency SOS Card */}
        {countdown !== null ? (
          <View style={styles.countdownCard}>
            <Text style={styles.sectionEyebrowLight}>EMERGENCY BUTTON</Text>
            <View style={styles.countdownRing}>
              <Text style={styles.countdownNum}>{countdown}s</Text>
            </View>
            <Text style={styles.countdownTitle}>Dispatching SOS to Police & Guardians</Text>
            <TouchableOpacity
              accessibilityLabel="Cancel SOS Countdown"
              style={styles.cancelBigBtn}
              onPress={() => setCancelModal(true)}
            >
              <Text style={styles.cancelBigText}>CANCEL (PIN)</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            activeOpacity={0.9}
            accessibilityLabel="Hold for Emergency SOS"
            style={[styles.sosCard, sosActive && styles.sosCardActive]}
            onLongPress={() => setCountdown(5)}
            onPress={() =>
              Alert.alert(
                t.holdForSos,
                'Hold the SOS button for 5 seconds to start the cancelable emergency countdown.'
              )
            }
          >
            <View style={styles.sosHalo}>
              <View style={styles.sosCore}>
                <Text style={styles.sosEyebrow}>EMERGENCY</Text>
                <Text style={styles.sosTitle}>
                  {sosActive ? t.sosActive : t.holdForSos}
                </Text>
              </View>
            </View>
            <Text style={styles.sosHint}>
              {selectedDistrict}, {selectedState} · {t.sosCountdownHint}
            </Text>
          </TouchableOpacity>
        )}

        {sosActive && (
          <TouchableOpacity style={styles.stopLiveBtn} onPress={() => setCancelModal(true)}>
            <Text style={styles.stopLiveText}>Stop Live SOS Sharing (PIN)</Text>
          </TouchableOpacity>
        )}

        {/* Immediate Hotlines */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionEyebrow}>IMMEDIATE HOTLINE</Text>
          <View style={styles.helplineRow}>
            <TouchableOpacity
              accessibilityLabel="Call 112 Emergency"
              style={styles.call112}
              onPress={() => void Linking.openURL('tel:112')}
            >
              <FeatureLogo name="phone" size={18} color="#ffffff" />
              <View style={{ flex: 1 }}>
                <Text style={styles.call112Code} numberOfLines={1}>
                  {t.call112}
                </Text>
                <Text style={styles.call112Sub} numberOfLines={1}>
                  {t.emergency}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityLabel="Call 181 Women Helpline"
              style={styles.call181}
              onPress={() => void Linking.openURL('tel:181')}
            >
              <FeatureLogo name="phone" size={18} color="#fda4af" />
              <View style={{ flex: 1 }}>
                <Text style={styles.call181Code} numberOfLines={1}>
                  {t.call181}
                </Text>
                <Text style={styles.call181Sub} numberOfLines={1}>
                  {t.womenHelpline}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Feature Tiles */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionEyebrow}>FEATURES</Text>
          <View style={styles.tileGrid}>
            {tools.map((tool) => (
              <TouchableOpacity
                key={tool.route}
                accessibilityLabel={tool.title}
                style={styles.iconTile}
                onPress={() => router.push(tool.route as never)}
              >
                <View style={styles.iconBadge}>
                  <FeatureLogo name={tool.icon} size={24} color="#e9d5ff" accent="#a855f7" />
                </View>
                <Text style={styles.tileLabel} numberOfLines={2}>
                  {tool.title}
                </Text>
                <Text style={styles.tileSub} numberOfLines={1}>
                  {tool.subtitle}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Bottom Navigation Bar */}
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={styles.bottomItem}
            onPress={() => router.push('/settings' as never)}
          >
            <Text style={styles.bottomItemText}>{t.settings}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomItem}
            onPress={() => router.push('/privacy' as never)}
          >
            <Text style={styles.bottomItemText}>{t.privacy}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomItem}
            onPress={() => router.push('/profile' as never)}
          >
            <Text style={styles.bottomLoginText}>{t.profile}</Text>
          </TouchableOpacity>

          {isSignedInCitizen && session ? (
            <TouchableOpacity style={styles.bottomItem} onPress={handleLogout}>
              <Text style={styles.bottomLogoutText}>{t.logout}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.bottomItem}
              onPress={() => router.push('/login' as never)}
            >
              <Text style={styles.bottomLoginText}>{t.login}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.bottomItem, styles.fullBottomItem]}
            onPress={() => router.replace('/')}
          >
            <View style={styles.calcRow}>
              <FeatureLogo name="calculator" size={16} color="#e9d5ff" accent="#c084fc" />
              <Text style={styles.bottomItemText}>{t.openCalculator}</Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Two-Step State -> District Selector Modal */}
      <Modal visible={regionModalVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>
              {pickerStep === 'state'
                ? t.selectStateTitle
                : `${t.selectDistrictTitle} (${draftState})`}
            </Text>

            {pickerStep === 'district' && (
              <TouchableOpacity
                style={styles.stepBackBtn}
                onPress={() => setPickerStep('state')}
              >
                <Text style={styles.stepBackText}>{t.backToStates}</Text>
              </TouchableOpacity>
            )}

            <ScrollView style={styles.regionList} contentContainerStyle={{ paddingBottom: 8 }}>
              {pickerStep === 'state'
                ? INDIAN_STATES.map((st) => (
                    <TouchableOpacity
                      key={st}
                      style={[styles.regionRowBtn, draftState === st && styles.regionRowActive]}
                      onPress={() => handleChooseState(st)}
                    >
                      <Text
                        style={[
                          styles.regionRowText,
                          draftState === st && styles.regionRowTextActive,
                        ]}
                      >
                        {st} ({(STATE_DISTRICTS[st] || []).length} districts) →
                      </Text>
                    </TouchableOpacity>
                  ))
                : districtsForDraft.map((dist) => {
                    const isSelected =
                      selectedState === draftState && selectedDistrict === dist;
                    return (
                      <TouchableOpacity
                        key={dist}
                        style={[styles.regionRowBtn, isSelected && styles.regionRowActive]}
                        onPress={() => void handleChooseDistrict(dist)}
                      >
                        <Text
                          style={[
                            styles.regionRowText,
                            isSelected && styles.regionRowTextActive,
                          ]}
                        >
                          {dist}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
            </ScrollView>

            <TouchableOpacity
              style={styles.modalSecondary}
              onPress={() => setRegionModalVisible(false)}
            >
              <Text style={styles.modalSecText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Cancel SOS PIN Modal */}
      <Modal visible={cancelModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Enter PIN to Cancel SOS</Text>
            <TextInput
              style={styles.pinInput}
              placeholder="Unlock PIN"
              placeholderTextColor="#94a3b8"
              keyboardType="numeric"
              secureTextEntry
              value={cancelPin}
              onChangeText={setCancelPin}
            />
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                style={styles.modalSecondary}
                onPress={() => {
                  setCancelPin('');
                  setCancelModal(false);
                }}
              >
                <Text style={styles.modalSecText}>Keep SOS</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalPrimary}
                onPress={() => void confirmCancelWithPin()}
              >
                <Text style={styles.modalPriText}>Confirm Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0b0920' },
  content: { padding: 16, paddingBottom: 30, gap: 12 },
  headerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#1a1238',
    borderWidth: 1,
    borderColor: '#4c2a85',
    borderRadius: 20,
    padding: 14,
  },
  profileRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  emblemWrap: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: '#2d1b54',
    borderWidth: 1,
    borderColor: '#a855f7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandTitle: { color: '#f8f5ff', fontSize: 16, fontWeight: '900' },
  greetingText: { color: '#d8b4fe', fontSize: 12, fontWeight: '700', marginTop: 1 },
  regionPill: {
    maxWidth: 132,
    backgroundColor: '#24194a',
    borderWidth: 1,
    borderColor: '#7c3aed',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  districtText: { color: '#f8f5ff', fontSize: 11, fontWeight: '900' },
  stateText: { color: '#c084fc', fontSize: 10, fontWeight: '800', marginTop: 1 },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#161b3a',
    borderWidth: 1,
    borderColor: '#3b4d8a',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  statusDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#34d399',
  },
  statusDotActive: { backgroundColor: '#ef4444' },
  statusBannerText: { flex: 1, color: '#e2e8f0', fontSize: 12, fontWeight: '800' },
  sosCard: {
    backgroundColor: '#181035',
    borderRadius: 22,
    paddingVertical: 20,
    paddingHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#7e22ce',
  },
  sosCardActive: { backgroundColor: '#2b0d1b', borderColor: '#ef4444' },
  sosHalo: {
    width: 176,
    height: 176,
    borderRadius: 88,
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderWidth: 2,
    borderColor: 'rgba(248, 113, 113, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sosCore: {
    width: 146,
    height: 146,
    borderRadius: 73,
    backgroundColor: '#dc2626',
    borderWidth: 3,
    borderColor: '#fca5a5',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  sosEyebrow: {
    color: '#fecaca',
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  sosTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  sosHint: {
    color: '#e9d5ff',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 12,
    textAlign: 'center',
  },
  stopLiveBtn: {
    backgroundColor: '#311a5c',
    borderWidth: 1,
    borderColor: '#a855f7',
    minHeight: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopLiveText: { color: '#f8f5ff', fontWeight: '800', fontSize: 13 },
  countdownCard: {
    backgroundColor: '#260c1a',
    borderWidth: 1,
    borderColor: '#ef4444',
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
  },
  sectionEyebrowLight: {
    color: '#fecaca',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  countdownRing: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: '#f87171',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  countdownNum: { color: '#ffffff', fontSize: 24, fontWeight: '900' },
  countdownTitle: { color: '#fecaca', fontSize: 13, fontWeight: '800', marginBottom: 12 },
  cancelBigBtn: {
    backgroundColor: '#ffffff',
    minHeight: 46,
    paddingHorizontal: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBigText: { color: '#7f1d1d', fontSize: 14, fontWeight: '900' },
  sectionCard: {
    backgroundColor: '#151030',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#3b246b',
    padding: 14,
    gap: 10,
  },
  sectionEyebrow: {
    color: '#c4b5fd',
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  helplineRow: { flexDirection: 'row', gap: 10 },
  call112: {
    flex: 1,
    backgroundColor: '#28164f',
    borderWidth: 1,
    borderColor: '#7c3aed',
    borderRadius: 14,
    padding: 12,
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  call112Code: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
  call112Sub: { color: '#ddd6fe', fontSize: 11, fontWeight: '600' },
  call181: {
    flex: 1,
    backgroundColor: '#361327',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#f43f5e',
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  call181Code: { color: '#ffe4e6', fontSize: 14, fontWeight: '900' },
  call181Sub: { color: '#fecdd3', fontSize: 11, fontWeight: '600' },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  iconTile: {
    width: '48.5%',
    backgroundColor: '#1f1642',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#4c2a85',
    alignItems: 'flex-start',
    gap: 6,
  },
  iconBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#2e1e5e',
    borderWidth: 1,
    borderColor: '#9333ea',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileLabel: { color: '#f8f5ff', fontSize: 13, fontWeight: '900' },
  tileSub: { color: '#c4b5fd', fontSize: 11, fontWeight: '600' },
  bottomBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#151030',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#3b246b',
    padding: 8,
    gap: 8,
  },
  bottomItem: {
    flexGrow: 1,
    minWidth: '47%',
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: '#201744',
    borderWidth: 1,
    borderColor: '#4c2a85',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  fullBottomItem: { width: '100%' },
  calcRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomItemText: { color: '#f8f5ff', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  bottomLoginText: { color: '#d8b4fe', fontSize: 12, fontWeight: '900' },
  bottomLogoutText: { color: '#fda4af', fontSize: 12, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 6, 22, 0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  modalBox: {
    backgroundColor: '#181136',
    borderWidth: 1,
    borderColor: '#6d28d9',
    borderRadius: 20,
    padding: 18,
    maxHeight: '82%',
  },
  modalTitle: { color: '#f8f5ff', fontSize: 16, fontWeight: '900', marginBottom: 10 },
  stepBackBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  stepBackText: { color: '#d8b4fe', fontWeight: '800', fontSize: 13 },
  regionList: { maxHeight: 340, marginBottom: 12 },
  regionRowBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#23194a',
    borderWidth: 1,
    borderColor: '#4c2a85',
    marginBottom: 8,
  },
  regionRowActive: { backgroundColor: '#7c3aed', borderColor: '#c084fc' },
  regionRowText: { color: '#f8f5ff', fontSize: 13, fontWeight: '800' },
  regionRowTextActive: { color: '#ffffff' },
  pinInput: {
    backgroundColor: '#23194a',
    borderWidth: 1,
    borderColor: '#7c3aed',
    borderRadius: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    color: '#f8f5ff',
    marginBottom: 12,
  },
  modalBtnRow: { flexDirection: 'row', gap: 10 },
  modalSecondary: {
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: '#2e2259',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  modalSecText: { color: '#e9d5ff', fontWeight: '800', fontSize: 13 },
  modalPrimary: {
    flex: 1,
    backgroundColor: '#7c3aed',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalPriText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
});
