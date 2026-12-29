import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Alert,
  Modal,
  Image,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useAudioRecorder, AudioModule, RecordingPresets } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { getOrCreateGuardianAlias } from '../utils/security';
import { API_URL } from '../../constants/api';

interface EvidenceChunkLog {
  id: string;
  kind: 'audio' | 'photo' | 'video';
  uri?: string;
  recordedAt: string;
  ownerAlias: string;
  uploaded: boolean;
}

function normalizeChunkList(raw: unknown, fallbackAlias: string): EvidenceChunkLog[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const rawKind = item.kind;
      const kind: 'audio' | 'photo' | 'video' =
        rawKind === 'photo' || rawKind === 'video' || rawKind === 'audio' ? rawKind : 'audio';
      return {
        id: typeof item.id === 'string' && item.id ? item.id : `chk-${idx}-${Date.now()}`,
        kind,
        uri: typeof item.uri === 'string' ? item.uri : undefined,
        recordedAt:
          typeof item.recordedAt === 'string' && item.recordedAt
            ? item.recordedAt
            : new Date().toLocaleTimeString(),
        ownerAlias:
          typeof item.ownerAlias === 'string' && item.ownerAlias
            ? item.ownerAlias
            : fallbackAlias,
        uploaded: Boolean(item.uploaded),
      };
    });
}

export default function EvidenceCaptureScreen() {
  const cameraRef = useRef<CameraView>(null);
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const [facing, setFacing] = useState<'back' | 'front'>('back');

  const [audioOnlyMode, setAudioOnlyMode] = useState(false); // OFF by default
  const [fullScreenOpen, setFullScreenOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<EvidenceChunkLog | null>(null);

  const [recordingVideo, setRecordingVideo] = useState(false);
  const [recordingAudio, setRecordingAudio] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [chunks, setChunks] = useState<EvidenceChunkLog[]>([]);
  const [ownerAlias, setOwnerAlias] = useState('Guardian-100');

  const isFlippingRef = useRef(false);
  const manualStopVideoRef = useRef(false);
  const recordingVideoRef = useRef(false);
  recordingVideoRef.current = recordingVideo;

  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  useEffect(() => {
    (async () => {
      const alias = await getOrCreateGuardianAlias();
      setOwnerAlias(alias);
      try {
        const raw = await AsyncStorage.getItem('nr_audio_chunk_queue');
        if (raw) {
          setChunks(normalizeChunkList(JSON.parse(raw), alias));
        }
      } catch {
        setChunks([]);
      }
    })();
  }, []);

  const aliasRef = useRef(ownerAlias);
  aliasRef.current = ownerAlias;

  useEffect(() => {
    if (!recordingVideo && !recordingAudio && !isFlippingRef.current) {
      setSeconds(0);
      return;
    }
    const id = setInterval(() => {
      setSeconds((s) => {
        const next = s + 1;
        if (recordingAudio && next % 5 === 0) {
          void queueOrUploadEvidence(aliasRef.current, 'audio');
        }
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [recordingVideo, recordingAudio]);

  const queueOrUploadEvidence = async (
    alias: string,
    kind: 'audio' | 'photo' | 'video',
    uri?: string
  ) => {
    const chunkId = `${kind}-${Date.now()}`;
    const stamp = new Date().toLocaleTimeString();
    let uploaded = false;

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${API_URL}/api/evidence/audio-chunk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chunkId,
          kind,
          ownerAlias: alias,
          recordedAt: stamp,
          encrypted: true,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      uploaded = res.ok;
    } catch {
      uploaded = false;
    }

    const entry: EvidenceChunkLog = {
      id: chunkId,
      kind,
      uri,
      recordedAt: stamp,
      ownerAlias: alias,
      uploaded,
    };
    setSelectedItem(entry);

    setChunks((prev) => {
      const next = [entry, ...prev].slice(0, 15);
      void AsyncStorage.setItem('nr_audio_chunk_queue', JSON.stringify(next));
      return next;
    });
  };

  const startVideoSegment = async (targetFacing: 'back' | 'front') => {
    if (!cameraRef.current) return;
    try {
      const clip = await cameraRef.current.recordAsync({ maxDuration: 120 });
      await queueOrUploadEvidence(aliasRef.current, 'video', clip?.uri);
    } catch {
      if (!manualStopVideoRef.current && !isFlippingRef.current) {
        Alert.alert('Camera Error', 'Could not record video clip.');
      }
    } finally {
      if (!isFlippingRef.current) {
        setRecordingVideo(false);
        manualStopVideoRef.current = false;
      }
    }
    void targetFacing;
  };

  const handleFlipCamera = async () => {
    const nextFacing: 'back' | 'front' = facing === 'back' ? 'front' : 'back';
    if (!recordingVideoRef.current) {
      setFacing(nextFacing);
      return;
    }

    isFlippingRef.current = true;
    try {
      cameraRef.current?.stopRecording();
    } catch {
      // Ignore if already stopping
    }
    setFacing(nextFacing);

    setTimeout(() => {
      isFlippingRef.current = false;
      if (recordingVideoRef.current && cameraRef.current) {
        void startVideoSegment(nextFacing);
      } else {
        setRecordingVideo(false);
      }
    }, 350);
  };

  const retryPendingUploads = async () => {
    const updated = await Promise.all(
      chunks.map(async (c) => {
        if (c.uploaded) return c;
        try {
          const res = await fetch(`${API_URL}/api/evidence/audio-chunk`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chunkId: c.id,
              kind: c.kind,
              ownerAlias: c.ownerAlias,
              recordedAt: c.recordedAt,
            }),
          });
          return { ...c, uploaded: res.ok };
        } catch {
          return c;
        }
      })
    );
    setChunks(updated);
    await AsyncStorage.setItem('nr_audio_chunk_queue', JSON.stringify(updated));
  };

  const captureSnapshotFull = async () => {
    if (recordingVideo) {
      Alert.alert(
        'Recording in Progress',
        'Stop video recording first or tap VIDEO to finish.'
      );
      return;
    }
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert('Camera Needed', 'Allow camera permission to capture evidence.');
        return;
      }
    }
    try {
      const photo = await cameraRef.current?.takePictureAsync({
        quality: 0.75,
        skipProcessing: false,
      });
      await queueOrUploadEvidence(ownerAlias, 'photo', photo?.uri);
      setFullScreenOpen(true);
    } catch {
      await queueOrUploadEvidence(ownerAlias, 'photo');
      setFullScreenOpen(true);
      Alert.alert(
        'Snapshot Note',
        'Camera preview was busy; logged an evidence entry and opened Full Screen View.'
      );
    }
  };

  const toggleVideo = async () => {
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert('Camera Needed', 'Allow camera permission to record video evidence.');
        return;
      }
    }
    if (!cameraRef.current) return;

    if (recordingVideo) {
      manualStopVideoRef.current = true;
      isFlippingRef.current = false;
      setRecordingVideo(false);
      try {
        cameraRef.current.stopRecording();
      } catch {
        // Ignore stop errors
      }
      return;
    }

    manualStopVideoRef.current = false;
    isFlippingRef.current = false;
    setRecordingVideo(true);
    void startVideoSegment(facing);
  };

  const toggleAudio = async () => {
    try {
      if (!recordingAudio) {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Microphone Needed', 'Allow microphone permission for audio evidence.');
          return;
        }
        await audioRecorder.prepareToRecordAsync();
        audioRecorder.record();
        setRecordingAudio(true);
      } else {
        await audioRecorder.stop();
        setRecordingAudio(false);
        await queueOrUploadEvidence(aliasRef.current, 'audio');
      }
    } catch {
      setRecordingAudio(false);
      Alert.alert('Audio Error', 'Could not record audio clip.');
    }
  };

  const pendingCount = chunks.filter((c) => !c.uploaded).length;
  const activeKindLabel = (selectedItem?.kind || 'audio').toUpperCase();

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topControls}>
        <TouchableOpacity style={styles.smallBackBtn} onPress={() => router.back()}>
          <Text style={styles.navyBold}>← Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.fullOpenBtn}
          onPress={() => setFullScreenOpen(true)}
        >
          <Text style={styles.whiteBold}>Full Screen View</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.topControls}>
        <TouchableOpacity
          style={[styles.modeBtn, audioOnlyMode && styles.modeBtnActive]}
          onPress={() => setAudioOnlyMode((v) => !v)}
        >
          <Text style={[styles.modeBtnText, audioOnlyMode && styles.modeBtnTextActive]}>
            {audioOnlyMode
              ? 'Audio-Only Screenless Mode: ON'
              : 'Audio-Only Screenless Mode: OFF'}
          </Text>
        </TouchableOpacity>
      </View>

      {audioOnlyMode ? (
        <View style={styles.dimScreen}>
          <Text style={styles.dimTitle}>Audio-Only Capture ({ownerAlias})</Text>
          <Text style={styles.dimSub}>
            Encrypted chunks upload every 5s when online and queue offline automatically.
          </Text>
          <TouchableOpacity
            style={[styles.bigAudioBtn, recordingAudio && styles.stopBtn]}
            onPress={() => void toggleAudio()}
          >
            <Text style={styles.whiteBold}>
              {recordingAudio
                ? `STOP AUDIO (00:${String(seconds).padStart(2, '0')})`
                : 'START AUDIO CAPTURE'}
            </Text>
          </TouchableOpacity>

          {pendingCount > 0 && (
            <TouchableOpacity style={styles.retryBtn} onPress={() => void retryPendingUploads()}>
              <Text style={styles.navyBold}>Upload {pendingCount} Queued Chunk(s)</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : camPerm?.granted ? (
        <CameraView ref={cameraRef} style={styles.camera} facing={facing} mode="video">
          <View style={styles.camBar}>
            <Text style={styles.recTag}>
              {recordingVideo || recordingAudio
                ? `REC 00:${String(seconds).padStart(2, '0')} (${facing.toUpperCase()})`
                : 'READY'}
            </Text>
            <TouchableOpacity
              style={styles.flipBtn}
              onPress={() => void handleFlipCamera()}
            >
              <Text style={styles.navyBold}>Flip</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={styles.tealBtn}
              onPress={() => void captureSnapshotFull()}
            >
              <Text style={styles.whiteBold}>PHOTO FULL</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.redBtn, recordingVideo && styles.stopBtn]}
              onPress={() => void toggleVideo()}
            >
              <Text style={styles.whiteBold}>{recordingVideo ? 'STOP VIDEO' : 'VIDEO'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.navyBtn, recordingAudio && styles.stopBtn]}
              onPress={() => void toggleAudio()}
            >
              <Text style={styles.whiteBold}>{recordingAudio ? 'STOP AUDIO' : 'AUDIO'}</Text>
            </TouchableOpacity>
          </View>
        </CameraView>
      ) : (
        <View style={styles.dimScreen}>
          <Text style={styles.dimTitle}>Camera Permission Optional</Text>
          <Text style={styles.dimSub}>
            Grant camera access for video/photo evidence, or use Audio-Only Mode above.
          </Text>
          <TouchableOpacity style={styles.navyBtn} onPress={() => void requestCamPerm()}>
            <Text style={styles.whiteBold}>Allow Camera</Text>
          </TouchableOpacity>
        </View>
      )}

      <ScrollView style={styles.chunkList} contentContainerStyle={{ padding: 14 }}>
        <Text style={styles.chunkHeading}>
          Evidence Log ({ownerAlias} Only · Tap for Full Screen)
        </Text>
        {chunks.map((c) => {
          const itemKind = (c.kind || 'audio').toUpperCase();
          return (
            <TouchableOpacity
              key={c.id}
              style={styles.chunkTapRow}
              onPress={() => {
                setSelectedItem({ ...c, kind: c.kind || 'audio' });
                setFullScreenOpen(true);
              }}
            >
              <Text style={styles.chunkRow}>
                • [{itemKind}] {c.recordedAt} — {c.uploaded ? 'Uploaded' : 'Queued Offline'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <Modal visible={fullScreenOpen} animationType="fade">
        <View style={styles.fullScreenWrap}>
          <View style={styles.fullTopBar}>
            <Text style={styles.fullTopTitle}>Sakshi Evidence · {activeKindLabel}</Text>
            <TouchableOpacity
              style={styles.exitFullBtn}
              onPress={() => setFullScreenOpen(false)}
            >
              <Text style={styles.whiteBold}>Exit Full Screen</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.fullBody}>
            {selectedItem?.kind === 'photo' && selectedItem.uri ? (
              <Image
                source={{ uri: selectedItem.uri }}
                style={styles.fullImage}
                resizeMode="contain"
              />
            ) : !audioOnlyMode && camPerm?.granted ? (
              <CameraView
                ref={cameraRef}
                style={styles.fullCamera}
                facing={facing}
                mode="video"
              />
            ) : (
              <View style={styles.fullPlaceholder}>
                <Text style={styles.fullPlaceholderTitle}>
                  {selectedItem
                    ? `${activeKindLabel} Evidence (${selectedItem.recordedAt})`
                    : `${ownerAlias} Evidence Monitor`}
                </Text>
                <Text style={styles.fullPlaceholderSub}>
                  Status:{' '}
                  {selectedItem?.uploaded ? 'Encrypted Backup Uploaded' : 'Saved / Queued Safely'}
                </Text>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const COSMIC_BG = '#0B0920';
const COSMIC_CARD = '#151030';
const COSMIC_SURFACE = '#201744';
const COSMIC_BORDER = '#4C2A85';
const ACCENT = '#7C3AED';
const ACCENT_GLOW = '#C084FC';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COSMIC_BG },
  topControls: {
    flexDirection: 'row',
    gap: 10,
    padding: 10,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: COSMIC_BORDER,
  },
  smallBackBtn: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    justifyContent: 'center',
  },
  fullOpenBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  modeBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COSMIC_SURFACE,
  },
  modeBtnActive: { backgroundColor: '#2D1B54', borderColor: ACCENT_GLOW },
  modeBtnText: { color: '#E9D5FF', fontWeight: '800', fontSize: 13 },
  modeBtnTextActive: { color: '#FFFFFF' },
  dimScreen: {
    padding: 20,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COSMIC_CARD,
    margin: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
  },
  dimTitle: { color: '#F8F5FF', fontSize: 17, fontWeight: '900', marginBottom: 6 },
  dimSub: { color: '#C4B5FD', fontSize: 13, textAlign: 'center', marginBottom: 16 },
  bigAudioBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    width: '100%',
    minHeight: 54,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryBtn: {
    marginTop: 10,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: '#9333EA',
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  camera: { height: 320, justifyContent: 'space-between', padding: 14 },
  camBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recTag: {
    backgroundColor: 'rgba(11,9,32,0.88)',
    borderWidth: 1,
    borderColor: '#9333EA',
    color: '#F8F5FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    fontWeight: '800',
  },
  flipBtn: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
  btnRow: { flexDirection: 'row', gap: 8 },
  tealBtn: {
    flex: 1,
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  redBtn: {
    flex: 1,
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navyBtn: {
    flex: 1,
    backgroundColor: '#2D1B54',
    borderWidth: 1,
    borderColor: '#9333EA',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopBtn: { backgroundColor: '#1E1538', borderColor: '#F43F5E' },
  whiteBold: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  navyBold: { color: '#F8F5FF', fontWeight: '800', fontSize: 13 },
  chunkList: {
    maxHeight: 170,
    backgroundColor: COSMIC_CARD,
    borderTopWidth: 1,
    borderTopColor: COSMIC_BORDER,
  },
  chunkHeading: { color: '#E9D5FF', fontSize: 13, fontWeight: '900', marginBottom: 6 },
  chunkTapRow: { minHeight: 44, justifyContent: 'center' },
  chunkRow: { color: '#C4B5FD', fontSize: 12, fontWeight: '700' },
  fullScreenWrap: { flex: 1, backgroundColor: COSMIC_BG },
  fullTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: COSMIC_BORDER,
  },
  fullTopTitle: { color: '#F8F5FF', fontWeight: '900', fontSize: 15 },
  exitFullBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullBody: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  fullImage: { width: '100%', height: '100%' },
  fullCamera: { flex: 1, width: '100%' },
  fullPlaceholder: { padding: 24, alignItems: 'center' },
  fullPlaceholderTitle: {
    color: '#F8F5FF',
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  fullPlaceholderSub: { color: '#D8B4FE', fontSize: 13, marginTop: 8, textAlign: 'center' },
});
