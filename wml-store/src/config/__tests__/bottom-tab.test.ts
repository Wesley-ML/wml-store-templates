import { describe, expect, it } from 'vitest';

import { DEFAULT_BOTTOM_TAB_SETTINGS, readBottomTabSettings } from '../bottom-tab';

describe('readBottomTabSettings', () => {
  it('reads the glass selection from the global Headless CMS document', () => {
    expect(readBottomTabSettings({
      sections: [
        {
          name: 'BottomTabSettings',
          data: { visualStyle: 'glass' },
        },
      ],
    }).visualStyle).toBe('glass');
  });

  it('keeps the existing standard style when the CMS selection is absent', () => {
    expect(readBottomTabSettings({ sections: [] }).visualStyle).toBe(DEFAULT_BOTTOM_TAB_SETTINGS.visualStyle);
  });
});
