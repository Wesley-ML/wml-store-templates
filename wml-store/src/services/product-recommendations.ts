import { storeConfig } from '@/config/store';

import { getJson } from './http';

type VtexRecommendationResponse = {
  data?: {
    productRecommendations?: Array<{ productId?: string | number | null }> | null;
  } | null;
  errors?: Array<{ message?: string }>;
};

const PRODUCT_VIEW_RECOMMENDATIONS_QUERY = `
  query ProductViewRecommendations($identifier: ProductUniqueIdentifier!, $type: CrossSelingInputEnum!) {
    productRecommendations(identifier: $identifier, type: $type) @context(provider: "vtex.search-graphql") {
      productId
    }
  }
`;

export async function getWhoSawAlsoSawProductIds(productId: string): Promise<string[]> {
  const normalizedId = productId.trim();
  if (!normalizedId) return [];

  const endpoint = new URL('/_v/segment/graphql/v1', storeConfig.vtexBaseUrl);
  endpoint.searchParams.set('workspace', 'master');
  endpoint.searchParams.set('domain', 'store');
  endpoint.searchParams.set('locale', 'pt-BR');

  const response = await getJson<VtexRecommendationResponse>(endpoint.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      operationName: 'ProductViewRecommendations',
      query: PRODUCT_VIEW_RECOMMENDATIONS_QUERY,
      variables: {
        identifier: { field: 'id', value: normalizedId },
        type: 'view',
      },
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
