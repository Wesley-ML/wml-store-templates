import { CmsSectionView, prefetchCategoryIcons } from '@/components/cms-section';
import {
  CategoryBackground,
  CategoryBackgroundPanel,
  getCategoryBackgroundConfig,
  type CategoryBackgroundConfig,
} from '@/components/category-background';
import { BlurTargetView, BlurView } from 'expo-blur';
import { CategoryMenuStyleToggle } from '@/components/category-menu-style-toggle';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { PageThemeProvider, usePageTheme } from '@/context/page-theme-context';
import { useCategoryMenuStyleOverride } from '@/context/category-menu-style-context';
import { useTabBarScroll } from '@/hooks/use-tab-bar-scroll';
import { useTheme } from '@/hooks/use-theme';
import { CmsPage, getCmsPage } from '@/services/cms';
import { resolvePageTheme, resolvePageThemeColors } from '@/services/cms-page-theme';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function CategoriesScreen() {
  const [cmsPage, setCmsPage] = useState<CmsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    getCmsPage('categories', 'categorias', {
      onRefresh: (page) => {
        if (active) {
          prefetchCategoryIcons(page);
          setCmsPage(page);
        }
      },
    })
      .then((page) => {
        if (active) {
          prefetchCategoryIcons(page);
          setCmsPage(page);
        }
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });

    return () => {
      active = false;
    };
  }, []);

  const pageTheme = resolvePageTheme(cmsPage);
  const customColors = resolvePageThemeColors(cmsPage);
  const cmsCategoryBackground = getCategoryBackgroundConfig(cmsPage);
  const { temporaryCategoryMenuStyle, setTemporaryCategoryMenuStyle } = useCategoryMenuStyleOverride();
  const effectiveMenuStyle = temporaryCategoryMenuStyle ?? cmsCategoryBackground.categoryMenuStyle;
  const categoryBackground = effectiveMenuStyle === cmsCategoryBackground.categoryMenuStyle
    ? cmsCategoryBackground
    : { ...cmsCategoryBackground, categoryMenuStyle: effectiveMenuStyle };
  const toggleCategoryMenuStyle = () => {
    setTemporaryCategoryMenuStyle(effectiveMenuStyle === 'classic' ? 'imageBackground' : 'classic');
  };

  return (
    <PageThemeProvider theme={pageTheme} customColors={customColors}>
      <CategoriesScreenContent
        cmsPage={cmsPage}
        loading={loading}
        error={error}
        categoryBackground={categoryBackground}
        onToggleMenuStyle={toggleCategoryMenuStyle}
      />
    </PageThemeProvider>
  );
}

function CategoriesScreenContent({
  cmsPage,
  loading,
  error,
  categoryBackground,
  onToggleMenuStyle,
}: {
  cmsPage: CmsPage | null;
  loading: boolean;
  error: boolean;
  categoryBackground: CategoryBackgroundConfig;
  onToggleMenuStyle: () => void;
}) {
  const onScroll = useTabBarScroll();
  const pageTheme = usePageTheme();
  const theme = useTheme();
  const surfaceBlurTarget = useRef<View | null>(null);
  const dark = pageTheme.isDark;
  const classicStyle = categoryBackground.categoryMenuStyle === 'classic';
  const categorySections = cmsPage?.sections.map((section, index) => (
    <CmsSectionView
      key={`${section.name}-${index}`}
      section={section}
      isCategoryScreen
      categoryBackground={categoryBackground}
    />
  ));
  const categoryContent = (
    <ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      contentContainerStyle={classicStyle ? styles.contentClassic : styles.content}>
      {loading && <ThemedText themeColor="textSecondary">Carregando categorias...</ThemedText>}
      {error && <ThemedText style={styles.errorText}>Nao foi possivel carregar as categorias.</ThemedText>}
      {!loading && !error && cmsPage?.sections.length === 0 && (
        <ThemedText themeColor="textSecondary">Nenhuma secao publicada foi encontrada.</ThemedText>
      )}
      {categorySections}
    </ScrollView>
  );

  return (
    <View style={[styles.container, styles.gradientFill]}>
      <BlurTargetView ref={surfaceBlurTarget} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={dark
            ? [theme.background, theme.background, theme.background]
            : categoryBackground.surfaceColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </BlurTargetView>
      <CategoryBackground
        config={categoryBackground}
        fallbackBlurTarget={surfaceBlurTarget}
        style={styles.backgroundRoot}>
        <View style={styles.backgroundOverlay}>
          <SafeAreaView style={[styles.safeArea, classicStyle && styles.safeAreaClassic]}>
            <View style={styles.headerSurface}>
              <ScreenHeader
                back={false}
                cartRightInset
                leftAccessory={(
                  <CategoryMenuStyleToggle
                    value={categoryBackground.categoryMenuStyle}
                    onToggle={onToggleMenuStyle}
                  />
                )}
              />
            </View>
            {classicStyle ? (
              <BlurView
                intensity={24}
                tint={dark ? 'dark' : 'light'}
                style={[styles.glassPanelClassic, { backgroundColor: theme.backgroundElement }, dark && { borderColor: theme.border }]}>
                {categoryContent}
              </BlurView>
            ) : (
              <CategoryBackgroundPanel style={[styles.glassPanel, dark && { borderColor: theme.border }]}>
                {categoryContent}
              </CategoryBackgroundPanel>
            )}
          </SafeAreaView>
        </View>
      </CategoryBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'transparent' },
  backgroundRoot: { flex: 1 },
  backgroundOverlay: { flex: 1, backgroundColor: 'rgba(235, 235, 235, 0)' },
  safeArea: { flex: 1, paddingHorizontal: 0, paddingVertical: 0 },
  safeAreaClassic: { paddingHorizontal: 0, paddingVertical: 0 },
  headerSurface: { marginHorizontal: 0, paddingHorizontal: 0, backgroundColor: 'transparent' },
  glassPanel: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 0,
    borderWidth: 0,
    marginTop: 10,
    marginHorizontal: 0,
    backgroundColor: 'transparent',
  },
  glassPanelClassic: {
    flex: 1,
    overflow: 'hidden',
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 10,
    marginHorizontal: 0,
    borderColor: 'rgba(255, 255, 255, 1)',
    boxShadow: '0px 0px 10px 1px rgba(0, 0, 0, 0)',
  },
  gradientFill: { flex: 1 },
  content: { gap: Spacing.three, paddingTop: 0, paddingHorizontal: 0, paddingBottom: 100 },
  contentClassic: { gap: Spacing.three, paddingTop: 12, paddingHorizontal: 0, paddingBottom: 100 },
  errorText: { color: '#ed6560' },
});
