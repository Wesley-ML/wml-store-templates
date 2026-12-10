import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { usePageTheme } from '@/context/page-theme-context';
import { useTheme } from '@/hooks/use-theme';
import { subscribeAccountSession } from '@/services/auth';
import { getProduct, searchProducts, type Product } from '@/services/catalog';
import { getOrderForm, subscribeToCartChanges, type OrderForm } from '@/services/cart';
import { isFavorite } from '@/services/favorites';
import {
  getRecentlyViewedPdpProductIds,
  getRecentlyViewedPlpProductIds,
  getRecentlyViewedProductIds,
  subscribeToRecentlyViewedProducts,
} from '@/services/recently-viewed-products';
import { getWhoSawAlsoSawProductIds } from '@/services/product-recommendations';

import { ProductCarousel } from './product-carousel';
import { ProductCarouselSkeleton } from './product-carousel-skeleton';
import { styles as cmsStyles } from './cms-section.styles';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

const MAX_SHELF_PRODUCTS = 12;
const MAX_RECOMMENDATION_SEEDS = 3;

function uniqueIds(ids: string[]) {
  return Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
}

function cartProductIds(orderForm: OrderForm) {
  return uniqueIds(orderForm.items.map((item) => item.productId).filter(Boolean));
}

function selectRecommendationSeeds(cartIds: string[], pdpIds: string[]) {
  return uniqueIds([...cartIds, ...pdpIds]).slice(0, MAX_RECOMMENDATION_SEEDS);
}

function interleaveRecommendations(groups: string[][], excludedIds: Set<string>) {
  const recommendations: string[] = [];
  const seenIds = new Set(excludedIds);
  const maxGroupLength = Math.max(0, ...groups.map((group) => group.length));

  for (let position = 0; position < maxGroupLength; position += 1) {
    for (const group of groups) {
      const productId = group[position];
      if (!productId || seenIds.has(productId)) continue;
      seenIds.add(productId);
      recommendations.push(productId);
      if (recommendations.length >= MAX_SHELF_PRODUCTS) return recommendations;
    }
  }

  return recommendations;
}

function interleaveShelfProducts(viewedProducts: Product[], recommendations: Product[], limit: number) {
  const combined: Product[] = [];
  const seenIds = new Set<string>();
  const groups = [viewedProducts, recommendations];
  const maxGroupLength = Math.max(0, ...groups.map((group) => group.length));

  for (let position = 0; position < maxGroupLength; position += 1) {
    for (const group of groups) {
      const product = group[position];
      if (!product?.id || seenIds.has(product.id)) continue;
      seenIds.add(product.id);
      combined.push(product);
      if (combined.length >= limit) return combined;
    }
  }

  return combined;
}

function uniqueProducts(products: Product[]) {
  const seen = new Set<string>();
  return products.filter((product) => {
    if (!product.id || seen.has(product.id)) return false;
    seen.add(product.id);
    return true;
  });
}

export function RecentlyViewedProductShelf() {
  const pageTheme = usePageTheme();
  const theme = useTheme();
  const dark = pageTheme.isDark;
  const [products, setProducts] = useState<Product[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [showRecentlyViewed, setShowRecentlyViewed] = useState(false);
  const [loading, setLoading] = useState(true);
  const loadRequestId = useRef(0);

  const loadShelfProducts = useCallback(async (active: () => boolean, currentCartIds: string[]) => {
    const requestId = ++loadRequestId.current;
    if (active()) setLoading(true);

    const [recentIds, pdpIds, plpIds] = await Promise.all([
      getRecentlyViewedProductIds(MAX_SHELF_PRODUCTS).catch(() => []),
      getRecentlyViewedPdpProductIds().catch(() => []),
      getRecentlyViewedPlpProductIds().catch(() => []),
    ]);
    const recentCandidateIds = uniqueIds([
      ...recentIds,
      ...pdpIds,
      ...plpIds,
      ...currentCartIds,
    ]).slice(0, MAX_SHELF_PRODUCTS);
    if (!active() || requestId !== loadRequestId.current) return;
    setShowRecentlyViewed(recentCandidateIds.length > 0);
    setHistoryLoaded(true);

    const seedIds = selectRecommendationSeeds(currentCartIds, pdpIds);
    const recommendationRequests = Promise.allSettled(seedIds.map(getWhoSawAlsoSawProductIds));
    const recentProductRequests = Promise.allSettled(recentCandidateIds.map((productId) => getProduct(productId)));
    const latestProductsRequest = searchProducts({ count: MAX_SHELF_PRODUCTS * 2, sort: 'release:desc' }).catch(() => []);

    const [recommendationResponses, recentProductResponses, latestProducts] = await Promise.all([
      recommendationRequests,
      recentProductRequests,
      latestProductsRequest,
    ]);

    const viewedProducts = uniqueProducts(recentProductResponses.flatMap((response) => (
      response.status === 'fulfilled' && response.value ? [response.value] : []
    ))).slice(0, MAX_SHELF_PRODUCTS);
    const viewedProductIds = new Set(viewedProducts.map((product) => product.id));

    const recommendationGroups = recommendationResponses.map((response) => (
      response.status === 'fulfilled' ? response.value : []
    ));
    const excludedRecommendationIds = new Set([
      ...seedIds,
      ...currentCartIds,
      ...viewedProductIds,
    ]);
    const recommendationIds = interleaveRecommendations(recommendationGroups, excludedRecommendationIds)
      .slice(0, MAX_SHELF_PRODUCTS);
    const recommendationProductResponses = await Promise.allSettled(
      recommendationIds.map((productId) => getProduct(productId)),
    );
    const recommendationProducts = recommendationProductResponses.flatMap((response) => (
      response.status === 'fulfilled' && response.value ? [response.value] : []
    ));
    const prioritizedProducts = interleaveShelfProducts(
      viewedProducts,
      uniqueProducts(recommendationProducts),
      MAX_SHELF_PRODUCTS,
    );
    const prioritizedIds = new Set(prioritizedProducts.map((product) => product.id));
    const launchProducts = latestProducts.filter((product) => !prioritizedIds.has(product.id));
    const nextProducts = uniqueProducts([
      ...prioritizedProducts,
      ...launchProducts.slice(0, MAX_SHELF_PRODUCTS - prioritizedProducts.length),
    ]).slice(0, MAX_SHELF_PRODUCTS);

    const savedFavorites = await Promise.all(nextProducts.map(async (product) => (
      await isFavorite(product.id).catch(() => false) ? product.id : null
    )));

    if (!active() || requestId !== loadRequestId.current) return;
    setProducts(nextProducts);
    setFavoriteIds(savedFavorites.filter((productId): productId is string => Boolean(productId)));
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    let cartUpdatedWhileLoading = false;
    const updateCart = (orderForm: OrderForm) => {
      if (!active) return;
      cartUpdatedWhileLoading = true;
      setCartIds(cartProductIds(orderForm));
      setCartLoaded(true);
    };

    const unsubscribeCart = subscribeToCartChanges(updateCart);
    void getOrderForm()
      .then((orderForm) => {
        if (active && !cartUpdatedWhileLoading) {
          setCartIds(cartProductIds(orderForm));
          setCartLoaded(true);
        }
      })
      .catch(() => {
        if (active) setCartLoaded(true);
      });

    return () => {
      active = false;
      unsubscribeCart();
    };
  }, []);

  useEffect(() => {
    if (!cartLoaded) return;
    let active = true;
    const isActive = () => active;
    const refresh = () => { void loadShelfProducts(isActive, cartIds); };

    refresh();
    const unsubscribeRecentProducts = subscribeToRecentlyViewedProducts(refresh);
    const unsubscribeAccount = subscribeAccountSession((session) => {
      if (!session?.email) setFavoriteIds([]);
    });

    return () => {
      active = false;
      unsubscribeRecentProducts();
      unsubscribeAccount();
    };
  }, [cartIds, cartLoaded, loadShelfProducts]);

  if (!loading && products.length === 0) return null;

  return (
    <ThemedView style={[cmsStyles.section, cmsStyles.productShelfSection, dark && { backgroundColor: theme.background }]}>
      <View style={cmsStyles.sectionHeader}>
        {historyLoaded && (
          <ThemedText type="subtitle" style={[cmsStyles.searchProductShelfTitle, dark && { color: theme.text }]}>
            {showRecentlyViewed ? 'Você viu Recentemente' : 'Acabaram de chegar'}
          </ThemedText>
        )}
      </View>
      {loading && <ProductCarouselSkeleton variant="default" />}
      {!loading && products.length > 0 && (
        <ProductCarousel
          products={products}
          favoriteIds={favoriteIds}
          onFavoriteChange={(product, favorite) => {
            setFavoriteIds((current) => favorite
              ? Array.from(new Set([...current, product.id]))
              : current.filter((id) => id !== product.id));
          }}
        />
      )}
    </ThemedView>
  );
}
