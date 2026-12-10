import { getStoredJson, setStoredJson } from './storage';

const STORAGE_KEY = 'wml:recently-viewed-products:v1';
const PDP_HISTORY_STORAGE_KEY = 'wml:recently-viewed-pdp-products:v1';
const PLP_HISTORY_STORAGE_KEY = 'wml:recently-viewed-plp-products:v1';
const MAX_RECENT_PRODUCTS = 12;
const MAX_STORED_PRODUCTS = 36;
const EXPIRATION_MS = 7 * 24 * 60 * 60 * 1000;
const PDP_HISTORY_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_PDP_HISTORY_PRODUCTS = 14;
const PLP_HISTORY_EXPIRATION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_PLP_HISTORY_PRODUCTS = 14;

type PdpHistoryProduct = {
  productId: string;
  viewedAt: number;
};

type PlpHistoryProduct = {
  productId: string;
  viewedAt: number;
};

type RecentlyViewedProduct = {
  productId: string;
  viewedAt: number;
  recommendationSeed: boolean;
};

export type RecentlyViewedProductSource = 'pdp' | 'cart' | 'plp';

type RecentlyViewedListener = () => void;

const listeners = new Set<RecentlyViewedListener>();
let writeQueue: Promise<void> = Promise.resolve();

async function readStoredProducts(): Promise<RecentlyViewedProduct[]> {
  try {
    const stored = await getStoredJson<unknown>(STORAGE_KEY);
    if (!Array.isArray(stored)) return [];

    const now = Date.now();
    const seen = new Set<string>();

    return stored.flatMap((value) => {
      if (!value || typeof value !== 'object') return [];
      const candidate = value as Partial<RecentlyViewedProduct>;
      const productId = typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
      const viewedAt = candidate.viewedAt;
      if (!productId || typeof viewedAt !== 'number' || !Number.isFinite(viewedAt)) return [];
      if (now - viewedAt > EXPIRATION_MS || viewedAt > now) return [];
      if (seen.has(productId)) return [];
      seen.add(productId);
      // Keep this marker during migration so PLP-only impressions do not become
      // PDP history seeds.
      return [{ productId, viewedAt, recommendationSeed: candidate.recommendationSeed === true }];
    }).slice(0, MAX_STORED_PRODUCTS);
  } catch {
    return [];
  }
}

async function readPdpHistory(): Promise<PdpHistoryProduct[]> {
  try {
    const stored = await getStoredJson<unknown>(PDP_HISTORY_STORAGE_KEY);
    if (Array.isArray(stored)) {
      const now = Date.now();
      const seen = new Set<string>();
      return stored.flatMap((value) => {
        if (!value || typeof value !== 'object') return [];
        const candidate = value as Partial<PdpHistoryProduct>;
        const productId = typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
        const viewedAt = candidate.viewedAt;
        if (!productId || typeof viewedAt !== 'number' || !Number.isFinite(viewedAt)) return [];
        if (now - viewedAt > PDP_HISTORY_EXPIRATION_MS || viewedAt > now || seen.has(productId)) return [];
        seen.add(productId);
        return [{ productId, viewedAt }];
      }).slice(0, MAX_PDP_HISTORY_PRODUCTS);
    }

    // Migrate explicitly marked PDP/cart history from the previous shelf version.
    // The current cart is still supplied separately when recommendations load.
    const legacyProducts = await getStoredJson<unknown>(STORAGE_KEY);
    if (!Array.isArray(legacyProducts)) {
      await setStoredJson(PDP_HISTORY_STORAGE_KEY, []);
      return [];
    }
    const now = Date.now();
    const seen = new Set<string>();
    const migrated = legacyProducts.flatMap((value) => {
      if (!value || typeof value !== 'object') return [];
      const candidate = value as Partial<RecentlyViewedProduct>;
      const productId = typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
      const viewedAt = candidate.viewedAt;
      if (!candidate.recommendationSeed || !productId || typeof viewedAt !== 'number' || !Number.isFinite(viewedAt)) return [];
      if (now - viewedAt > PDP_HISTORY_EXPIRATION_MS || viewedAt > now || seen.has(productId)) return [];
      seen.add(productId);
      return [{ productId, viewedAt }];
    }).slice(0, MAX_PDP_HISTORY_PRODUCTS);
    await setStoredJson(PDP_HISTORY_STORAGE_KEY, migrated);
    return migrated;
  } catch {
    return [];
  }
}

async function readPlpHistory(): Promise<PlpHistoryProduct[]> {
  try {
    const stored = await getStoredJson<unknown>(PLP_HISTORY_STORAGE_KEY);
    if (Array.isArray(stored)) {
      const now = Date.now();
      const seen = new Set<string>();
      return stored.flatMap((value) => {
        if (!value || typeof value !== 'object') return [];
        const candidate = value as Partial<PlpHistoryProduct>;
        const productId = typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
        const viewedAt = candidate.viewedAt;
        if (!productId || typeof viewedAt !== 'number' || !Number.isFinite(viewedAt)) return [];
        if (now - viewedAt > PLP_HISTORY_EXPIRATION_MS || viewedAt > now || seen.has(productId)) return [];
        seen.add(productId);
        return [{ productId, viewedAt }];
      }).slice(0, MAX_PLP_HISTORY_PRODUCTS);
    }

    // Older app versions kept PLP impressions in the shared list with the
    // recommendationSeed marker set to false.
    const legacyProducts = await getStoredJson<unknown>(STORAGE_KEY);
    if (!Array.isArray(legacyProducts)) {
      await setStoredJson(PLP_HISTORY_STORAGE_KEY, []);
      return [];
    }
    const now = Date.now();
    const seen = new Set<string>();
    const migrated = legacyProducts.flatMap((value) => {
      if (!value || typeof value !== 'object') return [];
      const candidate = value as Partial<RecentlyViewedProduct>;
      const productId = typeof candidate.productId === 'string' ? candidate.productId.trim() : '';
      const viewedAt = candidate.viewedAt;
      if (candidate.recommendationSeed !== false || !productId || typeof viewedAt !== 'number' || !Number.isFinite(viewedAt)) return [];
      if (now - viewedAt > PLP_HISTORY_EXPIRATION_MS || viewedAt > now || seen.has(productId)) return [];
      seen.add(productId);
      return [{ productId, viewedAt }];
    }).slice(0, MAX_PLP_HISTORY_PRODUCTS);
    await setStoredJson(PLP_HISTORY_STORAGE_KEY, migrated);
    return migrated;
  } catch {
    return [];
  }
}

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // A shelf refresh must not interfere with recording a product view.
    }
  });
}

export async function getRecentlyViewedProductIds(limit = MAX_RECENT_PRODUCTS): Promise<string[]> {
  await writeQueue;
  const normalizedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.min(MAX_RECENT_PRODUCTS, Math.floor(limit)))
    : MAX_RECENT_PRODUCTS;
  const products = await readStoredProducts();
  return products.slice(0, normalizedLimit).map((product) => product.productId);
}

export async function getRecentlyViewedPdpProductIds(limit = MAX_PDP_HISTORY_PRODUCTS): Promise<string[]> {
  await writeQueue;
  const normalizedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.min(MAX_PDP_HISTORY_PRODUCTS, Math.floor(limit)))
    : MAX_PDP_HISTORY_PRODUCTS;
  const products = await readPdpHistory();
  return products.slice(0, normalizedLimit).map((product) => product.productId);
}

export async function getRecentlyViewedPlpProductIds(limit = MAX_PLP_HISTORY_PRODUCTS): Promise<string[]> {
  await writeQueue;
  const normalizedLimit = Number.isFinite(limit)
    ? Math.max(0, Math.min(MAX_PLP_HISTORY_PRODUCTS, Math.floor(limit)))
    : MAX_PLP_HISTORY_PRODUCTS;
  const products = await readPlpHistory();
  return products.slice(0, normalizedLimit).map((product) => product.productId);
}

export function rememberRecentlyViewedProduct(
  productId: string,
  source: RecentlyViewedProductSource = 'pdp',
): Promise<void> {
  const normalizedId = productId.trim();
  if (!normalizedId) return Promise.resolve();

  writeQueue = writeQueue
    .catch(() => undefined)
    .then(async () => {
      const products = await readStoredProducts();
      const [pdpHistory, plpHistory] = await Promise.all([readPdpHistory(), readPlpHistory()]);
      const previousRecord = products.find((product) => product.productId === normalizedId);
      const viewedAt = Date.now();
      const nextProducts: RecentlyViewedProduct[] = [
        {
          productId: normalizedId,
          viewedAt,
          recommendationSeed: source === 'plp' ? previousRecord?.recommendationSeed ?? false : true,
        },
        ...products.filter((product) => product.productId !== normalizedId),
      ].slice(0, MAX_STORED_PRODUCTS);

      await setStoredJson(STORAGE_KEY, nextProducts);
      if (source === 'pdp') {
        const nextPdpHistory: PdpHistoryProduct[] = [
          { productId: normalizedId, viewedAt },
          ...pdpHistory.filter((product) => product.productId !== normalizedId),
        ].slice(0, MAX_PDP_HISTORY_PRODUCTS);
        await setStoredJson(PDP_HISTORY_STORAGE_KEY, nextPdpHistory).catch(() => undefined);
      }
      if (source === 'plp') {
        const nextPlpHistory: PlpHistoryProduct[] = [
          { productId: normalizedId, viewedAt },
          ...plpHistory.filter((product) => product.productId !== normalizedId),
        ].slice(0, MAX_PLP_HISTORY_PRODUCTS);
        await setStoredJson(PLP_HISTORY_STORAGE_KEY, nextPlpHistory).catch(() => undefined);
      }
      notifyListeners();
    })
    .catch(() => undefined);

  return writeQueue;
}

export function subscribeToRecentlyViewedProducts(listener: RecentlyViewedListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
