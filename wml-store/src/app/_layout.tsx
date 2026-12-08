import { Montserrat_300Light, Montserrat_400Regular, Montserrat_500Medium, Montserrat_600SemiBold, Montserrat_700Bold, useFonts } from '@expo-google-fonts/montserrat';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as RouterThemeProvider, usePathname, useRouter } from 'expo-router';
import { BlurTargetView } from 'expo-blur';
import { Alert, Linking, type View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DEFAULT_BOTTOM_TAB_SETTINGS } from '@/config/bottom-tab';
import { ThemePreferenceProvider, useAppTheme } from '@/context/theme-context';
import { CategoryMenuStyleProvider } from '@/context/category-menu-style-context';
import { TabBarContext } from '@/context/tab-bar-context';
import { getAccountSession, getVtexUserToken, subscribeAccountSessionExpired } from '@/services/auth';
import { getBottomTabSettings } from '@/services/bottom-tab-settings';
import { resolveDeepLink } from '@/services/deep-links';
import { addNotificationResponseListener, configureNotificationPresentation, getLastNotificationResponse, initializeNotifications, type NotificationResponse } from '@/services/notifications';
import { registerFirebaseAnalyticsProvider } from '@/services/firebase-analytics';
import { initializeTracking, screenNameForPath, trackEvent } from '@/services/telemetry';
import GlobalTabBar from '@/components/global-tab-bar';
import { useCallback, useEffect, useRef, useState } from 'react';

export default function TabLayout() {
  return <ThemePreferenceProvider><CategoryMenuStyleProvider><AppLayout /></CategoryMenuStyleProvider></ThemePreferenceProvider>;
}

function AppLayout() {
  const { colorScheme } = useAppTheme();
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);
  const [showOnCheckout, setShowOnCheckout] = useState(false);
  const [bottomTabSettings, setBottomTabSettings] = useState(DEFAULT_BOTTOM_TAB_SETTINGS);
  const bottomTabBlurTarget = useRef<View | null>(null);
  // Font loading must not block the first native frame or leave the dev client behind the splash.
  useFonts({
    Montserrat_300Light,
    Montserrat_400Regular,
    Montserrat_500Medium,
    Montserrat_600SemiBold,
    Montserrat_700Bold,
  });

  useEffect(() => {
    void Promise.all([getAccountSession(), getVtexUserToken()]);
  }, []);

  useEffect(() => {
    registerFirebaseAnalyticsProvider();
    void initializeTracking();
  }, []);

  useEffect(() => {
    void trackEvent({ name: 'screen_view', screen_name: screenNameForPath(pathname) });
  }, [pathname]);

  useEffect(() => {
    let mounted = true;
    void getBottomTabSettings().then((settings) => {
      if (mounted) setBottomTabSettings(settings);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <TabBarContext.Provider value={{ hidden, setHidden, showOnCheckout, setShowOnCheckout, bottomTabSettings, blurTarget: bottomTabBlurTarget }}>
      <RouterThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <StatusBar style={colorScheme === 'dark' ? 'light' : 'dark'} />
        <SessionExpiryBootstrap />
        <NotificationBootstrap />
        <BlurTargetView ref={bottomTabBlurTarget} style={{ flex: 1 }}>
          <Stack>
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="search" options={{ headerShown: false }} />
            <Stack.Screen name="assistant" options={{ headerShown: false }} />
            <Stack.Screen name="favorites" options={{ headerShown: false }} />
            <Stack.Screen name="account" options={{ headerShown: false }} />
            <Stack.Screen name="product/[productId]" options={{ headerShown: false }} />
            <Stack.Screen name="page/[slug]" options={{ headerShown: false }} />
            <Stack.Screen name="checkout" options={{ headerShown: false }} />
            <Stack.Screen name="privacy-policy" options={{ headerShown: false }} />
            <Stack.Screen name="coupons" options={{ headerShown: false }} />
            <Stack.Screen name="returns" options={{ headerShown: false }} />
            <Stack.Screen name="stores" options={{ headerShown: false }} />
            <Stack.Screen name="orders" options={{ headerShown: false }} />
            <Stack.Screen name="orders/[id]" options={{ headerShown: false }} />
          </Stack>
        </BlurTargetView>
        <GlobalTabBar />
      </RouterThemeProvider>
    </TabBarContext.Provider>
  );
}

function SessionExpiryBootstrap() {
  const router = useRouter();

  useEffect(() => subscribeAccountSessionExpired(() => {
    Alert.alert(
      'Sessão expirada',
      'Sua sessão expirou. Entre novamente para acessar os dados da sua conta.',
      [
        { text: 'Agora não', style: 'cancel' },
        { text: 'Entrar', onPress: () => router.replace('/account?view=access' as never) },
      ],
    );
  }), [router]);

  return null;
}

function getNotificationTarget(data: Record<string, unknown>) {
  for (const key of ['url', 'link', 'deepLink', 'route', 'path']) {
    const value = data[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }

  const slug = data.slug;
  return typeof slug === 'string' && slug.trim() ? `/page/${encodeURIComponent(slug.trim())}` : '';
}

function NotificationBootstrap() {
  const router = useRouter();
  const handledResponseIds = useRef(new Set<string>());
  const handleResponse = useCallback((response: NotificationResponse) => {
    const notificationId = response.notification.request.identifier;
    if (handledResponseIds.current.has(notificationId)) return;
    handledResponseIds.current.add(notificationId);

    const data = response.notification.request.content.data || {};
    const target = getNotificationTarget(data);
    if (!target) return;

    const resolution = resolveDeepLink(target);
    if (resolution.type === 'route') {
      router.push(resolution.route as never);
      return;
    }

    if (resolution.type === 'external' || /^(https?:|lojahr:)/i.test(target)) {
      void Linking.openURL(resolution.type === 'external' ? resolution.url : target);
      return;
    }

    const route = target.startsWith('/') ? target : `/${target}`;
    router.push(route as never);
  }, [router]);

  useEffect(() => {
    configureNotificationPresentation();
    void initializeNotifications().catch(() => {
      console.warn('[notifications] Falha ao inicializar notificações.');
    });

    const responseSubscription = addNotificationResponseListener(handleResponse);
    void getLastNotificationResponse()
      .then((response) => {
        if (response) handleResponse(response);
      })
      .catch(() => {
        console.warn('[notifications] Falha ao ler a última notificação.');
      });

    return () => responseSubscription?.remove();
  }, [handleResponse]);

  return null;
}
