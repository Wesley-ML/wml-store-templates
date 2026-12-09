import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { ReduceMotion, SlideInLeft, SlideInRight } from 'react-native-reanimated';

import { AddedToCartModal, type AddedProductInfo } from '@/components/added-to-cart-modal';
import { AnimatedPaginationDots } from '@/components/animated-pagination-dots';
import { AssistantHeaderButton } from '@/components/assistant-header-button';
import { BottomSheetHandle } from '@/components/bottom-sheet-handle';
import { CartIconButton } from '@/components/cart-icon-button';
import { CompleteLookModal } from '@/components/complete-look-modal';
import ArrowLeftIAIcon from '@/components/icons/ArrowLeftIAicon';
import ChevronRightIcon from '@/components/icons/ChevronRightIcon';
import CloseIcon from '@/components/icons/CloseIcon';
import ExchangeIcon from '@/components/icons/ExchangeIcon';
import HangerStrokeRoundedIcon from '@/components/icons/HangerStrokeRoundedIcon';
import HeartIcon from '@/components/icons/HeartIcon';
import HopeLogoIcon from '@/components/icons/HopeLogoIcon';
import SearchIcon from '@/components/icons/SearchIcon';
import SimilarAiIcon from '@/components/icons/SimilarAiIcon';
import ShoppingBagIcon from '@/components/icons/ShoppingBagIcon';
import TapeMeasureStrokeRoundedIcon from '@/components/icons/TapeMeasureStrokeRoundedIcon';
import { emptyKitSelection, KitSelector, type KitSelection } from '@/components/kit-selector';
import { LoginRequiredModal } from '@/components/login-required-modal';
import { ProductCarousel } from '@/components/product-carousel';
import { ProductCarouselSkeleton } from '@/components/product-carousel-skeleton';
import { ProductQuickView } from '@/components/product-quick-view';
import { SizebayModal } from '@/components/sizebay-modal';
import { SimilarProductsModal } from '@/components/similar-products-modal';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { WiddeVideo } from '@/components/widde-video';
import { isSizeVariationName, sortVariationValues } from '@/constants/sizes';
import { Spacing } from '@/constants/theme';
import { addItemToCart, getOrderForm, simulateProductShipping, type ShippingQuote } from '@/services/cart';
import { getAllCompleteLookProducts, getProduct, getProductColorOptions, getSimilarProducts, ProductLoadError, type Product, type ProductInstallment, type ProductKitGroup, type ProductKitItem, type ProductLoadErrorKind, type ProductVariant } from '@/services/catalog';
import { canSaveFavorites, getKnownFavoriteAuthState, isFavorite, toggleFavorite } from '@/services/favorites';
import { rememberRecentlyViewedProduct } from '@/services/recently-viewed-products';
import { getProductInformation, type SizebayProductInformation } from '@/services/sizebay';
import { trackEvent } from '@/services/telemetry';
import { htmlToPlainText } from '@/utils/html';
import { buildVariationGroups } from '@/utils/product-variations';
import { styles } from '@/styles/product.styles';
import { DESCRIPTION_PREVIEW_LINES } from '@/constants/product-detail';

function money(value: number | null) {
  return value === null ? '' : `R$ ${value.toFixed(2).replace('.', ',')}`;
}

function discountPercentage(listPrice: number | null, price: number | null) {
  if (listPrice === null || price === null || listPrice <= price || listPrice <= 0) return null;
  return Math.round(((listPrice - price) / listPrice) * 100);
}

function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function colorValue(name: string) {
  const color = normalizeText(name);
  if (color.includes('branco')) return '#F8F6F1';
  if (color.includes('preto')) return '#171717';
  if (color.includes('marinho')) return '#18233F';
  if (color.includes('azul')) return '#6677A8';
  if (color.includes('lilas') || color.includes('lavanda')) return '#B89BCB';
  if (color.includes('roxo')) return '#6E347E';
  if (color.includes('vermelho')) return '#C95458';
  if (color.includes('rosa')) return '#DE8D9C';
  if (color.includes('caramelo')) return '#8A4A19';
  if (color.includes('marrom') || color.includes('cafe')) return '#60320F';
  if (color.includes('bege') || color.includes('nude')) return '#D6B49A';
  if (color.includes('verde')) return '#708875';
  if (color.includes('cinza') || color.includes('mescla')) return '#999999';
  if (color.includes('laranja')) return '#D86F4E';
  return '#C9C1B7';
}

function matchesSelection(variant: ProductVariant, selected: Record<string, string>, ignoredName?: string) {
  return Object.entries(selected).every(([name, value]) => name === ignoredName || variant.variations[name] === value);
}

function getBestInstallment(installments?: ProductInstallment[]) {
  return (installments ?? []).reduce<ProductInstallment | null>((best, installment) => {
    if (!best || installment.count > best.count) return installment;
    return best;
  }, null);
}

function estimateLabel(value: string) {
  const amount = Number(value.match(/\d+/)?.[0] ?? 0);
  if (!amount) return value;
  if (value.includes('bd')) return `até ${amount} ${amount === 1 ? 'dia útil' : 'dias úteis'}`;
  if (value.includes('h')) return `até ${amount} ${amount === 1 ? 'hora' : 'horas'}`;
  return `até ${amount} ${amount === 1 ? 'dia' : 'dias'}`;
}

function getSizesInStock(product: Product) {
  const sizes = product.variants
    .filter((variant) => variant.available)
    .flatMap((variant) => Object.entries(variant.variations)
      .filter(([name]) => isSizeVariationName(name))
      .map(([, value]) => value));

  return Array.from(new Set(sizes));
}


// Toggle the PDP section and the button/modal independently.
const COMPLETE_LOOK_INLINE_ENABLED = false;
const COMPLETE_LOOK_MODAL_ENABLED = true;
const COMPLETE_LOOK_DATA_ENABLED = COMPLETE_LOOK_INLINE_ENABLED || COMPLETE_LOOK_MODAL_ENABLED;

// Keep the inline add-to-cart action available for a future activation, while
// using the floating action as the current PDP entry point.
const INLINE_ADD_BUTTON_ENABLED = false;

// Set to false to disable the PDP hero entrance animations without removing them.
const PDP_HERO_ENTRANCE_ANIMATION_ENABLED = true;
const PDP_HERO_ENTRY_DURATION_MS = 1500;

// Animate the PDP hero controls once when the product screen enters.
const HERO_DOTS_ENTERING = SlideInLeft.duration(PDP_HERO_ENTRY_DURATION_MS).reduceMotion(ReduceMotion.System);
const HERO_COPY_ENTERING = SlideInLeft.duration(PDP_HERO_ENTRY_DURATION_MS).reduceMotion(ReduceMotion.System);
const HERO_ACTIONS_ENTERING = SlideInRight.duration(PDP_HERO_ENTRY_DURATION_MS).reduceMotion(ReduceMotion.System);
const HERO_HEADER_BACK_ENTERING = SlideInLeft.duration(PDP_HERO_ENTRY_DURATION_MS).reduceMotion(ReduceMotion.System);
const HERO_HEADER_ACTIONS_ENTERING = SlideInRight.duration(PDP_HERO_ENTRY_DURATION_MS).reduceMotion(ReduceMotion.System);

export default function ProductScreen() {
  const router = useRouter();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Keep the product hero filling the viewport while accounting for the
  // bottom safe-area inset handled by the surrounding SafeAreaView.
  const galleryHeight = Math.max(0, screenHeight - insets.bottom);
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const [product, setProduct] = useState<Product | null>(null);
  const [colorProducts, setColorProducts] = useState<Product[]>([]);
  const [similarProducts, setSimilarProducts] = useState<Product[]>([]);
  const [similarLoading, setSimilarLoading] = useState(false);
  const [lookProducts, setLookProducts] = useState<Product[]>([]);
  const [lookLoading, setLookLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ProductLoadErrorKind | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [addedItem, setAddedItem] = useState<AddedProductInfo | AddedProductInfo[] | null>(null);
  const [favorite, setFavorite] = useState(false);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [loginModalVisible, setLoginModalVisible] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>({});
  const [kitSelection, setKitSelection] = useState<KitSelection>(emptyKitSelection);
  const [sizebayInfo, setSizebayInfo] = useState<SizebayProductInformation | null>(null);
  const [sizebayModal, setSizebayModal] = useState<'vfr' | 'chart' | null>(null);
  const [selectionMessage, setSelectionMessage] = useState('');
  const [quickViewVisible, setQuickViewVisible] = useState(false);
  const [similarModalVisible, setSimilarModalVisible] = useState(false);
  const [completeLookModalVisible, setCompleteLookModalVisible] = useState(false);
  const [colorsVisible, setColorsVisible] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const [imageViewerVisible, setImageViewerVisible] = useState(false);
  const [viewerIndex, setViewerIndex] = useState(0);
  const [scrollY, setScrollY] = useState(0);
  const [postalCode, setPostalCode] = useState('');
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingQuotes, setShippingQuotes] = useState<ShippingQuote[]>([]);
  const [shippingMessage, setShippingMessage] = useState('');
  const [shippingOptionsOpen, setShippingOptionsOpen] = useState(false);
  const [descriptionOpen, setDescriptionOpen] = useState(true);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [descriptionLineCount, setDescriptionLineCount] = useState(0);
  const [compositionOpen, setCompositionOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const galleryListRef = useRef<FlatList<string>>(null);

  const variantGroups = useMemo(() => product?.isKit ? {} : buildVariationGroups(product), [product]);
  const variationNames = Object.keys(variantGroups);
  const activeVariant = product?.isKit
    ? product.variants.find((variant) => variant.available) ?? product.variants[0]
    : product?.variants.find((variant) => (
      variationNames.length === 0
        ? variant.available
        : variationNames.every((name) => selectedOptions[name] && variant.variations[name] === selectedOptions[name])
    ));
  const priceVariant = activeVariant ?? product?.variants.find((variant) => variant.itemId === product.itemId) ?? product?.variants.find((variant) => variant.available) ?? product?.variants[0];
  const shippingVariant = activeVariant ?? product?.variants.find((variant) => variant.available) ?? product?.variants[0];
  const descriptionText = product ? htmlToPlainText(product.description) || 'Descrição não cadastrada.' : '';
  const galleryImages = Array.from(new Set([...(activeVariant?.images ?? []), ...(product?.images ?? [])].filter(Boolean)));
  const visibleColorProducts = colorProducts.slice(0, 5);
  const hiddenColorCount = Math.max(0, colorProducts.length - visibleColorProducts.length);
  const sizebayFrameUrl = sizebayModal === 'vfr'
    ? sizebayInfo?.linkVFR ?? ''
    : sizebayModal === 'chart'
      ? sizebayInfo?.linkChart ?? ''
      : '';

  useEffect(() => {
    if (!productId) return;
    let active = true;
    setLoading(true);
    setError(null);
    setProduct(null);
    setColorProducts([]);
    setSimilarProducts([]);
    setLookProducts([]);
    setLookLoading(COMPLETE_LOOK_DATA_ENABLED);
    setSimilarLoading(true);
    setSelectedOptions({});
    setKitSelection(emptyKitSelection());
    setSizebayInfo(null);
    setSizebayModal(null);
    setSelectionMessage('');
    setQuickViewVisible(false);
    setSimilarModalVisible(false);
    setCompleteLookModalVisible(false);
    setColorsVisible(false);
    setImageIndex(0);
    setImageViewerVisible(false);
    setViewerIndex(0);
    setScrollY(0);
    setShippingQuotes([]);
    setShippingMessage('');
    setShippingOptionsOpen(false);
    setDescriptionExpanded(false);
    setDescriptionLineCount(0);
    getProduct(productId)
      .then((value) => {
        if (!active) return;
        setProduct(value);
        void rememberRecentlyViewedProduct(value.id, 'pdp');
        void trackEvent({
          name: 'view_item',
          currency: 'BRL',
          ...(value.price !== null ? { value: value.price } : {}),
          items: [{
            item_id: value.id,
            item_name: value.name,
            ...(value.itemId ? { item_variant: value.itemId } : {}),
            ...(value.price !== null ? { price: value.price } : {}),
            quantity: 1,
          }],
        });
        isFavorite(value.id).then((saved) => { if (active) setFavorite(saved); }).catch(() => undefined);
        getProductColorOptions(value).then((items) => { if (active) setColorProducts(items); }).catch(() => undefined);
        setSimilarLoading(true);
        getSimilarProducts(value, 12)
          .then((items) => { if (active) setSimilarProducts(items); })
          .catch(() => undefined)
          .finally(() => { if (active) setSimilarLoading(false); });
        if (COMPLETE_LOOK_DATA_ENABLED) {
          getAllCompleteLookProducts(value)
            .then((items) => { if (active) setLookProducts([value, ...items.filter((item) => item.id !== value.id)]); })
            .catch(() => { if (active) setLookProducts([value]); })
            .finally(() => { if (active) setLookLoading(false); });
        }
      })
      .catch((loadError) => {
        if (!active) return;
        setLookLoading(false);
        setSimilarLoading(false);
        setError(loadError instanceof ProductLoadError ? loadError.kind : 'unavailable');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadAttempt, productId]);

  useEffect(() => {
    if (!product?.linkText) {
      setSizebayInfo(null);
      setSizebayModal(null);
      return;
    }

    let active = true;
    setSizebayInfo(null);
    setSizebayModal(null);
    getProductInformation(`${product.linkText}/p`, getSizesInStock(product))
      .then((information) => {
        if (active) setSizebayInfo(information);
      })
      .catch(() => {
        if (active) setSizebayInfo(null);
      });

    return () => {
      active = false;
    };
  }, [product?.id, product?.linkText]);

  useEffect(() => {
    setImageIndex(0);
    setViewerIndex(0);
  }, [activeVariant?.itemId]);

  useEffect(() => {
    if (galleryImages.length < 2 || imageViewerVisible) return;
    const timer = setInterval(() => {
      const nextIndex = (imageIndex + 1) % galleryImages.length;
      galleryListRef.current?.scrollToOffset({ offset: nextIndex * screenWidth, animated: true });
      setImageIndex(nextIndex);
    }, 6000);
    return () => clearInterval(timer);
  }, [galleryImages.length, imageIndex, imageViewerVisible, screenWidth]);

  function optionAvailable(name: string, value: string) {
    return product?.variants.some((variant) => (
      variant.available
      && variant.variations[name] === value
      && matchesSelection(variant, selectedOptions, name)
    )) ?? false;
  }

  async function addProduct() {
    if (!product) return;
    if (product.isKit) {
      const missing = product.kitGroups.filter((group) => (
        !kitSelection.checkedProducts[group.productId] || !kitSelection.selectedSizes[group.productId]
      ));
      if (missing.length > 0) {
        setSelectionMessage('Por favor, selecione o tamanho de cada peça.');
        return;
      }
      setAdding(true);
      setSelectionMessage('');
      try {
        let orderForm = await getOrderForm();
        for (const group of product.kitGroups) {
          const selectedItem = group.items.find((item) => item.itemId === kitSelection.selectedSizes[group.productId]);
          if (!selectedItem) continue;
          orderForm = await addItemToCart({
            orderFormId: orderForm.orderFormId,
            itemId: selectedItem.itemId,
            sellerId: selectedItem.sellerId,
            quantity: selectedItem.amount,
          });
        }
        setAddedItem({ product, price: product.price });
      } catch {
        setSelectionMessage('Não foi possível adicionar o conjunto.');
      } finally {
        setAdding(false);
      }
      return;
    }
    if (variationNames.some((name) => !selectedOptions[name])) {
      const hasSize = variationNames.some(isSizeVariationName);
      const selectionError = hasSize ? 'Por favor, selecione um tamanho.' : 'Por favor, selecione uma opção.';
      setSelectionMessage(selectionError);
      return;
    }
    if (!activeVariant) {
      const selectionError = 'Por favor, selecione uma opção disponível.';
      setSelectionMessage(selectionError);
      return;
    }
    if (!activeVariant.available) {
      const selectionError = 'Este tamanho está indisponível.';
      setSelectionMessage(selectionError);
      return;
    }
    setAdding(true);
    setSelectionMessage('');
    try {
      const orderForm = await getOrderForm();
      await addItemToCart({ orderFormId: orderForm.orderFormId, itemId: activeVariant.itemId, sellerId: activeVariant.sellerId });
      setAddedItem({ product, variant: activeVariant, selectedOptions });
    } catch {
      setSelectionMessage('Não foi possível adicionar o produto.');
    } finally {
      setAdding(false);
    }
  }

  async function changeFavorite() {
    if (!product || favoriteLoading) return;
    const previous = favorite;
    const authState = getKnownFavoriteAuthState();
    if (authState === 'anonymous') {
      setLoginModalVisible(true);
      return;
    }

    const nextFavorite = !previous;
    if (authState === 'authenticated') setFavorite(nextFavorite);
    setFavoriteLoading(true);
    try {
      if (authState !== 'authenticated') {
        if (!(await canSaveFavorites())) {
          setLoginModalVisible(true);
          return;
        }
        setFavorite(nextFavorite);
      }
      const result = await toggleFavorite(product, { hydrate: false });
      setFavorite(result.favorite);
    } catch (favoriteError) {
      setFavorite(previous);
      Alert.alert('Favoritos', favoriteError instanceof Error ? favoriteError.message : 'Não foi possível atualizar os favoritos.');
    } finally {
      setFavoriteLoading(false);
    }
  }

  function updatePostalCode(value: string) {
    const numbers = value.replace(/\D/g, '').slice(0, 8);
    setPostalCode(numbers.length > 5 ? `${numbers.slice(0, 5)}-${numbers.slice(5)}` : numbers);
    setShippingQuotes([]);
    setShippingMessage('');
    setShippingOptionsOpen(false);
  }

  async function calculateShipping() {
    const cep = postalCode.replace(/\D/g, '');
    if (cep.length !== 8) return setShippingMessage('Informe um CEP válido.');
    const shippingItem = shippingVariant ?? (product?.itemId ? { itemId: product.itemId, sellerId: product.sellerId, available: true } : null);
    if (!shippingItem?.itemId) return setShippingMessage('Não foi possível identificar este produto.');
    setShippingLoading(true);
    setShippingMessage('');
    setShippingQuotes([]);
    setShippingOptionsOpen(false);
    try {
      const quotes = await simulateProductShipping({ itemId: shippingItem.itemId, sellerId: shippingItem.sellerId, postalCode: cep });
      setShippingQuotes(quotes);
      if (quotes.length === 0) setShippingMessage('Não encontramos uma entrega disponível para este CEP.');
    } catch (shippingError) {
      setShippingMessage(shippingError instanceof Error ? shippingError.message : 'Não foi possível calcular o frete.');
    } finally {
      setShippingLoading(false);
    }
  }

  function handleFloatingAdd() {
    if (product?.isKit) {
      setQuickViewVisible(true);
      return;
    }
    if (variationNames.some((name) => !selectedOptions[name])) {
      setQuickViewVisible(true);
      return;
    }
    void addProduct();
  }

  const floatingButtonThreshold = screenHeight * 0.3;
  const showFloatingButton = Boolean(product && scrollY > floatingButtonThreshold);
  const currentPrice = activeVariant?.price ?? product?.price ?? null;
  const completeLookRecommendations = product ? lookProducts.filter((item) => item.id !== product.id) : [];
  const completeLookModalProducts = product ? [product, ...completeLookRecommendations] : [];
  const currentListPrice = activeVariant?.listPrice ?? product?.listPrice ?? null;
  const currentDiscountPercentage = discountPercentage(currentListPrice, currentPrice);
  const currentInstallment = getBestInstallment(priceVariant?.installments);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['bottom']} style={styles.safeArea}>
        {loading && <ActivityIndicator color="#0a0a0a" style={styles.loader} />}
        {error && !loading && (
          <View style={styles.errorState}>
            <ThemedText style={styles.errorTitle}>{error === 'not-found' ? 'Produto não encontrado' : 'Não foi possível carregar o produto'}</ThemedText>
            <ThemedText themeColor="textSecondary" style={styles.errorDescription}>
              {error === 'not-found'
                ? 'Este produto pode ter sido removido ou o link pode estar incorreto.'
                : 'Verifique sua conexão e tente novamente.'}
            </ThemedText>
            <View style={styles.errorActions}>
              {error === 'unavailable' ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Tentar novamente" onPress={() => setLoadAttempt((value) => value + 1)} style={styles.errorPrimaryButton}>
                    <ThemedText style={styles.errorPrimaryText}>Tentar novamente</ThemedText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Ir para o início" onPress={() => router.replace('/')} style={styles.errorSecondaryButton}>
                    <ThemedText style={styles.errorSecondaryText}>Ir para o início</ThemedText>
                  </Pressable>
                </>
              ) : (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel="Ir para o início" onPress={() => router.replace('/')} style={styles.errorPrimaryButton}>
                    <ThemedText style={styles.errorPrimaryText}>Ir para o início</ThemedText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel="Voltar" onPress={() => router.back()} style={styles.errorSecondaryButton}>
                    <ThemedText style={styles.errorSecondaryText}>Voltar</ThemedText>
                  </Pressable>
                </>
              )}
            </View>
          </View>
        )}
        {product && (
          <ScrollView
            contentContainerStyle={[styles.content, showFloatingButton && styles.contentWithFloating]}
            onScroll={(event) => setScrollY(event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={16}>
            {galleryImages.length > 0 && (
              <View style={[styles.galleryArea, { height: galleryHeight }] }>
                <FlatList
                  ref={galleryListRef}
                  key={activeVariant?.itemId ?? product.id}
                  data={galleryImages}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  keyExtractor={(image, index) => `${image}-${index}`}
                  onMomentumScrollEnd={(event) => setImageIndex(Math.round(event.nativeEvent.contentOffset.x / screenWidth))}
                  renderItem={({ item, index }) => (
                    <Pressable
                      accessibilityLabel={`Abrir imagem ${index + 1}`}
                      onPress={() => {
                        setViewerIndex(index);
                        setImageViewerVisible(true);
                      }}
                      style={[styles.heroImagePressable, { width: screenWidth, height: galleryHeight }]}
                    >
                      <Image source={{ uri: item }} style={[styles.mainImage, { width: screenWidth, height: galleryHeight }]} contentFit="cover" />
                    </Pressable>
                  )}
                />
                <LinearGradient
                  pointerEvents="none"
                  colors={['rgba(255, 0, 0, 0)', 'rgba(0, 0, 0, 0.4)', 'rgba(0, 0, 0, 0.7)']}
                  locations={[0, 0.46, 1]}
                  style={styles.heroShade}
                />
                {galleryImages.length > 1 && (
                  <Animated.View entering={PDP_HERO_ENTRANCE_ANIMATION_ENABLED ? HERO_DOTS_ENTERING : undefined} style={styles.heroDots}>
                    <AnimatedPaginationDots count={galleryImages.length} activeIndex={imageIndex} activeWidth={28} activeColor="#FFFFFF" inactiveColor="rgba(255, 255, 255, 0.7)" accessibilityLabel={`Imagem ${imageIndex + 1} de ${galleryImages.length}`} />
                  </Animated.View>
                )}
                <View style={styles.heroProductInfo}>
                  <View style={styles.heroProductRow}>
                    <Animated.View entering={PDP_HERO_ENTRANCE_ANIMATION_ENABLED ? HERO_COPY_ENTERING : undefined} style={styles.heroProductCopy}>
                      <ThemedText numberOfLines={2} style={styles.heroProductName}>{product.name}</ThemedText>
                      {currentPrice !== null && <ThemedText style={styles.heroProductPrice}>{money(currentPrice)}</ThemedText>}
                    </Animated.View>
                    <Animated.View entering={PDP_HERO_ENTRANCE_ANIMATION_ENABLED ? HERO_ACTIONS_ENTERING : undefined} style={styles.heroActions}>
                      {COMPLETE_LOOK_MODAL_ENABLED && lookLoading && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Complete o look, carregando produtos"
                          accessibilityState={{ disabled: true }}
                          disabled
                          style={[styles.heroLookButton, styles.heroActionLoading]}>
                          <ThemedText type="smallBold" style={styles.heroLookButtonText}>Complete o look</ThemedText>
                        </Pressable>
                      )}
                      {COMPLETE_LOOK_MODAL_ENABLED && !lookLoading && completeLookRecommendations.length > 0 && (
                        <Pressable accessibilityRole="button" accessibilityLabel="Complete o look" onPress={() => setCompleteLookModalVisible(true)} style={styles.heroLookButton}>
                          <ThemedText type="smallBold" style={styles.heroLookButtonText}>Complete o look</ThemedText>
                        </Pressable>
                      )}
                      {similarLoading ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Similares, carregando produtos"
                          accessibilityState={{ disabled: true }}
                          disabled
                          style={[styles.heroSimilarButton, styles.heroActionLoading]}>
                          <ThemedText type="smallBold" style={styles.heroSimilarButtonText}>Similares</ThemedText>
                        </Pressable>
                      ) : similarProducts.length > 0 && (
                        <Pressable accessibilityRole="button" accessibilityLabel="Ver produtos similares" onPress={() => setSimilarModalVisible(true)} style={styles.heroSimilarButton}>
                          <ThemedText type="smallBold" style={styles.heroSimilarButtonText}>Similares</ThemedText>
                        </Pressable>
                      )}
                      <Pressable accessibilityLabel="Adicionar à sacola" disabled={adding} onPress={handleFloatingAdd} style={[styles.heroBuyButton, adding && styles.disabled]}>
                        {adding ? <ActivityIndicator size="small" color="#0a0a0a" /> : <ThemedText type="smallBold" style={styles.heroBuyButtonText}>Adicionar</ThemedText>}
                      </Pressable>
                    </Animated.View>
                  </View>
                </View>
                <WiddeVideo product={product} />
              </View>
            )}

            <View style={styles.details}>
              <View style={styles.productHeading}>
                <View style={styles.headingText}>
                  <ThemedText style={styles.productName}>{product.name}</ThemedText>
                  {(product.collection || product.productReference) && (
                    <ThemedText style={styles.productMeta}>
                      {product.collection ? `COLEÇÃO ${product.collection}` : ''}
                      {product.collection && product.productReference ? ' | ' : ''}
                      {product.productReference ? `${product.productReference}` : ''}
                    </ThemedText>
                  )}
									<View style={styles.listPriceContainer}>
										{currentDiscountPercentage !== null && (
											<View style={styles.listPriceRow}>
												<ThemedText style={[styles.listPrice, styles.listPriceValue]}>{money(currentListPrice)}{' '}</ThemedText>
												<ThemedText style={styles.discountPercentage}>(-{currentDiscountPercentage}%)</ThemedText>
											</View>
										)}
										{currentPrice !== null && (
											<View style={styles.priceRow}>
												<ThemedText type="subtitle" style={styles.bestPrice}>{money(currentPrice)}</ThemedText>
												{currentInstallment && (
													<ThemedText style={styles.installmentText}>
														ou {currentInstallment.count}x de {money(currentInstallment.value)}{currentInstallment.interestRate === 0 ? '' : ''}
													</ThemedText>
												)}
											</View>
										)}
									</View>
                </View>
                <Pressable accessibilityLabel={favorite ? 'Remover dos favoritos' : 'Adicionar aos favoritos'} disabled={favoriteLoading} onPress={changeFavorite} style={styles.favoriteButton}>
                  <HeartIcon size={26} color={favorite ? '#C62828' : '#000000'} filled={favorite} />
                </Pressable>
              </View>

              {colorProducts.length > 0 && (
                <View style={styles.selectorGroup}>
                  <ThemedText style={styles.nameTitleColor} type="smallBold">Cor: <ThemedText style={styles.nameColor}>{product.color || 'Selecione'}</ThemedText></ThemedText>
                  <View style={styles.colorList}>
                    {visibleColorProducts.map((colorProduct) => {
                      const selected = colorProduct.id === product.id;
                      return <Pressable key={colorProduct.id} accessibilityLabel={colorProduct.color || colorProduct.name} accessibilityState={{ selected }} onPress={() => { if (!selected) router.push(`/product/${colorProduct.id}`); }} style={[styles.colorOption, selected && styles.selectedColorOption]}><View style={[styles.colorCircle, { backgroundColor: colorValue(colorProduct.color || colorProduct.name) }]} /></Pressable>;
                    })}
                    {hiddenColorCount > 0 && (
                      <Pressable accessibilityLabel={`Ver mais ${hiddenColorCount} cores`} onPress={() => setColorsVisible(true)} style={styles.moreColorsButton}>
                        <ThemedText type="smallBold" style={styles.moreColorsText}>Ver +{hiddenColorCount} {hiddenColorCount === 1 ? 'cor' : 'cores'} ›</ThemedText>
                      </Pressable>
                    )}
                  </View>
                </View>
              )}

              {product.isKit ? (
                product.kitGroups.length > 0 ? (
                  <KitSelector
                    groups={product.kitGroups}
                    selection={kitSelection}
                    onChange={(nextSelection) => {
                      setKitSelection(nextSelection);
                      setSelectionMessage('');
                    }}
                  />
                ) : <ActivityIndicator color="#0a0a0a" />
              ) : Object.entries(variantGroups).map(([name, values]) => (
                <View key={name} style={styles.selectorGroup}>
                  <ThemedText style={styles.selectorGroupVariant} type="smallBold">{name}: <ThemedText style={styles.selectorGroupVariant}>{selectedOptions[name]}</ThemedText></ThemedText>
                  <View style={styles.variantOptions}>
                    {values.map((value) => {
                      const available = optionAvailable(name, value);
                      const selected = selectedOptions[name] === value;
                      return <Pressable key={value} disabled={!available} accessibilityState={{ disabled: !available, selected }} onPress={() => { setSelectionMessage(''); setSelectedOptions((current) => ({ ...current, [name]: value })); }} style={[styles.variantOption, selected && styles.selectedVariant, !available && styles.unavailableVariant]}><ThemedText style={[styles.variantOptionText, selected && styles.selectedVariantText, !available && styles.unavailableVariantText]}>{value}</ThemedText></Pressable>;
                    })}
                  </View>
                </View>
              ))}
              {!!selectionMessage && <ThemedText style={styles.selectionMessage}>{selectionMessage}</ThemedText>}

              <Pressable disabled={adding} onPress={addProduct} style={[styles.mainAddButton, !INLINE_ADD_BUTTON_ENABLED && styles.hiddenMainAddButton]}>
                {/*<ShoppingBagIcon size={18} color="#FFFFFF" />*/}
                {adding ? <ActivityIndicator size="small" color="#FFFFFF" /> : <ThemedText style={styles.mainAddText}>Adicionar à sacola</ThemedText>}
              </Pressable>
              {(sizebayInfo?.linkVFR || sizebayInfo?.linkChart) && <View style={styles.helperButtons}>
                {sizebayInfo.linkVFR && <Pressable accessibilityRole="button" onPress={() => setSizebayModal('vfr')} style={styles.helperButton}><HangerStrokeRoundedIcon size={21} /><ThemedText style={styles.provadorVirtual} type="smallBold">Provador Virtual</ThemedText></Pressable>}
                {sizebayInfo.linkChart && <Pressable accessibilityRole="button" onPress={() => setSizebayModal('chart')} style={styles.helperButton}><TapeMeasureStrokeRoundedIcon size={21} /><ThemedText style={styles.provadorVirtual} type="smallBold">Tabela de medidas</ThemedText></Pressable>}
              </View>}

              <View style={styles.shippingSection}>
                <ThemedText style={styles.sectionTitle}>Calcule o frete e prazo de entrega</ThemedText>
                <View style={styles.shippingRow}>
                  <View style={styles.shippingInputWrap}>
                    <TextInput value={postalCode} onChangeText={updatePostalCode} placeholder="Digite seu CEP" keyboardType="number-pad" maxLength={9} style={styles.shippingInput} />
                    {!!postalCode && <Pressable accessibilityLabel="Limpar CEP" onPress={() => updatePostalCode('')} style={styles.shippingClearButton}>
                      <CloseIcon color="#77716a" size={18} />
                    </Pressable>}
                  </View>
                  <Pressable disabled={shippingLoading} onPress={calculateShipping} style={styles.shippingButton}>{shippingLoading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <ThemedText style={styles.shippingButtonText}>Calcular</ThemedText>}</Pressable>
                </View>
                {!!shippingMessage && <ThemedText style={styles.messageText}>{shippingMessage}</ThemedText>}
                {shippingQuotes.length > 0 && <View style={styles.shippingOptions}>
                  <View style={[styles.shippingQuotesList, shippingQuotes.length > 1 && !shippingOptionsOpen && styles.shippingQuotesListCollapsed]}>
                    {shippingQuotes.map((quote) => <View key={`${quote.deliveryChannel || 'delivery'}-${quote.name}`} style={styles.shippingQuote}>
                      <ThemedText numberOfLines={1} type="smallBold" style={styles.shippingQuoteName}>{quote.name}</ThemedText>
                      <ThemedText numberOfLines={1} themeColor="textSecondary" style={styles.shippingQuoteEstimate}>{quote.isPickupInPoint ? 'Retire em ' : 'Receba em '}{estimateLabel(quote.shippingEstimate)}</ThemedText>
                      <ThemedText numberOfLines={1} type="smallBold" style={styles.shippingQuotePrice}>{quote.price === 0 ? 'Grátis' : money(quote.price)}</ThemedText>
                    </View>)}
                    {shippingQuotes.length > 1 && !shippingOptionsOpen && <LinearGradient
                      pointerEvents="none"
                      colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0)']}
                      start={{ x: 0.5, y: 1 }}
                      end={{ x: 0.5, y: 0 }}
                      style={styles.shippingQuotesFade}
                    />}
                  </View>
                  {shippingQuotes.length > 1 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: shippingOptionsOpen }} onPress={() => setShippingOptionsOpen((value) => !value)} style={styles.shippingMoreButton}>
                    <ThemedText type="smallBold" style={styles.shippingMoreText}>{shippingOptionsOpen ? 'Ver menos' : 'Ver mais'}</ThemedText>
                    <DropdownChevron open={shippingOptionsOpen} />
                  </Pressable>}
                </View>}
              </View>

              <Accordion title="Descrição" open={descriptionOpen} onToggle={() => setDescriptionOpen((value) => !value)}>
                <View style={[styles.descriptionTextClip, !descriptionExpanded && styles.descriptionTextClipCollapsed]}>
                  <ThemedText
                    onTextLayout={(event) => {
                      const nextLineCount = event.nativeEvent.lines.length;
                      setDescriptionLineCount((current) => current === nextLineCount ? current : nextLineCount);
                    }}
                    style={styles.accordionText}>
                    {descriptionText}
                  </ThemedText>
                  {!descriptionExpanded && descriptionLineCount > DESCRIPTION_PREVIEW_LINES && <LinearGradient
                    pointerEvents="none"
                    colors={['rgba(255, 255, 255, 0.98)', 'rgba(255, 255, 255, 0)']}
                    start={{ x: 0.5, y: 1 }}
                    end={{ x: 0.5, y: 0 }}
                    style={styles.descriptionTextFade}
                  />}
                </View>
                {descriptionLineCount > DESCRIPTION_PREVIEW_LINES && <Pressable onPress={() => setDescriptionExpanded((value) => !value)} style={styles.readMoreButton}>
                  <ThemedText style={styles.readMoreText}>{descriptionExpanded ? 'Ler menos' : 'Ler mais'}</ThemedText>
                </Pressable>}
              </Accordion>
              <Accordion title="Composição" open={compositionOpen} onToggle={() => setCompositionOpen((value) => !value)}>
                <ThemedText style={styles.accordionText}>{product.composition || 'Informações não cadastradas.'}</ThemedText>
              </Accordion>
              <Accordion title="Cuidados" open={careOpen} onToggle={() => setCareOpen((value) => !value)}>
                <ThemedText style={styles.accordionText}>{product.care || 'Informações não cadastradas.'}</ThemedText>
              </Accordion>

              {COMPLETE_LOOK_INLINE_ENABLED && lookLoading && <ActivityIndicator color="#0a0a0a" />}
              {COMPLETE_LOOK_INLINE_ENABLED && !lookLoading && lookProducts.length > 1 && <CompleteLook products={lookProducts} onAdded={setAddedItem} />}

              <View style={styles.similarSection}>
                <ThemedText style={styles.similarProducts} type="subtitle">Quem viu isso, viu também</ThemedText>
                {similarLoading && <ProductCarouselSkeleton />}
                {!similarLoading && similarProducts.length > 0 && <ProductCarousel products={similarProducts} nestedScrollEnabled leftInset={Spacing.four} rightInset={Spacing.four} />}
              </View>
            </View>
          </ScrollView>
        )}

        <PdpHeader key={product ? `loaded-${product.id}` : 'loading'} entranceAnimationEnabled={Boolean(product) && PDP_HERO_ENTRANCE_ANIMATION_ENABLED} scrolled={!product || scrollY > 24} onBack={() => router.back()} onLogo={() => router.replace('/')} onSearch={() => router.push('/search')} onCart={() => router.push('/checkout')} />
        {showFloatingButton && product && (
          <View style={styles.floatingBar}>
            <View style={styles.floatingInfo}>
              <ThemedText numberOfLines={1} style={styles.floatingName}>{product.name}</ThemedText>
              {currentPrice !== null && <ThemedText type="smallBold">{money(currentPrice)}</ThemedText>}
            </View>
            <Pressable disabled={adding} onPress={handleFloatingAdd} style={[styles.floatingButton, adding && styles.disabled]}>
              {adding ? <ActivityIndicator size="small" color="#fff" /> : <><ShoppingBagIcon size={18} color="#fff" /><ThemedText type="smallBold" style={styles.floatingButtonText}>Adicionar</ThemedText></>}
            </Pressable>
          </View>
        )}
        {product && <ProductQuickView
          product={product}
          visible={quickViewVisible}
          onClose={() => setQuickViewVisible(false)}
          kitSelection={product.isKit ? kitSelection : undefined}
          onKitSelectionChange={(nextSelection) => {
            setKitSelection(nextSelection);
            setSelectionMessage('');
          }}
        />}
        {COMPLETE_LOOK_MODAL_ENABLED && product && <CompleteLookModal
          products={completeLookModalProducts}
          visible={completeLookModalVisible}
          onClose={() => setCompleteLookModalVisible(false)}
          onAdded={(items) => {
            setCompleteLookModalVisible(false);
            setAddedItem(items);
          }}
        />}
        {product && <SimilarProductsModal
          products={similarProducts}
          loading={similarLoading}
          visible={similarModalVisible}
          onClose={() => setSimilarModalVisible(false)}
          onProductPress={(similarProduct) => {
            setSimilarModalVisible(false);
            router.push(`/product/${similarProduct.id}`);
          }}
        />}
        <ColorOptionsModal
          products={colorProducts}
          visible={colorsVisible}
          selectedProductId={product?.id}
          onClose={() => setColorsVisible(false)}
          onSelect={(colorProduct) => {
            setColorsVisible(false);
            if (colorProduct.id !== product?.id) router.replace(`/product/${colorProduct.id}`);
          }}
        />
        <ProductImageViewer
          images={galleryImages}
          visible={imageViewerVisible}
          initialIndex={viewerIndex}
          onClose={() => setImageViewerVisible(false)}
          onIndexChange={(index) => {
            setViewerIndex(index);
            setImageIndex(index);
            galleryListRef.current?.scrollToIndex({ index, animated: false });
          }}
        />
        <SizebayModal
          visible={Boolean(sizebayModal && sizebayFrameUrl)}
          frameUrl={sizebayFrameUrl}
          title={sizebayModal === 'vfr' ? 'Provador Virtual' : 'Tabela de medidas'}
          onClose={() => setSizebayModal(null)}
        />
        <LoginRequiredModal
          visible={loginModalVisible}
          onClose={() => setLoginModalVisible(false)}
          onLogin={() => {
            setLoginModalVisible(false);
            router.push('/account?view=access' as never);
          }}
        />
        <AddedToCartModal
          item={addedItem}
          visible={Boolean(addedItem)}
          onClose={() => setAddedItem(null)}
          onViewCart={() => {
            setAddedItem(null);
            setCompleteLookModalVisible(false);
            router.push('/checkout');
          }}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

function ProductImageViewer({
  images,
  visible,
  initialIndex,
  onClose,
  onIndexChange,
}: {
  images: string[];
  visible: boolean;
  initialIndex: number;
  onClose: () => void;
  onIndexChange: (index: number) => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<string>>(null);
  const [viewerSize, setViewerSize] = useState({ width, height });
  const [currentIndex, setCurrentIndex] = useState(0);
  const safeInitialIndex = Math.min(Math.max(initialIndex, 0), Math.max(images.length - 1, 0));
  const pageWidth = viewerSize.width || width;
  const pageHeight = viewerSize.height || height;

  useEffect(() => {
    if (!visible || images.length === 0) return;
    setCurrentIndex(safeInitialIndex);
    const timeout = setTimeout(() => {
      listRef.current?.scrollToIndex({ index: safeInitialIndex, animated: false });
    }, 0);
    return () => clearTimeout(timeout);
  }, [images.length, pageWidth, safeInitialIndex, visible]);

  if (images.length === 0) return null;

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" statusBarTranslucent onRequestClose={onClose}>
      <View
        style={styles.viewer}
        onLayout={(event) => {
          const nextSize = event.nativeEvent.layout;
          setViewerSize((current) => current.width === nextSize.width && current.height === nextSize.height
            ? current
            : { width: nextSize.width, height: nextSize.height });
        }}>
        <FlatList
          ref={listRef}
          data={images}
          style={styles.viewerList}
          contentContainerStyle={styles.viewerListContent}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={safeInitialIndex}
          getItemLayout={(_, index) => ({ length: pageWidth, offset: pageWidth * index, index })}
          keyExtractor={(image, index) => `${image}-${index}`}
          onMomentumScrollEnd={(event) => {
            const nextIndex = Math.min(Math.max(Math.round(event.nativeEvent.contentOffset.x / pageWidth), 0), images.length - 1);
            setCurrentIndex(nextIndex);
            onIndexChange(nextIndex);
          }}
          renderItem={({ item }) => (
            <View style={[styles.viewerPage, { width: pageWidth, height: pageHeight }]}>
              <Image source={{ uri: item }} style={[styles.viewerImage, { width: pageWidth, height: pageHeight }]} contentFit="cover" />
            </View>
          )}
        />
        <View style={[styles.viewerTopBar, { paddingTop: insets.top + 12 }]}>
          <View style={styles.viewerCounter}>
            <ThemedText style={styles.viewerText}>{currentIndex + 1}/{images.length}</ThemedText>
          </View>
          <Pressable accessibilityLabel="Fechar imagem" onPress={onClose} style={styles.viewerClose}>
            <ThemedText style={styles.viewerCloseText}>✕</ThemedText>
          </Pressable>
        </View>
        {images.length > 1 && (
          <AnimatedPaginationDots
            count={images.length}
            activeIndex={currentIndex}
            activeWidth={20}
            activeColor="#FFFFFF"
            inactiveColor="#FFFFFF"
            dotSize={6}
            gap={6}
            pointerEvents="none"
            accessibilityLabel={`Imagem ${currentIndex + 1} de ${images.length}`}
            style={[styles.viewerDots, { bottom: Math.max(insets.bottom, 20) + 20 }]}
          />
        )}
      </View>
    </Modal>
  );
}

function lookSizeInfo(product: Product) {
  const variationNames = Array.from(new Set(product.variants.flatMap((variant) => Object.keys(variant.variations))));
  const name = variationNames.find(isSizeVariationName);
  if (!name) return { name: '', options: [] as Array<{ value: string; available: boolean }> };
  const values = sortVariationValues(name, Array.from(new Set(product.variants.map((variant) => variant.variations[name]).filter(Boolean))));
  return {
    name,
    options: values.map((value) => ({ value, available: product.variants.some((variant) => variant.available && variant.variations[name] === value) })),
  };
}

function kitItemSize(item: ProductKitItem) {
  return Object.entries(item.variations).find(([name]) => isSizeVariationName(name))?.[1] ?? '';
}

function lookKitSizeOptions(group: ProductKitGroup) {
  const values = sortVariationValues('Tamanho', Array.from(new Set(group.items.map(kitItemSize).filter(Boolean))));
  return values.map((value) => {
    const item = group.items.find((candidate) => kitItemSize(candidate) === value && candidate.available)
      ?? group.items.find((candidate) => kitItemSize(candidate) === value);
    return { value, itemId: item?.itemId ?? '', available: Boolean(item?.available) };
  }).filter((option) => option.itemId);
}

function CompleteLook({ products, onAdded }: { products: Product[]; onAdded: (items: AddedProductInfo[]) => void }) {
  const [selectedSizes, setSelectedSizes] = useState<Record<string, string>>({});
  const [selectedKitSizes, setSelectedKitSizes] = useState<Record<string, Record<string, string>>>({});
  const [openSize, setOpenSize] = useState<string | null>(null);
  const [replacementIndex, setReplacementIndex] = useState(0);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [buyingTogether, setBuyingTogether] = useState(false);
  const [selectionErrors, setSelectionErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');

  const currentProduct = products[0];
  const recommendations = products.slice(1).filter((product, index, all) => product.id !== currentProduct?.id && all.findIndex((item) => item.id === product.id) === index).slice(0, 2);
  const displayedRecommendation = recommendations[replacementIndex % Math.max(recommendations.length, 1)];
  const rows = [currentProduct, displayedRecommendation].filter((product): product is Product => Boolean(product));
  const variants = rows.map((product) => {
    const size = lookSizeInfo(product);
    const selected = selectedSizes[product.id];
    const isKit = product.isKit;
    const kitSelections = selectedKitSizes[product.id] ?? {};
    const selectedKitItems = isKit
      ? product.kitGroups
        .map((group) => group.items.find((item) => item.itemId === kitSelections[group.productId]))
        .filter((item): item is ProductKitItem => Boolean(item))
      : [];
    return {
      product,
      size,
      isKit,
      kitSelections,
      selectedKitItems,
      selectionComplete: isKit
        ? product.kitGroups.length > 0 && selectedKitItems.length === product.kitGroups.length
        : !size.name || Boolean(product.variants.find((variant) => variant.available && variant.variations[size.name] === selected)),
      selectedVariant: !isKit && size.name
        ? product.variants.find((variant) => variant.available && variant.variations[size.name] === selected)
        : !isKit ? product.variants.find((variant) => variant.available) ?? product.variants[0] : undefined,
    };
  });
  const total = variants.reduce((sum, item) => sum + (item.selectedVariant?.price ?? item.product.price ?? 0), 0);

  function addedProductInfo(item: (typeof variants)[number]): AddedProductInfo {
    const selectedOptions: Record<string, string> = {};
    if (item.isKit) {
      for (const group of item.product.kitGroups) {
        const selectedItem = item.selectedKitItems.find((kitItem) => kitItem.itemId === item.kitSelections[group.productId]);
        const sizeName = selectedItem && Object.keys(selectedItem.variations).find(isSizeVariationName);
        if (selectedItem && sizeName) selectedOptions[group.productName] = selectedItem.variations[sizeName];
      }
    } else {
      Object.assign(selectedOptions, item.selectedVariant?.variations ?? {});
    }

    return {
      product: item.product,
      variant: item.selectedVariant,
      selectedOptions,
      price: item.selectedVariant?.price ?? item.product.price,
    };
  }

  function selectKitSize(productId: string, groupId: string, itemId: string) {
    setSelectedKitSizes((current) => ({
      ...current,
      [productId]: { ...(current[productId] ?? {}), [groupId]: itemId },
    }));
    setSelectionErrors((current) => { const next = { ...current }; delete next[productId]; return next; });
    setOpenSize(null);
    setMessage('');
  }

  async function addLookProduct(product: Product) {
    const item = variants.find((value) => value.product.id === product.id);
    if (!item?.selectionComplete) {
      setSelectionErrors((current) => ({ ...current, [product.id]: 'Selecione o tamanho para adicionar à sacola.' }));
      return;
    }
    setAddingId(product.id);
    setSelectionErrors((current) => { const next = { ...current }; delete next[product.id]; return next; });
    setMessage('');
    try {
      let orderForm = await getOrderForm();
      if (item.isKit) {
        for (const selectedKitItem of item.selectedKitItems) {
          orderForm = await addItemToCart({
            orderFormId: orderForm.orderFormId,
            itemId: selectedKitItem.itemId,
            sellerId: selectedKitItem.sellerId,
            quantity: selectedKitItem.amount,
          });
        }
      } else if (item.selectedVariant) {
        orderForm = await addItemToCart({ orderFormId: orderForm.orderFormId, itemId: item.selectedVariant.itemId, sellerId: item.selectedVariant.sellerId });
      }
      onAdded([addedProductInfo(item)]);
    } catch {
      setMessage('Não foi possível adicionar o produto agora.');
    } finally {
      setAddingId(null);
    }
  }

  async function buyTogether() {
    const missing = variants.find((item) => !item.selectionComplete);
    if (missing) {
      setSelectionErrors(Object.fromEntries(variants.filter((item) => !item.selectionComplete).map((item) => [item.product.id, 'Selecione o tamanho para adicionar à sacola.'])));
      return;
    }
    setBuyingTogether(true);
    setMessage('');
    try {
      let orderForm = await getOrderForm();
      for (const item of variants) {
        if (item.isKit) {
          for (const selectedKitItem of item.selectedKitItems) {
            orderForm = await addItemToCart({
              orderFormId: orderForm.orderFormId,
              itemId: selectedKitItem.itemId,
              sellerId: selectedKitItem.sellerId,
              quantity: selectedKitItem.amount,
            });
          }
        } else if (item.selectedVariant) {
          orderForm = await addItemToCart({ orderFormId: orderForm.orderFormId, itemId: item.selectedVariant.itemId, sellerId: item.selectedVariant.sellerId });
        }
      }
      onAdded(variants.map(addedProductInfo));
    } catch {
      setMessage('Não foi possível adicionar o conjunto agora.');
    } finally {
      setBuyingTogether(false);
    }
  }

  return (
    <View style={styles.lookSection}>
      <ThemedText style={styles.lookTitle}>Complete o look</ThemedText>
      <ThemedText style={styles.lookSubtitle}>Sinta a experiência HOPE completa.</ThemedText>
      {variants.map((lookItem, index) => {
        const { product, size, selectedVariant } = lookItem;
        const rowOpen = openSize === product.id || openSize?.startsWith(`${product.id}:`);
        return (
          <View key={product.id} style={[styles.lookRow, rowOpen && styles.lookRowOpen]}>
          <View style={styles.lookImageWrap}>
            {!!product.imageUrl && <Image source={{ uri: product.imageUrl }} style={styles.lookImage} contentFit="cover" />}
            {index === 0 ? <View style={styles.lookTag}><ThemedText style={styles.lookTagText}>Você está vendo</ThemedText></View> : <Pressable disabled={recommendations.length < 2} onPress={() => { setReplacementIndex((value) => (value + 1) % recommendations.length); setOpenSize(null); setMessage(''); }} style={[styles.lookTag, styles.lookTagInteractive, recommendations.length < 2 && styles.lookTagDisabled]}><ExchangeIcon color="#0a0a0a" size={14} /><ThemedText style={styles.lookTagText}>Trocar</ThemedText></Pressable>}
          </View>
          <View style={styles.lookInfo}>
            <ThemedText numberOfLines={2} style={styles.lookName}>{product.name}</ThemedText>
            <ThemedText type="subtitle" style={styles.lookPrice}>{money(selectedVariant?.price ?? product.price)}</ThemedText>
            {lookItem.isKit ? (
              <View style={styles.lookKitSelectors}>
                {product.kitGroups.map((group) => {
                  const selectorKey = `${product.id}:${group.productId}`;
                  const selectedItem = group.items.find((item) => item.itemId === lookItem.kitSelections[group.productId]);
                  const options = lookKitSizeOptions(group);
                  return (
                    <View key={group.productId} style={[styles.lookSelectorWrap, openSize === selectorKey && styles.lookSelectorOpen]}>
                      <Pressable onPress={() => setOpenSize(openSize === selectorKey ? null : selectorKey)} style={[styles.lookSelect, selectionErrors[product.id] && styles.lookSelectError]}>
                        <ThemedText style={styles.lookSelectedValue}>{selectedItem ? kitItemSize(selectedItem) : 'Tamanho'}</ThemedText>
                        <DropdownChevron open={openSize === selectorKey} />
                      </Pressable>
                      {openSize === selectorKey && <View style={styles.lookOptions}>{options.map((option) => <Pressable key={option.itemId} disabled={!option.available} onPress={() => selectKitSize(product.id, group.productId, option.itemId)} style={[styles.lookOption, !option.available && styles.lookUnavailable]}><ThemedText style={[styles.lookOptionText, !option.available && styles.lookUnavailableText]}>{option.value}</ThemedText></Pressable>)}</View>}
                    </View>
                  );
                })}
                {!!selectionErrors[product.id] && <ThemedText style={styles.lookSelectionError}>{selectionErrors[product.id]}</ThemedText>}
              </View>
            ) : !!size.name && (
              <View style={styles.lookSelectorWrap}>
                <Pressable onPress={() => setOpenSize(openSize === product.id ? null : product.id)} style={[styles.lookSelect, selectionErrors[product.id] && styles.lookSelectError]}>
                  <ThemedText style={styles.lookSelectedValue}>{selectedSizes[product.id] || 'Tamanho'}</ThemedText>
                  <DropdownChevron open={openSize === product.id} />
                </Pressable>
                {openSize === product.id && <View style={styles.lookOptions}>{size.options.map((option) => <Pressable key={option.value} disabled={!option.available} onPress={() => { setSelectedSizes((current) => ({ ...current, [product.id]: option.value })); setSelectionErrors((current) => { const next = { ...current }; delete next[product.id]; return next; }); setOpenSize(null); setMessage(''); }} style={[styles.lookOption, !option.available && styles.lookUnavailable]}><ThemedText style={[styles.lookOptionText, !option.available && styles.lookUnavailableText]}>{option.value}</ThemedText></Pressable>)}</View>}
                {!!selectionErrors[product.id] && <ThemedText style={styles.lookSelectionError}>{selectionErrors[product.id]}</ThemedText>}
              </View>
            )}
            <Pressable disabled={addingId === product.id} onPress={() => addLookProduct(product)} style={styles.lookAddButton}>
              {addingId === product.id ? <ActivityIndicator size="small" color="#0a0a0a" /> : <ThemedText type="smallBold">Adicionar à sacola</ThemedText>}
            </Pressable>
          </View>
        </View>
        );
      })}
      <View style={styles.lookSummary}>
        <ThemedText>Leve os {rows.length} produtos por:</ThemedText>
        <ThemedText type="subtitle" style={styles.lookTotal}>{money(total)}</ThemedText>
        <Pressable disabled={buyingTogether} onPress={buyTogether} style={styles.lookBuyButton}>
          {buyingTogether ? <ActivityIndicator size="small" color="#0a0a0a" /> : <ThemedText type="smallBold">Comprar junto</ThemedText>}
        </Pressable>
      </View>
      {!!message && <ThemedText style={styles.messageText}>{message}</ThemedText>}
    </View>
  );
}

function PdpHeader({ entranceAnimationEnabled, scrolled, onBack, onLogo, onSearch, onCart }: { entranceAnimationEnabled: boolean; scrolled: boolean; onBack: () => void; onLogo: () => void; onSearch: () => void; onCart: () => void }) {
  const insets = useSafeAreaInsets();
  const heroMode = !scrolled;
  return (
    <View style={[styles.header, { paddingTop: insets.top, minHeight: 52 + insets.top }, heroMode ? styles.heroHeader : styles.scrolledHeader]}>
      <Animated.View entering={entranceAnimationEnabled ? HERO_HEADER_BACK_ENTERING : undefined} style={styles.headerSide}>
        <Pressable accessibilityLabel="Voltar" onPress={onBack} style={[styles.headerButton, heroMode && styles.heroHeaderButton]}>
          <ArrowLeftIAIcon color="#0a0a0a" size={21} />
        </Pressable>
      </Animated.View>
      {heroMode ? <View style={styles.logoPlaceholder} /> : <Pressable accessibilityLabel="Ir para o início" onPress={onLogo} style={styles.logoButton}><HopeLogoIcon color="#0a0a0a" width={76} height={20} /></Pressable>}
      <Animated.View entering={entranceAnimationEnabled ? HERO_HEADER_ACTIONS_ENTERING : undefined} style={[styles.headerSide, styles.headerActions]}>
        <AssistantHeaderButton color="#FFFFFF" size={22} style={[styles.headerButton, heroMode && styles.heroHeaderButton]} />
        <Pressable accessibilityLabel="Buscar" onPress={onSearch} style={[styles.headerButton, heroMode && styles.heroHeaderButton]}>
          <SearchIcon size={22} color="#0a0a0a" />
        </Pressable>
        <CartIconButton color="#0a0a0a" onPress={onCart} style={[styles.headerButton, heroMode && styles.heroHeaderButton]} />
      </Animated.View>
    </View>
  );
}

function Accordion({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return <View style={styles.accordion}><Pressable accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.accordionHeader}><ThemedText style={styles.accordionTitle}>{title}</ThemedText><DropdownChevron open={open} /></Pressable>{open && <View style={styles.accordionContent}>{children}</View>}</View>;
}

function DropdownChevron({ open }: { open: boolean }) {
  return <View style={[styles.dropdownChevron, open && styles.dropdownChevronOpen]}><ChevronRightIcon color="#625d57" size={16} /></View>;
}

function ColorOptionsModal({ products, visible, selectedProductId, onClose, onSelect }: { products: Product[]; visible: boolean; selectedProductId?: string; onClose: () => void; onSelect: (product: Product) => void }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <ThemedView style={styles.colorModal}>
        <SafeAreaView style={styles.colorModalSafeArea}>
          <BottomSheetHandle />
          <View style={styles.colorModalHeader}>
            <ThemedText style={styles.titleColorModal} type="subtitle">Ver cores ({products.length})</ThemedText>
            <Pressable accessibilityLabel="Fechar cores" onPress={onClose} style={styles.colorModalClose}>
              <ThemedText style={styles.colorModalCloseText}>✕</ThemedText>
            </Pressable>
          </View>
          <FlatList
            data={products}
            numColumns={3}
            keyExtractor={(item) => item.id}
            columnWrapperStyle={styles.colorModalRow}
            contentContainerStyle={styles.colorModalList}
            renderItem={({ item }) => {
              const selected = item.id === selectedProductId;
              return (
                <Pressable accessibilityState={{ selected }} onPress={() => onSelect(item)} style={[styles.colorModalItem, selected && styles.selectedColorModalItem]}>
                  {!!item.imageUrl && <Image source={{ uri: item.imageUrl }} style={styles.colorModalImage} contentFit="cover" />}
                  <ThemedText type="smallBold" numberOfLines={2} style={styles.colorModalName}>{item.color || item.name}</ThemedText>
                </Pressable>
              );
            }}
          />
        </SafeAreaView>
      </ThemedView>
    </Modal>
  );
}
