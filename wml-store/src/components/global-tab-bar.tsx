import { usePathname, useRouter } from 'expo-router';
import { BlurView } from 'expo-blur';
import { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getBottomTabItems, withOpacity } from '@/config/bottom-tab';
import { Spacing } from '@/constants/theme';
import { useTabBar } from '@/context/tab-bar-context';
import BottomTabSurface from './bottom-tab-surface';
import { CartCountBadge, useCartItemCount } from './cart-icon-button';
import CategoryGridIcon from './icons/CategoryGridIcon';
import HeartIcon from './icons/HeartIcon';
import HomeIcon from './icons/HomeIcon';
import ShoppingBagIcon from './icons/ShoppingBagIcon';
import UserIcon from './icons/UserIcon';
import { ThemedText } from './themed-text';

export default function GlobalTabBar() {
  const pathname = usePathname();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { hidden, setHidden, showOnCheckout, bottomTabSettings, blurTarget } = useTabBar();
  const items = getBottomTabItems(bottomTabSettings);
  const glassAppearance = !hidden && bottomTabSettings.visualStyle === 'glass';
  const cartCount = useCartItemCount();
  // The assistant owns the full bottom area for its composer. Rendering the
  // global bar there would overlap the input even when the screen requests it
  // to be hidden through TabBarContext.
  const excluded = (pathname.startsWith('/checkout') && !showOnCheckout)
    || pathname.startsWith('/product/')
    || pathname.startsWith('/assistant');

  useEffect(() => setHidden(false), [pathname, setHidden]);
  if (excluded) return null;

  return (
    <View style={[styles.outer, { paddingBottom: Math.max(insets.bottom, Spacing.two) }, hidden && styles.hidden]}>
      <BottomTabSurface
        visualStyle={hidden ? 'standard' : bottomTabSettings.visualStyle}
        style={[
          styles.inner,
          {
            borderColor: glassAppearance ? 'transparent' : bottomTabSettings.borderColor,
            borderWidth: glassAppearance ? 0 : bottomTabSettings.borderWidth,
          },
        ]}
        fallbackStyle={{ backgroundColor: withOpacity(bottomTabSettings.backgroundColor, bottomTabSettings.backgroundOpacity) }}
        blurTarget={blurTarget}>
        {items.map((item) => {
          const active = item.path === '/(tabs)' ? pathname === '/' || pathname === '/(tabs)' : pathname.startsWith(item.path);
          const iconColor = glassAppearance
            ? glassReadableColor(active ? bottomTabSettings.activeIconColor : bottomTabSettings.inactiveIconColor, active ? '#0A0A0A' : '#555555')
            : active ? bottomTabSettings.activeIconColor : bottomTabSettings.inactiveIconColor;
          const textColor = glassAppearance
            ? glassReadableColor(active ? bottomTabSettings.activeTextColor : bottomTabSettings.inactiveTextColor, active ? '#0A0A0A' : '#555555')
            : active ? bottomTabSettings.activeTextColor : bottomTabSettings.inactiveTextColor;
          const activeBackgroundColor = bottomTabSettings.activeBackgroundColor;
          const activeBackgroundOpacity = glassAppearance && isWhiteColor(activeBackgroundColor)
            ? Math.max(bottomTabSettings.activeBackgroundOpacity, 0.35)
            : bottomTabSettings.activeBackgroundOpacity;
          return (
            <Pressable key={item.path} onPress={() => router.push(item.path)} style={styles.tabButton}>
              <View style={[
                styles.tabButtonView,
                active && styles.selected,
                active && glassAppearance && styles.glassSelected,
                active && !glassAppearance && { backgroundColor: withOpacity(activeBackgroundColor, activeBackgroundOpacity) },
              ]}>
                {active && glassAppearance && (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.selectedGlassClip]}>
                    {Platform.OS === 'web'
                      ? <View style={[StyleSheet.absoluteFill, { backgroundColor: withOpacity(activeBackgroundColor, activeBackgroundOpacity), ...({ backdropFilter: 'blur(10px)', WebkitBackdropFilter: 'blur(10px)' } as unknown as ViewStyle) }]} />
                      : <BlurView
                          blurTarget={Platform.OS === 'android' ? blurTarget ?? undefined : undefined}
                          blurMethod="dimezisBlurViewSdk31Plus"
                          intensity={50}
                          tint="light"
                          style={StyleSheet.absoluteFill}
                        />}
                    {Platform.OS !== 'web' && <View style={[StyleSheet.absoluteFill, { backgroundColor: withOpacity(activeBackgroundColor, activeBackgroundOpacity) }]} />}
                  </View>
                )}
                {active && glassAppearance && (
                  <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.selectedGlassBorder]} />
                )}
                {item.icon === 'home' && <HomeIcon color={iconColor} size={20} />}
                {item.icon === 'category' && <CategoryGridIcon color={iconColor} size={20} />}
                {item.icon === 'favorite' && <HeartIcon color={iconColor} size={23} />}
                {item.icon === 'bag' && <View style={styles.bagIcon}><ShoppingBagIcon color={iconColor} size={20} /><CartCountBadge count={cartCount} variant="bottomTab" backgroundColor={bottomTabSettings.badgeBackgroundColor} textColor={bottomTabSettings.badgeTextColor} /></View>}
                {item.icon === 'account' && <UserIcon color={iconColor} size={20} />}
                <ThemedText numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} allowFontScaling={false} style={[styles.label, { color: textColor }]}>{item.label}</ThemedText>
              </View>
            </Pressable>
          );
        })}
      </BottomTabSurface>
    </View>
  );
}

function glassReadableColor(color: string, fallback: string) {
  return isWhiteColor(color)
    ? fallback
    : color;
}

function isWhiteColor(color: string) {
  const normalized = color.trim().toLowerCase();
  return normalized === '#fff' || normalized === '#ffffff';
}

const styles = StyleSheet.create({
  outer: { position: 'absolute', left:0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: Spacing.three },
  inner: { width: '100%', maxWidth: 520, flexDirection: 'row', paddingVertical: 5, paddingHorizontal: 5, borderRadius: 50, shadowColor: '#0a0a0a', shadowOpacity: 0.22, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 8 },
  tabButton: { flex: 1, minWidth: 0 },
  tabButtonView: { width: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  selected: { borderRadius: 22 },
  glassSelected: { overflow: 'hidden' },
  selectedGlassClip: { borderRadius: 22, overflow: 'hidden' },
  selectedGlassBorder: { borderRadius: 22, borderWidth: 1, borderColor: '#FFFFFF' },
  label: { width: '100%', flexShrink: 1, textAlign: 'center', fontSize: 9, lineHeight: 12, marginTop: 1 },
  bagIcon: { width: 22, height: 22, position: 'relative', alignItems: 'center', justifyContent: 'center' },
  hidden: { display: 'none' },
});
