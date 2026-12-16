import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BlurTargetView } from 'expo-blur';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CmsSectionView, getCategoryIconForPage, prefetchCategoryIcons } from '@/components/cms-section';
import {
  CategoryBackground,
  CategoryBackgroundPanel,
  getCategoryBackgroundConfig,
  type CategoryBackgroundConfig,
} from '@/components/category-background';
import ArrowLeftIAIcon from '@/components/icons/ArrowLeftIAicon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { PageThemeProvider, usePageTheme } from '@/context/page-theme-context';
import { useCategoryMenuStyleOverride } from '@/context/category-menu-style-context';
import { CmsPage, getCmsPage } from '@/services/cms';
import { resolvePageTheme, resolvePageThemeColors } from '@/services/cms-page-theme';
import { ScreenHeader } from '@/components/screen-header';
import { useTabBarScroll } from '@/hooks/use-tab-bar-scroll';
import { LinearGradient } from 'expo-linear-gradient';

export default function CmsPageScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [page, setPage] = useState<CmsPage | null>(null);
  const [categoriesPage, setCategoriesPage] = useState<CmsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const isCategoryPage = typeof slug === 'string' && /^categ-/i.test(slug);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    getCmsPage('landingPage', slug, {
      onRefresh: (nextPage) => {
        if (active) {
          prefetchCategoryIcons(nextPage);
          setPage(nextPage);
        }
      },
    })
      .then((nextPage) => {
        if (active) {
          prefetchCategoryIcons(nextPage);
          setPage(nextPage);
        }
      })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });

    if (/^categ-/i.test(slug)) {
      getCmsPage('categories', 'categorias', {
        onRefresh: (nextPage) => {
          if (active) {
            prefetchCategoryIcons(nextPage);
            setCategoriesPage(nextPage);
          }
        },
      })
        .then((nextPage) => {
          if (active) {
            prefetchCategoryIcons(nextPage);
            setCategoriesPage(nextPage);
          }
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
    };
  }, [slug]);

  const pageTheme = resolvePageTheme(page);
  const customColors = resolvePageThemeColors(page);
  const cmsCategoryBackground = getCategoryBackgroundConfig(page, isCategoryPage ? categoriesPage : undefined);
  const { temporaryCategoryMenuStyle } = useCategoryMenuStyleOverride();
  const categoryBackground = isCategoryPage && temporaryCategoryMenuStyle
    ? { ...cmsCategoryBackground, categoryMenuStyle: temporaryCategoryMenuStyle }
    : cmsCategoryBackground;
  const categoryPageIconUrl = isCategoryPage ? getCategoryIconForPage(categoriesPage, slug) : '';

  return (
    <PageThemeProvider theme={pageTheme} customColors={customColors}>
      <CmsPageContent
        page={page}
        slug={slug}
        loading={loading}
        error={error}
        isCategoryPage={isCategoryPage}
        categoryBackground={categoryBackground}
        categoryPageIconUrl={categoryPageIconUrl}
      />
    </PageThemeProvider>
  );
}

function isCategoryGroupSection(section: CmsPage['sections'][number]) {
  if (section.name !== 'CategoryAccordeon' && section.name !== 'CategoryTree') return false;

  const data = section.data ?? {};
  const directItems = Array.isArray(data.content) ? data.content : [];
  const shelves = Array.isArray(data.shelves) ? data.shelves : [];
  const items = directItems.length > 0
    ? directItems
    : shelves.flatMap((shelf) => {
        if (!shelf || typeof shelf !== 'object' || Array.isArray(shelf)) return [];
        const content = (shelf as Record<string, unknown>).content;
        return Array.isArray(content) ? content : [];
      });
  const categories = items.filter((item): item is Record<string, unknown> => (
    Boolean(item && typeof item === 'object' && !Array.isArray(item))
  ));
  const hasSubcategories = categories.some((category) => (
    Array.isArray(category.subcategories) && category.subcategories.length > 0
  ));

  return categories.length > 0 && (section.name === 'CategoryAccordeon' || hasSubcategories);
}

function CmsPageContent({ page, slug, loading, error, isCategoryPage, categoryBackground, categoryPageIconUrl }: { page: CmsPage | null; slug?: string; loading: boolean; error: boolean; isCategoryPage: boolean; categoryBackground: CategoryBackgroundConfig; categoryPageIconUrl: string }) {
  const router = useRouter();
  const pageTheme = usePageTheme();
  const theme = pageTheme.palette;
  const onScroll = useTabBarScroll();
  const surfaceBlurTarget = useRef<View | null>(null);
  const classicCategoryPage = isCategoryPage && categoryBackground.categoryMenuStyle === 'classic';
  const backgroundColors = isCategoryPage && !pageTheme.isDark
    ? categoryBackground.surfaceColors
    : [theme.background, theme.background, theme.background] as const;

  return (
    <View style={styles.container}>
      <BlurTargetView ref={surfaceBlurTarget} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LinearGradient
          colors={backgroundColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </BlurTargetView>
      {isCategoryPage ? (
        <CategoryBackground config={categoryBackground} fallbackBlurTarget={surfaceBlurTarget} style={styles.backgroundRoot}>
          <SafeAreaView style={styles.safeArea}>
            <ScreenHeader back={false} />
            <CategoryPageContent
              page={page}
              slug={slug}
              loading={loading}
              error={error}
              onScroll={onScroll}
              router={router}
              theme={theme}
              categoryBackground={categoryBackground}
              categoryPageIconUrl={categoryPageIconUrl}
              classicCategoryPage={classicCategoryPage}
            />
          </SafeAreaView>
        </CategoryBackground>
      ) : (
        <SafeAreaView style={styles.safeArea}>
          <ScreenHeader back />
          <CategoryPageContent
            page={page}
            slug={slug}
            loading={loading}
            error={error}
            onScroll={onScroll}
            router={router}
            theme={theme}
            categoryBackground={categoryBackground}
            categoryPageIconUrl={categoryPageIconUrl}
          />
        </SafeAreaView>
      )}
    </View>
  );
}

function CategoryPageContent({ page, slug, loading, error, onScroll, router, theme, categoryBackground, categoryPageIconUrl, classicCategoryPage = false }: {
  page: CmsPage | null;
  slug?: string;
  loading: boolean;
  error: boolean;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  router: ReturnType<typeof useRouter>;
  theme: ReturnType<typeof usePageTheme>['palette'];
  categoryBackground: CategoryBackgroundConfig;
  categoryPageIconUrl: string;
  classicCategoryPage?: boolean;
}) {
  const isCategoryPage = typeof slug === 'string' && /^categ-/i.test(slug);
  const firstCategoryGroupIndex = isCategoryPage
    ? page?.sections.findIndex(isCategoryGroupSection) ?? -1
    : -1;

  return (
    <CategoryBackgroundPanel style={[styles.pagePanel, classicCategoryPage && styles.pagePanelClassic]}>
      <Pressable onPress={() => router.back()} style={styles.hiddenBack}>
        <ArrowLeftIAIcon color={theme.text} size={16} />
        <ThemedText type="link">Voltar</ThemedText>
      </Pressable>
      <ScrollView onScroll={onScroll} scrollEventThrottle={16} contentContainerStyle={[styles.content, classicCategoryPage && styles.contentClassicCategoryPage]}>
        {!isCategoryPage && <ThemedText type="subtitle">{page?.name ?? slug}</ThemedText>}
        {loading && <ActivityIndicator color={theme.text} />}
        {error && <ThemedText style={styles.errorText}>Não foi possível carregar esta página.</ThemedText>}
        {!loading && !error && page?.sections.length === 0 && (
          <ThemedText themeColor="textSecondary">Nenhuma seção publicada nesta página.</ThemedText>
        )}
        {page?.sections.map((section, index) => (
          <CmsSectionView
            key={`${section.name}-${index}`}
            section={section}
            categoryPageSlug={isCategoryPage ? slug : undefined}
            categoryPageIconUrl={categoryPageIconUrl}
            categoryBackground={categoryBackground}
            showCategoryParentHeader={!isCategoryPage || index === firstCategoryGroupIndex}
          />
        ))}
      </ScrollView>
    </CategoryBackgroundPanel>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  backgroundRoot: { flex: 1 },
  safeArea: { flex: 1, padding: Spacing.four },
  pagePanel: { flex: 1 },
  pagePanelClassic: { marginHorizontal: -10, width: 'auto' },
  content: { gap: Spacing.three, paddingVertical: Spacing.three },
  contentClassicCategoryPage: { gap: 0, backgroundColor: 'transparent' },
  hiddenBack: { display: 'none' },
  errorText: { color: '#ed6560' },
});
