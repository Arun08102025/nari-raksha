import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, {
  Circle,
  Path,
  Rect,
  Line,
  Polygon,
  Defs,
  LinearGradient,
  Stop,
} from 'react-native-svg';

export type FeatureIconName =
  | 'emblem'
  | 'safeHavens'
  | 'sakhiAi'
  | 'evidence'
  | 'gramin'
  | 'guardians'
  | 'feed'
  | 'navigate'
  | 'phone'
  | 'calculator';

export function CivicBackgroundPattern() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice">
        <Defs>
          <LinearGradient id="bgGrad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor="#0b0920" stopOpacity="1" />
            <Stop offset="55%" stopColor="#151030" stopOpacity="1" />
            <Stop offset="100%" stopColor="#24144a" stopOpacity="1" />
          </LinearGradient>
        </Defs>

        {/* Base cosmic dark indigo/purple gradient */}
        <Rect x="0" y="0" width="390" height="844" fill="url(#bgGrad)" />

        {/* Top Cosmic Header Arc */}
        <Path d="M0 0 H390 V185 Q195 230 0 185 Z" fill="#1a1238" />
        <Path
          d="M0 175 Q195 220 390 175 V188 Q195 233 0 188 Z"
          fill="#7c3aed"
          opacity="0.85"
        />

        {/* Subtle Concentric Protective Shield Rings (Watermark Geometry) */}
        <Circle
          cx="195"
          cy="145"
          r="118"
          stroke="#e9d5ff"
          strokeWidth="1"
          opacity="0.1"
          fill="none"
        />
        <Circle
          cx="195"
          cy="145"
          r="88"
          stroke="#c084fc"
          strokeWidth="1.2"
          opacity="0.22"
          fill="none"
        />

        {/* Lower Soft Cosmic Glows */}
        <Circle cx="360" cy="520" r="140" fill="#9333ea" opacity="0.08" />
        <Circle cx="30" cy="720" r="160" fill="#4c1d95" opacity="0.14" />
      </Svg>
    </View>
  );
}

export function FeatureLogo({
  name,
  size = 38,
  color = '#e9d5ff',
  accent = '#a855f7',
}: {
  name: FeatureIconName;
  size?: number;
  color?: string;
  accent?: string;
}) {
  switch (name) {
    case 'emblem':
      return (
        <Svg width={size} height={size} viewBox="0 0 64 64">
          <Circle
            cx="32"
            cy="32"
            r="29"
            stroke={accent}
            strokeWidth="2.5"
            fill="rgba(168,85,247,0.18)"
          />
          <Path
            d="M32 10 L50 18 V33 C50 45 41 53 32 56 C23 53 14 45 14 33 V18 Z"
            stroke="#f8f5ff"
            strokeWidth="2.6"
            fill="rgba(124,58,237,0.22)"
          />
          <Path
            d="M25 33 L30 38 L40 26"
            stroke="#e9d5ff"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      );

    case 'safeHavens':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Path
            d="M8 20 L24 10 L40 20"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            fill="none"
          />
          <Rect
            x="11"
            y="20"
            width="26"
            height="19"
            rx="2"
            stroke={color}
            strokeWidth="2.4"
            fill="none"
          />
          <Rect
            x="21"
            y="29"
            width="6"
            height="10"
            stroke={accent}
            strokeWidth="2.2"
            fill="none"
          />
          <Circle cx="37" cy="14" r="6" fill="#201744" stroke={accent} strokeWidth="2.2" />
          <Path
            d="M34.5 14 L36.3 15.8 L39.8 12.2"
            stroke="#e9d5ff"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'sakhiAi':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Line
            x1="24"
            y1="7"
            x2="24"
            y2="13"
            stroke={accent}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <Circle cx="24" cy="6" r="2.2" fill={accent} />
          <Rect
            x="11"
            y="13"
            width="26"
            height="22"
            rx="7"
            stroke={color}
            strokeWidth="2.5"
            fill="none"
          />
          <Line
            x1="7"
            y1="22"
            x2="11"
            y2="22"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <Line
            x1="37"
            y1="22"
            x2="41"
            y2="22"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <Circle cx="19" cy="23" r="2" fill={accent} />
          <Circle cx="29" cy="23" r="2" fill={accent} />
          <Path
            d="M19 29 Q24 32 29 29"
            stroke={color}
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <Path d="M16 40 H32" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        </Svg>
      );

    case 'evidence':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Rect
            x="7"
            y="15"
            width="24"
            height="18"
            rx="4"
            stroke={color}
            strokeWidth="2.5"
            fill="none"
          />
          <Polygon
            points="31,20 41,15 41,33 31,28"
            stroke={accent}
            strokeWidth="2.4"
            fill="none"
          />
          <Circle cx="19" cy="24" r="4.5" stroke={accent} strokeWidth="2.2" fill="none" />
          <Circle cx="12" cy="19" r="1.4" fill="#f43f5e" />
        </Svg>
      );

    case 'gramin':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Circle cx="21" cy="16" r="6" stroke={color} strokeWidth="2.4" fill="none" />
          <Path
            d="M11 36 C11 29 15 26 21 26 C24 26 26.5 27 28 29"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M34 22 L41 25 V31 C41 36 37.5 39.5 34 41 C30.5 39.5 27 36 27 31 V25 Z"
            fill="#201744"
            stroke={accent}
            strokeWidth="2.2"
          />
          <Path
            d="M31.5 31.5 L33.3 33.3 L36.8 29.5"
            stroke="#e9d5ff"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'guardians':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Rect
            x="11"
            y="9"
            width="22"
            height="30"
            rx="3"
            stroke={color}
            strokeWidth="2.4"
            fill="none"
          />
          <Line
            x1="8"
            y1="15"
            x2="11"
            y2="15"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <Line
            x1="8"
            y1="22"
            x2="11"
            y2="22"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <Line
            x1="8"
            y1="29"
            x2="11"
            y2="29"
            stroke={color}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <Circle cx="22" cy="19" r="3.5" stroke={color} strokeWidth="2.1" fill="none" />
          <Path
            d="M16 29 C16 25.5 18.5 24 22 24"
            stroke={color}
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx="34" cy="34" r="6.5" fill="#201744" stroke={accent} strokeWidth="2.2" />
          <Path
            d="M31 34 L33.2 36.2 L37.2 32"
            stroke="#e9d5ff"
            strokeWidth="2.1"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'feed':
      return (
        <Svg width={size} height={size} viewBox="0 0 48 48">
          <Path
            d="M24 10 C18.5 10 14 14.4 14 19.8 C14 27 24 37 24 37 C24 37 34 27 34 19.8 C34 14.4 29.5 10 24 10 Z"
            stroke={color}
            strokeWidth="2.4"
            fill="none"
          />
          <Circle cx="24" cy="19.5" r="3.5" stroke={accent} strokeWidth="2.2" fill="none" />
          <Path
            d="M11 16 C8 20 8 26 11 30"
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M37 16 C40 20 40 26 37 30"
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      );

    case 'navigate':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Polygon points="3,11 21,3 13,21 11,13" fill={color} />
        </Svg>
      );

    case 'phone':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M6.6 10.8 C8.1 13.7 10.3 15.9 13.2 17.4 L15.4 15.2 C15.7 14.9 16.1 14.8 16.5 15 C17.6 15.4 18.8 15.6 20 15.6 C20.6 15.6 21 16 21 16.6 V20 C21 20.6 20.6 21 20 21 C10.6 21 3 13.4 3 4 C3 3.4 3.4 3 4 3 H7.5 C8.1 3 8.5 3.4 8.5 4 C8.5 5.2 8.7 6.4 9.1 7.5 C9.2 7.9 9.1 8.3 8.8 8.6 L6.6 10.8 Z"
            fill={color}
          />
        </Svg>
      );

    case 'calculator':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Rect
            x="4"
            y="2"
            width="16"
            height="20"
            rx="3"
            stroke={color}
            strokeWidth="2"
            fill="none"
          />
          <Rect x="7" y="5" width="10" height="4" rx="1" fill={accent} />
          <Circle cx="8.5" cy="13" r="1.2" fill={color} />
          <Circle cx="12" cy="13" r="1.2" fill={color} />
          <Circle cx="15.5" cy="13" r="1.2" fill={color} />
          <Circle cx="8.5" cy="17" r="1.2" fill={color} />
          <Circle cx="12" cy="17" r="1.2" fill={color} />
          <Circle cx="15.5" cy="17" r="1.2" fill={color} />
        </Svg>
      );
  }
}
