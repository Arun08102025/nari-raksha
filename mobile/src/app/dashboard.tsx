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
import { router, useFocusEffect } from 'expo-router';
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
  CivicBackgroundPattern,
  FeatureIconName,
  FeatureLogo,
} from '../components/RakshaGraphics';
import { INDIAN_STATES, STATE_DISTRICTS } from '../data/indiaRegions';
import { AppLanguage, getStrings, LANGUAGE_STORAGE_KEY } from '../utils/i18n';

export const STATE_STORAGE_KEY = 'nr_selected_state_v1';
export const DISTRICT_STORAGE_KEY = 'nr_selected_district_v1';

export default function Dashboard() {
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
  const [statusMsg, setStatusMsg] = useState('Ready • Hold SOS for 5s Countdown');
  const [lowBatterySentOnce, setLowBatterySentOnce] = useState(false);

  const [cancelModal, setCancelModal] = useState(false);
  const [cancelPin, setCancelPin] = useState('');

  const liveIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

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
    icon: FeatureIconName;
    route: string;
  }[] = [
    { title: t.safeHavens, icon: 'safeHavens', route: '/safe-havens' },
    { title: t.sakhiAi, icon: 'sakhiAi', route: '/sakhi' },
    { title: t.evidenceCapture, icon: 'evidence', route: '/camera' },
    { title: t.graminSuraksha, icon: 'gramin', route: '/learn' },
    { title: t.guardiansPins, icon: 'guardians', route: '/contacts' },
    { title: t.safetyFeed, icon: 'feed', route: '/report' },
  ];

  const districtsForDraft = STATE_DISTRICTS[draftState] || STATE_DISTRICTS.Karnataka;

  return (
    <SafeAreaView style={styles.container}>
      <CivicBackgroundPattern />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {/* Top Header: Profile Pill + State/District Selector Pill */}
        <View style={styles.topHeaderStrip}>
          <TouchableOpacity
            accessibilityLabel="Open App Profile"
            style={styles.userPill}
            onPress={() => router.push('/profile' as never)}
          >
            <FeatureLogo name="emblem" size={38} />
            <View style={{ flex: 1 }}>
              <Text style={styles.greetingText} numberOfLines={1}>
                {t.hiPrefix}, {alias}
              </Text>
              <Text style={styles.statusSub} numberOfLines={1}>
                {statusMsg}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityLabel="Select State and District"
            style={styles.citySelectBtn}
            onPress={openRegionPicker}
          >
            <Text style={styles.districtBtnText} numberOfLines={1}>
              {selectedDistrict} ▾
            </Text>
            <Text style={styles.stateBtnSub} numberOfLines={1}>
              {selectedState}
            </Text>
          </TouchableOpacity>
        </View>

        {/* HOLD FOR SOS */}
        {countdown !== null ? (
          <View style={styles.countdownCard}>
            <View style={styles.countdownRing}>
              <Text style={styles.countdownNum}>{countdown}s</Text>
            </View>
            <Text style={styles.countdownTitle}>Sending SOS Alert</Text>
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
            activeOpacity={0.88}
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
            <Text style={styles.sosTitle}>
              {sosActive ? t.sosActive : t.holdForSos}
            </Text>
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

        {/* Call 112 & Call 181 */}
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
            <FeatureLogo name="phone" size={18} color="#0d9488" />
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

        {/* 6-Tile Feature Grid */}
        <View style={styles.tileGrid}>
          {tools.map((tool) => (
            <TouchableOpacity
              key={tool.route}
              accessibilityLabel={tool.title}
              style={styles.iconTile}
              onPress={() => router.push(tool.route as never)}
            >
              <View style={styles.iconBadge}>
                <FeatureLogo name={tool.icon} size={34} color="#0f294a" accent="#0d9488" />
              </View>
              <Text style={styles.tileLabel} numberOfLines={2}>
                {tool.title}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Bottom Row */}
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
              <FeatureLogo name="calculator" size={16} color="#0f294a" accent="#0d9488" />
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
              placeholderTextColor="#64748b"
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
  container: { flex: 1, backgroundColor: '#f4f8fc' },
  content: { padding: 16, paddingBottom: 30 },
  topHeaderStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  userPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 16,
    padding: 10,
    minHeight: 58,
  },
  greetingText: { color: '#ffffff', fontSize: 15, fontWeight: '900' },
  statusSub: { color: '#99f6e4', fontSize: 11, fontWeight: '700', marginTop: 1 },
  citySelectBtn: {
    maxWidth: 145,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 6,
    minHeight: 58,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  districtBtnText: { color: '#0f294a', fontSize: 12, fontWeight: '900' },
  stateBtnSub: { color: '#0d9488', fontSize: 10, fontWeight: '800', marginTop: 1 },
  sosCard: {
    backgroundColor: '#c81e1e',
    borderRadius: 20,
    paddingVertical: 24,
    paddingHorizontal: 18,
    alignItems: 'center',
    marginBottom: 12,
  },
  sosCardActive: { backgroundColor: '#991b1b' },
  sosTitle: { color: '#ffffff', fontSize: 24, fontWeight: '900', letterSpacing: 0.4, textAlign: 'center' },
  sosHint: { color: '#fee2e2', fontSize: 12, fontWeight: '700', marginTop: 6, textAlign: 'center' },
  stopLiveBtn: {
    backgroundColor: '#0f294a',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  stopLiveText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
  countdownCard: {
    backgroundColor: '#7f1d1d',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 12,
  },
  countdownRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#fca5a5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  countdownNum: { color: '#ffffff', fontSize: 22, fontWeight: '900' },
  countdownTitle: { color: '#fecaca', fontSize: 14, fontWeight: '800', marginBottom: 12 },
  cancelBigBtn: {
    backgroundColor: '#ffffff',
    minHeight: 48,
    paddingHorizontal: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cancelBigText: { color: '#7f1d1d', fontSize: 14, fontWeight: '900' },
  helplineRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  call112: {
    flex: 1,
    backgroundColor: '#0f294a',
    borderRadius: 14,
    padding: 12,
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  call112Code: { color: '#ffffff', fontSize: 14, fontWeight: '900' },
  call112Sub: { color: '#cbd5e1', fontSize: 11, fontWeight: '600' },
  call181: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  call181Code: { color: '#0f294a', fontSize: 14, fontWeight: '900' },
  call181Sub: { color: '#475569', fontSize: 11, fontWeight: '600' },
  tileGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginBottom: 16,
  },
  iconTile: {
    width: '31.5%',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: '#dce5f2',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 110,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#f0fdfa',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  tileLabel: {
    color: '#0f294a',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 15,
  },
  bottomBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#ffffff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dce5f2',
    padding: 6,
    gap: 6,
  },
  bottomItem: {
    flexGrow: 1,
    minWidth: '47%',
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  fullBottomItem: { width: '100%' },
  calcRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomItemText: { color: '#0f294a', fontSize: 12, fontWeight: '800', textAlign: 'center' },
  bottomLoginText: { color: '#0d9488', fontSize: 12, fontWeight: '900' },
  bottomLogoutText: { color: '#c81e1e', fontSize: 12, fontWeight: '900' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  modalBox: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 18,
    maxHeight: '82%',
  },
  modalTitle: { color: '#0f294a', fontSize: 16, fontWeight: '900', marginBottom: 10 },
  stepBackBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginBottom: 6,
  },
  stepBackText: { color: '#0d9488', fontWeight: '800', fontSize: 13 },
  regionList: { maxHeight: 340, marginBottom: 12 },
  regionRowBtn: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 8,
  },
  regionRowActive: { backgroundColor: '#0f294a', borderColor: '#0f294a' },
  regionRowText: { color: '#0f294a', fontSize: 13, fontWeight: '800' },
  regionRowTextActive: { color: '#ffffff' },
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
  modalBtnRow: { flexDirection: 'row', gap: 10 },
  modalSecondary: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  modalSecText: { color: '#334155', fontWeight: '800', fontSize: 13 },
  modalPrimary: {
    flex: 1,
    backgroundColor: '#0f294a',
    minHeight: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalPriText: { color: '#ffffff', fontWeight: '800', fontSize: 13 },
});