import { BlurView } from 'expo-blur';
import type { ReactNode, RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { BottomTabSettings } from '@/config/bottom-tab';

const GLASS_SURFACE_COLOR = 'rgba(255, 255, 255, 0.5)';

export default function BottomTabSurface({
  children,
  visualStyle,
  style,
  fallbackStyle,
  blurTarget,
}: {
  children: ReactNode;
  visualStyle: BottomTabSettings['visualStyle'];
  style: StyleProp<ViewStyle>;
  fallbackStyle: StyleProp<ViewStyle>;
  blurTarget?: RefObject<View | null> | null;
}) {
  const borderRadius = StyleSheet.flatten(style)?.borderRadius ?? 0;
  const glassBorder = [StyleSheet.absoluteFill, styles.glassBorder, { borderRadius }];

  if (visualStyle === 'glass' && Platform.OS === 'web') {
    return (
      <View
        style={[
          style,
          {
            backgroundColor: GLASS_SURFACE_COLOR,
            ...({ backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' } as unknown as ViewStyle),
          },
        ]}>
        {children}
        <View pointerEvents="none" style={glassBorder} />
      </View>
    );
  }

  if (visualStyle === 'glass') {
    return (
      <View style={style}>
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}>
          <BlurView
            blurTarget={Platform.OS === 'android' ? blurTarget ?? undefined : undefined}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={50}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
        </View>
        {children}
        <View pointerEvents="none" style={glassBorder} />
      </View>
    );
  }

  return <View style={[style, fallbackStyle]}>{children}</View>;
}

const styles = StyleSheet.create({
  glassBorder: { borderWidth: 1, borderColor: '#FFFFFF', borderRadius: 50 },
});
