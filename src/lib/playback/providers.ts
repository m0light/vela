import {
  knownEmbedHost,
  PROVIDER_DECLARATIONS,
  type NativeServerSetting,
  type ProviderId,
} from './provider-declarations';
import { resolveMegaplayStream } from './megaplay';
import { resolveSettlarStream } from './settlar';
import type { NativeServer, NativeStream, NativeStreamRequest } from './types';
import { resolveVidnestStream } from './vidnest';
import { resolveVidsrcStream } from './vidsrc';
import { resolveVidsparkStream } from './vidspark';
import { resolveVidyStream } from './vidy';
import { resolveVsembedStream } from './vsembed';

export type { NativeServerSetting } from './provider-declarations';

export interface NativeProvider {
  /** Embed host id, also the key used by the Electron header rules. */
  id: string;
  /** Settings field that remembers the chosen lane, when the provider has lanes. */
  setting?: NativeServerSetting | undefined;
  servers: readonly NativeServer[];
  resolve(request: NativeStreamRequest): Promise<NativeStream>;
}

/**
 * A resolver per declared provider. Keying this by `ProviderId` makes adding a
 * declaration without a resolver a type error instead of a runtime dead end.
 */
const RESOLVERS: Readonly<Record<ProviderId, NativeProvider['resolve']>> = {
  'vidy.st': resolveVidyStream,
  'vidsrc.pm': resolveVidsrcStream,
  'vidspark.to': resolveVidsparkStream,
  'vidnest.fun': resolveVidnestStream,
  'vsembed.ru': resolveVsembedStream,
  'megaplay.buzz': resolveMegaplayStream,
  'settlar.io': resolveSettlarStream,
};

/**
 * Every provider the shell can authenticate and hand to the native player.
 * The declaration owns the host, lanes, setting and shell rule; this registry
 * only attaches the resolver.
 */
export const NATIVE_PROVIDERS: Readonly<Record<string, NativeProvider>> = Object.fromEntries(
  PROVIDER_DECLARATIONS.filter((provider) => provider.native).map((provider) => [
    provider.id,
    {
      id: provider.id,
      setting: provider.setting,
      servers: provider.lanes,
      resolve: RESOLVERS[provider.id],
    },
  ]),
);

/** `null` for an embed host that is not resolvable natively. */
export function nativeProvider(host: string | null | undefined): NativeProvider | null {
  const known = knownEmbedHost(host);
  if (!known) return null;
  return NATIVE_PROVIDERS[known] ?? null;
}

export type LaneSettings = Partial<Record<NativeServerSetting, string | undefined>>;

/**
 * Lane ids the user pinned per provider. The session moves these lanes to the
 * front of their provider's group, so a chosen mirror is tried before the
 * registry prior without becoming the only option.
 */
export function pinnedLanes(settings: LaneSettings): Readonly<Record<string, string>> {
  const pinned: Record<string, string> = {};
  for (const provider of Object.values(NATIVE_PROVIDERS)) {
    if (!provider.setting) continue;
    const lane = settings[provider.setting];
    if (typeof lane === 'string' && lane !== 'auto') pinned[provider.id] = lane;
  }
  return pinned;
}
