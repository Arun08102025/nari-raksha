import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
} from 'react-native';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { evaluateCalculatorExpression } from '../utils/calculatorLogic';
import { verifyDecoyInput } from '../utils/security';
import { dispatchSosAlert } from '../utils/sosEngine';

const KEYS = [
  ['C', '⌫', '%', '÷'],
  ['7', '8', '9', '×'],
  ['4', '5', '6', '−'],
  ['1', '2', '3', '+'],
  ['0', '.', '±', '='],
];

export default function CalculatorCamouflageScreen() {
  const [expression, setExpression] = useState('');
  const [display, setDisplay] = useState('0');
  const [decoyBlankMode, setDecoyBlankMode] = useState(false);
  const [hideIconMode, setHideIconMode] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem('nr_hide_icon_label').then((v) => {
      if (v === 'true') setHideIconMode(true);
    });
  }, []);

  const handleKeyPress = async (key: string) => {
    if (decoyBlankMode) {
      if (key === 'C') {
        setDecoyBlankMode(false);
        setExpression('');
        setDisplay('0');
      }
      return;
    }

    if (key === 'C') {
      setExpression('');
      setDisplay('0');
      return;
    }

    if (key === '⌫') {
      const next = expression.slice(0, -1);
      setExpression(next);
      setDisplay(next || '0');
      return;
    }

    if (key === '±') {
      if (!expression) return;
      const toggled = expression.startsWith('-') ? expression.slice(1) : `-${expression}`;
      setExpression(toggled);
      setDisplay(toggled);
      return;
    }

    if (key === '=') {
      const mode = await verifyDecoyInput(expression);
      if (mode === 'unlock') {
        setExpression('');
        setDisplay('0');
        router.replace('/dashboard');
        return;
      }
      if (mode === 'decoy') {
      setExpression('');
      setDisplay('0');
      setDecoyBlankMode(true);
      return;
    }
    if (mode === 'silent_sos') {
      // your existing silent_sos logic stays here
        setExpression('');
        setDisplay('0');
        void dispatchSosAlert({ triggerType: 'silent_pin' });
        router.replace('/dashboard');
        return;
      }

      const evaluated = evaluateCalculatorExpression(expression);
      setDisplay(evaluated);
      setExpression(evaluated === 'Error' ? '' : evaluated);
      return;
    }

    const nextExpr = `${expression}${key}`;
    setExpression(nextExpr);
    setDisplay(nextExpr);
  };

  if (decoyBlankMode) {
    return (
      <SafeAreaView style={styles.blankScreen}>
        <TouchableOpacity style={styles.blankResetBtn} onPress={() => setDecoyBlankMode(false)}>
          <Text style={styles.blankResetText}>0</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.displayArea}>
        <Text style={styles.exprText} numberOfLines={1} accessibilityLabel="Calculator input">
          {hideIconMode ? '' : expression}
        </Text>
        <Text style={styles.resultText} numberOfLines={1} accessibilityLabel="Calculator display">
          {display}
        </Text>
      </View>

      <View style={styles.keypad}>
        {KEYS.map((row, rIdx) => (
          <View key={rIdx} style={styles.row}>
            {row.map((key) => {
              const isEquals = key === '=';
              const isOp = ['÷', '×', '−', '+', '%'].includes(key);
              return (
                <TouchableOpacity
                  key={key}
                  accessibilityLabel={`Key ${key}`}
                  style={[
                    styles.keyBtn,
                    isOp && styles.opKey,
                    isEquals && styles.eqKey,
                  ]}
                  onPress={() => handleKeyPress(key)}
                >
                  <Text
                    style={[
                      styles.keyText,
                      isOp && styles.opKeyText,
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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8fafc', justifyContent: 'space-between' },
  blankScreen: { flex: 1, backgroundColor: '#ffffff', justifyContent: 'flex-end', padding: 20 },
  blankResetBtn: { alignSelf: 'flex-start', padding: 12 },
  blankResetText: { color: '#cbd5e1', fontSize: 18 },
  displayArea: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'flex-end',
    paddingHorizontal: 24,
    paddingBottom: 20,
  },
  exprText: { color: '#64748b', fontSize: 20, marginBottom: 6 },
  resultText: { color: '#0f172a', fontSize: 46, fontWeight: '700' },
  keypad: { paddingHorizontal: 14, paddingBottom: 24, gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  keyBtn: {
    flex: 1,
    minHeight: 64,
    borderRadius: 16,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  opKey: { backgroundColor: '#e2e8f0' },
  eqKey: { backgroundColor: '#0f294a', borderColor: '#0f294a' },
  keyText: { color: '#0f172a', fontSize: 22, fontWeight: '700' },
  opKeyText: { color: '#0f294a' },
  eqKeyText: { color: '#ffffff' },
});