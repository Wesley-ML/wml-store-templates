import { getStoredJson, setStoredJson } from './storage';

const STORAGE_KEY = 'wml:recently-viewed-products:v1';
const MAX_RECENT_PRODUCTS = 12;
const EXPIRATION_MS = 7 * 24 * 60 * 60 * 1000;

type RecentlyViewedProduct = {
  productId: string;
  viewedAt: number;
};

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
      return [{ productId, viewedAt }];
    }).slice(0, MAX_RECENT_PRODUCTS);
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

export function rememberRecentlyViewedProduct(productId: string): Promise<void> {
  const normalizedId = productId.trim();
  if (!normalizedId) return Promise.resolve();

  writeQueue = writeQueue
    .catch(() => undefined)
    .then(async () => {
      const products = await readStoredProducts();
      const nextProducts: RecentlyViewedProduct[] = [
        { productId: normalizedId, viewedAt: Date.now() },
        ...products.filter((product) => product.productId !== normalizedId),
      ].slice(0, MAX_RECENT_PRODUCTS);

      await setStoredJson(STORAGE_KEY, nextProducts);
      notifyListeners();
    })
    .catch(() => undefined);

  return writeQueue;
}

export function subscribeToRecentlyViewedProducts(listener: RecentlyViewedListener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
