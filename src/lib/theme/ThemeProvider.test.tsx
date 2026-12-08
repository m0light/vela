import { waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createTestPlatform, renderWithProviders } from '@/test/render';
import { MotionPreference, ThemeProvider } from './ThemeProvider';

describe('MotionPreference', () => {
  it('applies the in-app Reduce motion setting to the document', async () => {
    const platform = createTestPlatform();
    await platform.db.settings.set('reduceMotion', 'true');

    renderWithProviders(<MotionPreference />, { platform });

    await waitFor(() => expect(document.documentElement.dataset.reduceMotion).toBe('true'));
  });
});

describe('ThemeProvider', () => {
  it('applies the persisted theme to the document root', async () => {
    const platform = createTestPlatform();
    await platform.db.settings.set('theme', '"light"');

    renderWithProviders(
      <ThemeProvider>
        <span>themed</span>
      </ThemeProvider>,
      { platform },
    );

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    expect(document.documentElement.style.colorScheme).toBe('light');
  });
});
