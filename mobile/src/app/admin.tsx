import React, { useCallback, useMemo, useState } from 'react';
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
  RefreshControl,
  Image,
  Modal,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { API_URL } from '../../constants/api';

type AdminTab = 'sos' | 'reports' | 'evidence' | 'hotspots' | 'citizens' | 'broadcast';

interface AdminSession {
  adminId: string;
  role: string;
  jurisdiction: string;
  loggedInAt: string;
}

interface NearestStationInfo {
  code: string;
  name: string;
  district: string;
  lat: number;
  lng: number;
  phone: string;
  distanceKm: number | null;
  routingMethod: string;
}

interface SosAlertItem {
  id: string | number;
  user_alias?: string;
  alias?: string;
  trigger_type?: string;
  mode?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  lat?: number | string | null;
  lng?: number | string | null;
  district?: string;
  state_name?: string;
  stateName?: string;
  status?: string;
  nearestStation?: NearestStationInfo;
  created_at?: string;
  receivedAt?: string;
}

interface ReportItem {
  id: string | number;
  author_alias?: string;
  authorAlias?: string;
  category?: string;
  district?: string;
  state_name?: string;
  stateName?: string;
  approx_area?: string;
  approxArea?: string;
  notes?: string;
  latitude?: number | string | null;
  longitude?: number | string | null;
  mediaUrl?: string | null;
  mediaUri?: string | null;
  mediaBase64?: string | null;
  mediaType?: 'image' | 'video' | string | null;
  created_at?: string;
  createdAt?: string;
}

interface CitizenItem {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  alias: string;
  district: string;
  stateName: string;
}

interface BroadcastItem {
  id: string;
  title: string;
  message: string;
  district: string;
  severity: string;
  createdAt: string;
}

interface EvidenceRecord {
  id: string;
  sourceType: string;
  title: string;
  detail: string;
  mediaTag: string;
  mediaUri: string | null;
  mediaKind: 'image' | 'video' | 'none';
  rawSos: SosAlertItem | null;
  rawReport: ReportItem | null;
}

const ADMIN_SESSION_KEY = 'nr_admin_session';

const shortId = (raw: string | number) => String(raw).replace(/^#/, '').slice(0, 8);

const extractCoordsFromText = (text: string): { lat: number; lng: number } | null => {
  const match = text.match(/\(?\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*\)?/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
};

const getDistrictFallbackCoords = (
  district?: string
): { lat: number; lng: number; isFallback: boolean } | null => {
  const dist = (district || '').toLowerCase();
  if (dist.includes('bagalkot')) {
    return { lat: 16.1691, lng: 75.6615, isFallback: true };
  }
  if (dist.includes('bengaluru') || dist.includes('bangalore')) {
    return { lat: 12.9716, lng: 77.5946, isFallback: true };
  }
  return null;
};

const getSosCoords = (
  item: SosAlertItem
): { lat: number; lng: number; isFallback: boolean } | null => {
  const rawLat = item.latitude ?? item.lat;
  const rawLng = item.longitude ?? item.lng;
  const lat = rawLat === null || rawLat === undefined || rawLat === '' ? NaN : Number(rawLat);
  const lng = rawLng === null || rawLng === undefined || rawLng === '' ? NaN : Number(rawLng);

  if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
    return { lat, lng, isFallback: false };
  }

  if (item.nearestStation && Number.isFinite(item.nearestStation.lat)) {
    return {
      lat: item.nearestStation.lat,
      lng: item.nearestStation.lng,
      isFallback: true,
    };
  }

  return getDistrictFallbackCoords(item.district);
};

const getReportCoords = (
  rep: ReportItem
): { lat: number; lng: number; isFallback: boolean } | null => {
  const numLat =
    rep.latitude === null || rep.latitude === undefined || rep.latitude === ''
      ? NaN
      : Number(rep.latitude);
  const numLng =
    rep.longitude === null || rep.longitude === undefined || rep.longitude === ''
      ? NaN
      : Number(rep.longitude);

  if (Number.isFinite(numLat) && Number.isFinite(numLng) && (numLat !== 0 || numLng !== 0)) {
    return { lat: numLat, lng: numLng, isFallback: false };
  }

  const areaStr = String(rep.approx_area || rep.approxArea || '');
  const notesStr = String(rep.notes || '');
  const parsed = extractCoordsFromText(areaStr) || extractCoordsFromText(notesStr);
  if (parsed) {
    return { lat: parsed.lat, lng: parsed.lng, isFallback: false };
  }

  return getDistrictFallbackCoords(rep.district);
};

const resolveReportMedia = (
  rep: ReportItem
): { uri: string | null; kind: 'image' | 'video' | 'none' } => {
  const rawUri = rep.mediaUrl || rep.mediaBase64 || rep.mediaUri || null;
  const notesLower = String(rep.notes || '').toLowerCase();
  const explicitType = String(rep.mediaType || '').toLowerCase();

  if (rawUri && typeof rawUri === 'string' && rawUri.trim().length > 0) {
    const trimmed = rawUri.trim();
    const isVideo =
      explicitType === 'video' ||
      /\.(mp4|mov|webm|m4v|mkv)(\?|$)/i.test(trimmed) ||
      trimmed.startsWith('data:video/') ||
      notesLower.includes('video');
    return { uri: trimmed, kind: isVideo ? 'video' : 'image' };
  }

  if (notesLower.includes('video')) {
    return { uri: null, kind: 'video' };
  }
  if (notesLower.includes('image') || notesLower.includes('img')) {
    return { uri: null, kind: 'image' };
  }

  return { uri: null, kind: 'none' };
};

export default function AdminScreen() {
  const [adminSession, setAdminSession] = useState<AdminSession | null>(null);
  const [adminId, setAdminId] = useState('NR-ADMIN-112');
  const [passcode, setPasscode] = useState('');
  const [role, setRole] = useState('Police Control Room');
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('sos');
  const [refreshing, setRefreshing] = useState(false);

  const [sosAlerts, setSosAlerts] = useState<SosAlertItem[]>([]);
  const [resolvedIds, setResolvedIds] = useState<Record<string, string>>({});
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [verifiedReportIds, setVerifiedReportIds] = useState<Record<string, boolean>>({});
  const [removedReportIds, setRemovedReportIds] = useState<Record<string, boolean>>({});
  const [citizens, setCitizens] = useState<CitizenItem[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<string[]>([]);

  const [broadcastTitle, setBroadcastTitle] = useState('');
  const [broadcastMessage, setBroadcastMessage] = useState('');
  const [broadcastDistrict, setBroadcastDistrict] = useState('Bengaluru Urban');

  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('Evidence Preview');

  const logAction = useCallback((entry: string) => {
    const line = `${new Date().toLocaleTimeString()} · ${entry}`;
    setAuditLogs((prev) => [line, ...prev.slice(0, 24)]);
  }, []);

  const loadControlRoomData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [sosRes, repRes, citRes, bcastRes] = await Promise.all([
        fetch(`${API_URL}/api/sos/alerts`).catch(() => null),
        fetch(`${API_URL}/api/reports`).catch(() => null),
        fetch(`${API_URL}/api/auth/citizens`).catch(() => null),
        fetch(`${API_URL}/api/admin/broadcasts`).catch(() => null),
      ]);

      if (sosRes && sosRes.ok) {
        const d = (await sosRes.json()) as { alerts?: SosAlertItem[] };
        if (Array.isArray(d.alerts)) setSosAlerts(d.alerts);
      }

      if (repRes && repRes.ok) {
        const d = (await repRes.json()) as { reports?: ReportItem[] };
        if (Array.isArray(d.reports)) setReports(d.reports);
      }

      if (citRes && citRes.ok) {
        const d = (await citRes.json()) as { citizens?: CitizenItem[] };
        if (Array.isArray(d.citizens)) setCitizens(d.citizens);
      }

      if (bcastRes && bcastRes.ok) {
        const d = (await bcastRes.json()) as { broadcasts?: BroadcastItem[] };
        if (Array.isArray(d.broadcasts)) setBroadcasts(d.broadcasts);
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const saved = await AsyncStorage.getItem(ADMIN_SESSION_KEY);
          if (!active) return;
          if (saved) {
            setAdminSession(JSON.parse(saved) as AdminSession);
            await loadControlRoomData();
          }
        } catch {
          // Ignore storage error
        }
      })();
      return () => {
        active = false;
      };
    }, [loadControlRoomData])
  );

  const handleAdminLogin = async () => {
    if (!adminId.trim() || !passcode.trim()) {
      Alert.alert('Missing Credentials', 'Enter both Admin ID and Passcode.');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminId: adminId.trim(),
          passcode: passcode.trim(),
          role: role.trim() || 'Police Control Room',
        }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        admin?: AdminSession;
        error?: string;
      };

      if (!res.ok || !data.ok || !data.admin) {
        Alert.alert('Access Denied', data.error || 'Invalid Admin ID or Passcode.');
        return;
      }

      await AsyncStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(data.admin));
      setAdminSession(data.admin);
      setPasscode('');
      logAction(`Logged in as ${data.admin.adminId} (${data.admin.role})`);
      await loadControlRoomData();
    } catch {
      Alert.alert(
        'Backend Unreachable',
        `Could not connect to ${API_URL}. Ensure node server.js is running.`
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    await AsyncStorage.removeItem(ADMIN_SESSION_KEY);
    setAdminSession(null);
  };

  const handleUpdateSosStatus = async (alertId: string | number, statusLabel: string) => {
    const key = String(alertId);
    setResolvedIds((prev) => ({ ...prev, [key]: statusLabel }));
    logAction(`SOS #${shortId(key)} marked ${statusLabel}`);

    try {
      await fetch(`${API_URL}/api/sos/alerts/${encodeURIComponent(key)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: statusLabel }),
      });
    } catch {
      // Local status already updated
    }
  };

  const openMapsForSos = (item: SosAlertItem) => {
    const coords = getSosCoords(item);
    if (!coords) {
      Alert.alert(
        'No GPS Coordinates',
        'No coordinates or district fallback available for this alert.'
      );
      return;
    }
    const url = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
    void Linking.openURL(url);
  };

  const openMapsForReport = (rep: ReportItem) => {
    const coords = getReportCoords(rep);
    if (!coords) {
      Alert.alert(
        'Location Not Found',
        'No coordinates or district location found for this hazard report.'
      );
      return;
    }
    logAction(
      `Opened map for hazard at ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`
    );
    const url = `https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`;
    void Linking.openURL(url);
  };

  const handleOpenEvidenceMedia = (ev: EvidenceRecord) => {
    if (ev.mediaKind === 'video') {
      if (ev.mediaUri) {
        logAction(`Opened video evidence: ${ev.title}`);
        void Linking.openURL(ev.mediaUri);
      } else {
        Alert.alert(
          'Video Metadata Only',
          'A video was noted in the report, but no direct video URI/URL was attached to the report payload.'
        );
      }
      return;
    }

    if (ev.mediaKind === 'image') {
      if (ev.mediaUri) {
        setPreviewTitle(ev.title);
        setPreviewImageUri(ev.mediaUri);
      } else {
        Alert.alert(
          'Image Reference Only',
          'This report includes an image tag in notes without a downloadable image URI/URL attached.'
        );
      }
    }
  };

  const handlePublishBroadcast = async () => {
    if (!broadcastTitle.trim() || !broadcastMessage.trim()) {
      Alert.alert('Required Fields', 'Enter both a title and safety advisory message.');
      return;
    }

    try {
      const res = await fetch(`${API_URL}/api/admin/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: broadcastTitle.trim(),
          message: broadcastMessage.trim(),
          district: broadcastDistrict.trim() || 'Bengaluru Urban',
          severity: 'high',
        }),
      });
      const data = (await res.json()) as { ok?: boolean; broadcast?: BroadcastItem };
      if (res.ok && data.ok && data.broadcast) {
        setBroadcasts((prev) => [data.broadcast!, ...prev]);
        setBroadcastTitle('');
        setBroadcastMessage('');
        logAction(`Broadcasted advisory: "${data.broadcast.title}"`);
        Alert.alert('Advisory Sent', 'Emergency safety broadcast published.');
      }
    } catch {
      Alert.alert('Error', 'Could not publish broadcast to backend.');
    }
  };

  const visibleReports = useMemo(
    () => reports.filter((r) => !removedReportIds[String(r.id)]),
    [reports, removedReportIds]
  );

  const evidenceItems = useMemo<EvidenceRecord[]>(() => {
    const fromReports: EvidenceRecord[] = visibleReports
      .filter((r) => {
        const media = resolveReportMedia(r);
        return media.kind === 'image' || media.kind === 'video';
      })
      .map((r, idx) => {
        const media = resolveReportMedia(r);
        return {
          id: `ev-rep-${r.id ?? idx}`,
          sourceType: 'HAZARD MEDIA',
          title: `${r.category || 'hazard'} · ${r.approx_area || r.approxArea || 'Area'}`,
          detail: r.notes || 'Media attached to hazard report.',
          mediaTag: media.kind === 'video' ? '🎥 Video Attached' : '📷 Image Attached',
          mediaUri: media.uri,
          mediaKind: media.kind,
          rawSos: null,
          rawReport: r,
        };
      });

    const fromSos: EvidenceRecord[] = sosAlerts.map((item, idx) => {
      const coords = getSosCoords(item);
      return {
        id: `ev-sos-${item.id ?? idx}`,
        sourceType: 'SOS TELEMETRY',
        title: `${item.user_alias || item.alias || 'Guardian-100'} · ${
          item.trigger_type || item.mode || 'sos'
        }`,
        detail: coords
          ? `GPS: ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}${
              coords.isFallback ? ' (Est.)' : ''
            } · Station: ${item.nearestStation?.name || 'Assigned PS'}`
          : `District: ${item.district || 'Bengaluru Urban'} · GPS Unavailable`,
        mediaTag: '📍 SOS Location Log',
        mediaUri: null,
        mediaKind: 'none',
        rawSos: item,
        rawReport: null,
      };
    });

    return [...fromReports, ...fromSos];
  }, [visibleReports, sosAlerts]);

  const sortedHotspots = useMemo(() => {
    const counts = visibleReports.reduce<Record<string, number>>((acc, r) => {
      const rawArea = (r.approx_area || r.approxArea || r.district || 'Unknown Zone').trim();
      const cleanedZone = rawArea.replace(/\s*\([^)]*\)\s*/g, '').trim() || 'Unknown Zone';
      acc[cleanedZone] = (acc[cleanedZone] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [visibleReports]);

  if (!adminSession) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backText}>← Back</Text>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.title}>Admin Control Room</Text>
            <Text style={styles.subtitle}>Authorized Personnel Only</Text>
          </View>
          <View style={styles.spacer} />
        </View>

        <ScrollView contentContainerStyle={styles.loginContainer} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Control Room Sign In</Text>
            <Text style={styles.cardSub}>
              Sign in with your Control Room Admin ID and Passcode to monitor SOS alerts routed to nearby police stations, inspect captured evidence, and moderate hazards.
            </Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Admin ID</Text>
              <TextInput
                style={styles.input}
                placeholder="NR-ADMIN-112"
                placeholderTextColor="#64748B"
                autoCapitalize="characters"
                value={adminId}
                onChangeText={setAdminId}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Unit / Role</Text>
              <TextInput
                style={styles.input}
                placeholder="Police Control Room"
                placeholderTextColor="#64748B"
                value={role}
                onChangeText={setRole}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Passcode</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter control room passcode"
                placeholderTextColor="#64748B"
                secureTextEntry
                value={passcode}
                onChangeText={setPasscode}
              />
            </View>

            <TouchableOpacity
              style={[styles.primaryBtn, authLoading && styles.disabledBtn]}
              disabled={authLoading}
              onPress={() => void handleAdminLogin()}
            >
              {authLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Sign In to Control Room</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const tabs: [AdminTab, string][] = [
    ['sos', `🚨 SOS (${sosAlerts.length})`],
    ['reports', `⚠️ Hazards (${visibleReports.length})`],
    ['evidence', `📎 Evidence (${evidenceItems.length})`],
    ['hotspots', '📍 Hotspots'],
    ['citizens', `👤 Citizens (${citizens.length})`],
    ['broadcast', '📢 Broadcasts'],
  ];

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← App</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.title}>{adminSession.adminId}</Text>
          <Text style={styles.subtitle}>
            {adminSession.role} · {adminSession.jurisdiction}
          </Text>
        </View>
        <TouchableOpacity onPress={() => void handleAdminLogout()}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.helplineBar}>
        <TouchableOpacity
          style={styles.helplineBtn}
          onPress={() => void Linking.openURL('tel:112')}
        >
          <Text style={styles.helplineBtnText}>🚨 Call 112 (ERSS)</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.helplineSecondary}
          onPress={() => void Linking.openURL('tel:1091')}
        >
          <Text style={styles.helplineSecondaryText}>📞 Women Helpline 1091</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabGrid}>
        {tabs.map(([key, label]) => {
          const isActive = activeTab === key;
          return (
            <TouchableOpacity
              key={key}
              style={[styles.tabPill, isActive && styles.tabPillActive]}
              onPress={() => setActiveTab(key)}
            >
              <Text style={[styles.tabPillText, isActive && styles.tabPillTextActive]}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.bodyContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadControlRoomData()} />
        }
      >
        {activeTab === 'sos' ? (
          sosAlerts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No SOS alerts received yet. Pull down to refresh.</Text>
            </View>
          ) : (
            sosAlerts.map((item, idx) => {
              const idKey = String(item.id ?? idx);
              const currentStatus = resolvedIds[idKey] || item.status || 'active';
              const aliasName = item.user_alias || item.alias || 'Guardian-100';
              const modeName = item.trigger_type || item.mode || 'sos';
              const distName = item.district || 'Bengaluru Urban';
              const coords = getSosCoords(item);
              const station = item.nearestStation;

              return (
                <View key={idKey} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <Text style={styles.itemTitle}>
                      {aliasName} · {modeName}
                    </Text>
                    <Text
                      style={[
                        styles.statusBadge,
                        currentStatus === 'resolved' && styles.resolvedBadge,
                      ]}
                    >
                      {currentStatus.toUpperCase()}
                    </Text>
                  </View>

                  {station ? (
                    <View style={styles.stationBox}>
                      <Text style={styles.stationTitle}>
                        🚓 Routed to: {station.name}
                        {station.distanceKm !== null ? ` (${station.distanceKm} km away)` : ''}
                      </Text>
                      <Text style={styles.stationMeta}>
                        Station Code: {station.code} · Desk: {station.phone}
                      </Text>
                    </View>
                  ) : null}

                  <Text style={styles.itemMeta}>
                    {distName} · GPS:{' '}
                    {coords
                      ? `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}${
                          coords.isFallback ? ' (Est.)' : ''
                        }`
                      : 'Unavailable'}
                  </Text>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() => void handleUpdateSosStatus(idKey, 'dispatched')}
                    >
                      <Text style={styles.smallBtnText}>Dispatch Patrol</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnOutline}
                      onPress={() => void handleUpdateSosStatus(idKey, 'resolved')}
                    >
                      <Text style={styles.smallBtnOutlineText}>Resolve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnOutline}
                      onPress={() => openMapsForSos(item)}
                    >
                      <Text style={styles.smallBtnOutlineText}>Map</Text>
                    </TouchableOpacity>
                    {station?.phone ? (
                      <TouchableOpacity
                        style={styles.smallBtnOutline}
                        onPress={() => void Linking.openURL(`tel:${station.phone}`)}
                      >
                        <Text style={styles.smallBtnOutlineText}>Call PS</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              );
            })
          )
        ) : null}

        {activeTab === 'reports' ? (
          visibleReports.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No hazard reports to moderate.</Text>
            </View>
          ) : (
            visibleReports.map((rep, idx) => {
              const rKey = String(rep.id ?? idx);
              const isVerified = Boolean(verifiedReportIds[rKey]);
              const notesText = rep.notes || 'No details provided.';
              const media = resolveReportMedia(rep);
              const hasMedia = media.kind === 'image' || media.kind === 'video';
              const coords = getReportCoords(rep);

              return (
                <View key={rKey} style={styles.itemCard}>
                  <View style={styles.itemHeader}>
                    <Text style={styles.itemTitle}>
                      {rep.category || 'hazard'} · {rep.approx_area || rep.approxArea || 'Area'}
                    </Text>
                    {isVerified ? (
                      <Text style={styles.statusBadge}>VERIFIED</Text>
                    ) : (
                      <Text style={styles.itemMeta}>
                        {rep.author_alias || rep.authorAlias || 'Citizen'}
                      </Text>
                    )}
                  </View>
                  <Text style={styles.itemBody}>{notesText}</Text>
                  {media.kind === 'image' && media.uri ? (
                    <TouchableOpacity
                      onPress={() => {
                        setPreviewTitle(
                          `${rep.category || 'Hazard'} · ${rep.approx_area || rep.approxArea || 'Area'}`
                        );
                        setPreviewImageUri(media.uri!);
                      }}
                    >
                      <Image
                        source={{ uri: media.uri }}
                        style={styles.reportThumbnail}
                        resizeMode="cover"
                      />
                    </TouchableOpacity>
                  ) : null}
                  <Text style={styles.evidenceHint}>
                    {hasMedia
                      ? media.kind === 'video'
                        ? '🎥 Video evidence attached'
                        : '📷 Image evidence attached'
                      : '📝 Text report only'}
                    {coords ? ` · ${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}` : ''}
                  </Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() => {
                        setVerifiedReportIds((prev) => ({ ...prev, [rKey]: true }));
                        logAction(`Verified hazard #${shortId(rKey)}`);
                      }}
                    >
                      <Text style={styles.smallBtnText}>
                        {isVerified ? 'Verified' : 'Verify Alert'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallBtnOutline}
                      onPress={() => openMapsForReport(rep)}
                    >
                      <Text style={styles.smallBtnOutlineText}>📍 Location on Map</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.dangerBtn}
                      onPress={() => {
                        setRemovedReportIds((prev) => ({ ...prev, [rKey]: true }));
                        logAction(`Removed hazard #${shortId(rKey)}`);
                      }}
                    >
                      <Text style={styles.dangerBtnText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )
        ) : null}

        {activeTab === 'evidence' ? (
          evidenceItems.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No captured evidence records available yet.</Text>
            </View>
          ) : (
            evidenceItems.map((ev) => (
              <View key={ev.id} style={styles.itemCard}>
                <View style={styles.itemHeader}>
                  <Text style={styles.itemTitle}>{ev.title}</Text>
                  <Text style={styles.statusBadge}>{ev.mediaTag}</Text>
                </View>
                <Text style={styles.itemMeta}>{ev.sourceType}</Text>
                <Text style={styles.itemBody}>{ev.detail}</Text>

                {ev.mediaKind === 'image' && ev.mediaUri ? (
                  <TouchableOpacity
                    onPress={() => handleOpenEvidenceMedia(ev)}
                    activeOpacity={0.85}
                  >
                    <Image
                      source={{ uri: ev.mediaUri }}
                      style={styles.evidenceImage}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                ) : null}

                {ev.mediaKind === 'video' ? (
                  <View style={styles.videoBox}>
                    <Text style={styles.videoBoxText}>
                      {ev.mediaUri
                        ? `Video Source: ${ev.mediaUri}`
                        : 'Video attached in report notes (no direct video URL provided).'}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.actionRow}>
                  {ev.mediaKind === 'image' || ev.mediaKind === 'video' ? (
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() => handleOpenEvidenceMedia(ev)}
                    >
                      <Text style={styles.smallBtnText}>
                        {ev.mediaKind === 'video' ? '▶ Open Video' : '🔍 View Full Image'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                  {ev.rawSos ? (
                    <TouchableOpacity
                      style={styles.smallBtnOutline}
                      onPress={() => openMapsForSos(ev.rawSos!)}
                    >
                      <Text style={styles.smallBtnOutlineText}>View Location on Map</Text>
                    </TouchableOpacity>
                  ) : null}
                  {ev.rawReport ? (
                    <TouchableOpacity
                      style={styles.smallBtnOutline}
                      onPress={() => openMapsForReport(ev.rawReport!)}
                    >
                      <Text style={styles.smallBtnOutlineText}>View Location on Map</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ))
          )
        ) : null}

        {activeTab === 'hotspots' ? (
          sortedHotspots.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>No hotspot clusters calculated yet.</Text>
            </View>
          ) : (
            sortedHotspots.map(([zone, count]) => (
              <View key={zone} style={styles.itemCard}>
                <View style={styles.itemHeader}>
                  <Text style={styles.itemTitle}>{zone}</Text>
                  <Text style={styles.statusBadge}>
                    {count} {count === 1 ? 'REPORT' : 'REPORTS'}
                  </Text>
                </View>
              </View>
            ))
          )
        ) : null}

        {activeTab === 'citizens' ? (
          citizens.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>
                No citizen sessions registered in current server memory.
              </Text>
            </View>
          ) : (
            citizens.map((c) => (
              <View key={c.id} style={styles.itemCard}>
                <Text style={styles.itemTitle}>
                  {c.fullName} ({c.alias})
                </Text>
                <Text style={styles.itemMeta}>
                  {c.phone ? `+91 ${c.phone}` : ''}
                  {c.phone && c.email ? ' · ' : ''}
                  {c.email || ''}
                </Text>
              </View>
            ))
          )
        ) : null}

        {activeTab === 'broadcast' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Publish Safety Advisory</Text>
            <TextInput
              style={styles.input}
              placeholder="Advisory title (e.g., Streetlight restored / Patrol active)"
              placeholderTextColor="#64748B"
              value={broadcastTitle}
              onChangeText={setBroadcastTitle}
            />
            <TextInput
              style={styles.input}
              placeholder="District (e.g., Bengaluru Urban)"
              placeholderTextColor="#64748B"
              value={broadcastDistrict}
              onChangeText={setBroadcastDistrict}
            />
            <TextInput
              style={[styles.input, styles.multiline]}
              placeholder="Advisory message for citizens..."
              placeholderTextColor="#64748B"
              multiline
              value={broadcastMessage}
              onChangeText={setBroadcastMessage}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handlePublishBroadcast()}>
              <Text style={styles.primaryBtnText}>Send Broadcast</Text>
            </TouchableOpacity>

            {broadcasts.map((b) => (
              <View key={b.id} style={styles.broadcastItem}>
                <Text style={styles.itemTitle}>
                  {b.title} · {b.district}
                </Text>
                <Text style={styles.itemBody}>{b.message}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.auditCard}>
          <Text style={styles.auditTitle}>Control Room Action Log</Text>
          {auditLogs.length === 0 ? (
            <Text style={styles.itemMeta}>No actions logged in this session yet.</Text>
          ) : (
            auditLogs.map((entry, i) => (
              <Text key={`${entry}-${i}`} style={styles.auditLine}>
- {entry}
              </Text>
            ))
          )}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(previewImageUri)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUri(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.itemHeader}>
              <Text style={styles.itemTitle} numberOfLines={1}>
                {previewTitle}
              </Text>
              <TouchableOpacity onPress={() => setPreviewImageUri(null)}>
                <Text style={styles.modalCloseText}>✕ Close</Text>
              </TouchableOpacity>
            </View>
            {previewImageUri ? (
              <Image
                source={{ uri: previewImageUri }}
                style={styles.modalImage}
                resizeMode="contain"
              />
            ) : null}
          </View>
        </View>
      </Modal>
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
  backBtn: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 4 },
  backText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  headerCenter: { alignItems: 'center', flex: 1 },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  subtitle: { color: '#CBD5E1', fontSize: 11, fontWeight: '600' },
  spacer: { width: 42 },
  logoutText: { color: '#FCA5A5', fontWeight: '800', fontSize: 12 },
  loginContainer: { padding: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#DDE3EE',
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontSize: 17, fontWeight: '900', color: '#0F1F3D' },
  cardSub: { fontSize: 13, color: '#475569', lineHeight: 19 },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontWeight: '800', color: '#334155' },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F1F3D',
  },
  multiline: { minHeight: 80, textAlignVertical: 'top', paddingTop: 10 },
  primaryBtn: {
    backgroundColor: '#0E9384',
    borderRadius: 12,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  disabledBtn: { opacity: 0.65 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  helplineBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  helplineBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderRadius: 10,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  helplineBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  helplineSecondary: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  helplineSecondaryText: { color: '#0F1F3D', fontWeight: '800', fontSize: 12 },
  tabGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  tabPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  tabPillActive: {
    backgroundColor: '#0F1F3D',
    borderColor: '#0F1F3D',
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#334155',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
  },
  bodyContent: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDE3EE',
    padding: 18,
    alignItems: 'center',
  },
  emptyText: { color: '#64748B', fontSize: 13, fontWeight: '600' },
  itemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDE3EE',
    padding: 14,
    gap: 8,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  itemTitle: { fontSize: 14, fontWeight: '900', color: '#0F1F3D', flex: 1 },
  statusBadge: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0E9384',
    backgroundColor: '#F0FDFA',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  resolvedBadge: {
    color: '#047857',
    backgroundColor: '#ECFDF5',
  },
  stationBox: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    padding: 9,
    gap: 2,
  },
  stationTitle: { fontSize: 12, fontWeight: '900', color: '#1E3A8A' },
  stationMeta: { fontSize: 11, fontWeight: '600', color: '#3B82F6' },
  itemMeta: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  itemBody: { fontSize: 13, color: '#334155', lineHeight: 19 },
  reportThumbnail: {
    width: '100%',
    height: 150,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  evidenceImage: {
    width: '100%',
    height: 190,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  videoBox: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    padding: 10,
  },
  videoBoxText: { fontSize: 12, color: '#334155', fontWeight: '600' },
  evidenceHint: { fontSize: 11, color: '#0E9384', fontWeight: '800' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  smallBtn: {
    backgroundColor: '#0F1F3D',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  smallBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  smallBtnOutline: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  smallBtnOutlineText: { color: '#0F1F3D', fontSize: 12, fontWeight: '800' },
  dangerBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  dangerBtnText: { color: '#B91C1C', fontSize: 12, fontWeight: '800' },
  broadcastItem: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 10,
    gap: 4,
    marginTop: 6,
  },
  auditCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDE3EE',
    padding: 14,
    gap: 6,
    marginTop: 6,
  },
  auditTitle: { fontSize: 13, fontWeight: '900', color: '#0F1F3D' },
  auditLine: { fontSize: 11, color: '#475569', fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  modalCloseText: {
    color: '#DC2626',
    fontWeight: '800',
    fontSize: 13,
  },
  modalImage: {
    width: '100%',
    height: 340,
    borderRadius: 10,
    backgroundColor: '#0F172A',
  },
});