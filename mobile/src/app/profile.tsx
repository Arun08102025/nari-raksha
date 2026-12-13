import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Alert,
  Image,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActiveSession,
  getActiveSession,
  getOrCreateGuardianAlias,
  getUserProfile,
  logoutSession,
  saveUserProfile,
  UserGender,
} from '../utils/security';

const DISTRICT_STORAGE_KEY = 'nr_district';
const STATE_STORAGE_KEY = 'nr_state';

const DISTRICT_OPTIONS = [
  'Bengaluru City',
  'Bengaluru Urban',
  'Bengaluru Rural',
  'Mysuru',
  'Mangaluru',
  'Hubballi-Dharwad',
  'Belagavi',
];

const GENDER_OPTIONS: UserGender[] = ['Female', 'Male', 'Non-Binary', 'Prefer not to say'];

export default function AppProfileScreen() {
  const params = useLocalSearchParams<{ edit?: string }>();

  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isEditing, setIsEditing] = useState(params.edit === '1');

  const [homeDistrict, setHomeDistrict] = useState('Bengaluru City');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<UserGender>('Female');
  const [address, setAddress] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | undefined>(undefined);

  const [districtPickerOpen, setDistrictPickerOpen] = useState(false);
  const [genderPickerOpen, setGenderPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useFocusEffect(
    React.useCallback(() => {
      let activeFlag = true;
      void (async () => {
        try {
          const [active, profile, savedDistrict] = await Promise.all([
            getActiveSession(),
            getUserProfile(),
            AsyncStorage.getItem(DISTRICT_STORAGE_KEY),
          ]);
          const fallbackName = await getOrCreateGuardianAlias();

          if (!activeFlag) return;

          setSession(active);
          const resolvedName =
            profile?.fullName?.trim() ||
            active?.fullName?.trim() ||
            active?.alias?.trim() ||
            fallbackName;

          setFullName(resolvedName);
          setEmail(profile?.email || active?.email || '');
          setPhone(profile?.phone || active?.phone || '');
          setGender(profile?.gender || active?.gender || 'Female');
          setHomeDistrict(
            profile?.homeDistrict || active?.homeDistrict || savedDistrict || 'Bengaluru City'
          );
          setAddress(profile?.address || active?.address || '');
          setAvatarUri(profile?.avatarUri || active?.avatarUri);

          if (params.edit === '1') {
            setIsEditing(true);
          }
        } catch {
          // Ignore focus load errors
        }
      })();

      return () => {
        activeFlag = false;
      };
    }, [params.edit])
  );

  const handleSelectPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission Needed', 'Allow photo library access to select a profile photo.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      exif: false,
    });

    if (!result.canceled && result.assets.length > 0) {
      setAvatarUri(result.assets[0].uri);
    }
  };

  const handleUpdateProfile = async () => {
    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();

    if (!cleanName) {
      Alert.alert('Name Required', 'Please enter your Name.');
      return;
    }
    if (!cleanPhone) {
      Alert.alert('Phone Required', 'Please enter your Phone number.');
      return;
    }

    setSaving(true);
    try {
      await saveUserProfile({
        fullName: cleanName,
        email: email.trim(),
        phone: cleanPhone,
        gender,
        homeDistrict,
        address: address.trim(),
        avatarUri,
      });
      await AsyncStorage.setItem(DISTRICT_STORAGE_KEY, homeDistrict);
      await AsyncStorage.setItem(STATE_STORAGE_KEY, 'Karnataka');

      const refreshedSession = await getActiveSession();
      setSession(refreshedSession);
      setIsEditing(false);
      Alert.alert('Profile Updated', 'Your profile details have been saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = () => {
    Alert.alert(
      'Logout',
      'Logout will clear local session. You can login again anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await logoutSession();
              setSession(null);
              router.replace('/dashboard' as never);
            })();
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => {
              if (isEditing && session) {
                setIsEditing(false);
              } else {
                router.back();
              }
            }}
          >
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>

          <Text style={styles.screenTitle}>
            {isEditing ? 'Update Profile' : 'Profile Info'}
          </Text>
          <View style={styles.topSpacer} />
        </View>

        <View style={styles.underlineAccent} />

        {/* Avatar Header */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarCircle}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatarInitial}>
                {(fullName.trim() || 'A').charAt(0).toUpperCase()}
              </Text>
            )}
            <TouchableOpacity
              style={styles.badgeBtn}
              onPress={() => {
                if (isEditing) {
                  void handleSelectPhoto();
                } else {
                  setIsEditing(true);
                }
              }}
            >
              <Text style={styles.badgeText}>{isEditing ? '📷' : '✎'}</Text>
            </TouchableOpacity>
          </View>

          {isEditing ? (
            <TouchableOpacity onPress={() => void handleSelectPhoto()}>
              <Text style={styles.selectPhotoLabel}>SELECT PHOTO</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {isEditing ? (
          <View style={styles.formWrap}>
            <Text style={styles.fieldLabel}>
              Home District <Text style={styles.reqStar}>*</Text>
            </Text>
            <TouchableOpacity
              style={styles.selectBox}
              onPress={() => setDistrictPickerOpen(true)}
            >
              <Text style={styles.selectValue}>{homeDistrict}</Text>
              <Text style={styles.chevron}>▾</Text>
            </TouchableOpacity>

            <Text style={styles.fieldLabel}>
              Name <Text style={styles.reqStar}>*</Text>
            </Text>
            <TextInput
              style={styles.inputBox}
              placeholder="Enter your name"
              placeholderTextColor="#94a3b8"
              value={fullName}
              onChangeText={setFullName}
            />

            <Text style={styles.fieldLabel}>Email</Text>
            <TextInput
              style={[styles.inputBox, styles.mutedBox]}
              placeholder="example@gmail.com"
              placeholderTextColor="#94a3b8"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <Text style={styles.fieldLabel}>
              Phone <Text style={styles.reqStar}>*</Text>
            </Text>
            <TextInput
              style={styles.inputBox}
              placeholder="Enter phone number"
              placeholderTextColor="#94a3b8"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />

            <Text style={styles.fieldLabel}>Gender</Text>
            <TouchableOpacity
              style={styles.selectBox}
              onPress={() => setGenderPickerOpen(true)}
            >
              <Text style={styles.selectValue}>{gender}</Text>
              <Text style={styles.chevron}>▾</Text>
            </TouchableOpacity>

            <Text style={styles.fieldLabel}>Address :</Text>
            <TextInput
              style={[styles.inputBox, styles.addressBox]}
              placeholder="Address :"
              placeholderTextColor="#94a3b8"
              multiline
              value={address}
              onChangeText={setAddress}
            />

            <TouchableOpacity
              style={[styles.updateBtn, saving && styles.disabledBtn]}
              disabled={saving}
              onPress={() => void handleUpdateProfile()}
            >
              <Text style={styles.updateBtnText}>
                {saving ? 'UPDATING...' : 'UPDATE'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.infoCard}>
            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Name</Text>
              <Text style={styles.infoMainText}>{fullName || 'Guardian-100'}</Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Email</Text>
              <Text style={styles.infoCrimsonText}>{email || 'Not set'}</Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Phone</Text>
              <Text style={styles.infoCrimsonText}>{phone || 'Not set'}</Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Address</Text>
              <Text style={styles.infoCrimsonText}>{address.trim() ? address.trim() : 'NA'}</Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Home District</Text>
              <Text style={styles.infoCrimsonText}>{homeDistrict}</Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={styles.infoCaption}>Gender</Text>
              <Text style={styles.infoCrimsonText}>{gender}</Text>
            </View>

            <View style={styles.sessionBox}>
              <Text style={styles.sessionNote}>
                Logout will clear local session. You can login again anytime.
              </Text>
              {session ? (
                <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
                  <Text style={styles.logoutText}>Logout</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.reloginBtn}
                  onPress={() => router.push('/login' as never)}
                >
                  <Text style={styles.logoutText}>Login with Google OTP</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </ScrollView>

      {/* District Modal */}
      <Modal
        visible={districtPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDistrictPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Select Home District</Text>
            {DISTRICT_OPTIONS.map((d) => (
              <TouchableOpacity
                key={d}
                style={styles.modalOption}
                onPress={() => {
                  setHomeDistrict(d);
                  setDistrictPickerOpen(false);
                }}
              >
                <Text style={styles.modalOptionText}>{d}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>

      {/* Gender Modal */}
      <Modal
        visible={genderPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setGenderPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Select Gender</Text>
            {GENDER_OPTIONS.map((g) => (
              <TouchableOpacity
                key={g}
                style={styles.modalOption}
                onPress={() => {
                  setGender(g);
                  setGenderPickerOpen(false);
                }}
              >
                <Text style={styles.modalOptionText}>{g}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  content: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 36 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
  },
  backBtn: { width: 40, height: 40, justifyContent: 'center', alignItems: 'flex-start' },
  backArrow: { fontSize: 22, color: '#111827', fontWeight: '700' },
  screenTitle: { fontSize: 20, fontWeight: '800', color: '#111827' },
  topSpacer: { width: 40 },
  underlineAccent: {
    width: 44,
    height: 3,
    backgroundColor: '#b91c1c',
    alignSelf: 'center',
    borderRadius: 2,
    marginTop: 6,
    marginBottom: 18,
  },
  avatarSection: { alignItems: 'center', marginBottom: 18 },
  avatarCircle: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 2,
    borderColor: '#991b1b',
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  avatarImg: { width: 108, height: 108, borderRadius: 54 },
  avatarInitial: { fontSize: 40, fontWeight: '800', color: '#334155' },
  badgeBtn: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#991b1b',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeText: { color: '#ffffff', fontSize: 14, fontWeight: '800' },
  selectPhotoLabel: {
    marginTop: 10,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#111827',
  },
  formWrap: { gap: 8 },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1f2937',
    marginTop: 6,
    marginBottom: 2,
  },
  reqStar: { color: '#dc2626' },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 12,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  selectValue: { fontSize: 15, color: '#111827', fontWeight: '500' },
  chevron: { fontSize: 16, color: '#991b1b', fontWeight: '800' },
  inputBox: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 12,
    minHeight: 50,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#111827',
  },
  mutedBox: { backgroundColor: '#f1f5f9' },
  addressBox: { minHeight: 105, paddingTop: 12, textAlignVertical: 'top' },
  updateBtn: {
    backgroundColor: '#56b95c',
    minHeight: 52,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 16,
  },
  updateBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  disabledBtn: { opacity: 0.65 },
  infoCard: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
    gap: 14,
  },
  infoBlock: { gap: 3 },
  infoCaption: { fontSize: 12, color: '#6b7280', fontWeight: '600' },
  infoMainText: { fontSize: 16, color: '#111827', fontWeight: '700' },
  infoCrimsonText: { fontSize: 16, color: '#991b1b', fontWeight: '700' },
  sessionBox: {
    marginTop: 6,
    backgroundColor: '#fff5f5',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#fee2e2',
    gap: 12,
  },
  sessionNote: {
    fontSize: 13,
    color: '#7f1d1d',
    textAlign: 'center',
    lineHeight: 19,
  },
  logoutBtn: {
    backgroundColor: '#f44336',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reloginBtn: {
    backgroundColor: '#0d9488',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoutText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#111827', marginBottom: 8 },
  modalOption: {
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  modalOptionText: { fontSize: 15, color: '#111827', fontWeight: '600' },
});