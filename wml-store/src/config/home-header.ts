type HomeHeaderVisualStyle = 'standard' | 'glass';

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function readHomeHeaderVisualStyle(value: unknown): HomeHeaderVisualStyle {
  const root = asRecord(value);
  if (!root) return 'standard';

  const sources = [
    asRecord(root['cabeçalho'])?.homeHeader,
    asRecord(root.cabecalho)?.homeHeader,
    asRecord(root.settings)?.homeHeader,
    asRecord(root.tema)?.homeHeader,
    root.homeHeader,
  ];
  const setting = sources.map(asRecord).find((source) => source?.visualStyle !== undefined);
  return setting?.visualStyle === 'glass' ? 'glass' : 'standard';
}
