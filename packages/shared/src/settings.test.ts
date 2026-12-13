import { describe, expect, it } from 'vitest';
import { accountSettingsSchema } from './settings.js';

const base = {
  locale: 'en',
  theme: 'system',
  units: 'metric',
  settingsRev: 0,
  photoRetentionDays: null,
  normDisclaimerHidden: false,
  offEnabled: false,
  offHintAt: null,
};

describe('accountSettingsSchema', () => {
  it('reads an unknown burned chart style as the default', () => {
    const read = (burnedChartStyle: unknown) =>
      accountSettingsSchema.parse({ ...base, burnedChartStyle })
        .burnedChartStyle;
    expect(read('mirror')).toBe('mirror');
    expect(read('pie')).toBeNull();
    expect(read(undefined)).toBeUndefined();
  });
});
