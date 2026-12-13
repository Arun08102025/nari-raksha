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
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { API_URL } from '../../constants/api';

type AuthMode = 'signin' | 'signup';
type LoginMethod = 'phone' | 'gmail';
type FieldKey = 'name' | 'phone' | 'gmail' | 'otp' | null;

interface CitizenSession {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  alias: string;
  signedInAt: string;
}

const CITIZEN_SESSION_KEY = 'nr_citizen_session';
const CITIZEN_ACCOUNTS_KEY = 'nr_citizen_accounts';

export default function CitizenAuthScreen() {
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [loginMethod, setLoginMethod] = useState<LoginMethod>('phone');

  const [existingSession, setExistingSession] = useState<CitizenSession | null>(null);
  const [savedAccounts, setSavedAccounts] = useState<CitizenSession[]>([]);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [gmail, setGmail] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [serverOtp, setServerOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [alias, setAlias] = useState('Guardian-100');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [stateName, setStateName] = useState('Karnataka');
  const [loading, setLoading] = useState(false);

  // UI-only state
  const [focusedField, setFocusedField] = useState<FieldKey>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [rawSession, rawAccounts, savedAlias, savedDistrict, savedState] =
            await Promise.all([
              AsyncStorage.getItem(CITIZEN_SESSION_KEY),
              AsyncStorage.getItem(CITIZEN_ACCOUNTS_KEY),
              AsyncStorage.getItem('nr_guardian_alias'),
              AsyncStorage.getItem('nr_district'),
              AsyncStorage.getItem('nr_state'),
            ]);

          if (!active) return;
          if (savedAlias && savedAlias.trim()) setAlias(savedAlias.trim());
          if (savedDistrict && savedDistrict.trim()) setDistrict(savedDistrict.trim());
          if (savedState && savedState.trim()) setStateName(savedState.trim());

          if (rawSession) {
            const parsed = JSON.parse(rawSession) as CitizenSession;
            setExistingSession(parsed);
            if (parsed.phone) setPhone(parsed.phone);
            if (parsed.email) setGmail(parsed.email);
            if (parsed.fullName) setFullName(parsed.fullName);
          } else {
            setExistingSession(null);
          }

          if (rawAccounts) {
            const list = JSON.parse(rawAccounts) as CitizenSession[];
            if (Array.isArray(list)) setSavedAccounts(list);
          }
        } catch {
          // Ignore storage read errors
        }
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  const switchMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setOtpSent(false);
    setOtpInput('');
    setServerOtp('');
    if (nextMode === 'signup') {
      setFullName('');
      setPhone('');
      setGmail('');
    }
  };

  const handleSendOtp = async () => {
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanGmail = gmail.trim().toLowerCase();

    if (authMode === 'signup' && fullName.trim().length < 2) {
      Alert.alert('Name Required', 'Enter your full name to sign up.');
      return;
    }

    if (loginMethod === 'phone') {
      if (cleanPhone.length !== 10) {
        Alert.alert('Invalid Phone', 'Enter a valid 10-digit mobile number.');
        return;
      }

      setLoading(true);
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);

        const res = await fetch(`${API_URL}/api/auth/phone-otp/send`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanPhone }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const data = (await res.json()) as {
          ok?: boolean;
          smsSent?: boolean;
          devOtp?: string;
          error?: string;
        };

        if (!res.ok || !data.ok) {
          Alert.alert('SMS Error', data.error || 'Could not send phone OTP.');
          return;
        }

        setServerOtp(data.smsSent ? 'FAST2SMS_REMOTE' : String(data.devOtp || ''));
        setOtpSent(true);
        Alert.alert(
          data.smsSent ? 'SMS OTP Sent' : 'Phone OTP Ready',
          data.smsSent
            ? `Real 6-digit SMS sent to +91 ${cleanPhone}.`
            : `Fallback OTP for +91 ${cleanPhone}: ${data.devOtp}`
        );
      } catch {
        const offlineOtp = String(Math.floor(100000 + Math.random() * 900000));
        setServerOtp(offlineOtp);
        setOtpSent(true);
        Alert.alert('Offline OTP', `Backend unreachable. Use offline OTP: ${offlineOtp}`);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!cleanGmail || !cleanGmail.includes('@')) {
      Alert.alert('Invalid Gmail', 'Enter a valid Gmail address.');
      return;
    }

    setLoading(true);
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      const response = await fetch(`${API_URL}/api/auth/google-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanGmail, alias }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const data = (await response.json()) as {
        ok?: boolean;
        otp?: string;
        emailSent?: boolean;
        error?: string;
      };

      if (!response.ok || !data.ok || !data.otp) {
        Alert.alert('OTP Error', data.error || 'Could not send Gmail OTP.');
        return;
      }

      setServerOtp(String(data.otp));
      setOtpSent(true);
      Alert.alert(
        data.emailSent ? 'Gmail OTP Sent' : 'Gmail OTP Ready',
        data.emailSent
          ? `Check ${cleanGmail} for your 6-digit Nari Raksha OTP.`
          : `Fallback OTP for ${cleanGmail}: ${data.otp}`
      );
    } catch {
      const fallback = String(Math.floor(100000 + Math.random() * 900000));
      setServerOtp(fallback);
      setOtpSent(true);
      Alert.alert('Offline OTP', `Backend unreachable. Use offline OTP: ${fallback}`);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyAndComplete = async () => {
    if (!otpSent) {
      await handleSendOtp();
      return;
    }

    const cleanPhone = phone.replace(/\D/g, '').slice(-10);
    const cleanGmail = gmail.trim().toLowerCase();
    const enteredOtp = otpInput.trim();

    if (enteredOtp.length !== 6) {
      Alert.alert('Invalid OTP', 'Please enter the 6-digit OTP.');
      return;
    }

    setLoading(true);
    try {
      if (loginMethod === 'phone' && serverOtp === 'FAST2SMS_REMOTE') {
        const verifyRes = await fetch(`${API_URL}/api/auth/phone-otp/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: cleanPhone, otp: enteredOtp }),
        });
        const verifyData = (await verifyRes.json()) as {
          ok?: boolean;
          verified?: boolean;
          error?: string;
        };
        if (!verifyRes.ok || !verifyData.ok) {
          Alert.alert('Wrong OTP', verifyData.error || 'Invalid or expired SMS OTP.');
          setLoading(false);
          return;
        }
      } else if (enteredOtp !== serverOtp) {
        Alert.alert('Wrong OTP', 'Please enter the exact 6-digit OTP.');
        setLoading(false);
        return;
      }

      let citizenId = `cit-${Date.now()}`;
      try {
        const res = await fetch(`${API_URL}/api/auth/citizen`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: authMode,
            fullName: fullName.trim() || alias,
            phone: loginMethod === 'phone' ? cleanPhone : '',
            email: loginMethod === 'gmail' ? cleanGmail : '',
            alias,
            district,
            stateName,
          }),
        });
        const payload = (await res.json()) as {
          ok?: boolean;
          citizen?: { id: string };
          error?: string;
        };
        if (res.status === 409) {
          Alert.alert('Already Registered', payload.error || 'Account already exists.');
          setLoading(false);
          return;
        }
        if (payload.citizen?.id) citizenId = payload.citizen.id;
      } catch {
        // Persist locally if backend is temporarily unreachable
      }

      const session: CitizenSession = {
        id: citizenId,
        fullName: fullName.trim() || existingSession?.fullName || alias,
        phone: loginMethod === 'phone' ? cleanPhone : existingSession?.phone || '',
        email: loginMethod === 'gmail' ? cleanGmail : existingSession?.email || '',
        alias,
        signedInAt: new Date().toISOString(),
      };

      const updatedAccounts = [
        session,
        ...savedAccounts.filter(
          (a) =>
            !(session.phone && a.phone === session.phone) &&
            !(session.email && a.email === session.email)
        ),
      ];

      await Promise.all([
        AsyncStorage.setItem(CITIZEN_SESSION_KEY, JSON.stringify(session)),
        AsyncStorage.setItem(CITIZEN_ACCOUNTS_KEY, JSON.stringify(updatedAccounts)),
      ]);

      setExistingSession(session);
      setSavedAccounts(updatedAccounts);
      setOtpSent(false);
      setOtpInput('');

      Alert.alert(
        authMode === 'signup' ? 'Citizen Registered' : 'Signed In',
        `Welcome ${session.fullName}!`,
        [{ text: 'Go to Dashboard', onPress: () => router.replace('/dashboard') }]
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    await AsyncStorage.removeItem(CITIZEN_SESSION_KEY);
    setExistingSession(null);
    setOtpSent(false);
    setOtpInput('');
  };

  const handleSwitchSavedAccount = async (acc: CitizenSession) => {
    const nextSession: CitizenSession = {
      ...acc,
      signedInAt: new Date().toISOString(),
    };
    await AsyncStorage.setItem(CITIZEN_SESSION_KEY, JSON.stringify(nextSession));
    setExistingSession(nextSession);
    if (acc.phone) setPhone(acc.phone);
    if (acc.email) setGmail(acc.email);
    if (acc.fullName) setFullName(acc.fullName);
  };

  // ---- UI helpers (no business logic) ----
  const targetLabel =
    loginMethod === 'phone'
      ? `+91 ${phone.replace(/\D/g, '').slice(-10)}`
      : gmail.trim().toLowerCase();

  const primaryLabel = !otpSent
    ? `Send OTP to ${loginMethod === 'phone' ? 'phone' : 'Gmail'}`
    : authMode === 'signin'
    ? 'Verify & sign in'
    : 'Verify & create account';

  const initials = (existingSession?.fullName || '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

  const inputWrap = (key: FieldKey) => [
    styles.inputWrap,
    focusedField === key && styles.inputWrapFocused,
  ];

  const alternateAccounts = savedAccounts.filter(
    (a) => a.id !== existingSession?.id
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* ---------- Brand header ---------- */}
          <View style={styles.hero}>
            <View style={styles.heroTopRow}>
              <TouchableOpacity
                style={styles.backBtn}
                onPress={() => router.back()}
                accessibilityRole="button"
                accessibilityLabel="Go back"
              >
                <Text style={styles.backIcon}>‹</Text>
                <Text style={styles.backText}>Back</Text>
              </TouchableOpacity>

              <View style={styles.locationPill}>
                <Text style={styles.locationIcon}>📍</Text>
                <Text style={styles.locationText}>
                  {district}, {stateName}
                </Text>
              </View>
            </View>

            <View style={styles.brandRow}>
              <View style={styles.logoMark}>
                <Text style={styles.logoMarkText}>✓</Text>
              </View>
              <View style={styles.brandTextCol}>
                <Text style={styles.brandName}>Nari Raksha</Text>
                <Text style={styles.brandTag}>Citizen safety network</Text>
              </View>
            </View>

            <Text style={styles.heroTitle}>
              {authMode === 'signin' ? 'Welcome back' : 'Create your account'}
            </Text>
            <Text style={styles.heroSub}>
              {authMode === 'signin'
                ? 'Sign in with a one-time code to reach help faster.'
                : 'Register in under a minute. Verify with a one-time code.'}
            </Text>
          </View>

          {/* ---------- Body ---------- */}
          <View style={styles.body}>
            {existingSession ? (
              <View style={styles.sessionCard}>
                <View style={styles.sessionTop}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials || '•'}</Text>
                  </View>
                  <View style={styles.sessionInfo}>
                    <View style={styles.statusRow}>
                      <View style={styles.statusDot} />
                      <Text style={styles.statusText}>Signed in</Text>
                    </View>
                    <Text style={styles.sessionName} numberOfLines={1}>
                      {existingSession.fullName}
                    </Text>
                    <Text style={styles.sessionDetail} numberOfLines={1}>
                      {existingSession.phone
                        ? `+91 ${existingSession.phone}`
                        : existingSession.email}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.signOutIconBtn}
                    onPress={() => void handleSignOut()}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    accessibilityLabel="Sign out"
                  >
                    <Text style={styles.signOutIconText}>⎋</Text>
                  </TouchableOpacity>
                </View>

                <View style={styles.sessionActionRow}>
                  <TouchableOpacity
                    style={styles.continueBtn}
                    onPress={() => router.replace('/dashboard')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.continueBtnText}>Continue to app</Text>
                    <Text style={styles.continueArrow}>→</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.secondarySignUpBtn}
                    onPress={() => switchMode('signup')}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.secondarySignUpText}>+ New account</Text>
                  </TouchableOpacity>
                </View>

                {alternateAccounts.length > 0 ? (
                  <View style={styles.savedAccountsStrip}>
                    <Text style={styles.savedAccountsLabel}>Saved accounts:</Text>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.savedChipsRow}
                    >
                      {alternateAccounts.map((acc) => (
                        <TouchableOpacity
                          key={acc.id}
                          style={styles.savedAccountChip}
                          onPress={() => void handleSwitchSavedAccount(acc)}
                        >
                          <Text style={styles.savedAccountChipText} numberOfLines={1}>
                            {acc.fullName}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.card}>
              {/* Mode switch */}
              <View style={styles.modeRow}>
                {(['signin', 'signup'] as AuthMode[]).map((m) => {
                  const active = authMode === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.modeTab, active && styles.modeTabActive]}
                      onPress={() => switchMode(m)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>
                        {m === 'signin' ? 'Sign in' : 'Sign up'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Method switch */}
              <View style={styles.methodRow}>
                {(['phone', 'gmail'] as LoginMethod[]).map((m) => {
                  const active = loginMethod === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      style={[styles.methodChip, active && styles.methodChipActive]}
                      onPress={() => {
                        setLoginMethod(m);
                        setOtpSent(false);
                        setOtpInput('');
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.methodChipIcon, active && styles.methodChipTextActive]}>
                        {m === 'phone' ? '📱' : '✉️'}
                      </Text>
                      <Text style={[styles.methodChipText, active && styles.methodChipTextActive]}>
                        {m === 'phone' ? 'Mobile number' : 'Gmail'}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Fields */}
              {authMode === 'signup' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Full name</Text>
                  <View style={inputWrap('name')}>
                    <Text style={styles.fieldPrefixIcon}>👤</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Enter your full name"
                      placeholderTextColor="#94A3B8"
                      value={fullName}
                      onChangeText={setFullName}
                      onFocus={() => setFocusedField('name')}
                      onBlur={() => setFocusedField(null)}
                      autoCapitalize="words"
                      editable={!otpSent}
                    />
                  </View>
                </View>
              ) : null}

              {loginMethod === 'phone' ? (
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Mobile number</Text>
                  <View style={inputWrap('phone')}>
                    <Text style={styles.countryCode}>+91</Text>
                    <View style={styles.inputDivider} />
                    <TextInput
                      style={styles.input}
                      placeholder="10-digit mobile number"
                      placeholderTextColor="#94A3B8"
                      keyboardType="phone-pad"
                      maxLength={10}
                      value={phone}
                      onChangeText={setPhone}
                      onFocus={() => setFocusedField('phone')}
                      onBlur={() => setFocusedField(null)}
                      editable={!otpSent}
                    />
                  </View>
                </View>
              ) : (
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Gmail address</Text>
                  <View style={inputWrap('gmail')}>
                    <Text style={styles.fieldPrefixIcon}>✉️</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="name@gmail.com"
                      placeholderTextColor="#94A3B8"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      value={gmail}
                      onChangeText={setGmail}
                      onFocus={() => setFocusedField('gmail')}
                      onBlur={() => setFocusedField(null)}
                      editable={!otpSent}
                    />
                  </View>
                </View>
              )}

              {otpSent ? (
                <View style={styles.fieldGroup}>
                  <View style={styles.otpNotice}>
                    <Text style={styles.otpNoticeCheck}>✓</Text>
                    <Text style={styles.otpNoticeText} numberOfLines={1}>
                      Code sent to {targetLabel}
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        setOtpSent(false);
                        setOtpInput('');
                      }}
                    >
                      <Text style={styles.changeLink}>Change</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.otpLabelRow}>
                    <Text style={styles.label}>Verification code</Text>
                    <TouchableOpacity onPress={() => void handleSendOtp()} disabled={loading}>
                      <Text style={styles.resendLink}>Resend code</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={inputWrap('otp')}>
                    <TextInput
                      style={[styles.input, styles.otpInput]}
                      placeholder="••••••"
                      placeholderTextColor="#CBD5E1"
                      keyboardType="number-pad"
                      maxLength={6}
                      value={otpInput}
                      onChangeText={setOtpInput}
                      onFocus={() => setFocusedField('otp')}
                      onBlur={() => setFocusedField(null)}
                      autoFocus
                      textContentType="oneTimeCode"
                    />
                  </View>
                </View>
              ) : null}

              <TouchableOpacity
                style={[styles.primaryBtn, loading && styles.disabledBtn]}
                disabled={loading}
                onPress={() => void handleVerifyAndComplete()}
                activeOpacity={0.85}
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>{primaryLabel}</Text>
                    <Text style={styles.primaryBtnArrow}>→</Text>
                  </>
                )}
              </TouchableOpacity>

              <View style={styles.trustRow}>
                <Text style={styles.trustIcon}>🔒</Text>
                <Text style={styles.trustText}>
                  We use a one-time code. No password to remember.
                </Text>
              </View>

              <View style={styles.footerSwitchRow}>
                <Text style={styles.footerHint}>
                  {authMode === 'signin' ? 'New to Nari Raksha?' : 'Already registered?'}
                </Text>
                <TouchableOpacity
                  onPress={() => switchMode(authMode === 'signin' ? 'signup' : 'signin')}
                >
                  <Text style={styles.footerSwitchLink}>
                    {authMode === 'signin' ? 'Create an account' : 'Sign in'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Admin entry */}
            <TouchableOpacity
              style={styles.adminEntryBtn}
              onPress={() => router.push('/admin')}
              activeOpacity={0.85}
            >
              <View style={styles.adminIcon}>
                <Text style={styles.adminIconText}>🛡</Text>
              </View>
              <View style={styles.adminTextCol}>
                <Text style={styles.adminTitle}>Police / Control Room</Text>
                <Text style={styles.adminSub}>Authorised personnel sign-in</Text>
              </View>
              <Text style={styles.adminChevron}>›</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const NAVY = '#0F1F3D';
const TEAL = '#0E9384';
const BORDER = '#DDE3EE';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: NAVY },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, backgroundColor: '#F4F6FB' },

  // Hero
  hero: {
    backgroundColor: NAVY,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 56,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  backIcon: { color: '#FFFFFF', fontWeight: '800', fontSize: 18, lineHeight: 20 },
  backText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13, marginLeft: 4 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  logoMark: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: TEAL,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: TEAL,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  logoMarkText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  brandTextCol: { gap: 1 },
  brandName: { color: '#FFFFFF', fontSize: 19, fontWeight: '800', letterSpacing: 0.2 },
  brandTag: { color: '#94A3B8', fontSize: 12, fontWeight: '500' },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 22,
    letterSpacing: -0.3,
  },
  heroSub: {
    color: '#CBD5E1',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
    maxWidth: 320,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  locationIcon: { fontSize: 12 },
  locationText: { color: '#E2E8F0', fontSize: 11, fontWeight: '600' },

  // Body
  body: { paddingHorizontal: 16, marginTop: -34, paddingBottom: 28, gap: 14 },

  // Active session
  sessionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 14,
    gap: 12,
    shadowColor: '#0F1F3D',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  sessionTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: { color: '#047857', fontWeight: '800', fontSize: 15 },
  sessionInfo: { flex: 1, gap: 1 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  statusDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#10B981' },
  statusText: { fontSize: 11, fontWeight: '700', color: '#047857' },
  sessionName: { fontSize: 16, fontWeight: '800', color: NAVY },
  sessionDetail: { fontSize: 12, fontWeight: '500', color: '#64748B' },
  signOutIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  signOutIconText: { fontSize: 16, fontWeight: '800', color: '#B91C1C' },
  sessionActionRow: { flexDirection: 'row', gap: 10 },
  continueBtn: {
    flex: 1.3,
    flexDirection: 'row',
    gap: 8,
    backgroundColor: NAVY,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  continueArrow: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  secondarySignUpBtn: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: TEAL,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondarySignUpText: { color: TEAL, fontWeight: '700', fontSize: 13 },
  savedAccountsStrip: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 6,
  },
  savedAccountsLabel: { fontSize: 11, fontWeight: '700', color: '#64748B' },
  savedChipsRow: { gap: 8 },
  savedAccountChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  savedAccountChipText: { fontSize: 12, fontWeight: '700', color: NAVY },

  // Main card
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 18,
    gap: 16,
    shadowColor: '#0F1F3D',
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  modeRow: {
    flexDirection: 'row',
    backgroundColor: '#EEF2F7',
    borderRadius: 12,
    padding: 4,
  },
  modeTab: {
    flex: 1,
    minHeight: 40,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modeTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#0F1F3D',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  modeTabText: { fontSize: 14, fontWeight: '600', color: '#64748B' },
  modeTabTextActive: { color: NAVY, fontWeight: '800' },

  methodRow: { flexDirection: 'row', gap: 10 },
  methodChip: {
    flex: 1,
    flexDirection: 'row',
    gap: 7,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  methodChipActive: { borderColor: TEAL, backgroundColor: '#F0FDFA' },
  methodChipIcon: { fontSize: 15, color: '#64748B' },
  methodChipText: { fontSize: 13, fontWeight: '600', color: '#475569' },
  methodChipTextActive: { color: TEAL, fontWeight: '800' },

  fieldGroup: { gap: 8 },
  label: { fontSize: 13, fontWeight: '700', color: '#334155' },
  fieldPrefixIcon: { fontSize: 15, color: '#64748B' },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    minHeight: 50,
    paddingHorizontal: 14,
  },
  inputWrapFocused: { borderColor: TEAL, backgroundColor: '#FFFFFF' },
  input: { flex: 1, fontSize: 15, color: NAVY, paddingVertical: 12 },
  countryCode: { fontSize: 15, fontWeight: '700', color: NAVY },
  inputDivider: { width: 1, height: 22, backgroundColor: '#CBD5E1' },
  otpInput: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 8,
    textAlign: 'center',
  },

  otpNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 4,
  },
  otpNoticeCheck: { fontSize: 14, fontWeight: '900', color: '#047857' },
  otpNoticeText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#065F46' },
  changeLink: { fontSize: 12, fontWeight: '800', color: TEAL },
  otpLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resendLink: { fontSize: 12, fontWeight: '800', color: TEAL },

  primaryBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: TEAL,
    borderRadius: 12,
    minHeight: 52,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: TEAL,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  disabledBtn: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  primaryBtnArrow: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },

  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  trustIcon: { fontSize: 12 },
  trustText: { fontSize: 12, color: '#64748B', fontWeight: '500' },

  footerSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#EEF2F7',
  },
  footerHint: { fontSize: 13, color: '#64748B', fontWeight: '500' },
  footerSwitchLink: { fontSize: 13, color: TEAL, fontWeight: '800' },

  // Admin
  adminEntryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    minHeight: 60,
    paddingHorizontal: 14,
    shadowColor: '#0F1F3D',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  adminIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EEF2F7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  adminIconText: { fontSize: 17, color: NAVY },
  adminTextCol: { flex: 1, gap: 1 },
  adminTitle: { color: NAVY, fontSize: 14, fontWeight: '800' },
  adminSub: { color: '#64748B', fontSize: 12, fontWeight: '500' },
  adminChevron: { color: '#94A3B8', fontSize: 20, fontWeight: '700' },
});