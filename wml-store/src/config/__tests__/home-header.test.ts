import { describe, expect, it } from 'vitest';

import { readHomeHeaderVisualStyle } from '../home-header';

describe('readHomeHeaderVisualStyle', () => {
  it('reads the localized configuration group returned by Headless CMS', () => {
    expect(readHomeHeaderVisualStyle({
      sections: [],
      cabeçalho: {
        homeHeader: {
          visualStyle: 'glass',
        },
      },
    })).toBe('glass');
  });

  it('keeps the standard style when the setting is absent or invalid', () => {
    expect(readHomeHeaderVisualStyle({ sections: [] })).toBe('standard');
    expect(readHomeHeaderVisualStyle({ cabeçalho: { homeHeader: { visualStyle: 'unknown' } } })).toBe('standard');
  });

  it('supports the existing settings and theme fallback paths', () => {
    expect(readHomeHeaderVisualStyle({ settings: { homeHeader: { visualStyle: 'glass' } } })).toBe('glass');
    expect(readHomeHeaderVisualStyle({ tema: { homeHeader: { visualStyle: 'glass' } } })).toBe('glass');
  });
});
