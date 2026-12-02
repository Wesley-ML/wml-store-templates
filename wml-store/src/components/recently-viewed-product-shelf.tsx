import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { usePageTheme } from '@/context/page-theme-context';
import { useTheme } from '@/hooks/use-theme';
import { subscribeAccountSession } from '@/services/auth';
import { getProduct, searchProducts, type Product } from '@/services/catalog';
import { isFavorite } from '@/services/favorites';
import { getRecentlyViewedProductIds, subscribeToRecentlyViewedProducts } from '@/services/recently-viewed-products';

import { ProductCarousel } from './product-carousel';
import { ProductCarouselSkeleton } from './product-carousel-skeleton';
import { styles as cmsStyles } from './cms-section.styles';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

export function RecentlyViewedProductShelf() {
  const pageTheme = usePageTheme();
  const theme = useTheme();
  const dark = pageTheme.isDark;
  const limit = 12;
  const [products, setProducts] = useState<Product[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [showRecentlyViewed, setShowRecentlyViewed] = useState(false);
  const [loading, setLoading] = useState(true);
  const loadRequestId = useRef(0);

  const loadRecentlyViewed = useCallback(async (active: () => boolean) => {
    const requestId = ++loadRequestId.current;
    const productIds = await getRecentlyViewedProductIds(limit).catch(() => []);
    const loadedProducts = await Promise.all(productIds.map((productId) => (
      getProduct(productId).catch(() => null)
    )));
    const viewedProducts = loadedProducts.filter((product): product is Product => Boolean(product));
    let nextProducts = viewedProducts.slice(0, limit);

    if (nextProducts.length < limit) {
      const latestProducts = await searchProducts({ count: 12, sort: 'release:desc' }).catch(() => []);
      const viewedProductIds = new Set(nextProducts.map((product) => product.id));
      nextProducts = [
        ...nextProducts,
        ...latestProducts
          .filter((product) => !viewedProductIds.has(product.id))
          .slice(0, limit - nextProducts.length),
      ];
    }

    const savedFavorites = await Promise.all(nextProducts.map(async (product) => (
      await isFavorite(product.id).catch(() => false) ? product.id : null
    )));

    if (!active() || requestId !== loadRequestId.current) return;
    setProducts(nextProducts);
    setFavoriteIds(savedFavorites.filter((productId): productId is string => Boolean(productId)));
    setShowRecentlyViewed(productIds.length > 0);
    setLoading(false);
  }, [limit]);

  useEffect(() => {
    let active = true;
    const isActive = () => active;
    const refresh = () => {
      void loadRecentlyViewed(isActive);
    };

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
  }, [loadRecentlyViewed]);

  if (!loading && products.length === 0) return null;

  return (
    <ThemedView style={[cmsStyles.section, cmsStyles.productShelfSection, dark && { backgroundColor: theme.background }]}>
      <View style={cmsStyles.sectionHeader}>
        <ThemedText type="subtitle" style={[cmsStyles.searchProductShelfTitle, dark && { color: theme.text }]}>
          {showRecentlyViewed ? 'Você viu Recentemente' : 'Acabaram de chegar'}
        </ThemedText>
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
