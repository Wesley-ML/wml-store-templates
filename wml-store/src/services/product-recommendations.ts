import { storeConfig } from '@/config/store';

import { getJson } from './http';

type VtexRecommendationResponse = {
  data?: {
    productRecommendations?: Array<{ productId?: string | number | null }> | null;
  } | null;
  errors?: Array<{ message?: string }>;
};

function productViewRecommendationsQuery(productId: string) {
  return `
  query ProductViewRecommendations {
    productRecommendations(
      identifier: { field: id, value: ${JSON.stringify(productId)} }
      type: view
    ) @context(provider: "vtex.search-graphql") {
      productId
    }
  }
`;
}

export async function getWhoSawAlsoSawProductIds(productId: string): Promise<string[]> {
  const normalizedId = productId.trim();
  if (!normalizedId) return [];

  const endpoint = new URL('/api/io/_v/private/graphql/v1', storeConfig.vtexBaseUrl);

  const response = await getJson<VtexRecommendationResponse>(endpoint.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: productViewRecommendationsQuery(normalizedId),
    }),
  });

  if (response.errors?.length && !response.data?.productRecommendations) {
    throw new Error(response.errors.map((error) => error.message).filter(Boolean).join('; ') || 'VTEX recommendations failed');
  }

  const seen = new Set<string>();
  return (response.data?.productRecommendations ?? []).flatMap((product) => {
    const id = product?.productId === undefined || product?.productId === null ? '' : String(product.productId).trim();
    if (!id || seen.has(id)) return [];
    seen.add(id);
    return [id];
  });
}
