import { afterEach, describe, expect, it } from 'vitest';
import { appLanguageDirection, appLocale, setActiveLanguage, strings } from './index';

afterEach(() => setActiveLanguage('en'));

describe('interface dictionaries', () => {
  it('switches copy without changing the import', () => {
    expect(strings.nav.home).toBe('Home');
    setActiveLanguage('ar');
    expect(strings.nav.home).toBe('الرئيسية');
    setActiveLanguage('en');
    expect(strings.nav.home).toBe('Home');
  });

  it('preserves placeholders in translated copy', () => {
    setActiveLanguage('ar');
    expect(strings.title.watchedOf).toContain('{watched}');
    expect(strings.title.watchedOf).toContain('{total}');
    expect(strings.library.historyEventsMany).toContain('{count}');
    expect(strings.browse.runtimeUnder).toContain('{minutes}');
  });

  it('reports direction and a Latin-digit Arabic locale', () => {
    expect(appLanguageDirection('en')).toBe('ltr');
    expect(appLanguageDirection('ar')).toBe('rtl');
    setActiveLanguage('ar');
    expect(appLocale()).toBe('ar-u-nu-latn');
  });
});
