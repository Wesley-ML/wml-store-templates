import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View, type ViewToken } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import ArrowLeftIAIcon from '@/components/icons/ArrowLeftIAicon';
import { CmsSectionView } from '@/components/cms-section';
import MicrophoneIcon from '@/components/icons/MicrophoneIcon';
import SearchIcon from '@/components/icons/SearchIcon';
import { FilterGlyph, ProductFilterModal } from '@/components/product-filter-modal';
import { ProductGridSkeleton } from '@/components/product-grid-skeleton';
import { ProductGridRowView, buildProductGridRows, type ProductGridRow } from '@/components/product-plp-grid';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { getPageThemePalette } from '@/constants/page-theme';
import { Fonts, Spacing } from '@/constants/theme';
import { PageThemeProvider } from '@/context/page-theme-context';
import { useAppTheme } from '@/context/theme-context';
import { useTabBarScroll } from '@/hooks/use-tab-bar-scroll';
import { subscribeAccountSession } from '@/services/auth';
import { DEFAULT_SEARCH_SORT, getSearchSuggestions, resolveCategoryFacets, searchCatalogProductListing, searchProductListing, searchSmartProductListing, type CatalogFacet, type Product, type SearchSuggestion, type SelectedFacet, type SmartSearchSource } from '@/services/catalog';
import { parseCmsRouteFacets } from '@/services/cms-actions';
import { getCmsPage, type CmsPage } from '@/services/cms';
import { resolvePageTheme, resolvePageThemeColors } from '@/services/cms-page-theme';
import { isFavorite } from '@/services/favorites';
import { clearRecentSearches as clearStoredRecentSearches, getRecentSearches, removeRecentSearch, saveRecentSearch } from '@/services/recent-searches';
import { rememberRecentlyViewedProduct } from '@/services/recently-viewed-products';
import { getSearchShelfModeForVisit, type SearchShelfMode } from '@/services/search-shelf-mode';
import { trackEvent } from '@/services/telemetry';
import { abortSpeechRecognition, isSpeechRecognitionAvailable, isSpeechRecognitionModuleInstalled, requestSpeechRecognitionPermissions, startSpeechRecognition, stopSpeechRecognition, subscribeSpeechRecognitionEvent, type VoiceRecognitionErrorEvent, type VoiceRecognitionResultEvent } from '@/services/speech-recognition';

function paramText(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function cmsSearchTermItems(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return value.split(/[,;\n]/);
  if (!value || typeof value !== 'object') return [];

  const data = value as Record<string, unknown>;
  return cmsSearchTermItems(data.terms ?? data.items ?? data.popularSearchTerms);
}

function readCmsPopularSearchTerms(page: CmsPage | null): string[] | null {
  if (!page) return null;

  const rawPage = page as Record<string, unknown>;
  const sources = [rawPage, ...Object.values(rawPage).filter((value): value is Record<string, unknown> => (
    Boolean(value && typeof value === 'object' && !Array.isArray(value))
  ))];

  for (const source of sources) {
    if (!Object.prototype.hasOwnProperty.call(source, 'popularSearchTerms')) continue;

    const terms = cmsSearchTermItems(source.popularSearchTerms);
    const seen = new Set<string>();

    return terms.flatMap((item) => {
      const term = typeof item === 'string'
        ? item.trim()
        : item && typeof item === 'object'
          ? String((item as Record<string, unknown>).term ?? (item as Record<string, unknown>).value ?? '').trim()
          : '';
      const identity = term.toLowerCase();
      if (!term || seen.has(identity)) return [];
      seen.add(identity);
      return [term];
    });
  }

  return null;
}

function facetIdentity(facet: SelectedFacet) {
  return `${facet.key.trim().toLowerCase()}:${facet.value.trim().toLowerCase()}`;
}

function mergeFacets(...groups: SelectedFacet[][]) {
  return Array.from(new Map(groups.flat().map((facet) => [facetIdentity(facet), facet])).values());
}

function isCategoryFacet(facet: SelectedFacet) {
  const key = facet.key.toLowerCase();
  return key === 'c' || /^category-\d+$/.test(key);
}

function collectionTitleFromProducts(products: Product[], facets: SelectedFacet[]) {
  const collectionId = facets
    .find((facet) => facet.key.trim().toLowerCase() === 'productclusterids')
    ?.value.trim();
  if (!collectionId) return '';

  const clusters = products.flatMap((product) => {
    const rawClusters = product.raw?.productClusters;
    if (Array.isArray(rawClusters)) {
      return rawClusters.flatMap((cluster) => {
        if (!cluster || typeof cluster !== 'object') return [];
        const value = cluster as Record<string, unknown>;
        const id = String(value.id ?? value.Id ?? '').trim();
        const name = String(value.name ?? value.Name ?? '').trim();
        return id && name ? [{ id, name }] : [];
      });
    }

    if (rawClusters && typeof rawClusters === 'object') {
      return Object.entries(rawClusters as Record<string, unknown>).flatMap(([id, name]) => {
        const value = String(name ?? '').trim();
        return id && value ? [{ id, name: value }] : [];
      });
    }

    return [];
  });

  return clusters.find((cluster) => cluster.id === collectionId)?.name ?? '';
}

const SEARCH_CMS_DOCUMENT = 'buscar';
const DEFAULT_POPULAR_SEARCH_TERMS = ['biquíni', 'calcinha', 'legging'];

function replaceResolvedCategoryValues(contextFacets: SelectedFacet[], resolvedFacets: SelectedFacet[]) {
  const resolvedCategories = resolvedFacets.filter(isCategoryFacet);
  let categoryIndex = 0;
  return contextFacets.map((facet) => {
    if (!isCategoryFacet(facet)) return facet;
    const resolved = resolvedCategories[categoryIndex];
    categoryIndex += 1;
    return resolved ? { ...facet, value: resolved.value } : facet;
  });
}

type ListingResolution = {
  query: string;
  facets: SelectedFacet[];
  source: SmartSearchSource;
};

export default function SearchScreen() {
  const router = useRouter();
  const isSearchFocused = useIsFocused();
  const { colorScheme } = useAppTheme();
  const onScroll = useTabBarScroll();
  const { q, facets: facetsParam, sort: sortParam, title: titleParam, collectionCatalogTitle: collectionCatalogTitleParam } = useLocalSearchParams<{ q?: string; facets?: string; sort?: string; title?: string; collectionCatalogTitle?: string }>();
  const initialQuery = paramText(q).trim();
  const initialFacets = parseCmsRouteFacets(paramText(facetsParam));
  const initialSort = paramText(sortParam) || (initialQuery ? DEFAULT_SEARCH_SORT : 'score:desc');
  const configuredTitle = paramText(collectionCatalogTitleParam).trim() || paramText(titleParam).trim();
  const initialTitle = configuredTitle;
  const initialHasListingContext = Boolean(initialQuery || initialFacets.length > 0 || initialTitle);
  const [term, setTerm] = useState(initialQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [searchFieldFocused, setSearchFieldFocused] = useState(false);
  const [activeQuery, setActiveQuery] = useState(initialQuery);
  const [searchOpen, setSearchOpen] = useState(!initialHasListingContext);
  const [products, setProducts] = useState<Product[]>([]);
  const [facets, setFacets] = useState<CatalogFacet[]>([]);
  // Facets coming from the route identify the page's scope. They must survive
  // clearing shopper-selected filters (for example, a category landing page).
  const [contextFacets, setContextFacets] = useState<SelectedFacet[]>(initialFacets);
  const [selectedFacets, setSelectedFacets] = useState<SelectedFacet[]>([]);
  const [resultCount, setResultCount] = useState(0);
  const [loading, setLoading] = useState(Boolean(initialQuery || initialFacets.length));
  const [loadingMore, setLoadingMore] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sort, setSort] = useState(initialSort);
  const [listingTitle, setListingTitle] = useState(initialTitle);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [cmsPopularTerms, setCmsPopularTerms] = useState<string[] | null>(null);
  const [searchCmsPage, setSearchCmsPage] = useState<CmsPage | null>(null);
  const [searchCmsLoaded, setSearchCmsLoaded] = useState(false);
  const [searchShelfMode, setSearchShelfMode] = useState<SearchShelfMode>('recently-viewed');
  const shelfModeSelectedForFocusRef = useRef(false);
  const [listingResolution, setListingResolution] = useState<ListingResolution | null>(null);
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isStartingVoiceSearch, setIsStartingVoiceSearch] = useState(false);

  const activeFacets = mergeFacets(contextFacets, selectedFacets);
  const facetSignature = JSON.stringify(selectedFacets);
  const productRows = useMemo(() => buildProductGridRows(products), [products]);
  const plpTrackingKey = `${activeQuery.trim().toLowerCase()}|${JSON.stringify(activeFacets.map(facetIdentity))}|${sort}`;
  const plpTrackingContextRef = useRef({ key: '', enabled: false });
  const trackedPlpKeyRef = useRef<string | null>(null);
  const plpViewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 300 }).current;
  plpTrackingContextRef.current = {
    key: plpTrackingKey,
    enabled: Boolean((activeQuery || activeFacets.length > 0) && listingResolution && !loading && products.length > 0),
  };
  if (!plpTrackingContextRef.current.enabled) trackedPlpKeyRef.current = null;
  const onPlpViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken<ProductGridRow>[] }) => {
    const context = plpTrackingContextRef.current;
    if (!context.enabled || trackedPlpKeyRef.current === context.key) return;

    const firstVisibleRow = viewableItems
      .filter((token) => token.isViewable && token.index !== null && token.item.products.length > 0)
      .sort((left, right) => (left.index ?? Number.MAX_SAFE_INTEGER) - (right.index ?? Number.MAX_SAFE_INTEGER))[0];
    const firstVisibleProduct = firstVisibleRow?.item.products[0];
    if (!firstVisibleProduct?.id) return;

    trackedPlpKeyRef.current = context.key;
    void rememberRecentlyViewedProduct(firstVisibleProduct.id, 'plp');
  }).current;
  const popularTerms = cmsPopularTerms?.length ? cmsPopularTerms : DEFAULT_POPULAR_SEARCH_TERMS;
  const showSearchCms = searchOpen && !activeQuery && activeFacets.length === 0;
  useEffect(() => {
    if (!isSearchFocused) {
      shelfModeSelectedForFocusRef.current = false;
      return;
    }
    if (!showSearchCms || shelfModeSelectedForFocusRef.current) return;

    shelfModeSelectedForFocusRef.current = true;
    let active = true;
    void getSearchShelfModeForVisit().then((mode) => {
      if (active) setSearchShelfMode(mode);
    });
    return () => { active = false; };
  }, [isSearchFocused, showSearchCms]);

  const isCollectionListing = activeFacets.some((facet) => facet.key.trim().toLowerCase() === 'productclusterids');
  const displayListingTitle = listingTitle || activeQuery || (isCollectionListing && loading ? '' : 'Produtos');
  const showRecentSearches = searchOpen && searchFieldFocused && !term.trim() && recentSearches.length > 0;
  const handleFavoriteChange = useCallback((product: Product, favorite: boolean) => {
    setFavoriteIds((current) => favorite
      ? Array.from(new Set([...current, product.id]))
      : current.filter((id) => id !== product.id));
  }, []);
  const handleScrollBeginDrag = useCallback(() => {
    setSearchFieldFocused(false);
  }, []);
  const rememberSearchTerm = useCallback((value: string) => {
    void saveRecentSearch(value).then(setRecentSearches).catch(() => undefined);
  }, []);
  const clearSearchHistory = useCallback(() => {
    void clearStoredRecentSearches().then(() => setRecentSearches([])).catch(() => undefined);
  }, []);
  const removeSearchHistoryTerm = useCallback((value: string) => {
    void removeRecentSearch(value).then(setRecentSearches).catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    getRecentSearches().then((searches) => { if (active) setRecentSearches(searches); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const unsubscribe = subscribeAccountSession((session) => {
      if (!session?.email) setFavoriteIds([]);
    });
    return () => { unsubscribe(); };
  }, []);

  useEffect(() => {
    const nextQuery = paramText(q).trim();
    const nextFacets = parseCmsRouteFacets(paramText(facetsParam));
    const nextTitle = paramText(collectionCatalogTitleParam).trim() || paramText(titleParam).trim();
    setTerm(nextQuery);
    setActiveQuery(nextQuery);
    const nextSearchOpen = !(nextQuery || nextFacets.length > 0 || nextTitle);
    setSearchOpen(nextSearchOpen);
    setSearchFieldFocused(false);
    setContextFacets(nextFacets);
    setSelectedFacets([]);
    setSort(paramText(sortParam) || (nextQuery ? DEFAULT_SEARCH_SORT : 'score:desc'));
    setListingTitle(nextTitle);
    setSuggestions([]);
    setListingResolution(null);
  }, [collectionCatalogTitleParam, facetsParam, q, sortParam, titleParam]);

  useEffect(() => {
    const value = term.trim();
    if (!searchOpen || value.length < 2 || value === activeQuery) {
      setSuggestions([]);
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      getSearchSuggestions(value)
        .then((items) => { if (active) setSuggestions(items); })
        .catch(() => { if (active) setSuggestions([]); });
    }, 220);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activeQuery, searchOpen, term]);

  useEffect(() => {
    let active = true;
    getCmsPage('search', SEARCH_CMS_DOCUMENT, {
      forceRefresh: true,
    })
      .then((page) => {
        if (!active) return;
        setSearchCmsPage(page);
        setCmsPopularTerms(readCmsPopularSearchTerms(page));
        setSearchCmsLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setSearchCmsPage(null);
        setCmsPopularTerms(null);
        setSearchCmsLoaded(true);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const startSubscription = subscribeSpeechRecognitionEvent('start', () => {
      setIsListening(true);
      setMessage(null);
    });
    const endSubscription = subscribeSpeechRecognitionEvent('end', () => {
      setIsListening(false);
    });
    const resultSubscription = subscribeSpeechRecognitionEvent('result', (event: VoiceRecognitionResultEvent) => {
      const value = event.results[0]?.transcript?.trim() ?? '';
      if (!value) return;

      setTerm(value);
      if (event.isFinal) searchFor(value);
    });
    const errorSubscription = subscribeSpeechRecognitionEvent('error', (event: VoiceRecognitionErrorEvent) => {
      setIsListening(false);
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech') {
        setMessage('Não identificamos sua voz. Tente falar novamente.');
        return;
      }
      if (event.error === 'not-allowed') {
        setMessage('Permita o acesso ao microfone para usar a busca por voz.');
        return;
      }
      setMessage('A busca por voz não está disponível neste dispositivo.');
    });

    return () => {
      startSubscription?.remove();
      endSubscription?.remove();
      resultSubscription?.remove();
      errorSubscription?.remove();
      abortSpeechRecognition();
    };
  }, []);

  useEffect(() => {
    const value = term.trim();
    if (isListening || value === activeQuery) return;
    const timer = setTimeout(() => {
      setContextFacets([]);
      setSelectedFacets([]);
      setSort(DEFAULT_SEARCH_SORT);
      setListingTitle('');
      setActiveQuery(value);
      setListingResolution(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [activeQuery, isListening, term]);

  useEffect(() => {
    if (!activeQuery && activeFacets.length === 0) {
      setProducts([]);
      setFacets([]);
      setResultCount(0);
      setListingResolution(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setMessage(null);
    setListingResolution(null);
    async function loadListing() {
      let requestFacets = activeFacets;
      let listing = await searchSmartProductListing({ query: activeQuery, facets: requestFacets, count: 48, sort });

      if (listing.recordsFiltered === 0 && listing.products.length === 0) {
        const resolvedFacets = await resolveCategoryFacets(requestFacets);
        if (JSON.stringify(resolvedFacets) !== JSON.stringify(requestFacets)) {
          requestFacets = resolvedFacets;
          listing = await searchSmartProductListing({ query: activeQuery, facets: requestFacets, count: 48, sort });
          if (active) {
            setContextFacets((current) => replaceResolvedCategoryValues(current, resolvedFacets));
            setSelectedFacets(resolvedFacets);
          }
        }
      }

      if (!active) return;
      setProducts(listing.products);
      setResultCount(listing.recordsFiltered);
      setFacets(listing.facets);
      setListingResolution({ query: listing.resolvedQuery, facets: listing.resolvedFacets, source: listing.source });
      if (!configuredTitle) {
        const collectionTitle = collectionTitleFromProducts(listing.products, mergeFacets(requestFacets, listing.resolvedFacets));
        if (collectionTitle) setListingTitle(collectionTitle);
      }
      const saved = await Promise.all(listing.products.map(async (product) => (await isFavorite(product.id) ? product.id : null)));
      if (active) setFavoriteIds(saved.filter((id): id is string => Boolean(id)));
    }

    loadListing()
      .catch(() => {
        if (!active) return;
        setMessage('Não foi possível consultar os produtos agora.');
        setProducts([]);
        setResultCount(0);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [activeQuery, configuredTitle, contextFacets, facetSignature, sort]);

  function searchFor(query: string) {
    const value = query.trim();
    if (!value) {
      clearSearch();
      return;
    }
    rememberSearchTerm(value);
    void trackEvent({ name: 'search', search_length: value.length });
    setContextFacets([]);
    setSelectedFacets([]);
    setSort(DEFAULT_SEARCH_SORT);
    setListingTitle('');
    setActiveQuery(value);
    setSuggestions([]);
    setListingResolution(null);
    setSearchOpen(false);
    setSearchFieldFocused(false);
  }

  function search() {
    searchFor(term);
  }

  async function toggleVoiceSearch() {
    if (isListening) {
      stopSpeechRecognition();
      return;
    }
    if (isStartingVoiceSearch) return;

    setIsStartingVoiceSearch(true);
    setMessage(null);
    try {
      if (!isSpeechRecognitionModuleInstalled()) {
        setMessage('A busca por voz precisa de uma nova versão do aplicativo. Gere uma nova development build.');
        return;
      }
      if (!isSpeechRecognitionAvailable()) {
        setMessage('A busca por voz não está disponível neste dispositivo.');
        return;
      }

      const permission = await requestSpeechRecognitionPermissions();
      if (!permission?.granted) {
        setMessage('Permita o acesso ao microfone para usar a busca por voz.');
        return;
      }

      startSpeechRecognition({
        lang: 'pt-BR',
        interimResults: true,
        continuous: false,
        maxAlternatives: 1,
        contextualStrings: ['biquíni', 'maiô', 'top', 'legging', 'jaqueta', 'short', 'macacão', 'calça', 'bermuda', 'adapt'],
      });
    } catch {
      setIsListening(false);
      setMessage('Não foi possível iniciar a busca por voz.');
    } finally {
      setIsStartingVoiceSearch(false);
    }
  }

  function clearSearch() {
    if (isListening) {
      abortSpeechRecognition();
    }
    setTerm('');
    setSelectedFacets([]);
    setSort(DEFAULT_SEARCH_SORT);
    setListingTitle('');
    setActiveQuery('');
    setMessage(null);
    setSuggestions([]);
    setListingResolution(null);
  }

  function openPopular(value: string) {
    rememberSearchTerm(value);
    setTerm(value);
    setContextFacets([]);
    setSelectedFacets([]);
    setSort(DEFAULT_SEARCH_SORT);
    setListingTitle('');
    setActiveQuery(value);
    setSuggestions([]);
    setListingResolution(null);
    setSearchOpen(false);
    setSearchFieldFocused(false);
  }

  function selectSuggestion(value: string) {
    rememberSearchTerm(value);
    setTerm(value);
    setContextFacets([]);
    setSelectedFacets([]);
    setSort(DEFAULT_SEARCH_SORT);
    setListingTitle('');
    setActiveQuery(value);
    setSuggestions([]);
    setListingResolution(null);
    setSearchOpen(false);
    setSearchFieldFocused(false);
  }

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || products.length >= resultCount) return;
    setLoadingMore(true);
    try {
      const nextPage = Math.floor(products.length / 48) + 1;
      const resolution = listingResolution ?? { query: activeQuery, facets: mergeFacets(contextFacets, selectedFacets), source: 'intelligent' as const };
      const listing = resolution.source === 'catalog-fulltext'
        ? await searchCatalogProductListing({ query: resolution.query, facets: resolution.facets, count: 48, page: nextPage, sort })
        : await searchProductListing({ query: resolution.query, facets: resolution.facets, count: 48, page: nextPage, sort });
      const newProducts = listing.products.filter((product) => !products.some((current) => current.id === product.id));
      setProducts((current) => [...current, ...newProducts]);
      const saved = await Promise.all(newProducts.map(async (product) => (await isFavorite(product.id) ? product.id : null)));
      setFavoriteIds((current) => Array.from(new Set([...current, ...saved.filter((id): id is string => Boolean(id))])));
    } finally {
      setLoadingMore(false);
    }
  }, [activeQuery, contextFacets, listingResolution, loading, loadingMore, products, resultCount, selectedFacets, sort]);

  const renderProductRow = useCallback(({ item }: { item: ProductGridRow }) => (
    <ProductGridRowView
      row={item}
      favoriteIds={favoriteIds}
      onFavoriteChange={handleFavoriteChange}
    />
  ), [favoriteIds, handleFavoriteChange]);
  const handleEndReached = useCallback(() => { void loadMore(); }, [loadMore]);
  const keyExtractor = useCallback((item: ProductGridRow) => item.key, []);
  const searchPageTheme = resolvePageTheme(searchCmsPage);
  const searchPageThemeColors = resolvePageThemeColors(searchCmsPage);
  const pagePalette = getPageThemePalette(searchPageTheme, colorScheme, searchPageThemeColors);
  const hasCustomPageTheme = searchPageTheme !== 'default';

  return (
    <PageThemeProvider theme={searchPageTheme} customColors={searchPageThemeColors}>
    <ThemedView style={[styles.container, hasCustomPageTheme && { backgroundColor: pagePalette.background }]}>
      <SafeAreaView style={styles.safeArea}>
        {searchOpen ? (
          <View style={[styles.searchHeader, hasCustomPageTheme && { backgroundColor: pagePalette.background, borderBottomColor: pagePalette.border }]}>
            <Pressable accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.backButton}>
              <ArrowLeftIAIcon color={hasCustomPageTheme ? pagePalette.text : '#4b4743'} size={19} />
            </Pressable>
            <View style={[styles.searchInputWrap, hasCustomPageTheme && { backgroundColor: pagePalette.inputBackground }]}>
              <SearchIcon size={17} color={hasCustomPageTheme ? pagePalette.textSecondary : '#8b8782'} />
              <TextInput value={term} onChangeText={setTerm} onFocus={() => setSearchFieldFocused(true)} onBlur={() => setSearchFieldFocused(false)} onSubmitEditing={search} placeholder={isListening ? 'Ouvindo...' : 'O que você procura?'} placeholderTextColor={pagePalette.textSecondary} returnKeyType="search" style={[styles.searchInput, hasCustomPageTheme && { color: pagePalette.text }]} />
              {!!term && <Pressable accessibilityLabel="Limpar busca" onPress={clearSearch} style={styles.clearButton}><ThemedText style={styles.clearText}>✕</ThemedText></Pressable>}
            </View>
            <Pressable
              accessibilityLabel={isListening ? 'Parar busca por voz' : 'Buscar por voz'}
              accessibilityHint={isListening ? 'Toque para finalizar a busca por voz' : 'Toque e fale o nome do produto'}
              accessibilityRole="button"
              accessibilityState={{ busy: isListening || isStartingVoiceSearch }}
              disabled={isStartingVoiceSearch}
              onPress={() => { void toggleVoiceSearch(); }}
              style={[styles.voiceButton, isListening && styles.voiceButtonActive]}
              testID="voice-search-button"
            >
              <MicrophoneIcon size={20} color={isListening ? '#b42318' : hasCustomPageTheme ? pagePalette.text : '#4b4743'} />
            </Pressable>
            <Pressable accessibilityLabel="Fechar busca" onPress={() => router.back()} style={styles.closeButton}>
              <ThemedText style={[styles.closeText, hasCustomPageTheme && { color: pagePalette.text }]}>✕</ThemedText>
            </Pressable>
          </View>
        ) : (
          <ScreenHeader onSearch={() => setSearchOpen(true)} />
        )}
        {searchOpen && suggestions.length > 0 && (
          <View style={[styles.suggestionsPanel, hasCustomPageTheme && { backgroundColor: pagePalette.backgroundElement, borderColor: pagePalette.border }]}>
            {suggestions.slice(0, 6).map((suggestion) => {
              const attributes = suggestion.attributes.map((attribute) => attribute.labelValue).filter(Boolean).slice(0, 2).join(' · ');
              return (
                <Pressable key={suggestion.term} onPress={() => selectSuggestion(suggestion.term)} style={styles.suggestionRow}>
                  <SearchIcon size={15} color={hasCustomPageTheme ? pagePalette.textSecondary : '#8b8782'} />
                  <View style={styles.suggestionCopy}>
                    <ThemedText style={styles.suggestionText}>{suggestion.term}</ThemedText>
                    {!!attributes && <ThemedText themeColor="textSecondary" style={styles.suggestionMeta}>{attributes}</ThemedText>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
        {showRecentSearches && (
          <View style={[styles.suggestionsPanel, hasCustomPageTheme && { backgroundColor: pagePalette.backgroundElement, borderColor: pagePalette.border }]}>
            <View style={styles.recentSearchHeader}>
              <ThemedText type="smallBold" style={hasCustomPageTheme && { color: pagePalette.text }}>Buscas recentes</ThemedText>
              <Pressable accessibilityLabel="Limpar histórico de buscas" onPress={clearSearchHistory} style={styles.clearHistoryButton}>
                <ThemedText themeColor="textSecondary" style={styles.clearHistoryText}>Limpar</ThemedText>
              </Pressable>
            </View>
            {recentSearches.map((recentSearch) => (
              <View key={recentSearch} style={styles.recentSearchRow}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Pesquisar ${recentSearch}`} onPress={() => selectSuggestion(recentSearch)} style={styles.recentSearchItem}>
                  <SearchIcon size={15} color={hasCustomPageTheme ? pagePalette.textSecondary : '#8b8782'} />
                  <ThemedText numberOfLines={1} style={[styles.suggestionText, styles.recentSearchText]}>{recentSearch}</ThemedText>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Remover ${recentSearch} do histórico`} onPress={() => removeSearchHistoryTerm(recentSearch)} style={styles.removeRecentSearchButton}>
                  <ThemedText style={[styles.removeRecentSearchText, hasCustomPageTheme && { color: pagePalette.textSecondary }]}>✕</ThemedText>
                </Pressable>
              </View>
            ))}
          </View>
        )}
        <FlatList<ProductGridRow>
          style={styles.body}
          data={loading ? [] : productRows}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.list}
          onScroll={onScroll}
          onScrollBeginDrag={handleScrollBeginDrag}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.4}
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          updateCellsBatchingPeriod={50}
          windowSize={7}
          removeClippedSubviews
          scrollEventThrottle={16}
          viewabilityConfig={plpViewabilityConfig}
          onViewableItemsChanged={onPlpViewableItemsChanged}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={styles.listHeaderContent}>
              {searchCmsLoaded && !activeQuery && activeFacets.length === 0 && popularTerms.length > 0 && (
                <ThemedView style={[styles.trending, hasCustomPageTheme && { backgroundColor: pagePalette.backgroundElement, borderColor: pagePalette.border }]}>
                  <ThemedText type="smallBold" style={styles.trendingTitle}>Em alta</ThemedText>
                  <View style={styles.chips}>
                    {popularTerms.map((popular) => <Pressable key={popular} onPress={() => openPopular(popular)} style={[styles.chip, hasCustomPageTheme && { borderColor: pagePalette.borderStrong }]}><ThemedText style={styles.chipText}>{popular}</ThemedText></Pressable>)}
                  </View>
                </ThemedView>
              )}

              {showSearchCms && searchCmsPage?.sections.map((section, index) => (
                <CmsSectionView key={`${section.name}-${index}`} section={section} searchPresentation searchShelfMode={searchShelfMode} />
              ))}

              {(!!activeQuery || activeFacets.length > 0) && (
                <View style={styles.listingHeader}>
                  <View style={styles.listingHeading}>
                    <ThemedText style={[styles.listingTitle, hasCustomPageTheme && { color: pagePalette.text }]}>{displayListingTitle}</ThemedText>
                    <ThemedText themeColor="textSecondary" style={styles.resultCount}>{resultCount} {resultCount === 1 ? 'peça' : 'peças'}</ThemedText>
                  </View>
                  <Pressable onPress={() => setFiltersVisible(true)} style={[styles.filterButton, hasCustomPageTheme && { borderColor: pagePalette.borderStrong, backgroundColor: pagePalette.backgroundElement }]}><FilterGlyph color={hasCustomPageTheme ? pagePalette.text : undefined} backgroundColor={hasCustomPageTheme ? pagePalette.backgroundElement : undefined} /><ThemedText type="smallBold" style={styles.filterText}>Filtrar e Ordenar</ThemedText></Pressable>
                </View>
              )}

              {!!message && <ThemedText style={message.includes('adicionado') ? styles.successText : styles.messageText}>{message}</ThemedText>}
              {loading && <ProductGridSkeleton variant="plp" />}
              {!loading && (activeQuery || activeFacets.length > 0) && products.length === 0 && !message && <ThemedText themeColor="textSecondary">Nenhum produto encontrado.</ThemedText>}
            </View>
          }
          ListFooterComponent={loadingMore ? (
            <View style={styles.loadMoreFooter}>
              <ActivityIndicator size="small" color={hasCustomPageTheme ? pagePalette.text : '#0a0a0a'} />
              <ProductGridSkeleton variant="plp" />
            </View>
          ) : null}
          renderItem={renderProductRow}
          />

        <ProductFilterModal
          visible={filtersVisible}
          query={activeQuery}
          facets={facets}
          baseFacets={mergeFacets(
            contextFacets,
            (listingResolution?.source === 'facet' || listingResolution?.source === 'collection')
              ? listingResolution.facets.filter((facet) => !selectedFacets.some((selected) => facetIdentity(selected) === facetIdentity(facet)))
              : [],
          )}
          selectedFacets={selectedFacets}
          sort={sort}
          resultCount={resultCount}
          onClose={() => setFiltersVisible(false)}
          onApply={(nextFacets, nextSort) => {
            const scope = (listingResolution?.source === 'facet' || listingResolution?.source === 'collection') ? listingResolution.facets : [];
            setContextFacets((current) => mergeFacets(current, scope));
            setSelectedFacets(nextFacets);
            setSort(nextSort);
            setListingResolution(null);
            setFiltersVisible(false);
          }}
        />
      </SafeAreaView>
    </ThemedView>
    </PageThemeProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  searchHeader: { minHeight: 58, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderBottomWidth: 1, borderBottomColor: '#e7e3de', backgroundColor: '#FFFFFF' },
  backButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  searchInputWrap: { flex: 1, minHeight: 42, borderRadius: 22, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, backgroundColor: '#f1f1f3' },
  searchInput: { flex: 1, minHeight: 40, paddingVertical: 0, fontSize: 14, color: '#0a0a0a', fontFamily: Fonts.sans },
  clearButton: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  clearText: { fontSize: 14, lineHeight: 18, color: '#625d57', fontWeight: '500' },
  voiceButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  voiceButtonActive: { backgroundColor: '#fff1f0' },
  closeButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 24, lineHeight: 28, color: '#0a0a0a', fontWeight: '400' },
  suggestionsPanel: { marginHorizontal: Spacing.three, marginBottom: 5, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, borderWidth: 1, borderTopWidth: 0, borderColor: '#e7e3de', backgroundColor: '#FFFFFF', overflow: 'hidden' },
  recentSearchHeader: { minHeight: 30, paddingHorizontal: Spacing.three, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clearHistoryButton: { minHeight: 30, paddingHorizontal: Spacing.two, alignItems: 'center', justifyContent: 'center' },
  clearHistoryText: { fontSize: 12 },
  recentSearchRow: { minHeight: 20, paddingVertical: Spacing.two, paddingLeft: Spacing.three, paddingRight: Spacing.two, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#f0ede9' },
  recentSearchItem: { flex: 1, minWidth: 0, minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  recentSearchText: { flex: 1, minWidth: 0 },
  removeRecentSearchButton: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  removeRecentSearchText: { fontSize: 12, lineHeight: 16, color: '#625d57' },
  suggestionRow: { minHeight: 52, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderTopWidth: 1, borderTopColor: '#f0ede9' },
  suggestionCopy: { flex: 1, gap: 2 },
  suggestionText: { fontSize: 14 },
  suggestionMeta: { fontSize: 11 },
  body: { flex: 1 },
  listHeaderContent: { gap: 20 },
  trending: { gap: Spacing.two, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#0a0a0a', backgroundColor: '#FFFFFF' },
	trendingTitle: { fontSize: 14, fontFamily: Fonts.medium, fontWeight: '500' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingHorizontal: Spacing.three, paddingVertical: 2, borderRadius: 50, borderWidth: 1, borderColor: '#0a0a0a' },
  chipText: { fontSize: 14 },
  listingHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.two },
  listingHeading: { flex: 1 },
  listingTitle: { fontSize: 16, lineHeight: 18, color: '#0a0a0a' },
  resultCount: { fontSize: 12 },
  filterButton: { minHeight: 38, paddingHorizontal: Spacing.three, borderRadius: 50, borderWidth: 1, borderColor: '#0a0a0a', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.two, backgroundColor: '#FFFFFF' },
  filterText: { fontSize: 12 },
  list: { paddingHorizontal: Spacing.three, paddingTop: Spacing.three, paddingBottom: 120, gap: Spacing.three },
  loadMoreFooter: { alignItems: 'center', gap: Spacing.two },
  successText: { color: '#26734d', fontWeight: '600' },
  messageText: { color: '#ed6560' },
});
