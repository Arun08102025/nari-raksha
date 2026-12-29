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
  Linking,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { API_URL } from '../../constants/api';

interface TrustedContact {
  id: string;
  userAlias?: string;
  name: string;
  phone: string;
  email?: string | null;
  createdAt?: string;
}

const CONTACTS_CACHE_KEY = 'nr_trusted_contacts_cache';
const SOS_CONTACTS_KEY = 'nr_trusted_contacts_v1';
const LAST_LOCATION_KEY = 'nr_last_known_location';

export default function TrustedContactsScreen() {
  const [alias, setAlias] = useState('Guardian-100');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [contacts, setContacts] = useState<TrustedContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');

  const persistContacts = useCallback(async (list: TrustedContact[]) => {
    await Promise.all([
      AsyncStorage.setItem(CONTACTS_CACHE_KEY, JSON.stringify(list)),
      AsyncStorage.setItem(SOS_CONTACTS_KEY, JSON.stringify(list)),
    ]);
  }, []);

  const loadContacts = useCallback(
    async (activeAlias: string) => {
      setLoading(true);
      try {
        const cached =
          (await AsyncStorage.getItem(CONTACTS_CACHE_KEY)) ||
          (await AsyncStorage.getItem(SOS_CONTACTS_KEY));
        if (cached) {
          const parsed = JSON.parse(cached) as TrustedContact[];
          if (Array.isArray(parsed)) {
            setContacts(parsed);
            await persistContacts(parsed);
          }
        }

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        const res = await fetch(
          `${API_URL}/api/contacts?alias=${encodeURIComponent(activeAlias)}`,
          { signal: controller.signal }
        );
        clearTimeout(timeout);

        const data = (await res.json()) as {
          ok?: boolean;
          contacts?: TrustedContact[];
        };

        if (res.ok && data.ok && Array.isArray(data.contacts)) {
          setContacts(data.contacts);
          await persistContacts(data.contacts);
        }
      } catch {
        // Keep cached contacts when offline
      } finally {
        setLoading(false);
      }
    },
    [persistContacts]
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [savedAlias, savedDistrict] = await Promise.all([
          AsyncStorage.getItem('nr_guardian_alias'),
          AsyncStorage.getItem('nr_district'),
        ]);
        if (!active) return;
        const resolvedAlias = savedAlias?.trim() || 'Guardian-100';
        setAlias(resolvedAlias);
        if (savedDistrict?.trim()) setDistrict(savedDistrict.trim());
        await loadContacts(resolvedAlias);
      })();
      return () => {
        active = false;
      };
    }, [loadContacts])
  );

  const handleAddContact = async () => {
    const cleanName = name.trim();
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanEmail = email.trim().toLowerCase();

    if (cleanName.length < 2) {
      Alert.alert('Name Required', 'Enter your trusted guardian’s name.');
      return;
    }
    if (cleanPhone.length !== 10) {
      Alert.alert('Invalid Phone', 'Enter a valid 10-digit mobile number.');
      return;
    }
    if (contacts.length >= 5) {
      Alert.alert('Limit Reached', 'You can save up to 5 trusted emergency contacts.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/api/contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAlias: alias,
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail || null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        contact?: TrustedContact;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.contact) {
        throw new Error(data.error || 'Could not save contact to server');
      }

      const updated = [data.contact, ...contacts];
      setContacts(updated);
      await persistContacts(updated);
      setName('');
      setPhone('');
      setEmail('');
      Alert.alert('Guardian Saved', `${cleanName} added to your trusted circle.`);
    } catch {
      const localContact: TrustedContact = {
        id: `LOCAL-${Date.now()}`,
        userAlias: alias,
        name: cleanName,
        phone: cleanPhone,
        email: cleanEmail || null,
        createdAt: new Date().toISOString(),
      };
      const updated = [localContact, ...contacts];
      setContacts(updated);
      await persistContacts(updated);
      setName('');
      setPhone('');
      setEmail('');
      Alert.alert('Saved Offline', `${cleanName} saved locally and ready for SMS SOS.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteContact = (contact: TrustedContact) => {
    Alert.alert(
      'Remove Trusted Contact',
      `Remove ${contact.name} (+91 ${contact.phone}) from your emergency circle?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            const updated = contacts.filter((c) => c.id !== contact.id);
            setContacts(updated);
            await persistContacts(updated);

            try {
              await fetch(`${API_URL}/api/contacts/${encodeURIComponent(contact.id)}`, {
                method: 'DELETE',
              });
            } catch {
              // Ignore network failure if already removed locally
            }
          },
        },
      ]
    );
  };

  const resolveEmergencyLocationLink = async (): Promise<string> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        const lat = pos.coords.latitude.toFixed(6);
        const lng = pos.coords.longitude.toFixed(6);
        await AsyncStorage.setItem(LAST_LOCATION_KEY, JSON.stringify({ lat, lng }));
        return `https://maps.google.com/?q=${lat},${lng}`;
      }
    } catch {
      // Fall back to cached coordinates
    }

    try {
      const cached = await AsyncStorage.getItem(LAST_LOCATION_KEY);
      if (cached) {
        const { lat, lng } = JSON.parse(cached) as { lat?: string; lng?: string };
        if (lat && lng) return `https://maps.google.com/?q=${lat},${lng}`;
      }
    } catch {
      // Ignore cache read error
    }

    return `https://maps.google.com/?q=${encodeURIComponent(district)}`;
  };

  const handleBroadcastSosSms = async () => {
    if (contacts.length === 0) {
      Alert.alert(
        'No Contacts Added',
        'Add at least one trusted guardian first, or call 112 immediately.'
      );
      return;
    }

    const mapsLink = await resolveEmergencyLocationLink();
    const message = `EMERGENCY SOS from ${alias} (Nari Raksha)! Police have been informed (112). I need immediate help in ${district}. Live location: ${mapsLink}`;
    const recipients = contacts.map((c) => `+91${c.phone}`).join(',');
    const separator = Platform.OS === 'ios' ? '&' : '?';
    const smsUrl = `sms:${recipients}${separator}body=${encodeURIComponent(message)}`;

    const supported = await Linking.canOpenURL(smsUrl);
    if (!supported) {
      Alert.alert('SMS Unavailable', message);
      return;
    }
    await Linking.openURL(smsUrl);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>Trusted Guardians</Text>
          <Text style={styles.subtitle}>
            {alias} · {contacts.length}/5 Contacts
          </Text>
        </View>
        <TouchableOpacity
          style={styles.call112Badge}
          onPress={() => void Linking.openURL('tel:112')}
        >
          <Text style={styles.call112Text}>112</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Instant Offline-Ready SOS SMS Broadcast Banner */}
        <View style={styles.sosBanner}>
          <Text style={styles.sosBannerTitle}>Offline-Ready SMS Emergency Broadcast</Text>
          <Text style={styles.sosBannerDesc}>
            Sends your live Google Maps GPS coordinates to all saved guardians via native SMS even without mobile data.
          </Text>
          <TouchableOpacity
            style={styles.sosBroadcastBtn}
            onPress={() => void handleBroadcastSosSms()}
          >
            <Text style={styles.sosBroadcastBtnText}>
              🚨 Send Live Location SMS to Guardians ({contacts.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Add Trusted Contact Form */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Add Trusted Contact</Text>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Guardian Name</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g., Amma, Sister, Roommate"
              placeholderTextColor="#94A3B8"
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Mobile Number (+91)</Text>
            <TextInput
              style={styles.input}
              placeholder="10-digit mobile number"
              placeholderTextColor="#94A3B8"
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Gmail / Email (Optional)</Text>
            <TextInput
              style={styles.input}
              placeholder="guardian@gmail.com"
              placeholderTextColor="#94A3B8"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, saving && styles.disabledBtn]}
            disabled={saving}
            onPress={() => void handleAddContact()}
          >
            {saving ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>+ Save Trusted Guardian</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Saved Contacts List */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Your Emergency Circle</Text>

          {loading ? (
            <ActivityIndicator size="small" color="#C084FC" style={{ marginVertical: 14 }} />
          ) : contacts.length === 0 ? (
            <Text style={styles.emptyText}>
              No trusted guardians saved yet. Add up to 5 emergency contacts above.
            </Text>
          ) : (
            contacts.map((item) => (
              <View key={item.id} style={styles.contactRow}>
                <View style={styles.contactInfo}>
                  <Text style={styles.contactName}>{item.name}</Text>
                  <Text style={styles.contactMeta}>+91 {item.phone}</Text>
                  {item.email ? <Text style={styles.contactMeta}>{item.email}</Text> : null}
                </View>

                <View style={styles.contactActions}>
                  <TouchableOpacity
                    style={styles.callChip}
                    onPress={() => void Linking.openURL(`tel:+91${item.phone}`)}
                  >
                    <Text style={styles.callChipText}>Call</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.deleteChip}
                    onPress={() => handleDeleteContact(item)}
                  >
                    <Text style={styles.deleteChipText}>Remove</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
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
  headerCenter: { alignItems: 'center' },
  title: { color: '#F8F5FF', fontSize: 17, fontWeight: '900' },
  subtitle: { color: '#D8B4FE', fontSize: 11, fontWeight: '600' },
  call112Badge: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  call112Text: { color: '#FFFFFF', fontWeight: '900', fontSize: 12 },
  scrollContent: { padding: 16, gap: 14 },
  sosBanner: {
    backgroundColor: '#2B0D1B',
    borderWidth: 1,
    borderColor: '#F43F5E',
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  sosBannerTitle: { fontSize: 14, fontWeight: '900', color: '#FFE4E6' },
  sosBannerDesc: { fontSize: 12, color: '#FECDD3', lineHeight: 17 },
  sosBroadcastBtn: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
  },
  sosBroadcastBtnText: { color: '#FFFFFF', fontWeight: '900', fontSize: 13 },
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
  disabledBtn: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  emptyText: { fontSize: 13, color: '#C4B5FD', fontStyle: 'italic' },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#3B246B',
    gap: 10,
  },
  contactInfo: { flex: 1, gap: 2 },
  contactName: { fontSize: 14, fontWeight: '900', color: '#F8F5FF' },
  contactMeta: { fontSize: 12, color: '#C4B5FD', fontWeight: '600' },
  contactActions: { flexDirection: 'row', gap: 8 },
  callChip: {
    backgroundColor: '#1E1542',
    borderWidth: 1,
    borderColor: '#A855F7',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  callChipText: { color: '#E9D5FF', fontWeight: '800', fontSize: 12 },
  deleteChip: {
    backgroundColor: '#361327',
    borderWidth: 1,
    borderColor: '#F43F5E',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  deleteChipText: { color: '#FECDD3', fontWeight: '800', fontSize: 12 },
});
