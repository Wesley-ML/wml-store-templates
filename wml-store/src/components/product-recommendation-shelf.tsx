import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { usePageTheme } from '@/context/page-theme-context';
import { useTheme } from '@/hooks/use-theme';
import { subscribeAccountSession } from '@/services/auth';
import { getProduct, type Product } from '@/services/catalog';
import { getOrderForm, subscribeToCartChanges, type OrderForm } from '@/services/cart';
import { isFavorite } from '@/services/favorites';
import { getRecentlyViewedPdpProductIds, subscribeToRecentlyViewedProducts } from '@/services/recently-viewed-products';
import { getWhoSawAlsoSawProductIds } from '@/services/product-recommendations';

import { ProductCarousel } from './product-carousel';
import { ProductCarouselSkeleton } from './product-carousel-skeleton';
import { styles as cmsStyles } from './cms-section.styles';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

const MAX_SHELF_PRODUCTS = 12;
const MAX_RECOMMENDATION_SEEDS = 3;

function cartProductIds(orderForm: OrderForm) {
  return Array.from(new Set(orderForm.items.map((item) => item.productId).filter(Boolean)));
}

function interleaveRecommendations(groups: string[][], excludedIds: Set<string>) {
  const recommendations: string[] = [];
  const seenIds = new Set(excludedIds);
  const maxGroupLength = Math.max(0, ...groups.map((group) => group.length));

  for (let position = 0; position < maxGroupLength; position += 1) {
    for (const group of groups) {
      const product = group[position];
      if (!product || seenIds.has(product)) continue;
      seenIds.add(product);
      recommendations.push(product);
      if (recommendations.length >= MAX_SHELF_PRODUCTS) return recommendations;
    }
  }

  return recommendations;
}

export function ProductRecommendationShelf() {
  const pageTheme = usePageTheme();
  const theme = useTheme();
  const dark = pageTheme.isDark;
  const [products, setProducts] = useState<Product[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [cartIds, setCartIds] = useState<string[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const loadRequestId = useRef(0);

  const loadRecommendations = useCallback(async (active: () => boolean, currentCartIds: string[]) => {
    const requestId = ++loadRequestId.current;
    if (active()) setLoading(true);
    const viewedProductIds = await getRecentlyViewedPdpProductIds().catch(() => []);
    const seedIds = Array.from(new Set([...currentCartIds, ...viewedProductIds])).slice(0, MAX_RECOMMENDATION_SEEDS);
    const excludedIds = new Set([...currentCartIds, ...seedIds]);
    const recommendationResponses = await Promise.allSettled(seedIds.map(getWhoSawAlsoSawProductIds));
    const recommendationGroups = recommendationResponses.map((response) => (
      response.status === 'fulfilled' ? response.value : []
    ));
    const recommendationIds = interleaveRecommendations(recommendationGroups, excludedIds)
      .slice(0, MAX_SHELF_PRODUCTS);
    const productResponses = await Promise.allSettled(recommendationIds.map((productId) => getProduct(productId)));
    const nextProducts = productResponses.flatMap((response) => (
      response.status === 'fulfilled' && response.value ? [response.value] : []
    ));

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
    const refresh = () => { void loadRecommendations(isActive, cartIds); };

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
  }, [cartIds, cartLoaded, loadRecommendations]);

  if (!loading && products.length === 0) return null;

  return (
    <ThemedView style={[cmsStyles.section, cmsStyles.productShelfSection, dark && { backgroundColor: theme.background }]}>
      <View style={cmsStyles.sectionHeader}>
        <ThemedText type="subtitle" style={[cmsStyles.searchProductShelfTitle, dark && { color: theme.text }]}>Você também pode gostar</ThemedText>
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
