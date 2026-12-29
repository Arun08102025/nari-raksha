import React, { Component, ErrorInfo, ReactNode, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { verifyDecoyInput } from '../utils/security';
import { dispatchSosAlert } from '../utils/sosEngine';

const BACKSPACE = '\u232B'; // ⌫
const DIVIDE = '\u00F7';    // ÷
const MULTIPLY = '\u00D7';  // ×
const MINUS = '\u2212';     // −
const PLUS_MINUS = '+/\u2212'; // +/−
const SOS_TRIGGER_CODE = '9966';
const SOS_TRIGGER_CODE_STORAGE_KEY = 'nr_sos_trigger_code_v1';
const INTRO_DURATION_MS = 1800;

const NARI_RAKSHA_INTRO_IMAGE = require('../../assets/images/nari-raksha-intro.png');

const MEMORY_ROW = ['mc', 'm+', 'm-', 'mr'];

const KEY_ROWS = [
  ['AC', BACKSPACE, PLUS_MINUS, DIVIDE],
  ['7', '8', '9', MULTIPLY],
  ['4', '5', '6', MINUS],
  ['1', '2', '3', '+'],
  ['%', '0', '.', '='],
];

const OPERATORS = new Set([DIVIDE, MULTIPLY, MINUS, '+']);
const UTILITY_KEYS = new Set(['AC', BACKSPACE, PLUS_MINUS, '%']);

type PendingNavigation =
  | { pathname: '/dashboard'; params?: { sosTriggered?: string } }
  | null;

function evaluateMath(rawExpr: string): string {
  const cleaned = rawExpr
    .trim()
    .replace(/\u00D7/g, '*')
    .replace(/\u00F7/g, '/')
    .replace(/\u2212/g, '-')
    .replace(/(\d+(?:\.\d+)?)%/g, '($1/100)')
    .replace(/%/g, '/100');

  if (!cleaned) return '0';
  if (!/^[0-9+\-*/().\s]+$/.test(cleaned)) {
    return 'Error';
  }
  if (/[+\-*/.]$/.test(cleaned)) {
    return 'Error';
  }

  try {
    let idx = 0;
    const s = cleaned.replace(/\s+/g, '');

    function parseExpression(): number {
      let value = parseTerm();
      while (idx < s.length && (s[idx] === '+' || s[idx] === '-')) {
        const op = s[idx++];
        const rhs = parseTerm();
        value = op === '+' ? value + rhs : value - rhs;
      }
      return value;
    }

    function parseTerm(): number {
      let value = parseFactor();
      while (idx < s.length && (s[idx] === '*' || s[idx] === '/')) {
        const op = s[idx++];
        const rhs = parseFactor();
        if (op === '/') {
          if (rhs === 0) throw new Error('Division by zero');
          value = value / rhs;
        } else {
          value = value * rhs;
        }
      }
      return value;
    }

    function parseFactor(): number {
      if (idx < s.length && (s[idx] === '+' || s[idx] === '-')) {
        const sign = s[idx++] === '-' ? -1 : 1;
        return sign * parseFactor();
      }
      if (idx < s.length && s[idx] === '(') {
        idx++;
        const val = parseExpression();
        if (idx >= s.length || s[idx] !== ')') {
          throw new Error('Mismatched parenthesis');
        }
        idx++;
        return val;
      }
      const start = idx;
      let hasDot = false;
      while (idx < s.length && ((s[idx] >= '0' && s[idx] <= '9') || s[idx] === '.')) {
        if (s[idx] === '.') {
          if (hasDot) throw new Error('Invalid number');
          hasDot = true;
        }
        idx++;
      }
      if (start === idx) {
        throw new Error('Unexpected token');
      }
      const num = Number(s.slice(start, idx));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      return num;
    }

    const result = parseExpression();
    if (idx !== s.length || !Number.isFinite(result)) {
      return 'Error';
    }

    const rounded = Math.round((result + Number.EPSILON) * 1e10) / 1e10;
    return String(rounded);
  } catch {
    return 'Error';
  }
}

interface BoundaryProps {
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  errorMsg: string;
}

class CalciErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, errorMsg: error?.message || 'Render error' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Calculator screen error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.errorBox}>
          <Text style={styles.errorTitle}>Calculator Error</Text>
          <Text style={styles.errorText}>{this.state.errorMsg}</Text>
          <TouchableOpacity
            style={styles.errorBtn}
            onPress={() => this.setState({ hasError: false, errorMsg: '' })}
          >
            <Text style={styles.errorBtnText}>Reload Calculator</Text>
          </TouchableOpacity>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

function CalculatorCamouflageInner() {
  const [expression, setExpression] = useState('');
  const [display, setDisplay] = useState('0');
  const [memoryValue, setMemoryValue] = useState<number>(0);
  const [decoyBlankMode, setDecoyBlankMode] = useState(false);
  const [hideIconMode, setHideIconMode] = useState(false);
  const [sosTriggerCode, setSosTriggerCode] = useState(SOS_TRIGGER_CODE);
  const [showIntroSplash, setShowIntroSplash] = useState(false);
  const [introSubtitle, setIntroSubtitle] = useState('Opening Nari Raksha...');

  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingNavRef = useRef<PendingNavigation>(null);

  useEffect(() => {
    AsyncStorage.getItem('nr_hide_icon_label')
      .then((v) => {
        if (v === 'true') setHideIconMode(true);
      })
      .catch(() => {});

    AsyncStorage.getItem(SOS_TRIGGER_CODE_STORAGE_KEY)
      .then((code) => {
        if (code && code.trim()) setSosTriggerCode(code.trim());
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (introTimerRef.current) {
        clearTimeout(introTimerRef.current);
      }
    };
  }, []);

  const navigateAfterIntro = (target: NonNullable<PendingNavigation>) => {
    if (introTimerRef.current) {
      clearTimeout(introTimerRef.current);
    }
    pendingNavRef.current = null;
    setShowIntroSplash(false);
    if (target.params) {
      router.replace({ pathname: target.pathname, params: target.params });
    } else {
      router.replace(target.pathname);
    }
  };

  const triggerIntroThenNavigate = (
    target: NonNullable<PendingNavigation>,
    subtitle: string
  ) => {
    resetCalculator();
    pendingNavRef.current = target;
    setIntroSubtitle(subtitle);
    setShowIntroSplash(true);
    introTimerRef.current = setTimeout(() => {
      navigateAfterIntro(target);
    }, INTRO_DURATION_MS);
  };

  const resetCalculator = () => {
    setExpression('');
    setDisplay('0');
  };

  const handleMemoryPress = (memKey: string) => {
    const currentNum = parseFloat(display);
    const validNum = Number.isNaN(currentNum) ? 0 : currentNum;

    if (memKey === 'mc') {
      setMemoryValue(0);
    } else if (memKey === 'mr') {
      const str = String(memoryValue);
      setExpression(str);
      setDisplay(str);
    } else if (memKey === 'm+') {
      setMemoryValue((prev) => prev + validNum);
    } else if (memKey === 'm-') {
      setMemoryValue((prev) => prev - validNum);
    }
  };

  const handleKeyPress = async (key: string) => {
    try {
      if (showIntroSplash) return;

      if (decoyBlankMode) {
        if (key === 'AC') {
          setDecoyBlankMode(false);
          resetCalculator();
        }
        return;
      }

      if (key === 'AC') {
        resetCalculator();
        return;
      }

      if (key === BACKSPACE) {
        const next = expression.slice(0, -1);
        setExpression(next);
        setDisplay(next || '0');
        return;
      }

      if (key === PLUS_MINUS) {
        if (!expression) return;
        const toggled = expression.startsWith('-')
          ? expression.slice(1)
          : `-${expression}`;
        setExpression(toggled);
        setDisplay(toggled);
        return;
      }

      if (key === '=') {
        const cleanExpr = expression.trim();
        let activeSosCode = sosTriggerCode;
        try {
          const savedCode = await AsyncStorage.getItem(SOS_TRIGGER_CODE_STORAGE_KEY);
          if (savedCode && savedCode.trim()) {
            activeSosCode = savedCode.trim();
          }
        } catch {}

        if (cleanExpr === activeSosCode) {
          triggerIntroThenNavigate(
            { pathname: '/dashboard', params: { sosTriggered: '1' } },
            'SOS Triggered • Starting Countdown'
          );
          return;
        }

        let mode: string | null = null;
        try {
          mode = await verifyDecoyInput(cleanExpr);
        } catch {
          mode = null;
        }

        if (mode === 'unlock') {
          triggerIntroThenNavigate(
            { pathname: '/dashboard' },
            'Safe. Strong. Empowered.'
          );
          return;
        }
        if (mode === 'silent_sos') {
          try {
            void dispatchSosAlert({ triggerType: 'silent_pin' });
          } catch {}
          triggerIntroThenNavigate(
            { pathname: '/dashboard' },
            'Silent SOS Dispatched'
          );
          return;
        }

        const evaluated = evaluateMath(expression);
        setDisplay(evaluated);
        setExpression(evaluated === 'Error' ? '' : evaluated);
        return;
      }

      const nextExpr = `${expression}${key}`;
      setExpression(nextExpr);
      setDisplay(nextExpr);
    } catch (err: any) {
      setDisplay('Error');
      setExpression('');
      console.error('Key press error:', err);
    }
  };

  if (showIntroSplash) {
    return (
      <SafeAreaView style={styles.splashContainer} edges={['top', 'bottom']}>
        <TouchableOpacity
          activeOpacity={0.95}
          style={styles.splashPressable}
          onPress={() => {
            if (pendingNavRef.current) {
              navigateAfterIntro(pendingNavRef.current);
            }
          }}
        >
          <Image
            source={NARI_RAKSHA_INTRO_IMAGE}
            style={styles.splashImage}
            resizeMode="cover"
            accessibilityLabel="Nari Raksha entry screen"
          />
          <View style={styles.splashOverlay}>
            <Text style={styles.splashTitle}>NARI RAKSHA</Text>
            <Text style={styles.splashSubtitle}>{introSubtitle}</Text>
          </View>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (decoyBlankMode) {
    return (
      <SafeAreaView style={styles.blankScreen}>
        <TouchableOpacity
          style={styles.blankResetBtn}
          onPress={() => {
            setDecoyBlankMode(false);
            resetCalculator();
          }}
        >
          <Text style={styles.blankResetText}>0</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.displayArea}>
        <Text
          style={styles.exprText}
          numberOfLines={1}
          accessibilityLabel="Calculator input"
        >
          {hideIconMode ? '' : expression}
        </Text>
        <Text
          style={styles.resultText}
          numberOfLines={1}
          accessibilityLabel="Calculator display"
        >
          {display}
        </Text>
      </View>

      <View style={styles.subToolbar}>
        <TouchableOpacity
          style={styles.subIconBtn}
          onPress={() => setDisplay(String(memoryValue))}
          accessibilityLabel="Memory value"
        >
          <Text style={styles.subIconText}>{'\u23F2'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.subIconBtn}
          onPress={() => handleKeyPress('%')}
          accessibilityLabel="Percent"
        >
          <Text style={styles.subIconText}>{'\u221A'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.subIconBtn}
          onPress={() => handleMemoryPress('mr')}
          accessibilityLabel="Recall memory"
        >
          <Text style={styles.subIconText}>{'\u21C4'}</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.keypad}>
        <View style={styles.row}>
          {MEMORY_ROW.map((mKey) => (
            <TouchableOpacity
              key={mKey}
              style={styles.memBtn}
              onPress={() => handleMemoryPress(mKey)}
              accessibilityLabel={`Memory ${mKey}`}
            >
              <Text style={styles.memText}>{mKey}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {KEY_ROWS.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((key) => {
              const isEquals = key === '=';
              const isOp = OPERATORS.has(key);
              const isClear = key === 'AC';
              const isBackspace = key === BACKSPACE;
              const isUtil = UTILITY_KEYS.has(key);

              return (
                <TouchableOpacity
                  key={key}
                  accessibilityLabel={`Key ${key}`}
                  style={[
                    styles.circleKey,
                    isOp && styles.opKey,
                    isEquals && styles.eqKey,
                  ]}
                  onPress={() => handleKeyPress(key)}
                >
                  <Text
                    style={[
                      styles.keyText,
                      isUtil && styles.utilKeyText,
                      isClear && styles.coralText,
                      isBackspace && styles.coralText,
                      isOp && styles.coralText,
                      isEquals && styles.eqKeyText,
                    ]}
                  >
                    {key}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}

export default function CalculatorCamouflageScreen() {
  return (
    <CalciErrorBoundary>
      <CalculatorCamouflageInner />
    </CalciErrorBoundary>
  );
}

const styles = StyleSheet.create({
  splashContainer: {
    flex: 1,
    backgroundColor: '#140b2e',
  },
  splashPressable: {
    flex: 1,
    position: 'relative',
  },
  splashImage: {
    width: '100%',
    height: '100%',
  },
  splashOverlay: {
    position: 'absolute',
    top: 44,
    left: 20,
    right: 20,
    alignItems: 'center',
  },
  splashTitle: {
    color: '#f8f5ff',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: 3,
    textShadowColor: 'rgba(15, 7, 40, 0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
  splashSubtitle: {
    marginTop: 8,
    color: '#e6d8ff',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.6,
    textShadowColor: 'rgba(15, 7, 40, 0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  container: {
    flex: 1,
    backgroundColor: '#fafafa',
    justifyContent: 'space-between',
  },
  blankScreen: {
    flex: 1,
    backgroundColor: '#ffffff',
    justifyContent: 'flex-end',
    padding: 20,
  },
  blankResetBtn: {
    alignSelf: 'flex-start',
    padding: 12,
  },
  blankResetText: {
    color: '#cbd5e1',
    fontSize: 18,
  },
  errorBox: {
    flex: 1,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 12,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#ef5348',
  },
  errorText: {
    fontSize: 14,
    color: '#3f3f46',
    textAlign: 'center',
  },
  errorBtn: {
    marginTop: 8,
    backgroundColor: '#ef5348',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  errorBtnText: {
    color: '#ffffff',
    fontWeight: '600',
  },
  displayArea: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingHorizontal: 24,
    paddingBottom: 12,
  },
  exprText: {
    color: '#71717a',
    fontSize: 22,
    marginBottom: 6,
  },
  resultText: {
    color: '#18181b',
    fontSize: 52,
    fontWeight: '500',
  },
  subToolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingVertical: 8,
    gap: 24,
  },
  subIconBtn: {
    padding: 4,
  },
  subIconText: {
    fontSize: 18,
    color: '#71717a',
  },
  keypad: {
    paddingHorizontal: 18,
    paddingBottom: 24,
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  memBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#f1f1f3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  memText: {
    color: '#3f3f46',
    fontSize: 17,
    fontWeight: '400',
  },
  circleKey: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#f1f1f3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  opKey: {
    backgroundColor: '#fdeceb',
  },
  eqKey: {
    backgroundColor: '#ef5348',
  },
  keyText: {
    color: '#27272a',
    fontSize: 26,
    fontWeight: '400',
  },
  utilKeyText: {
    fontSize: 21,
  },
  coralText: {
    color: '#ef5348',
  },
  eqKeyText: {
    color: '#ffffff',
    fontSize: 28,
    fontWeight: '500',
  },
});
