import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { deleteAllAppData } from '../utils/security';

export default function PrivacyScreen() {
  const handleWipeAll = () => {
    Alert.alert(
      'Delete All My Data?',
      'This removes saved guardians, PIN hashes, local notes, and session state from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: async () => {
            await deleteAllAppData();
            Alert.alert('Data Deleted', 'All local app data has been removed.');
            router.replace('/');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Privacy & Safety</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.heroCard}>
          <Text style={styles.heroEyebrow}>PRIVACY CONTROLS</Text>
          <Text style={styles.heroTitle}>Your privacy matters</Text>
          <Text style={styles.heroSub}>Control your data, your safety.</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.title}>What Data Is Used & Why</Text>
          <Text style={styles.item}>
            • Location: Used only when you trigger SOS, use Commute Guard, or check nearby safe spots. Public area posts round coordinates to ~300m.
          </Text>
          <Text style={styles.item}>
            • Guardians & PINs: Stored in encrypted device storage so SMS alerts can reach your chosen contacts.
          </Text>
          <Text style={styles.item}>
            • Sakhi AI: Guidance runs with offline playbooks and is not stored as a chat history by default.
          </Text>
          <Text style={styles.item}>
            • Analytics: Only anonymous feature counters (no names, emails, or identifiers).
          </Text>
        </View>

        <View style={styles.dangerCard}>
          <Text style={styles.dangerTitle}>Data Controls</Text>
          <Text style={styles.dangerDesc}>
            Permanently remove saved guardians, PIN hashes, local notes, and session state from this device.
          </Text>
          <TouchableOpacity style={styles.dangerBtn} onPress={handleWipeAll}>
            <Text style={styles.dangerText}>Delete All My Data</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0920' },
  content: { padding: 16, paddingBottom: 32, gap: 14 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  backBtn: {
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#201744',
    borderWidth: 1,
    borderColor: '#4C2A85',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backText: { color: '#F8F5FF', fontWeight: '800', fontSize: 13 },
  headerTitle: { color: '#F8F5FF', fontSize: 18, fontWeight: '900' },
  headerSpacer: { width: 68 },
  heroCard: {
    backgroundColor: '#1A1238',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#7C3AED',
    gap: 4,
  },
  heroEyebrow: { color: '#C084FC', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  heroTitle: { color: '#F8F5FF', fontSize: 20, fontWeight: '900' },
  heroSub: { color: '#D8B4FE', fontSize: 13, fontWeight: '600' },
  card: {
    backgroundColor: '#151030',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#4C2A85',
  },
  title: { color: '#F8F5FF', fontSize: 17, fontWeight: '900', marginBottom: 10 },
  item: { color: '#DDD6FE', fontSize: 13, lineHeight: 20, marginBottom: 10 },
  dangerCard: {
    backgroundColor: '#2B0D1B',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F43F5E',
    gap: 10,
  },
  dangerTitle: { color: '#FFE4E6', fontSize: 16, fontWeight: '900' },
  dangerDesc: { color: '#FECDD3', fontSize: 12, lineHeight: 18 },
  dangerBtn: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    minHeight: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  dangerText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
});
