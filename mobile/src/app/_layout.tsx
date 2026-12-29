import React from 'react';
import { TouchableOpacity, Text } from 'react-native';
import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

export default function RootLayout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: '#1A1238' },
          headerTintColor: '#F8F5FF',
          headerTitleStyle: { fontWeight: '800', fontSize: 17 },
          headerShadowVisible: false,
          contentStyle: { backgroundColor: '#0B0920' },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen
          name="dashboard"
          options={{
            title: 'Nari Raksha',
            headerLeft: () => null,
            headerRight: () => (
              <TouchableOpacity
                accessibilityLabel="Open Settings"
                onPress={() => router.push('/settings' as never)}
                style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: 10 }}
              >
                <Text style={{ color: '#E9D5FF', fontWeight: '800', fontSize: 13 }}>
                  Settings
                </Text>
              </TouchableOpacity>
            ),
          }}
        />
        <Stack.Screen name="profile" options={{ title: 'App Profile' }} />
        <Stack.Screen name="settings" options={{ title: 'Safety Settings' }} />
        <Stack.Screen name="login" options={{ title: 'Citizen Sign In' }} />
        <Stack.Screen name="admin" options={{ title: 'Authorized Dispatch' }} />
        <Stack.Screen name="camera" options={{ title: 'Evidence Capture' }} />
        <Stack.Screen name="safe-havens" options={{ title: 'Safe Havens & Commute' }} />
        <Stack.Screen name="sakhi" options={{ title: 'Sakhi AI' }} />
        <Stack.Screen name="learn" options={{ title: 'Gramin Suraksha' }} />
        <Stack.Screen name="contacts" options={{ title: 'Guardians & PINs' }} />
        <Stack.Screen name="report" options={{ title: 'Safety & Transit Feed' }} />
        <Stack.Screen name="privacy" options={{ title: 'Privacy & Data Controls' }} />
        <Stack.Screen name="trust" options={{ title: 'Trust & Onboarding' }} />
      </Stack>
    </>
  );
}
