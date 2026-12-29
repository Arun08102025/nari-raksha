import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  Alert,
} from 'react-native';
import * as Speech from 'expo-speech';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';

type LangCode = 'en-IN' | 'hi-IN' | 'kn-IN' | 'ta-IN' | 'te-IN' | 'mr-IN';

interface LocalizedContent {
  title: string;
  story: string;
  quiz: string;
  options: [string, string, string];
}

interface LessonItem {
  id: string;
  icon: string;
  badge: string;
  answer: number;
  translations: Record<LangCode, LocalizedContent>;
}

const LANGUAGES: { label: string; code: LangCode }[] = [
  { label: 'English', code: 'en-IN' },
  { label: 'हिन्दी', code: 'hi-IN' },
  { label: 'ಕನ್ನಡ', code: 'kn-IN' },
  { label: 'தமிழ்', code: 'ta-IN' },
  { label: 'తెలుగు', code: 'te-IN' },
  { label: 'मराठी', code: 'mr-IN' },
];

const LESSONS: LessonItem[] = [
  {
    id: 'l1',
    icon: '🚨',
    badge: 'Emergency First Responder',
    answer: 0,
    translations: {
      'en-IN': {
        title: '112 & 181 Women Helplines',
        story:
          'Dial 112 for immediate police, fire, or medical rescue. Dial 181 for 24/7 women helpline, shelter, and legal support—even on a shared family phone.',
        quiz: 'Which helpline connects directly to 24/7 women support and shelter help?',
        options: ['181 Women Helpline', '1000', '9999'],
      },
      'hi-IN': {
        title: '112 और 181 महिला हेल्पलाइन',
        story:
          'तुरंत पुलिस, फायर या मेडिकल मदद के लिए 112 डायल करें। 24/7 महिला सहायता, आश्रय और कानूनी मदद के लिए 181 पर कॉल करें—साझा फोन से भी।',
        quiz: '24/7 महिला सहायता और आश्रय के लिए कौन-सा नंबर है?',
        options: ['181 महिला हेल्पलाइन', '1000', '9999'],
      },
      'kn-IN': {
        title: '112 ಮತ್ತು 181 ಮಹಿಳಾ ಸಹಾಯವಾಣಿ',
        story:
          'ತುರ್ತು ಪೊಲೀಸ್ ಅಥವಾ ವೈದ್ಯಕೀಯ ನೆರವಿಗೆ 112 ಕರೆ ಮಾಡಿ. 24/7 ಮಹಿಳಾ ನೆರವು, ಆಶ್ರಯ ಮತ್ತು ಕಾನೂನು ಮಾರ್ಗದರ್ಶನಕ್ಕೆ 181 ಸಂಪರ್ಕಿಸಿ.',
        quiz: '24/7 ಮಹಿಳಾ ಸಹಾಯವಾಣಿ ಸಂಖ್ಯೆ ಯಾವುದು?',
        options: ['181 ಮಹಿಳಾ ಸಹಾಯವಾಣಿ', '1000', '9999'],
      },
      'ta-IN': {
        title: '112 & 181 மகளிர் உதவி எண்கள்',
        story:
          'உடனடி காவல் மற்றும் அவசர உதவிக்கு 112 அழையுங்கள். 24/7 மகளிர் உதவி, பாதுகாப்பு இல்லம் மற்றும் சட்ட உதவிக்கு 181-ஐ தொடர்பு கொள்ளுங்கள்.',
        quiz: '24/7 மகளிர் உதவி எண்ணாக செயல்படுவது எது?',
        options: ['181 மகளிர் உதவி எண்', '1000', '9999'],
      },
      'te-IN': {
        title: '112 & 181 మహిళా హెల్ప్‌లైన్',
        story:
          'తక్షణ పోలీసు లేదా అత్యవసర సహాయం కోసం 112 కు కాల్ చేయండి. 24/7 మహిళా సహాయం, ఆశ్రయం మరియు న్యాయ సలహా కోసం 181 సంప్రదించండి.',
        quiz: '24/7 మహిళా హెల్ప్‌లైన్ నంబర్ ఏది?',
        options: ['181 మహిళా హెల్ప్‌లైన్', '1000', '9999'],
      },
      'mr-IN': {
        title: '112 आणि 181 महिला हेल्पलाइन',
        story:
          'तातडीच्या पोलीस किंवा वैद्यकीय मदतीसाठी 112 डायल करा. 24/7 महिला मदत, निवारा आणि कायदेशीर मार्गदर्शनासाठी 181 वर संपर्क साधा.',
        quiz: '24/7 महिला मदतीसाठी कोणता क्रमांक आहे?',
        options: ['181 महिला हेल्पलाइन', '1000', '9999'],
      },
    },
  },
  {
    id: 'l2',
    icon: '👧',
    badge: 'Child & Youth Protector',
    answer: 1,
    translations: {
      'en-IN': {
        title: '1098 Childline Protection',
        story:
          'If any girl or child faces unsafe labor, forced marriage, or abuse, dial 1098 toll-free from any phone for immediate rescue and counseling.',
        quiz: 'What is the toll-free Childline number in India?',
        options: ['1930', '1098', '108'],
      },
      'hi-IN': {
        title: '1098 चाइल्डलाइन सुरक्षा',
        story:
          'यदि किसी बच्ची या बच्चे के साथ बाल श्रम, जबरन विवाह या शोषण हो, तो तुरंत बचाव और सलाह के लिए किसी भी फोन से 1098 टोल-फ्री नंबर पर कॉल करें।',
        quiz: 'भारत में चाइल्डलाइन का टोल-फ्री नंबर क्या है?',
        options: ['1930', '1098', '108'],
      },
      'kn-IN': {
        title: '1098 ಮಕ್ಕಳ ಸಹಾಯವಾಣಿ',
        story:
          'ಮಕ್ಕಳು ಅಥವಾ ಹೆಣ್ಣುಮಕ್ಕಳು ಅಪಾಯ, ಬಾಲಕಾರ್ಮಿಕ ಅಥವಾ ದೌರ್ಜನ್ಯ ಎದುರಿಸಿದರೆ ತಕ್ಷಣದ ರಕ್ಷಣೆ ಮತ್ತು ಆಪ್ತಸಮಾಲೋಚನೆಗಾಗಿ 1098 ಗೆ ಕರೆ ಮಾಡಿ.',
        quiz: 'ಮಕ್ಕಳ ಸಹಾಯವಾಣಿ ಸಂಖ್ಯೆ ಯಾವುದು?',
        options: ['1930', '1098', '108'],
      },
      'ta-IN': {
        title: '1098 குழந்தைகள் உதவி எண்',
        story:
          'குழந்தைகள் அல்லது பெண்கள் துன்புறுத்தல் அல்லது பாதுகாப்பற்ற சூழலில் சிக்கினால் உடனடி மீட்பு மற்றும் ஆலோசனைக்கு 1098 எண்ணை அழையுங்கள்.',
        quiz: 'குழந்தைகள் உதவி எண் எது?',
        options: ['1930', '1098', '108'],
      },
      'te-IN': {
        title: '1098 చైల్డ్‌లైన్ రక్షణ',
        story:
          'పిల్లలు లేదా బాలికలు వేధింపులు లేదా ప్రమాదంలో ఉంటే తక్షణ రక్షణ మరియు కౌన్సెలింగ్ కోసం 1098 టోల్-ఫ్రీ నంబర్‌కు కాల్ చేయండి.',
        quiz: 'చైల్డ్‌లైన్ టోల్-ఫ్రీ నంబర్ ఏది?',
        options: ['1930', '1098', '108'],
      },
      'mr-IN': {
        title: '1098 चाइल्डलाइन संरक्षण',
        story:
          'मुलांवर किंवा मुलींवर अन्याय, बालकामगार किंवा अत्याचार होत असल्यास तात्काळ मदतीसाठी कोणत्याही फोनवरून 1098 टोल-ఫ्री क्रमांकावर कॉल करा.',
        quiz: 'चाइल्डलाइनचा टोल-ఫ्री क्रमांक कोणता आहे?',
        options: ['1930', '1098', '108'],
      },
    },
  },
  {
    id: 'l3',
    icon: '🔒',
    badge: 'Digital Suraksha Champion',
    answer: 1,
    translations: {
      'en-IN': {
        title: '1930 Cybercrime & OTP / Loan Scam Defense',
        story:
          'Never share bank OTPs, UPI PINs, or ID photos with unknown callers or fake loan apps. If money is lost in fraud, dial 1930 right away.',
        quiz: 'What should you do if a caller asks for your OTP or threatens over a fake loan?',
        options: ['Share the OTP', 'Refuse, do not pay & call 1930', 'Send ID photo'],
      },
      'hi-IN': {
        title: '1930 साइबर अपराध, OTP और लोन ठगी से बचाव',
        story:
          'अनजान कॉल करने वालों या नकली लोन ऐप्स को बैंक OTP, UPI PIN या आईडी फोटो न दें। ठगी होने पर तुरंत 1930 पर कॉल करें।',
        quiz: 'कोई OTP मांगे या नकली लोन की धमकी दे तो क्या करना चाहिए?',
        options: ['OTP बता दें', 'मना करें, पैसे न दें और 1930 कॉल करें', 'ID फोटो भेज दें'],
      },
      'kn-IN': {
        title: '1930 ಸೈಬರ್ ಅಪರಾಧ, OTP ಮತ್ತು ಸಾಲ ವಂಚನೆ ರಕ್ಷಣೆ',
        story:
          'ಅಪರಿಚಿತ ಕರೆಗಳು ಅಥವಾ ನಕಲಿ ಸಾಲ ಆ್ಯಪ್‌ಗಳಿಗೆ OTP, UPI PIN ಅಥವಾ ID ಹಂಚಿಕೊಳ್ಳಬೇಡಿ. ವಂಚನೆ ನಡೆದರೆ ತಕ್ಷಣ 1930 ಗೆ ಕರೆ ಮಾಡಿ.',
        quiz: 'OTP ಕೇಳಿದರೆ ಅಥವಾ ನಕಲಿ ಸಾಲದ ಬೆದರಿಕೆ ಬಂದರೆ ಏನು ಮಾಡಬೇಕು?',
        options: ['OTP ನೀಡಿ', 'ನಿರಾಕರಿಸಿ ಮತ್ತು 1930 ಕರೆ ಮಾಡಿ', 'ಗುರುತಿನ ಚೀಟಿ ಕಳುಹಿಸಿ'],
      },
      'ta-IN': {
        title: '1930 சைபர் குற்றம், OTP & கடன் மோசடி பாதுகாப்பு',
        story:
          'தெரியாத நபர்களிடமோ போலி கடன் செயலிகளிடமோ OTP, UPI PIN அல்லது ID விவரங்களை பகிர வேண்டாம். மோசடி நடந்தால் உடனே 1930 அழையுங்கள்.',
        quiz: 'OTP கேட்டால் அல்லது போலி கடன் மிரட்டல் வந்தால் என்ன செய்ய வேண்டும்?',
        options: ['OTP சொல்லவும்', 'மறுத்து 1930 எண்ணை அழைக்கவும்', 'ஆவணம் அனுப்பவும்'],
      },
      'te-IN': {
        title: '1930 సైబర్ నేరం, OTP & లోన్ మోసాల నివారణ',
        story:
          'తెలియని వ్యక్తులు లేదా నకిలీ లోన్ యాప్‌లకు OTP, UPI PIN లేదా ID వివరాలు ఇవ్వవద్దు. మోసం జరిగితే వెంటనే 1930 కు కాల్ చేయండి.',
        quiz: 'OTP అడిగితే లేదా నకిలీ లోన్ బెదిరింపు వస్తే ఏమి చేయాలి?',
        options: ['OTP ఇవ్వాలి', 'నిరాకరించి 1930 కు కాల్ చేయాలి', 'ఐడీ పంపాలి'],
      },
      'mr-IN': {
        title: '1930 सायबर गुन्हे, OTP आणि कर्ज फसवणुकीपासून बचाव',
        story:
          'अनोळखी व्यक्ती किंवा बनावट कर्ज अ‍ॅप्सना OTP, UPI PIN किंवा ID माहिती देऊ नका. फसवणूक झाल्यास तात्काळ 1930 वर कॉल करा.',
        quiz: 'कोणी OTP मागितल्यास किंवा खोट्या कर्जाची धमकी दिल्यास काय करावे?',
        options: ['OTP सांगावा', 'नकार द्या आणि 1930 कॉल करा', 'ओळखपत्र पाठवावे'],
      },
    },
  },
];

export default function GraminLearnScreen() {
  const [selectedLang, setSelectedLang] = useState<{ label: string; code: LangCode }>(
    LANGUAGES[0]
  );
  const [completed, setCompleted] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem('gramin_badges').then((raw) => {
      if (raw) setCompleted(JSON.parse(raw));
    });
  }, []);

  const speakLesson = async (text: string) => {
    try {
      const isSpeaking = await Speech.isSpeakingAsync();
      if (isSpeaking) {
        Speech.stop();
      }
      Speech.speak(text, {
        language: selectedLang.code,
        rate: 0.92,
        onError: () => {
          Speech.speak(text, { language: 'en-IN', rate: 0.95 });
        },
      });
    } catch {
      Alert.alert('Audio Notice', 'Voice playback is unavailable on this device.');
    }
  };

  const answerQuiz = async (lesson: LessonItem, idx: number) => {
    if (idx === lesson.answer) {
      const updated = Array.from(new Set([...completed, lesson.id]));
      setCompleted(updated);
      await AsyncStorage.setItem('gramin_badges', JSON.stringify(updated));
      Alert.alert('Badge Earned', `Unlocked: ${lesson.badge}`);
    } else {
      Alert.alert('Try Again', 'Listen to the story card above and pick the safest option.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
          <Text style={styles.backText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Gramin Suraksha</Text>
        <View style={styles.badgePill}>
          <Text style={styles.badgePillText}>
            {completed.length}/{LESSONS.length}
          </Text>
        </View>
      </View>

      <View style={styles.topSummary}>
        <Text style={styles.sub}>
          Language: {selectedLang.label} • Badges Earned: {completed.length}/{LESSONS.length}
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.langBar}>
        {LANGUAGES.map((item) => {
          const active = selectedLang.code === item.code;
          return (
            <TouchableOpacity
              key={item.code}
              style={[styles.langChip, active && styles.langActive]}
              onPress={() => setSelectedLang(item)}
            >
              <Text style={[styles.langText, active && styles.langTextActive]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
        {LESSONS.map((lesson) => {
          const content =
            lesson.translations[selectedLang.code] || lesson.translations['en-IN'];
          const done = completed.includes(lesson.id);

          return (
            <View key={lesson.id} style={styles.card}>
              <Text style={styles.cardHeader}>
                {lesson.icon} {content.title} {done ? '• Earned' : ''}
              </Text>
              <Text style={styles.story}>{content.story}</Text>

              <TouchableOpacity
                style={styles.audioBtn}
                onPress={() => speakLesson(`${content.title}. ${content.story}`)}
              >
                <Text style={styles.audioText}>🔊 Listen Aloud ({selectedLang.label})</Text>
              </TouchableOpacity>

              <Text style={styles.quizQ}>{content.quiz}</Text>
              {content.options.map((opt, i) => (
                <TouchableOpacity
                  key={i}
                  style={styles.optBtn}
                  onPress={() => answerQuiz(lesson, i)}
                >
                  <Text style={styles.optText}>{opt}</Text>
                </TouchableOpacity>
              ))}
            </View>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0B0920', paddingTop: 10 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  backBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#201744',
    borderWidth: 1,
    borderColor: '#4C2A85',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backText: { color: '#F8F5FF', fontWeight: '800', fontSize: 13 },
  headerTitle: { color: '#F8F5FF', fontSize: 18, fontWeight: '900' },
  badgePill: {
    backgroundColor: '#2D1B54',
    borderWidth: 1,
    borderColor: '#A855F7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgePillText: { color: '#E9D5FF', fontSize: 12, fontWeight: '900' },
  topSummary: { paddingHorizontal: 16, marginBottom: 8 },
  sub: { color: '#D8B4FE', fontSize: 13, fontWeight: '800' },
  langBar: { maxHeight: 44, paddingHorizontal: 16, marginBottom: 12 },
  langChip: {
    backgroundColor: '#151030',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#4C2A85',
    justifyContent: 'center',
  },
  langActive: { backgroundColor: '#7C3AED', borderColor: '#C084FC' },
  langText: { color: '#E9D5FF', fontWeight: '700', fontSize: 13 },
  langTextActive: { color: '#FFFFFF' },
  listContent: { paddingHorizontal: 16, paddingBottom: 32 },
  card: {
    backgroundColor: '#151030',
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#4C2A85',
    marginBottom: 14,
  },
  cardHeader: { color: '#F8F5FF', fontSize: 17, fontWeight: '800', marginBottom: 8 },
  story: { color: '#DDD6FE', fontSize: 14, lineHeight: 20, marginBottom: 12 },
  audioBtn: {
    backgroundColor: '#7C3AED',
    borderWidth: 1,
    borderColor: '#C084FC',
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  audioText: { color: '#FFFFFF', fontWeight: '800' },
  quizQ: { color: '#E9D5FF', fontWeight: '800', fontSize: 14, marginBottom: 8 },
  optBtn: {
    backgroundColor: '#201744',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#4C2A85',
  },
  optText: { color: '#F8F5FF', fontWeight: '600' },
});
