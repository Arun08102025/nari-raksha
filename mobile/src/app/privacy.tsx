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

        <TouchableOpacity style={styles.dangerBtn} onPress={handleWipeAll}>
          <Text style={styles.dangerText}>Delete All My Data</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7fb' },
  content: { padding: 16, paddingBottom: 32 },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#dce5f2',
    marginBottom: 16,
  },
  title: { color: '#0f294a', fontSize: 17, fontWeight: '900', marginBottom: 10 },
  item: { color: '#334155', fontSize: 13, lineHeight: 20, marginBottom: 10 },
  dangerBtn: {
    backgroundColor: '#c81e1e',
    minHeight: 50,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dangerText: { color: '#ffffff', fontWeight: '900', fontSize: 14 },
});