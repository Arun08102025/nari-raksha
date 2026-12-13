export type AppLanguage = 'en' | 'kn' | 'hi';

export const LANGUAGE_STORAGE_KEY = 'nr_app_language_v1';

interface StringsBundle {
  hiPrefix: string;
  holdForSos: string;
  sosActive: string;
  sosCountdownHint: string;
  call112: string;
  emergency: string;
  call181: string;
  womenHelpline: string;
  safeHavens: string;
  sakhiAi: string;
  evidenceCapture: string;
  graminSuraksha: string;
  guardiansPins: string;
  safetyFeed: string;
  settings: string;
  privacy: string;
  profile: string;
  login: string;
  logout: string;
  openCalculator: string;
  selectStateTitle: string;
  selectDistrictTitle: string;
  backToStates: string;
  notificationsLabel: string;
  notificationsOn: string;
  notificationsOff: string;
  sendAlertNow: string;
}

const STRINGS: Record<AppLanguage, StringsBundle> = {
  en: {
    hiPrefix: 'Hi',
    holdForSos: 'HOLD FOR SOS',
    sosActive: 'SOS ACTIVE',
    sosCountdownHint: '5s Countdown · Guardians & Local Dispatch',
    call112: 'Call 112',
    emergency: 'Emergency',
    call181: 'Call 181',
    womenHelpline: 'Women Helpline',
    safeHavens: 'Safe Havens & Commute',
    sakhiAi: 'Sakhi AI',
    evidenceCapture: 'Evidence Capture',
    graminSuraksha: 'Gramin Suraksha',
    guardiansPins: 'Guardians & PINs',
    safetyFeed: 'Safety & Transit Feed',
    settings: 'Settings',
    privacy: 'Privacy',
    profile: 'Profile',
    login: 'Login',
    logout: 'Logout',
    openCalculator: 'Open Calculator View',
    selectStateTitle: 'Select State / UT',
    selectDistrictTitle: 'Select District',
    backToStates: '← Change State',
    notificationsLabel: 'Safe Haven & Commute Alerts',
    notificationsOn: 'Notifications: ON',
    notificationsOff: 'Notifications: OFF',
    sendAlertNow: 'Test Safety Notification',
  },
  kn: {
    hiPrefix: 'ನಮಸ್ಕಾರ',
    holdForSos: 'ತುರ್ತು SOS ಗಾಗಿ ಒತ್ತಿ ಹಿಡಿಯಿರಿ',
    sosActive: 'SOS ಸಕ್ರಿಯವಾಗಿದೆ',
    sosCountdownHint: '5 ಸೆಕೆಂಡ್ ಎಣಿಕೆ · ರಕ್ಷಕರು ಮತ್ತು ಸ್ಥಳೀಯ ನೆರವು',
    call112: '112 ಕರೆ ಮಾಡಿ',
    emergency: 'ತುರ್ತು ಸೇವೆ',
    call181: '181 ಕರೆ ಮಾಡಿ',
    womenHelpline: 'ಮಹಿಳಾ ಸಹಾಯವಾಣಿ',
    safeHavens: 'ಸುರಕ್ಷಿತ ತಾಣ ಮತ್ತು ಪ್ರಯಾಣ',
    sakhiAi: 'ಸಖಿ AI',
    evidenceCapture: 'ಸಾಕ್ಷ್ಯ ದಾಖಲೆ',
    graminSuraksha: 'ಗ್ರಾಮೀಣ ಸುರಕ್ಷಾ',
    guardiansPins: 'ರಕ್ಷಕರು ಮತ್ತು PINಗಳು',
    safetyFeed: 'ಸುರಕ್ಷತೆ ಮತ್ತು ಸಂಚಾರ ಮಾಹಿತಿ',
    settings: 'ಸೆಟ್ಟಿಂಗ್ಸ್',
    privacy: 'ಗೌಪ್ಯತೆ',
    profile: 'ಪ್ರೊಫೈಲ್',
    login: 'ಲಾಗಿನ್',
    logout: 'ಲಾಗ್ ಔಟ್',
    openCalculator: 'ಕ್ಯಾಲ್ಕುಲೇಟರ್ ವೀಕ್ಷಣೆ ತೆರೆಯಿರಿ',
    selectStateTitle: 'ರಾಜ್ಯ / ಕೇಂದ್ರಾಡಳಿತ ಪ್ರದೇಶ ಆಯ್ಕೆಮಾಡಿ',
    selectDistrictTitle: 'ಜಿಲ್ಲೆ ಆಯ್ಕೆಮಾಡಿ',
    backToStates: '← ರಾಜ್ಯ ಬದಲಾಯಿಸಿ',
    notificationsLabel: 'ಸುರಕ್ಷಿತ ತಾಣ ಮತ್ತು ಪ್ರಯಾಣ ಸೂಚನೆಗಳು',
    notificationsOn: 'ಸೂಚನೆಗಳು: ಚಾಲ್ತಿ (ON)',
    notificationsOff: 'ಸೂಚನೆಗಳು: ಬಂದ್ (OFF)',
    sendAlertNow: 'ಸುರಕ್ಷತಾ ಸೂಚನೆ ಪರೀಕ್ಷಿಸಿ',
  },
  hi: {
    hiPrefix: 'नमस्ते',
    holdForSos: 'SOS के लिए दबाए रखें',
    sosActive: 'SOS सक्रिय',
    sosCountdownHint: '5 सेकंड काउंटडाउन · अभिभावक और सहायता',
    call112: '112 कॉल करें',
    emergency: 'आपातकाल',
    call181: '181 कॉल करें',
    womenHelpline: 'महिला हेल्पलाइन',
    safeHavens: 'सुरक्षित स्थान और सफर',
    sakhiAi: 'सखी AI',
    evidenceCapture: 'साक्ष्य रिकॉर्डिंग',
    graminSuraksha: 'ग्रामीण सुरक्षा',
    guardiansPins: 'अभिभावक और PIN',
    safetyFeed: 'सुरक्षा और यात्रा फ़ीड',
    settings: 'सेटिंग्स',
    privacy: 'गोपनीयता',
    profile: 'प्रोफ़ाइल',
    login: 'लॉगिन',
    logout: 'लॉगआउट',
    openCalculator: 'कैलकुलेटर व्यू खोलें',
    selectStateTitle: 'राज्य / केंद्र शासित प्रदेश चुनें',
    selectDistrictTitle: 'ज़िला चुनें',
    backToStates: '← राज्य बदलें',
    notificationsLabel: 'सुरक्षित स्थान और यात्रा सूचनाएं',
    notificationsOn: 'सूचनाएं: चालू (ON)',
    notificationsOff: 'सूचनाएं: बंद (OFF)',
    sendAlertNow: 'सुरक्षा सूचना जांचें',
  },
};

export function getStrings(lang: AppLanguage): StringsBundle {
  return STRINGS[lang] || STRINGS.en;
}