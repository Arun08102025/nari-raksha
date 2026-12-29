import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { getUnlockPin, setUnlockPin } from '../utils/security';

type LangCode = 'en' | 'kn' | 'hi';

export const SETTINGS_STORAGE_KEY = 'nr_safety_settings_v1';
export const SOS_TRIGGER_CODE_STORAGE_KEY = 'nr_sos_trigger_code_v1';
export const DEFAULT_SOS_TRIGGER_CODE = '9966';

export interface PersistedSafetySettings {
  countdownSeconds: number;
  autoShareSms: boolean;
  silentDuressEnabled: boolean;
  shakeToSos: boolean;
  shakeDetection: boolean;
  voiceTriggerEnabled: boolean;
  lowBatterySafeguard: boolean;
  powerSavingMode: boolean;
  offlineSmsOnlySos: boolean;
  preferredLang: LangCode;
}

export const DEFAULT_SAFETY_SETTINGS: PersistedSafetySettings = {
  countdownSeconds: 5,
  autoShareSms: true,
  silentDuressEnabled: true,
  shakeToSos: false,
  shakeDetection: false,
  voiceTriggerEnabled: false,
  lowBatterySafeguard: true,
  powerSavingMode: false,
  offlineSmsOnlySos: false,
  preferredLang: 'en',
};

export default function SettingsScreen() {
  const [alias, setAlias] = useState<string>('Guardian-100');
  const [district, setDistrict] = useState<string>('Bengaluru Urban');
  const [stateName, setStateName] = useState<string>('Karnataka');
  const [lang, setLang] = useState<LangCode>('en');
  const [calciCode, setCalciCode] = useState<string>('1122');
  const [sosCode, setSosCode] = useState<string>(DEFAULT_SOS_TRIGGER_CODE);

  const [saving, setSaving] = useState<boolean>(false);
  const [savingCode, setSavingCode] = useState<boolean>(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const loadSettings = async () => {
        try {
          const [
            savedAlias,
            savedDistrict,
            savedState,
            savedLang,
            currentUnlockPin,
            savedSosCode,
          ] = await Promise.all([
            AsyncStorage.getItem('nr_guardian_alias'),
            AsyncStorage.getItem('nr_district'),
            AsyncStorage.getItem('nr_state'),
            AsyncStorage.getItem('nr_sakshi_lang'),
            getUnlockPin(),
            AsyncStorage.getItem(SOS_TRIGGER_CODE_STORAGE_KEY),
          ]);

          if (!active) return;
          if (savedAlias && savedAlias.trim()) setAlias(savedAlias.trim());
          if (savedDistrict && savedDistrict.trim()) setDistrict(savedDistrict.trim());
          if (savedState && savedState.trim()) setStateName(savedState.trim());
          if (savedLang === 'kn' || savedLang === 'hi' || savedLang === 'en') {
            setLang(savedLang);
          }
          if (currentUnlockPin && currentUnlockPin.trim()) {
            setCalciCode(currentUnlockPin.trim());
          }
          if (savedSosCode && savedSosCode.trim()) {
            setSosCode(savedSosCode.trim());
          }
        } catch {
          // Ignore storage read errors
        }
      };

      void loadSettings();
      return () => {
        active = false;
      };
    }, [])
  );

  const handleSavePreferences = async () => {
    const cleanAlias = alias.trim() || 'Guardian-100';
    const cleanDistrict = district.trim() || 'Bengaluru Urban';
    const cleanState = stateName.trim() || 'Karnataka';

    setSaving(true);
    try {
      const nextSettings: PersistedSafetySettings = {
        ...DEFAULT_SAFETY_SETTINGS,
        preferredLang: lang,
      };

      await Promise.all([
        AsyncStorage.setItem('nr_guardian_alias', cleanAlias),
        AsyncStorage.setItem('nr_district', cleanDistrict),
        AsyncStorage.setItem('nr_state', cleanState),
        AsyncStorage.setItem('nr_sakshi_lang', lang),
        AsyncStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings)),
      ]);
      setAlias(cleanAlias);
      setDistrict(cleanDistrict);
      setStateName(cleanState);
      Alert.alert('Saved', 'Safety profile and language preferences updated.');
    } catch {
      Alert.alert('Save Error', 'Could not save preferences locally.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCalciCode = async () => {
    const cleanCode = calciCode.trim();
    const cleanSosCode = sosCode.trim();

    if (cleanCode.length < 4) {
      Alert.alert('Invalid Code', 'Enter at least 4 characters or digits to unlock the app.');
      return;
    }
    if (cleanSosCode.length < 4) {
      Alert.alert('Invalid SOS Key', 'Enter at least 4 characters or digits for the SOS trigger key.');
      return;
    }
    if (cleanCode === cleanSosCode) {
      Alert.alert('Duplicate Code', 'App entry code and SOS trigger key must be different.');
      return;
    }

    setSavingCode(true);
    try {
      await Promise.all([
        setUnlockPin(cleanCode),
        AsyncStorage.setItem(SOS_TRIGGER_CODE_STORAGE_KEY, cleanSosCode),
      ]);
      setCalciCode(cleanCode);
      setSosCode(cleanSosCode);
      Alert.alert('Updated', 'Calculator app entry code and SOS trigger key saved.');
    } catch {
      Alert.alert('Save Error', 'Could not update calculator codes.');
    } finally {
      setSavingCode(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Safety Settings</Text>
          <Text style={styles.subtitle}>
            {alias} · {district}
          </Text>
        </View>
        <View style={{ width: 46 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Guardian & Jurisdiction</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Guardian Alias</Text>
            <TextInput
              style={styles.input}
              value={alias}
              onChangeText={setAlias}
              placeholder="Guardian-100"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>District</Text>
            <TextInput
              style={styles.input}
              value={district}
              onChangeText={setDistrict}
              placeholder="Bengaluru Urban"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>State</Text>
            <TextInput
              style={styles.input}
              value={stateName}
              onChangeText={setStateName}
              placeholder="Karnataka"
              placeholderTextColor="#94A3B8"
            />
          </View>

          <Text style={styles.label}>Sakshi AI Language</Text>
          <View style={styles.langRow}>
            {(
              [
                { code: 'en', label: 'English' },
                { code: 'kn', label: 'ಕನ್ನಡ' },
                { code: 'hi', label: 'हिन्दी' },
              ] as const
            ).map((item) => {
              const active = lang === item.code;
              return (
                <TouchableOpacity
                  key={item.code}
                  style={[styles.langChip, active && styles.langChipActive]}
                  onPress={() => setLang(item.code)}
                >
                  <Text style={[styles.langText, active && styles.langTextActive]}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, saving && styles.disabledBtn]}
            disabled={saving}
            onPress={() => {
              void handleSavePreferences();
            }}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Save Preferences</Text>
            )}
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardHeading}>Calculator Code Updater</Text>
          <Text style={styles.hintText}>
            Set your own secret code (minimum 4 characters) to type in the calculator and press = to open Nari Raksha, plus a separate SOS trigger key.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Secret App Entry Code</Text>
            <TextInput
              style={styles.input}
              value={calciCode}
              onChangeText={setCalciCode}
              placeholder="Enter custom code (e.g. 1122)"
              placeholderTextColor="#94A3B8"
              keyboardType="default"
              autoCapitalize="none"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>SOS Trigger Key</Text>
            <TextInput
              style={styles.input}
              value={sosCode}
              onChangeText={setSosCode}
              placeholder="Enter SOS key (e.g. 9966)"
              placeholderTextColor="#94A3B8"
              keyboardType="default"
              autoCapitalize="none"
            />
          </View>

          <TouchableOpacity
            style={[styles.testBtn, savingCode && styles.disabledBtn]}
            disabled={savingCode}
            onPress={() => {
              void handleSaveCalciCode();
            }}
          >
            {savingCode ? (
              <ActivityIndicator size="small" color="#F8F5FF" />
            ) : (
              <Text style={styles.testBtnText}>Save Calculator Code</Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0920' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: '#4C2A85',
  },
  backBtn: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: '#F8F5FF', fontWeight: '800', fontSize: 13 },
  headerCenter: { alignItems: 'center', flex: 1 },
  title: { color: '#F8F5FF', fontSize: 16, fontWeight: '900' },
  subtitle: { color: '#D8B4FE', fontSize: 11, fontWeight: '600' },
  scrollContent: { padding: 14, gap: 14 },
  card: {
    backgroundColor: '#151030',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#4C2A85',
    padding: 16,
    gap: 12,
  },
  cardHeading: { fontSize: 16, fontWeight: '900', color: '#F8F5FF' },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontWeight: '800', color: '#D8B4FE' },
  input: {
    backgroundColor: '#201744',
    borderWidth: 1,
    borderColor: '#4C2A85',
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#F8F5FF',
  },
  langRow: { flexDirection: 'row', gap: 8 },
  langChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#4C2A85',
    backgroundColor: '#201744',
    justifyContent: 'center',
    alignItems: 'center',
  },
  langChipActive: { backgroundColor: '#7C3AED', borderColor: '#C084FC' },
  langText: { fontSize: 12, fontWeight: '800', color: '#D8B4FE' },
  langTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    backgroundColor: '#7C3AED',
    borderWidth: 1,
    borderColor: '#C084FC',
    borderRadius: 12,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  testBtn: {
    backgroundColor: '#24184D',
    borderWidth: 1,
    borderColor: '#9333EA',
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  testBtnText: { color: '#F8F5FF', fontWeight: '900', fontSize: 13 },
  disabledBtn: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  hintText: { fontSize: 12, color: '#C4B5FD', lineHeight: 17 },
  timestampText: { fontSize: 12, fontWeight: '700', color: '#6EE7B7' },
});
