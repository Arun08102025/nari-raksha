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

  const [saving, setSaving] = useState<boolean>(false);
  const [savingCode, setSavingCode] = useState<boolean>(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      const loadSettings = async () => {
        try {
          const [savedAlias, savedDistrict, savedState, savedLang, currentUnlockPin] =
            await Promise.all([
              AsyncStorage.getItem('nr_guardian_alias'),
              AsyncStorage.getItem('nr_district'),
              AsyncStorage.getItem('nr_state'),
              AsyncStorage.getItem('nr_sakshi_lang'),
              getUnlockPin(),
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
    if (cleanCode.length < 4) {
      Alert.alert('Invalid Code', 'Enter at least 4 characters or digits to unlock the app.');
      return;
    }

    setSavingCode(true);
    try {
      await setUnlockPin(cleanCode);
      setCalciCode(cleanCode);
      Alert.alert('Updated', 'Calculator app entry code saved.');
    } catch {
      Alert.alert('Save Error', 'Could not update calculator code.');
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
              placeholderTextColor="#64748B"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>District</Text>
            <TextInput
              style={styles.input}
              value={district}
              onChangeText={setDistrict}
              placeholder="Bengaluru Urban"
              placeholderTextColor="#64748B"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>State</Text>
            <TextInput
              style={styles.input}
              value={stateName}
              onChangeText={setStateName}
              placeholder="Karnataka"
              placeholderTextColor="#64748B"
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
            Set your own secret code (minimum 4 characters) to type in the calculator and press = to open Nari Raksha.
          </Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Secret App Entry Code</Text>
            <TextInput
              style={styles.input}
              value={calciCode}
              onChangeText={setCalciCode}
              placeholder="Enter custom code (e.g. 1122)"
              placeholderTextColor="#64748B"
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
              <ActivityIndicator size="small" color="#0F1F3D" />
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
  container: { flex: 1, backgroundColor: '#F6F8FC' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#0F1F3D',
  },
  backBtn: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  headerCenter: { alignItems: 'center', flex: 1 },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  subtitle: { color: '#CBD5E1', fontSize: 11, fontWeight: '600' },
  scrollContent: { padding: 14, gap: 14 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DDE3EE',
    padding: 16,
    gap: 12,
  },
  cardHeading: { fontSize: 16, fontWeight: '900', color: '#0F1F3D' },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontWeight: '800', color: '#334155' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F1F3D',
  },
  langRow: { flexDirection: 'row', gap: 8 },
  langChip: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  langChipActive: { backgroundColor: '#0E9384', borderColor: '#0E9384' },
  langText: { fontSize: 12, fontWeight: '800', color: '#334155' },
  langTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    backgroundColor: '#0E9384',
    borderRadius: 12,
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  testBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#0F1F3D',
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  testBtnText: { color: '#0F1F3D', fontWeight: '900', fontSize: 13 },
  disabledBtn: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  hintText: { fontSize: 12, color: '#475569', lineHeight: 17 },
  timestampText: { fontSize: 12, fontWeight: '700', color: '#047857' },
});