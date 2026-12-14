import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode, RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { BottomTabSettings } from '@/config/bottom-tab';
import AndroidTabBlur from './android-tab-blur';

const webGlassStyle = {
  backdropFilter: 'blur(10px)',
  WebkitBackdropFilter: 'blur(10px)',
} as unknown as ViewStyle;

export default function BottomTabSurface({
  children,
  visualStyle,
  tintColor,
  style,
  fallbackStyle,
  blurTarget,
}: {
  children: ReactNode;
  visualStyle: BottomTabSettings['visualStyle'];
  tintColor: string;
  style: StyleProp<ViewStyle>;
  fallbackStyle: StyleProp<ViewStyle>;
  blurTarget?: RefObject<View | null> | null;
}) {
  if (visualStyle === 'glass' && Platform.OS === 'android') {
    const borderRadius = StyleSheet.flatten(style)?.borderRadius ?? 0;
    return (
      <View style={style}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
          <AndroidTabBlur blurTarget={blurTarget} style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tintColor }]} />
        </View>
        {children}
      </View>
    );
  }

  if (visualStyle === 'glass' && Platform.OS === 'web') {
    return <View style={[style, fallbackStyle, webGlassStyle]}>{children}</View>;
  }

  if (canUseGlassSurface(visualStyle)) {
    return <GlassView glassEffectStyle="regular" isInteractive tintColor={tintColor} style={style}>{children}</GlassView>;
  }
  return <View style={[style, fallbackStyle]}>{children}</View>;
}

function canUseGlassSurface(visualStyle: BottomTabSettings['visualStyle']) {
  if (visualStyle !== 'glass' || Platform.OS !== 'ios') return false;
  try {
    return isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  } catch {
    return false;
  }
}
