import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
  Alert,
  StatusBar,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { API_URL } from '../../constants/api';

type LangCode = 'en' | 'kn' | 'hi';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

interface ScrollableChatView {
  scrollToEnd?: (options?: { animated?: boolean }) => void;
}

const QUICK_PROMPTS: Record<LangCode, string[]> = {
  en: [
    'Safe route & late-night transit tips',
    'What should I do if followed?',
    'Share live safety check-in steps',
    'Nearest police & 112 helpline help',
  ],
  kn: [
    'ರಾತ್ರಿ ಪ್ರಯಾಣಕ್ಕೆ ಸುರಕ್ಷತಾ ಸಲಹೆಗಳು',
    'ಯಾರಾದರೂ ಹಿಂಬಾಲಿಸಿದರೆ ಏನು ಮಾಡಬೇಕು?',
    'ತುರ್ತು 112 ಮತ್ತು ಪೊಲೀಸ್ ಸಹಾಯ',
  ],
  hi: [
    'रात में सुरक्षित यात्रा के सुझाव',
    'कोई पीछा करे तो क्या करें?',
    'आपातकालीन 112 और पुलिस सहायता',
  ],
};

const INITIAL_GREETING: Record<LangCode, string> = {
  en: 'Hi, I am Sakshi AI. Ask me for personal safety advice, safe transit tips, or emergency check-in steps anytime.',
  kn: 'ನಮಸ್ಕಾರ, ನಾನು ಸಾಕ್ಷಿ AI. ವೈಯಕ್ತಿಕ ಸುರಕ್ಷತೆ, ಸುರಕ್ಷಿತ ಪ್ರಯಾಣ ಅಥವಾ ತುರ್ತು ಸಹಾಯದ ಬಗ್ಗೆ ಯಾವಾಗ ಬೇಕಾದರೂ ಕೇಳಿ.',
  hi: 'नमस्ते, मैं साक्षी AI हूँ। व्यक्तिगत सुरक्षा, सुरक्षित यात्रा या आपातकालीन मदद के बारे में कभी भी पूछें।',
};

const INPUT_PLACEHOLDER: Record<LangCode, string> = {
  en: 'Message Sakshi AI...',
  kn: 'ಸಾಕ್ಷಿ AI ಗೆ ಸಂದೇಶ ಬರೆಯಿರಿ...',
  hi: 'साक्षी AI को संदेश लिखें...',
};

export default function SakshiAiScreen() {
  const [alias, setAlias] = useState('Guardian-100');
  const [district, setDistrict] = useState('Bengaluru Urban');
  const [stateName, setStateName] = useState('Karnataka');
  const [lang, setLang] = useState<LangCode>('en');

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      role: 'assistant',
      text: INITIAL_GREETING.en,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);

  const chatScrollRef = useRef<ScrollableChatView | null>(null);

  const scrollToBottom = useCallback((delayMs = 80) => {
    setTimeout(() => {
      chatScrollRef.current?.scrollToEnd?.({ animated: true });
    }, delayMs);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        try {
          const [savedAlias, savedDistrict, savedState] = await Promise.all([
            AsyncStorage.getItem('nr_guardian_alias'),
            AsyncStorage.getItem('nr_district'),
            AsyncStorage.getItem('nr_state'),
          ]);
          if (!active) return;
          if (savedAlias && savedAlias.trim()) setAlias(savedAlias.trim());
          if (savedDistrict && savedDistrict.trim()) setDistrict(savedDistrict.trim());
          if (savedState && savedState.trim()) setStateName(savedState.trim());
        } catch {
          // Ignore storage read errors
        }
      })();
      return () => {
        active = false;
      };
    }, [])
  );

  const handleLanguageChange = (nextLang: LangCode) => {
    setLang(nextLang);
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-1') {
        return [
          {
            ...prev[0],
            text: INITIAL_GREETING[nextLang],
          },
        ];
      }
      return prev;
    });
  };

  const handleClearChat = () => {
    setMessages([
      {
        id: `welcome-reset-${Date.now()}`,
        role: 'assistant',
        text: INITIAL_GREETING[lang],
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const sendMessage = async (overrideText?: string) => {
    const prompt = (overrideText ?? inputText).trim();
    if (!prompt || sending) return;

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
      time: nowTime,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setInputText('');
    setSending(true);
    scrollToBottom(80);

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18000);

      const response = await fetch(`${API_URL}/api/sakshi/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: prompt,
          alias,
          district,
          stateName,
          lang,
          history: nextHistory.slice(-8).map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const data = (await response.json()) as {
        ok?: boolean;
        reply?: string;
        error?: string;
      };

      const botReply =
        data.reply?.trim() ||
        data.error ||
        'I am here with you. Move toward a well-lit public spot or trigger SOS if unsafe.';

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: botReply,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: `Cannot reach Sakshi AI server at ${API_URL}. Check that node server.js is running, or call 112 if urgent.`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setSending(false);
      scrollToBottom(100);
    }
  };

  const handleQuickSos = async () => {
    try {
      const res = await fetch(`${API_URL}/api/sos/trigger`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alias,
          mode: 'sakshi_quick_sos',
          district,
          stateName,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        nearestStation?: { name?: string };
      };
      Alert.alert(
        'SOS Alert Sent',
        data.nearestStation?.name
          ? `Alert routed to ${data.nearestStation.name}.`
          : 'Emergency SOS dispatched to Control Room.'
      );
    } catch {
      Alert.alert('Offline SOS', 'Unable to reach backend. Calling 112 is recommended.');
    }
  };

  const canSend = Boolean(inputText.trim()) && !sending;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Bot Header */}
        <View style={styles.topBar}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backIcon}>‹</Text>
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <View style={styles.botTitleRow}>
              <View style={styles.botHeaderAvatar}>
                <Text style={styles.botHeaderAvatarText}>✦</Text>
              </View>
              <View>
                <View style={styles.nameStatusRow}>
                  <Text style={styles.title}>Sakshi AI</Text>
                  <View style={styles.onlinePill}>
                    <View style={styles.onlineDot} />
                    <Text style={styles.onlineLabel}>Safety Bot</Text>
                  </View>
                </View>
                <Text style={styles.subtitle} numberOfLines={1}>
                  {district}, {stateName} · {alias}
                </Text>
              </View>
            </View>
          </View>

          <TouchableOpacity
            style={styles.clearBtn}
            onPress={handleClearChat}
            accessibilityRole="button"
            accessibilityLabel="Clear conversation"
          >
            <Text style={styles.clearText}>New chat</Text>
          </TouchableOpacity>
        </View>

        {/* Language & Emergency Controls */}
        <View style={styles.controlStrip}>
          <View style={styles.langGroup}>
            {(
              [
                ['en', 'EN'],
                ['kn', 'ಕನ್ನಡ'],
                ['hi', 'हिंदी'],
              ] as [LangCode, string][]
            ).map(([code, label]) => {
              const active = lang === code;
              return (
                <TouchableOpacity
                  key={code}
                  style={[styles.langPill, active && styles.langPillActive]}
                  onPress={() => handleLanguageChange(code)}
                >
                  <Text style={[styles.langText, active && styles.langTextActive]}>
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.emergencyGroup}>
            <TouchableOpacity
              style={styles.sosMiniBtn}
              onPress={() => void handleQuickSos()}
              activeOpacity={0.85}
            >
              <Text style={styles.sosMiniText}>🚨 SOS</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.callMiniBtn}
              onPress={() => void Linking.openURL('tel:112')}
              activeOpacity={0.85}
            >
              <Text style={styles.callMiniText}>📞 112</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Suggested Starter Chips */}
        <View style={styles.promptWrap}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptRow}
          >
            {QUICK_PROMPTS[lang].map((prompt) => (
              <TouchableOpacity
                key={prompt}
                style={styles.promptChip}
                onPress={() => void sendMessage(prompt)}
                activeOpacity={0.8}
              >
                <Text style={styles.promptChipSpark}>✦</Text>
                <Text numberOfLines={1} style={styles.promptChipText}>
                  {prompt}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {/* Message Stream */}
        <ScrollView
          ref={(el) => {
            chatScrollRef.current = el as unknown as ScrollableChatView | null;
          }}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[styles.messageRow, isUser ? styles.userRow : styles.botRow]}
              >
                {!isUser ? (
                  <View style={styles.botAvatarBadge}>
                    <Text style={styles.botAvatarBadgeText}>✦</Text>
                  </View>
                ) : null}

                <View
                  style={[
                    styles.bubble,
                    isUser ? styles.userBubble : styles.botBubble,
                  ]}
                >
                  <View style={styles.bubbleHeader}>
                    <Text
                      style={[
                        styles.senderLabel,
                        isUser ? styles.userSender : styles.botSender,
                      ]}
                    >
                      {isUser ? alias : 'Sakshi AI'}
                    </Text>
                    <Text
                      style={[
                        styles.timeText,
                        isUser ? styles.userTimeText : styles.botTimeText,
                      ]}
                    >
                      {msg.time}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.msgText,
                      isUser ? styles.userMsgText : styles.botMsgText,
                    ]}
                  >
                    {msg.text}
                  </Text>
                </View>
              </View>
            );
          })}

          {sending ? (
            <View style={[styles.messageRow, styles.botRow]}>
              <View style={styles.botAvatarBadge}>
                <Text style={styles.botAvatarBadgeText}>✦</Text>
              </View>
              <View style={[styles.bubble, styles.botBubble, styles.typingRow]}>
                <ActivityIndicator size="small" color={ACCENT} />
                <Text style={styles.typingText}>Sakshi AI is responding...</Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Bottom Chat Composer */}
        <View style={styles.inputBar}>
          <View style={styles.composerBox}>
            <TextInput
              style={styles.textInput}
              placeholder={INPUT_PLACEHOLDER[lang]}
              placeholderTextColor="#94A3B8"
              value={inputText}
              onChangeText={setInputText}
              onSubmitEditing={() => void sendMessage()}
              returnKeyType="send"
              multiline
              maxLength={800}
            />
            <TouchableOpacity
              style={[styles.sendBtn, !canSend && styles.sendBtnDisabled]}
              disabled={!canSend}
              onPress={() => void sendMessage()}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              <Text style={styles.sendBtnIcon}>↑</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const COSMIC_BG = '#0B0920';
const COSMIC_CARD = '#151030';
const COSMIC_SURFACE = '#201744';
const COSMIC_BORDER = '#4C2A85';
const ACCENT = '#A855F7';
const ACCENT_BRIGHT = '#7C3AED';

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COSMIC_BG },
  flex: { flex: 1, backgroundColor: COSMIC_BG },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#1A1238',
    borderBottomWidth: 1,
    borderBottomColor: COSMIC_BORDER,
    gap: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
  },
  backIcon: { color: '#F8F5FF', fontWeight: '800', fontSize: 18, lineHeight: 20 },
  backText: { color: '#F8F5FF', fontWeight: '700', fontSize: 12, marginLeft: 2 },
  headerCenter: { flex: 1 },
  botTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  botHeaderAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#2D1B54',
    borderWidth: 1,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
  },
  botHeaderAvatarText: { color: '#E9D5FF', fontSize: 15, fontWeight: '900' },
  nameStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: '#F8F5FF', fontSize: 15, fontWeight: '800', letterSpacing: 0.2 },
  onlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(168, 85, 247, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(192, 132, 252, 0.45)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  onlineDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#C084FC' },
  onlineLabel: { color: '#E9D5FF', fontSize: 10, fontWeight: '700' },
  subtitle: { color: '#C4B5FD', fontSize: 11, fontWeight: '500', marginTop: 1 },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
  },
  clearText: { color: '#E9D5FF', fontWeight: '700', fontSize: 11 },

  controlStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COSMIC_CARD,
    borderBottomWidth: 1,
    borderBottomColor: '#3B246B',
  },
  langGroup: { flexDirection: 'row', gap: 6 },
  langPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    backgroundColor: COSMIC_SURFACE,
  },
  langPillActive: {
    backgroundColor: ACCENT_BRIGHT,
    borderColor: '#C084FC',
  },
  langText: { fontSize: 11, fontWeight: '700', color: '#D8B4FE' },
  langTextActive: { color: '#FFFFFF', fontWeight: '800' },
  emergencyGroup: { flexDirection: 'row', gap: 6 },
  sosMiniBtn: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  sosMiniText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  callMiniBtn: {
    backgroundColor: '#28164F',
    borderWidth: 1,
    borderColor: '#7C3AED',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  callMiniText: { color: '#F8F5FF', fontSize: 11, fontWeight: '800' },

  promptWrap: {
    paddingVertical: 8,
    backgroundColor: COSMIC_BG,
  },
  promptRow: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  promptChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COSMIC_CARD,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexShrink: 0,
  },
  promptChipSpark: { fontSize: 11, color: '#C084FC', fontWeight: '800' },
  promptChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#F8F5FF',
  },

  chatArea: { flex: 1 },
  chatContent: { padding: 14, gap: 12, paddingBottom: 20 },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  botRow: { justifyContent: 'flex-start' },
  userRow: { justifyContent: 'flex-end' },
  botAvatarBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#2D1B54',
    borderWidth: 1,
    borderColor: ACCENT,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  botAvatarBadgeText: { color: '#E9D5FF', fontSize: 12, fontWeight: '900' },
  bubble: {
    maxWidth: '82%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 4,
  },
  botBubble: {
    backgroundColor: COSMIC_CARD,
    borderWidth: 1,
    borderColor: COSMIC_BORDER,
    borderBottomLeftRadius: 6,
  },
  userBubble: {
    backgroundColor: '#3A1D73',
    borderWidth: 1,
    borderColor: '#9333EA',
    borderBottomRightRadius: 6,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  senderLabel: { fontSize: 11, fontWeight: '800' },
  botSender: { color: '#C084FC' },
  userSender: { color: '#E9D5FF' },
  timeText: { fontSize: 10, fontWeight: '600' },
  botTimeText: { color: '#94A3B8' },
  userTimeText: { color: '#C4B5FD' },
  msgText: { fontSize: 14, lineHeight: 20 },
  botMsgText: { color: '#F8F5FF' },
  userMsgText: { color: '#FFFFFF' },
  typingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12 },
  typingText: { fontSize: 12, color: '#C4B5FD', fontWeight: '600' },

  inputBar: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#1A1238',
    borderTopWidth: 1,
    borderTopColor: COSMIC_BORDER,
  },
  composerBox: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    backgroundColor: COSMIC_SURFACE,
    borderWidth: 1.5,
    borderColor: COSMIC_BORDER,
    borderRadius: 20,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
  },
  textInput: {
    flex: 1,
    maxHeight: 110,
    minHeight: 36,
    fontSize: 14,
    color: '#F8F5FF',
    paddingVertical: 6,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ACCENT_BRIGHT,
    borderWidth: 1,
    borderColor: '#C084FC',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#2E2259',
    borderColor: '#4C2A85',
  },
  sendBtnIcon: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    lineHeight: 20,
  },
});
