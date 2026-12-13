import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type DecoyVerifyResult = 'unlock' | 'silent_sos' | 'decoy';
export type UserGender = 'Female' | 'Male' | 'Non-Binary' | 'Prefer not to say';

export interface UserProfileData {
  fullName: string;
  email: string;
  phone: string;
  gender: UserGender;
  homeDistrict: string;
  address: string;
  avatarUri?: string;
}

export interface ActiveSession {
  role: 'citizen' | 'admin' | 'police';
  alias: string;
  fullName?: string;
  gender?: UserGender;
  email?: string;
  phone?: string;
  homeDistrict?: string;
  address?: string;
  avatarUri?: string;
  badgeId?: string;
  loggedInAt: string;
}

const UNLOCK_PIN_KEY = 'nr_unlock_pin_v1';
const SILENT_SOS_PIN_KEY = 'nr_silent_sos_pin_v1';
const GUARDIAN_ALIAS_KEY = 'nr_guardian_alias_v1';
const USER_PROFILE_KEY = 'nr_user_profile_v1';
const ACTIVE_SESSION_KEY = 'nr_active_session_v1';

const DEFAULT_UNLOCK_PIN = '1122';
const DEFAULT_SILENT_SOS_PIN = '9911';

async function readSecret(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      return await AsyncStorage.getItem(key);
    }
    return await SecureStore.getItemAsync(key);
  } catch {
    return AsyncStorage.getItem(key);
  }
}

async function writeSecret(key: string, value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  } catch {
    await AsyncStorage.setItem(key, value);
  }
}

async function deleteSecret(key: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  } catch {
    await AsyncStorage.removeItem(key);
  }
}

export async function getUnlockPin(): Promise<string> {
  const stored = await readSecret(UNLOCK_PIN_KEY);
  return stored && stored.trim().length > 0 ? stored.trim() : DEFAULT_UNLOCK_PIN;
}

export async function setUnlockPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (clean.length >= 4) {
    await writeSecret(UNLOCK_PIN_KEY, clean);
  }
}

export async function getSilentSosPin(): Promise<string> {
  const stored = await readSecret(SILENT_SOS_PIN_KEY);
  return stored && stored.trim().length > 0 ? stored.trim() : DEFAULT_SILENT_SOS_PIN;
}

export async function setSilentSosPin(pin: string): Promise<void> {
  const clean = pin.trim();
  if (clean.length >= 4) {
    await writeSecret(SILENT_SOS_PIN_KEY, clean);
  }
}

export async function verifyDecoyInput(input: string): Promise<DecoyVerifyResult> {
  const clean = input.trim();
  const [unlockPin, silentSosPin] = await Promise.all([
    getUnlockPin(),
    getSilentSosPin(),
  ]);

  if (clean === unlockPin) return 'unlock';
  if (clean === silentSosPin) return 'silent_sos';
  return 'decoy';
}

export async function getUserProfile(): Promise<UserProfileData> {
  const raw = await AsyncStorage.getItem(USER_PROFILE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<UserProfileData>;
      return {
        fullName: parsed.fullName || '',
        email: parsed.email || '',
        phone: parsed.phone || '',
        gender: parsed.gender || 'Female',
        homeDistrict: parsed.homeDistrict || 'Bengaluru City',
        address: parsed.address || '',
        avatarUri: parsed.avatarUri,
      };
    } catch {
      // fall through
    }
  }
  return {
    fullName: '',
    email: '',
    phone: '',
    gender: 'Female',
    homeDistrict: 'Bengaluru City',
    address: '',
  };
}

export async function saveUserProfile(profile: UserProfileData): Promise<void> {
  await AsyncStorage.setItem(USER_PROFILE_KEY, JSON.stringify(profile));
  if (profile.fullName.trim()) {
    await writeSecret(GUARDIAN_ALIAS_KEY, profile.fullName.trim());
  }
  const existingSession = await getActiveSession();
  if (existingSession) {
    const nextSession: ActiveSession = {
      ...existingSession,
      alias: profile.fullName.trim() || existingSession.alias,
      fullName: profile.fullName.trim() || existingSession.fullName,
      email: profile.email.trim() || existingSession.email,
      phone: profile.phone.trim() || existingSession.phone,
      gender: profile.gender,
      homeDistrict: profile.homeDistrict,
      address: profile.address.trim(),
      avatarUri: profile.avatarUri,
    };
    await writeSecret(ACTIVE_SESSION_KEY, JSON.stringify(nextSession));
  }
}

export async function getUserDisplayName(): Promise<string | null> {
  const profile = await getUserProfile();
  if (profile.fullName.trim()) return profile.fullName.trim();
  const stored = await readSecret(GUARDIAN_ALIAS_KEY);
  return stored && stored.trim().length > 0 ? stored.trim() : null;
}

export async function setUserDisplayName(name: string): Promise<void> {
  const clean = name.trim();
  if (clean.length > 0) {
    await writeSecret(GUARDIAN_ALIAS_KEY, clean);
    const current = await getUserProfile();
    await saveUserProfile({ ...current, fullName: clean });
  }
}

export async function getUserGender(): Promise<UserGender> {
  const profile = await getUserProfile();
  return profile.gender || 'Female';
}

export async function setUserGender(gender: UserGender): Promise<void> {
  const current = await getUserProfile();
  await saveUserProfile({ ...current, gender });
}

export async function getOrCreateGuardianAlias(): Promise<string> {
  const active = await getActiveSession();
  if (active?.fullName && active.fullName.trim().length > 0) {
    return active.fullName.trim();
  }
  if (active?.alias && active.alias.trim().length > 0) {
    return active.alias.trim();
  }

  const savedName = await getUserDisplayName();
  if (savedName) {
    return savedName;
  }

  const existing = await readSecret(GUARDIAN_ALIAS_KEY);
  if (existing && existing.trim().length > 0) {
    return existing.trim();
  }
  const suffix = Math.floor(100 + Math.random() * 900);
  const generated = `Guardian-${suffix}`;
  await writeSecret(GUARDIAN_ALIAS_KEY, generated);
  return generated;
}

export async function getActiveSession(): Promise<ActiveSession | null> {
  const raw = await readSecret(ACTIVE_SESSION_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ActiveSession;
  } catch {
    return null;
  }
}

export async function saveActiveSession(session: ActiveSession): Promise<void> {
  if (session.fullName && session.fullName.trim().length > 0) {
    await writeSecret(GUARDIAN_ALIAS_KEY, session.fullName.trim());
  } else if (session.alias && session.alias.trim().length > 0) {
    await writeSecret(GUARDIAN_ALIAS_KEY, session.alias.trim());
  }
  const currentProfile = await getUserProfile();
  await AsyncStorage.setItem(
    USER_PROFILE_KEY,
    JSON.stringify({
      ...currentProfile,
      fullName: session.fullName || session.alias || currentProfile.fullName,
      email: session.email || currentProfile.email,
      phone: session.phone || currentProfile.phone,
      gender: session.gender || currentProfile.gender,
      homeDistrict: session.homeDistrict || currentProfile.homeDistrict,
      address: session.address !== undefined ? session.address : currentProfile.address,
      avatarUri: session.avatarUri || currentProfile.avatarUri,
    })
  );
  await writeSecret(ACTIVE_SESSION_KEY, JSON.stringify(session));
}

export async function logoutSession(): Promise<void> {
  await deleteSecret(ACTIVE_SESSION_KEY);
}

export async function deleteAllAppData(): Promise<void> {
  await Promise.all([
    deleteSecret(UNLOCK_PIN_KEY),
    deleteSecret(SILENT_SOS_PIN_KEY),
    deleteSecret(GUARDIAN_ALIAS_KEY),
    deleteSecret(ACTIVE_SESSION_KEY),
  ]);
  await AsyncStorage.clear();
}