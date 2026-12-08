type HeaderSource = ConstructorParameters<typeof Headers>[0];

/**
 * Merge request headers without dropping per-call values. Later sources win, so
 * caller-supplied Authorization/Content-Type headers survive the defaults that
 * the subtitle proxy adds for every request.
 */
export function mergeRequestHeaders(
  defaults: Record<string, string>,
  ...overrides: Array<HeaderSource | undefined>
): Headers {
  const merged = new Headers(defaults);
  for (const override of overrides) {
    if (!override) continue;
    new Headers(override).forEach((value, key) => merged.set(key, value));
  }
  return merged;
}
