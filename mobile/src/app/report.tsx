import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  ActivityIndicator,
  Linking,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useFocusEffect } from 'expo-router';
import { getOrCreateGuardianAlias } from '../utils/security';
import { DISTRICT_STORAGE_KEY, STATE_STORAGE_KEY } from './dashboard';
import { API_URL } from '../../constants/api';

const FEED_STORAGE_KEY = 'nr_safety_transit_feed_v3';
const FOLLOWS_STORAGE_KEY = 'nr_feed_following_v1';

type FeedTab = 'for_you' | 'post_hazard';
type FilterKey = 'all' | 'caution' | 'following' | 'broken_streetlight';

interface AttachedMedia {
  uri: string;
  type: 'image' | 'video';
  fileName?: string;
}

interface PostComment {
  id: string;
  authorHandle: string;
  text: string;
  createdAt: string;
  hiddenByOwner?: boolean;
}

interface SafetyPost {
  id: string;
  authorHandle: string;
  isOwnPost?: boolean;
  hazardTitle: string;
  locationTag: string;
  incidentLocation: string;
  timeWindow: string;
  timeAgoLabel: string;
  body: string;
  media?: AttachedMedia;
  cautions: number;
  coordLabel: string;
  comments: PostComment[];
  reposts: number;
  likes: number;
  likedByMe?: boolean;
  views: number;
}

interface AuthorProfileSummary {
  handle: string;
  followersCount: number;
  postsCount: number;
  isFollowing: boolean;
  isMe: boolean;
  posts: SafetyPost[];
}

interface MapPreviewTarget {
  postId: string;
  authorHandle: string;
  hazardTitle: string;
  incidentLocation: string;
  coordLabel: string;
  lat: number;
  lng: number;
}

const BASE_FOLLOWER_COUNTS: Record<string, number> = {
  '@commutter_watch': 148,
  '@bengaluru_safe_route': 92,
};

const INITIAL_POSTS: SafetyPost[] = [
  {
    id: 'seed-1',
    authorHandle: '@commutter_watch',
    isOwnPost: false,
    hazardTitle: 'Broken Streetlight',
    locationTag: 'Underpass & Bus Bay Exit',
    incidentLocation: 'Domlur Flyover Underpass & Bus Bay Exit, Bengaluru',
    timeWindow: 'Late Night',
    timeAgoLabel: '24m ago',
    body: 'Three street lamps out near the pedestrian exit after 8:30 PM. Stay on the main lit road if walking alone.',
    cautions: 0,
    coordLabel: '12.972, 77.595',
    comments: [
      {
        id: 'c-seed-1',
        authorHandle: '@city_walker',
        text: 'Confirmed dark near the bus stop exit yesterday night too.',
        createdAt: '15m ago',
        hiddenByOwner: false,
      },
    ],
    reposts: 1,
    likes: 3,
    likedByMe: false,
    views: 42,
  },
];

function toHandle(rawName: string): string {
  const cleaned = rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_');
  return `@${cleaned || 'guardian'}`;
}

function parseCoordsFromLabel(coordLabel: string): { lat: number; lng: number } {
  const parts = coordLabel
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  if (parts.length >= 2) {
    return { lat: parts[0], lng: parts[1] };
  }
  return { lat: 12.9716, lng: 77.5946 };
}

function prioritizeFollowedPosts(items: SafetyPost[], follows: string[]): SafetyPost[] {
  const followedSet = new Set(follows);
  const followedPosts = items.filter((p) => followedSet.has(p.authorHandle));
  const otherPosts = items.filter((p) => !followedSet.has(p.authorHandle));
  return [...followedPosts, ...otherPosts];
}

export default function SafetyAndTransitReportScreen() {
  const [activeTab, setActiveTab] = useState<FeedTab>('for_you');
  const [filterKey, setFilterKey] = useState<FilterKey>('all');

  const [district, setDistrict] = useState('Bengaluru Urban');
  const [stateName, setStateName] = useState('Karnataka');
  const [currentHandle, setCurrentHandle] = useState('@guardian');

  const [hazardTitle, setHazardTitle] = useState('Broken Streetlight');
  const [locationTag, setLocationTag] = useState('Reported Public Spot');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [capturedCoords, setCapturedCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [fetchingLocation, setFetchingLocation] = useState(false);

  const [timeWindow, setTimeWindow] = useState('Evening / Dusk');
  const [notes, setNotes] = useState('');
  const [selectedMedia, setSelectedMedia] = useState<AttachedMedia | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [posts, setPosts] = useState<SafetyPost[]>(INITIAL_POSTS);
  const [followedHandles, setFollowedHandles] = useState<string[]>(['@commutter_watch']);
  const [expandedCommentsPostId, setExpandedCommentsPostId] = useState<string | null>('seed-1');
  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [selectedProfileHandle, setSelectedProfileHandle] = useState<string | null>(null);
  const [mapPreview, setMapPreview] = useState<MapPreviewTarget | null>(null);

  const loadFeed = useCallback(async () => {
    const [savedDist, savedState, savedFeed, savedFollows, nameOrAlias] = await Promise.all([
      AsyncStorage.getItem(DISTRICT_STORAGE_KEY),
      AsyncStorage.getItem(STATE_STORAGE_KEY),
      AsyncStorage.getItem(FEED_STORAGE_KEY),
      AsyncStorage.getItem(FOLLOWS_STORAGE_KEY),
      getOrCreateGuardianAlias(),
    ]);

    if (savedDist) setDistrict(savedDist);
    if (savedState) setStateName(savedState);

    const normalizedHandle = toHandle(nameOrAlias);
    setCurrentHandle(normalizedHandle);

    let resolvedFollows: string[] = ['@commutter_watch'];
    if (savedFollows) {
      try {
        const parsedFollows = JSON.parse(savedFollows);
        if (Array.isArray(parsedFollows)) {
          resolvedFollows = parsedFollows.filter((h): h is string => typeof h === 'string');
          setFollowedHandles(resolvedFollows);
        }
      } catch {
        // Keep defaults
      }
    }

    if (savedFeed) {
      try {
        const parsed = JSON.parse(savedFeed);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPosts(prioritizeFollowedPosts(parsed as SafetyPost[], resolvedFollows));
          return;
        }
      } catch {
        // Keep initial posts
      }
    }

    setPosts((prev) => prioritizeFollowedPosts(prev, resolvedFollows));
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadFeed();
    }, [loadFeed])
  );

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const savePosts = async (next: SafetyPost[]) => {
    setPosts(next);
    await AsyncStorage.setItem(FEED_STORAGE_KEY, JSON.stringify(next));
  };

  const toggleFollow = async (handle: string) => {
    if (handle === currentHandle) return;
    const exists = followedHandles.includes(handle);
    const nextFollows = exists
      ? followedHandles.filter((h) => h !== handle)
      : [...followedHandles, handle];
    setFollowedHandles(nextFollows);
    await AsyncStorage.setItem(FOLLOWS_STORAGE_KEY, JSON.stringify(nextFollows));
    setPosts((prev) => prioritizeFollowedPosts(prev, nextFollows));
  };

  const handleOpenPostOnMap = (post: SafetyPost) => {
    const coords = parseCoordsFromLabel(post.coordLabel);
    setMapPreview({
      postId: post.id,
      authorHandle: post.authorHandle,
      hazardTitle: post.hazardTitle,
      incidentLocation: post.incidentLocation,
      coordLabel: post.coordLabel,
      lat: coords.lat,
      lng: coords.lng,
    });
  };

  const handleLaunchExternalMaps = async (target: MapPreviewTarget) => {
    const query = encodeURIComponent(`${target.lat},${target.lng}`);
    const label = encodeURIComponent(target.incidentLocation);
    const url = `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${label}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Map Unavailable', 'Could not open external map application.');
    }
  };

  const handleCaptureLiveLocation = async () => {
    setFetchingLocation(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Permission Needed',
          'Enable GPS location permission to attach your live place location to the post.'
        );
        return;
      }

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const lat = Number(pos.coords.latitude.toFixed(4));
      const lng = Number(pos.coords.longitude.toFixed(4));
      setCapturedCoords({ lat, lng });

      let placeLabel = `${district}, ${stateName} (${lat}, ${lng})`;
      try {
        const places = await Location.reverseGeocodeAsync({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        if (places && places.length > 0) {
          const p = places[0];
          const parts = [p.name, p.street, p.district || p.subregion, p.city || district].filter(
            Boolean
          );
          if (parts.length > 0) {
            placeLabel = Array.from(new Set(parts)).join(', ');
          }
        }
      } catch {
        // Keep coordinate-based place label if reverse geocoding is offline
      }

      setIncidentLocation(placeLabel);
    } catch {
      Alert.alert(
        'GPS Unavailable',
        'Could not fetch live GPS right now. You can type the place location manually below.'
      );
    } finally {
      setFetchingLocation(false);
    }
  };

  const handlePickMedia = async (mediaKind: 'image' | 'video') => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Media Access Needed', 'Allow gallery permission to attach photos or videos to your post.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: mediaKind === 'video' ? ['videos'] : ['images'],
      allowsEditing: mediaKind === 'image',
      quality: 0.75,
      exif: false,
    });

    if (!result.canceled && result.assets.length > 0) {
      const asset = result.assets[0];
      setSelectedMedia({
        uri: asset.uri,
        type: asset.type === 'video' ? 'video' : 'image',
        fileName: asset.fileName || `${mediaKind}-${Date.now()}`,
      });
    }
  };

  const handlePublishHazard = async () => {
    const trimmedBody = notes.trim();
    const titleToUse = hazardTitle.trim() || 'Safety Hazard';

    if (!trimmedBody && !selectedMedia) {
      Alert.alert('Details Required', 'Enter a safety note or attach a photo/video.');
      return;
    }

    setSubmitting(true);
    const latApprox = capturedCoords
      ? capturedCoords.lat.toFixed(3)
      : (12.971 + ((Date.now() % 15) - 15) * 0.001).toFixed(3);
    const lngApprox = capturedCoords
      ? capturedCoords.lng.toFixed(3)
      : (77.594 + ((Date.now() % 30) - 15) * 0.001).toFixed(3);

    const resolvedIncidentLoc =
      incidentLocation.trim() || `${locationTag.trim() || 'Public Spot'}, ${district}, ${stateName}`;

    const newPost: SafetyPost = {
      id: `post-${Date.now()}`,
      authorHandle: currentHandle,
      isOwnPost: true,
      hazardTitle: titleToUse,
      locationTag: locationTag.trim() || 'Reported Public Spot',
      incidentLocation: resolvedIncidentLoc,
      timeWindow: timeWindow.trim() || 'Evening / Dusk',
      timeAgoLabel: 'Just now',
      body:
        trimmedBody ||
        `${titleToUse} reported during ${timeWindow.trim() || 'Evening / Dusk'}.`,
      media: selectedMedia || undefined,
      cautions: 1,
      coordLabel: `${latApprox}, ${lngApprox}`,
      comments: [],
      reposts: 0,
      likes: 0,
      likedByMe: false,
      views: 1,
    };

    try {
      const next = prioritizeFollowedPosts([newPost, ...posts], followedHandles);
      await savePosts(next);
      setNotes('');
      setIncidentLocation('');
      setCapturedCoords(null);
      setSelectedMedia(null);
      setActiveTab('for_you');

      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        await fetch(`${API_URL}/api/reports`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            authorAlias: newPost.authorHandle,
            category: newPost.hazardTitle,
            district,
            stateName,
            approxArea: `${newPost.incidentLocation} (${newPost.coordLabel})`,
            notes: newPost.media
              ? `${newPost.body} [${newPost.media.type.toUpperCase()} attached]`
              : newPost.body,
            mediaUri: newPost.media?.uri || null,
            mediaType: newPost.media?.type || null,
            latitude: Number(latApprox),
            longitude: Number(lngApprox),
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
      } catch {
        // Saved locally
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeletePost = (postId: string) => {
    Alert.alert('Delete Post?', 'Remove this safety report from your feed?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const next = posts.filter((p) => p.id !== postId);
          await savePosts(next);
        },
      },
    ]);
  };

  const handleAddComment = async (postId: string) => {
    const rawText = (commentInputs[postId] || '').trim();
    if (!rawText) return;

    const newComment: PostComment = {
      id: `cmt-${Date.now()}`,
      authorHandle: currentHandle,
      text: rawText,
      createdAt: 'Just now',
      hiddenByOwner: false,
    };

    const next = posts.map((p) =>
      p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p
    );
    await savePosts(next);
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    setExpandedCommentsPostId(postId);
  };

  const handleDeleteOwnComment = async (postId: string, commentId: string) => {
    const next = posts.map((p) => {
      if (p.id !== postId) return p;
      return {
        ...p,
        comments: p.comments.filter((c) => c.id !== commentId),
      };
    });
    await savePosts(next);
  };

  const handleToggleHideCommentByOwner = async (postId: string, commentId: string) => {
    const next = posts.map((p) => {
      if (p.id !== postId) return p;
      return {
        ...p,
        comments: p.comments.map((c) =>
          c.id === commentId ? { ...c, hiddenByOwner: !c.hiddenByOwner } : c
        ),
      };
    });
    await savePosts(next);
  };

  const handleCaution = async (postId: string) => {
    const next = posts.map((p) =>
      p.id === postId ? { ...p, cautions: p.cautions + 1 } : p
    );
    await savePosts(next);
  };

  const handleRepost = async (postId: string) => {
    const next = posts.map((p) =>
      p.id === postId ? { ...p, reposts: p.reposts + 1 } : p
    );
    await savePosts(next);
  };

  const handleLike = async (postId: string) => {
    const next = posts.map((p) => {
      if (p.id !== postId) return p;
      const liked = !p.likedByMe;
      return {
        ...p,
        likedByMe: liked,
        likes: Math.max(0, p.likes + (liked ? 1 : -1)),
      };
    });
    await savePosts(next);
  };

  const followingCount = followedHandles.length;

  const filteredPosts = useMemo(() => {
    switch (filterKey) {
      case 'caution':
        return posts.filter((p) => p.cautions > 0);
      case 'following':
        return posts.filter((p) => followedHandles.includes(p.authorHandle));
      case 'broken_streetlight':
        return posts.filter((p) =>
          p.hazardTitle.toLowerCase().includes('streetlight')
        );
      default:
        return posts;
    }
  }, [posts, filterKey, followedHandles]);

  const activeProfileSummary: AuthorProfileSummary | null = useMemo(() => {
    if (!selectedProfileHandle) return null;
    const isMe = selectedProfileHandle === currentHandle;
    const isFollowing = followedHandles.includes(selectedProfileHandle);
    const authorPosts = posts.filter((p) => p.authorHandle === selectedProfileHandle);
    const baseFollowers =
      BASE_FOLLOWER_COUNTS[selectedProfileHandle] ?? (isMe ? 12 : 34);
    const followersCount = baseFollowers + (isFollowing ? 1 : 0);

    return {
      handle: selectedProfileHandle,
      followersCount,
      postsCount: authorPosts.length,
      isFollowing,
      isMe,
      posts: authorPosts,
    };
  }, [selectedProfileHandle, currentHandle, followedHandles, posts]);

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Header */}
      <View style={styles.headerBar}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()}>
          <Text style={styles.headerBack}>←</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Safety & Transit Report</Text>
        <TouchableOpacity
          style={styles.gearBtn}
          onPress={() => router.push('/settings' as never)}
        >
          <Text style={styles.gearText}>⚙</Text>
        </TouchableOpacity>
      </View>

      {/* Top Tabs: For you / + Post Hazard */}
      <View style={styles.tabsRow}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'for_you' && styles.tabItemActive]}
          onPress={() => setActiveTab('for_you')}
        >
          <Text style={[styles.tabLabel, activeTab === 'for_you' && styles.tabLabelActive]}>
            For you
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'post_hazard' && styles.tabItemActive]}
          onPress={() => setActiveTab('post_hazard')}
        >
          <Text
            style={[styles.tabLabel, activeTab === 'post_hazard' && styles.tabLabelActive]}
          >
            + Post Hazard
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {activeTab === 'post_hazard' ? (
          <View style={styles.composerCard}>
            <Text style={styles.composerTitle}>Post Safety Hazard, Location & Media</Text>
            <Text style={styles.composerMeta}>
              Posting as {currentHandle} · {district}, {stateName}
            </Text>

            <TextInput
              style={styles.input}
              placeholder="Hazard Type (e.g., Broken Streetlight)"
              placeholderTextColor="#94A3B8"
              value={hazardTitle}
              onChangeText={setHazardTitle}
            />
            <TextInput
              style={styles.input}
              placeholder="Spot Category (e.g., Underpass & Bus Bay Exit)"
              placeholderTextColor="#94A3B8"
              value={locationTag}
              onChangeText={setLocationTag}
            />

            {/* Live GPS Location Button + Place Location Field */}
            <TouchableOpacity
              style={styles.liveLocationBtn}
              disabled={fetchingLocation}
              onPress={() => void handleCaptureLiveLocation()}
            >
              {fetchingLocation ? (
                <ActivityIndicator size="small" color="#E9D5FF" />
              ) : (
                <Text style={styles.liveLocationBtnText}>
                  {capturedCoords
                    ? `⌖ Live GPS Attached (${capturedCoords.lat.toFixed(3)}, ${capturedCoords.lng.toFixed(3)}) • Tap to Refresh`
                    : '⌖ Use My Live Location (Auto-Fill Place)'}
                </Text>
              )}
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Place / Street Where Problem Happened *"
              placeholderTextColor="#94A3B8"
              value={incidentLocation}
              onChangeText={setIncidentLocation}
            />
            <TextInput
              style={styles.input}
              placeholder="Time Window (e.g., Evening / Dusk)"
              placeholderTextColor="#94A3B8"
              value={timeWindow}
              onChangeText={setTimeWindow}
            />
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Describe the safety hazard or transit update..."
              placeholderTextColor="#94A3B8"
              multiline
              value={notes}
              onChangeText={setNotes}
            />

            {/* Image & Video Upload Controls */}
            <View style={styles.uploadRow}>
              <TouchableOpacity
                style={styles.uploadBtn}
                onPress={() => void handlePickMedia('image')}
              >
                <Text style={styles.uploadBtnText}>📷 Upload Image</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.uploadBtn}
                onPress={() => void handlePickMedia('video')}
              >
                <Text style={styles.uploadBtnText}>🎥 Upload Video</Text>
              </TouchableOpacity>
            </View>

            {selectedMedia ? (
              <View style={styles.mediaPreviewWrap}>
                {selectedMedia.type === 'image' ? (
                  <Image source={{ uri: selectedMedia.uri }} style={styles.mediaPreviewImg} />
                ) : (
                  <View style={styles.videoCard}>
                    <Text style={styles.videoCardTitle}>🎥 Video Attached</Text>
                    <Text style={styles.videoCardSub} numberOfLines={1}>
                      {selectedMedia.fileName || 'video-clip'}
                    </Text>
                  </View>
                )}
                <TouchableOpacity
                  style={styles.clearMediaBtn}
                  onPress={() => setSelectedMedia(null)}
                >
                  <Text style={styles.clearMediaText}>Remove Media</Text>
                </TouchableOpacity>
              </View>
            ) : null}

            <TouchableOpacity
              style={[styles.publishBtn, submitting && styles.disabledBtn]}
              disabled={submitting}
              onPress={() => void handlePublishHazard()}
            >
              <Text style={styles.publishBtnText}>
                {submitting ? 'Publishing...' : 'Publish Post'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Filter Chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              <TouchableOpacity
                style={[styles.chip, filterKey === 'all' && styles.chipDarkActive]}
                onPress={() => setFilterKey('all')}
              >
                <Text style={[styles.chipText, filterKey === 'all' && styles.chipTextWhite]}>
                  All
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, filterKey === 'caution' && styles.chipDarkActive]}
                onPress={() => setFilterKey('caution')}
              >
                <Text
                  style={[styles.chipText, filterKey === 'caution' && styles.chipTextWhite]}
                >
                  △ Caution
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.chip, filterKey === 'following' && styles.chipDarkActive]}
                onPress={() => setFilterKey('following')}
              >
                <Text
                  style={[styles.chipText, filterKey === 'following' && styles.chipTextWhite]}
                >
                  Following ({followingCount})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.chip,
                  filterKey === 'broken_streetlight' && styles.chipDarkActive,
                ]}
                onPress={() => setFilterKey('broken_streetlight')}
              >
                <Text
                  style={[
                    styles.chipText,
                    filterKey === 'broken_streetlight' && styles.chipTextWhite,
                  ]}
                >
                  Broken Streetlight
                </Text>
              </TouchableOpacity>
            </ScrollView>

            {/* Posts Feed */}
            {filteredPosts.map((post) => {
              const isPostOwner = Boolean(post.isOwnPost || post.authorHandle === currentHandle);
              const isFollowingAuthor = followedHandles.includes(post.authorHandle);
              const visibleCommentsCount = post.comments.filter((c) => !c.hiddenByOwner).length;
              const isCommentsOpen = expandedCommentsPostId === post.id;

              return (
                <View
                  key={post.id}
                  style={[styles.postCard, isPostOwner && styles.ownPostBorder]}
                >
                  <View style={styles.postTopRow}>
                    <TouchableOpacity
                      style={styles.avatarBadge}
                      onPress={() => setSelectedProfileHandle(post.authorHandle)}
                    >
                      <Text style={styles.avatarBadgeLetter}>
                        {post.authorHandle.replace('@', '').charAt(0).toUpperCase() || 'U'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.authorCol}
                      onPress={() => setSelectedProfileHandle(post.authorHandle)}
                    >
                      <Text style={styles.handleBold}>{post.authorHandle}</Text>
                      <Text style={styles.subHandle}>
                        {post.authorHandle} · {post.timeAgoLabel}
                        {isFollowingAuthor ? ' · Following' : ''}
                      </Text>
                      <Text style={styles.blueMeta}>
                        {post.hazardTitle} · {post.locationTag} · {post.timeWindow}
                      </Text>
                    </TouchableOpacity>

                    {isPostOwner ? (
                      <TouchableOpacity
                        style={styles.deletePill}
                        onPress={() => handleDeletePost(post.id)}
                      >
                        <Text style={styles.deletePillText}>Delete</Text>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={[
                          styles.followPill,
                          isFollowingAuthor && styles.followingPillActive,
                        ]}
                        onPress={() => void toggleFollow(post.authorHandle)}
                      >
                        <Text
                          style={[
                            styles.followPillText,
                            isFollowingAuthor && styles.followingPillTextActive,
                          ]}
                        >
                          {isFollowingAuthor ? 'Following' : 'Follow'}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  <Text style={styles.postBodyText}>{post.body}</Text>

                  {post.media ? (
                    post.media.type === 'image' ? (
                      <Image source={{ uri: post.media.uri }} style={styles.postAttachedImg} />
                    ) : (
                      <View style={styles.videoCard}>
                        <Text style={styles.videoCardTitle}>🎥 Video Attached</Text>
                        <Text style={styles.videoCardSub} numberOfLines={1}>
                          {post.media.fileName || 'Safety Video'}
                        </Text>
                      </View>
                    )
                  ) : null}

                  {/* Location Where Problem Happened Below Post (Tap to view on map) */}
                  <TouchableOpacity
                    style={styles.incidentLocationBox}
                    onPress={() => handleOpenPostOnMap(post)}
                  >
                    <View style={styles.incidentLocationTop}>
                      <Text style={styles.incidentLocationLabel}>Incident Location</Text>
                      <Text style={styles.viewMapLink}>View on Map →</Text>
                    </View>
                    <Text style={styles.incidentLocationValue}>{post.incidentLocation}</Text>
                  </TouchableOpacity>

                  {/* Caution + Coordinate Badges (Tap coordinate mark to view on map) */}
                  <View style={styles.metaBadgesRow}>
                    <TouchableOpacity
                      style={styles.cautionPill}
                      onPress={() => void handleCaution(post.id)}
                    >
                      <Text style={styles.cautionPillText}>△ Caution ({post.cautions})</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.coordPill}
                      onPress={() => handleOpenPostOnMap(post)}
                    >
                      <Text style={styles.coordPillText}>⌖ {post.coordLabel}</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Engagement Footer */}
                  <View style={styles.engagementRow}>
                    <TouchableOpacity
                      onPress={() =>
                        setExpandedCommentsPostId(isCommentsOpen ? null : post.id)
                      }
                    >
                      <Text style={styles.statText}>💬 {visibleCommentsCount}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleRepost(post.id)}>
                      <Text style={styles.statOrange}>↻ {post.reposts}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => void handleLike(post.id)}>
                      <Text style={styles.statText}>
                        {post.likedByMe ? '♥' : '♡'} {post.likes}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.statBlue}>📊 {post.views}</Text>
                  </View>

                  {/* Comments Thread */}
                  {isCommentsOpen ? (
                    <View style={styles.commentsSection}>
                      {post.comments.map((cmt) => {
                        const isCommentAuthor = cmt.authorHandle === currentHandle;

                        if (cmt.hiddenByOwner) {
                          if (!isPostOwner) return null;
                          return (
                            <View key={cmt.id} style={styles.hiddenCommentRow}>
                              <Text style={styles.hiddenCommentText}>
                                Hidden comment from {cmt.authorHandle}
                              </Text>
                              <TouchableOpacity
                                onPress={() =>
                                  void handleToggleHideCommentByOwner(post.id, cmt.id)
                                }
                              >
                                <Text style={styles.unhideLink}>Unhide</Text>
                              </TouchableOpacity>
                            </View>
                          );
                        }

                        return (
                          <View key={cmt.id} style={styles.commentItem}>
                            <View style={styles.commentHeader}>
                              <Text style={styles.commentAuthor}>
                                {cmt.authorHandle} · {cmt.createdAt}
                              </Text>
                              <View style={styles.commentActions}>
                                {isPostOwner ? (
                                  <TouchableOpacity
                                    onPress={() =>
                                      void handleToggleHideCommentByOwner(post.id, cmt.id)
                                    }
                                  >
                                    <Text style={styles.hideLink}>Hide</Text>
                                  </TouchableOpacity>
                                ) : null}
                                {isCommentAuthor ? (
                                  <TouchableOpacity
                                    onPress={() =>
                                      void handleDeleteOwnComment(post.id, cmt.id)
                                    }
                                  >
                                    <Text style={styles.deleteCommentLink}>Delete</Text>
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            </View>
                            <Text style={styles.commentBody}>{cmt.text}</Text>
                          </View>
                        );
                      })}

                      <View style={styles.commentComposerRow}>
                        <TextInput
                          style={styles.commentInput}
                          placeholder={`Reply as ${currentHandle}...`}
                          placeholderTextColor="#94A3B8"
                          value={commentInputs[post.id] || ''}
                          onChangeText={(val) =>
                            setCommentInputs((prev) => ({ ...prev, [post.id]: val }))
                          }
                        />
                        <TouchableOpacity
                          style={styles.commentSendBtn}
                          onPress={() => void handleAddComment(post.id)}
                        >
                          <Text style={styles.commentSendText}>Reply</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </>
        )}
      </ScrollView>

      {/* Location on Map Modal */}
      <Modal
        visible={Boolean(mapPreview)}
        transparent
        animationType="fade"
        onRequestClose={() => setMapPreview(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.mapModalCard}>
            {mapPreview ? (
              <>
                <Text style={styles.mapModalTitle}>⌖ Location on Map</Text>
                <Text style={styles.mapModalSub}>
                  {mapPreview.hazardTitle} · {mapPreview.authorHandle}
                </Text>

                <View style={styles.mapCanvasBox}>
                  <View style={styles.mapGridLineHorizontal} />
                  <View style={styles.mapGridLineVertical} />
                  <View style={styles.mapPinBadge}>
                    <Text style={styles.mapPinText}>⌖</Text>
                  </View>
                  <View style={styles.mapCoordsOverlay}>
                    <Text style={styles.mapCoordsOverlayText}>
                      LAT {mapPreview.lat.toFixed(4)} · LNG {mapPreview.lng.toFixed(4)}
                    </Text>
                  </View>
                </View>

                <Text style={styles.mapPlaceHeading}>{mapPreview.incidentLocation}</Text>
                <Text style={styles.mapCoordDetail}>Coordinates: {mapPreview.coordLabel}</Text>

                <TouchableOpacity
                  style={styles.openExternalMapBtn}
                  onPress={() => void handleLaunchExternalMaps(mapPreview)}
                >
                  <Text style={styles.openExternalMapText}>Open in Google Maps</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.closeModalBtn}
                  onPress={() => setMapPreview(null)}
                >
                  <Text style={styles.closeModalText}>Close</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* Author Profile Modal (Followers, Posts Count + Their Posts) */}
      <Modal
        visible={Boolean(activeProfileSummary)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedProfileHandle(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.profileModalCard}>
            {activeProfileSummary ? (
              <>
                <View style={styles.modalAvatar}>
                  <Text style={styles.modalAvatarText}>
                    {activeProfileSummary.handle.replace('@', '').charAt(0).toUpperCase()}
                  </Text>
                </View>
                <Text style={styles.modalHandle}>{activeProfileSummary.handle}</Text>

                <View style={styles.statsSummaryRow}>
                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>
                      {activeProfileSummary.followersCount}
                    </Text>
                    <Text style={styles.statCaption}>Followers</Text>
                  </View>
                  <View style={styles.statBox}>
                    <Text style={styles.statNumber}>{activeProfileSummary.postsCount}</Text>
                    <Text style={styles.statCaption}>Posts</Text>
                  </View>
                </View>

                {!activeProfileSummary.isMe ? (
                  <TouchableOpacity
                    style={[
                      styles.modalFollowBtn,
                      activeProfileSummary.isFollowing && styles.followingPillActive,
                    ]}
                    onPress={() => void toggleFollow(activeProfileSummary.handle)}
                  >
                    <Text
                      style={[
                        styles.modalFollowText,
                        activeProfileSummary.isFollowing && styles.followingPillTextActive,
                      ]}
                    >
                      {activeProfileSummary.isFollowing ? 'Following' : 'Follow Account'}
                    </Text>
                  </TouchableOpacity>
                ) : null}

                <View style={styles.profilePostsSection}>
                  <Text style={styles.profilePostsHeading}>
                    Posts by {activeProfileSummary.handle} ({activeProfileSummary.posts.length})
                  </Text>
                  <ScrollView
                    style={styles.profilePostsScroll}
                    contentContainerStyle={styles.profilePostsContent}
                    nestedScrollEnabled
                  >
                    {activeProfileSummary.posts.length === 0 ? (
                      <Text style={styles.emptyProfilePostsText}>
                        No posts published by this account yet.
                      </Text>
                    ) : (
                      activeProfileSummary.posts.map((p) => (
                        <View key={p.id} style={styles.profilePostItem}>
                          <Text style={styles.profilePostMeta}>
                            {p.hazardTitle} · {p.timeAgoLabel}
                          </Text>
                          <Text style={styles.profilePostBody}>{p.body}</Text>
                          <TouchableOpacity
                            onPress={() => {
                              setSelectedProfileHandle(null);
                              handleOpenPostOnMap(p);
                            }}
                          >
                            <Text style={styles.profilePostLoc}>
                              ⌖ {p.incidentLocation} ({p.coordLabel})
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ))
                    )}
                  </ScrollView>
                </View>

                <TouchableOpacity
                  style={styles.closeModalBtn}
                  onPress={() => setSelectedProfileHandle(null)}
                >
                  <Text style={styles.closeModalText}>Close</Text>
                </TouchableOpacity>
              </>
            ) : null}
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
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: COSMIC_BORDER,
  },
  iconBtn: { width: 38, height: 38, justifyContent: 'center', alignItems: 'center' },
  headerBack: { fontSize: 22, color: '#F8F5FF', fontWeight: '700' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#F8F5FF' },
  gearBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    justifyContent: 'center',
    alignItems: 'center',
  },
  gearText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  tabsRow: {
    flexDirection: 'row',
    backgroundColor: '#151030',
    borderBottomWidth: 1,
    borderBottomColor: '#3B246B',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  tabItemActive: { borderBottomColor: ACCENT_GLOW },
  tabLabel: { fontSize: 14, fontWeight: '700', color: '#C4B5FD' },
  tabLabelActive: { color: '#F8F5FF', fontWeight: '800' },
  scrollContent: { padding: 12, paddingBottom: 36 },
  chipsRow: { gap: 8, paddingBottom: 12 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    backgroundColor: COSMIC_CARD,
  },
  chipDarkActive: { backgroundColor: ACCENT, borderColor: ACCENT_GLOW },
  chipText: { fontSize: 13, fontWeight: '700', color: '#E9D5FF' },
  chipTextWhite: { color: '#FFFFFF' },
  postCard: {
    backgroundColor: COSMIC_CARD,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    marginBottom: 12,
    gap: 10,
  },
  ownPostBorder: { borderColor: '#F59E0B' },
  postTopRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  avatarBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2D1B54',
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarBadgeLetter: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  authorCol: { flex: 1 },
  handleBold: { fontSize: 15, fontWeight: '800', color: '#F8F5FF' },
  subHandle: { fontSize: 12, color: '#C4B5FD', marginTop: 1 },
  blueMeta: { fontSize: 12, color: '#D8B4FE', fontWeight: '600', marginTop: 2 },
  deletePill: {
    backgroundColor: '#361327',
    borderWidth: 1,
    borderColor: '#F43F5E',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deletePillText: { color: '#FECDD3', fontSize: 12, fontWeight: '700' },
  followPill: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 999,
  },
  followingPillActive: { backgroundColor: COSMIC_SURFACE, borderColor: '#9333EA' },
  followPillText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  followingPillTextActive: { color: '#E9D5FF' },
  postBodyText: { fontSize: 14, color: '#F8F5FF', lineHeight: 20 },
  postAttachedImg: { width: '100%', height: 210, borderRadius: 12, resizeMode: 'cover' },
  incidentLocationBox: {
    backgroundColor: COSMIC_SURFACE,
    borderLeftWidth: 3,
    borderLeftColor: ACCENT_GLOW,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  incidentLocationTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  incidentLocationLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#C4B5FD',
    textTransform: 'uppercase',
  },
  viewMapLink: { fontSize: 11, fontWeight: '800', color: '#E9D5FF' },
  incidentLocationValue: { fontSize: 13, fontWeight: '700', color: '#F8F5FF', marginTop: 2 },
  metaBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cautionPill: {
    backgroundColor: '#3B280E',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  cautionPillText: { color: '#FDE68A', fontSize: 12, fontWeight: '800' },
  coordPill: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  coordPillText: { color: '#FECDD3', fontSize: 12, fontWeight: '700' },
  engagementRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#3B246B',
  },
  statText: { fontSize: 13, color: '#C4B5FD', fontWeight: '600' },
  statOrange: { fontSize: 13, color: '#FBBF24', fontWeight: '700' },
  statBlue: { fontSize: 13, color: '#D8B4FE', fontWeight: '700' },
  commentsSection: {
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#3B246B',
    gap: 8,
  },
  commentItem: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: '#3B246B',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  commentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  commentAuthor: { fontSize: 11, fontWeight: '800', color: '#D8B4FE' },
  commentActions: { flexDirection: 'row', gap: 10 },
  hideLink: { fontSize: 11, fontWeight: '800', color: '#FBBF24' },
  deleteCommentLink: { fontSize: 11, fontWeight: '800', color: '#FDA4AF' },
  commentBody: { fontSize: 13, color: '#F8F5FF', lineHeight: 18 },
  hiddenCommentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#3B280E',
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
  },
  hiddenCommentText: { fontSize: 11, fontWeight: '700', color: '#FDE68A' },
  unhideLink: { fontSize: 11, fontWeight: '800', color: '#FFFFFF' },
  commentComposerRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  commentInput: {
    flex: 1,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderRadius: 10,
    minHeight: 38,
    paddingHorizontal: 10,
    fontSize: 12,
    color: '#F8F5FF',
  },
  commentSendBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  commentSendText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  composerCard: {
    backgroundColor: COSMIC_CARD,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    gap: 10,
  },
  composerTitle: { fontSize: 16, fontWeight: '800', color: '#F8F5FF' },
  composerMeta: { fontSize: 12, color: '#C4B5FD', fontWeight: '600' },
  input: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderRadius: 12,
    minHeight: 46,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#F8F5FF',
  },
  liveLocationBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#24184D',
    borderWidth: 1,
    borderColor: '#9333EA',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  liveLocationBtnText: { color: '#E9D5FF', fontSize: 13, fontWeight: '800' },
  textArea: { minHeight: 84, paddingTop: 10, textAlignVertical: 'top' },
  uploadRow: { flexDirection: 'row', gap: 8 },
  uploadBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: '#9333EA',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadBtnText: { color: '#E9D5FF', fontSize: 13, fontWeight: '800' },
  mediaPreviewWrap: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    backgroundColor: COSMIC_SURFACE,
  },
  mediaPreviewImg: { width: '100%', height: 180, resizeMode: 'cover' },
  videoCard: { padding: 12, borderRadius: 10, backgroundColor: '#24184D' },
  videoCardTitle: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  videoCardSub: { color: '#D8B4FE', fontSize: 11, marginTop: 2 },
  clearMediaBtn: { paddingVertical: 9, alignItems: 'center', backgroundColor: '#361327' },
  clearMediaText: { color: '#FECDD3', fontSize: 12, fontWeight: '800' },
  publishBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
  },
  disabledBtn: { opacity: 0.65 },
  publishBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(8, 6, 22, 0.78)',
    justifyContent: 'center',
    padding: 18,
  },
  mapModalCard: {
    backgroundColor: COSMIC_CARD,
    borderWidth: 1,
    borderColor: '#7C3AED',
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  mapModalTitle: { fontSize: 17, fontWeight: '900', color: '#F8F5FF' },
  mapModalSub: { fontSize: 12, fontWeight: '700', color: '#C4B5FD' },
  mapCanvasBox: {
    height: 165,
    borderRadius: 14,
    backgroundColor: '#201744',
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  mapGridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#4C2A85',
  },
  mapGridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#4C2A85',
  },
  mapPinBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FCA5A5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapPinText: { fontSize: 22, color: '#FFFFFF' },
  mapCoordsOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: 'rgba(11, 9, 32, 0.88)',
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  mapCoordsOverlayText: { color: '#E9D5FF', fontSize: 11, fontWeight: '800' },
  mapPlaceHeading: { fontSize: 14, fontWeight: '800', color: '#F8F5FF' },
  mapCoordDetail: { fontSize: 12, fontWeight: '700', color: '#FDA4AF' },
  openExternalMapBtn: {
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    minHeight: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  openExternalMapText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  profileModalCard: {
    backgroundColor: COSMIC_CARD,
    borderWidth: 1,
    borderColor: '#7C3AED',
    borderRadius: 20,
    padding: 18,
    alignItems: 'center',
    gap: 10,
    maxHeight: '86%',
  },
  modalAvatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#2D1B54',
    borderWidth: 2,
    borderColor: ACCENT_GLOW,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalAvatarText: { color: '#FFFFFF', fontSize: 24, fontWeight: '800' },
  modalHandle: { fontSize: 18, fontWeight: '900', color: '#F8F5FF' },
  statsSummaryRow: { flexDirection: 'row', gap: 16, marginVertical: 2 },
  statBox: {
    alignItems: 'center',
    backgroundColor: COSMIC_SURFACE,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
  },
  statNumber: { fontSize: 18, fontWeight: '900', color: '#F8F5FF' },
  statCaption: { fontSize: 12, color: '#C4B5FD', fontWeight: '700' },
  modalFollowBtn: {
    width: '100%',
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: ACCENT,
    borderWidth: 1,
    borderColor: ACCENT_GLOW,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalFollowText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  profilePostsSection: { width: '100%', maxHeight: 230, gap: 6 },
  profilePostsHeading: { fontSize: 13, fontWeight: '800', color: '#E9D5FF' },
  profilePostsScroll: { width: '100%' },
  profilePostsContent: { gap: 8, paddingBottom: 4 },
  emptyProfilePostsText: { fontSize: 12, color: '#C4B5FD', fontStyle: 'italic' },
  profilePostItem: {
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  profilePostMeta: { fontSize: 11, fontWeight: '800', color: '#D8B4FE' },
  profilePostBody: { fontSize: 13, color: '#F8F5FF', lineHeight: 18 },
  profilePostLoc: { fontSize: 11, fontWeight: '700', color: '#FDA4AF' },
  closeModalBtn: {
    width: '100%',
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeModalText: { color: '#E9D5FF', fontSize: 13, fontWeight: '800' },
});
