import { describe, expect, it } from 'vitest';
import { decryptVidyPayload } from './vidy-crypto';

/**
 * Captured from `https://api.wecollege.net/miami/sources` for Fight Club
 * (TMDB 550). Keeping a real payload in the suite protects both the cipher and
 * the placeholder-free base64 handling.
 */
const PAYLOAD =
  'U6ty4UW1x2ex4yrw2PfXW-1NML5uYALavr-y7vYOGNZKtbY9111EaeNPzmqhrimwnoHkyjYcfyXceKGXpgxMQQGb5gjxoKGIZKhiE_RphuZ98V4p5LRpsHlVCRJXIRbexA_gwuw8kcA96bgwM1VOlwZ3kSPgucw_-OJ-HcKJt1IzUoPzGPx-JDFXxwYgSTQQY_FIK0Ki-dW-un1_kfHNugbOEziisMyLG2nSt7XA9IHrQuZOIDF9LPYe7YR9vUUVehbANoZyQOhAjlLlAeqWW33OpoyIPLjOk3FpWbzJnAfs4tRCrahms-KkWpzqx-YLVkHooj18kV93a_sspoDR6xWWeWtNDJfnhPKaSL7-VAzVG-Yhh4aPVnuMNyN8BaOaoJlch5hH8-w3c-WQ5wNNdiESadeprDZSPsX9UeG72U8CwgyWkMA3OWU2VtMZp7-ampT-a9e-HGVf4ZULkvtWST-xWdZBQ--Wh-jfxkzzIohMhjDZwrAmKZ3QMtqgLnxUvtkbkzuftKqDJI2TJs6sUmg6909OzilM5-LSE_aX8JFSv77JVb-jTxBAxxq6Gcg8OlmfxpHvgKI39b7FLCCY5wz2YkyPGdhitUpNcMb5Lm7krLrb_tSIosqp-CL6WXtRE-iXnluO9S4xLdkrngWmH2ev9jRuXSq3KRvLiVLaBBuZMw_ciUoJ_Q23zbU6GJIwRaH8b96WG6EXVVyZkwLlsJiOh6UyPjtrnHjaeAZi25Xx2tQpxIUSL7SxAXx_VQiCIQT_zn6oR6SKnHjWWcKTqtk65sGqFaIHL9Xm1-rO2B3bimV2xpb7_bXFJaeGLG6j5iaQFERPCltKk4OVe-eBO1sR4puJHtjKBCjIrSrR5dhlX0WD5wDzrdLBBb_FVThQXbRtblXnt7XVYytFOGA5nmfwRXLc-Y67B9tHMopTme3ld1SpbpqvNp7gsh2B5aIK5rjp33vRzhQ0pUu_pg6rdYlt2eEjcJWaBoSPe4ghibddbmvOVH_38yRVzaX5GO3zDb6eQ30PBWnj3PdGUY9Fgo6Qvz0Memfwk25u9aVM-YzomuQIMtJCG-aS9KXyRsnobsBf-qNeygWWIObJV3o9RKITIRZPmX_V20XQu2h1guTDxma5La98aVnY0uOtQUHdHm5F7CqcRTzmTwzWCYbZ5LjbhAYFv0PmcklSpOqVJAlNOANgc2QF_oFLBKEgcqw25kfTSYsat4ylsHJ5-xyZdsdXnmZciIt9EgaMOreGpXqI0EJB3_E9e_8cU9ojK_GblNUhXQcto_U6HJVhUa7fn7hEEeTBhro5lZxLRTV-6YNEi9EuWMnJ7hjU9UDm0R5CVFnNJiuxPdkWwiX24JW3bFRi90uZjlfRT1FnEqmArDA6Rw8Xo_HhYQ-i';

const SEED = '59866522.NFxwwro7fUUdRhREUjcqSE';

describe('decryptVidyPayload', () => {
  it('decodes a captured sources payload', () => {
    const decoded = JSON.parse(decryptVidyPayload(PAYLOAD, SEED, 550)) as {
      sources: { quality: string; url: string }[];
      playlist: string;
    };

    expect(decoded.sources).toHaveLength(4);
    expect(decoded.sources.map((source) => source.quality)).toEqual([
      '1080p',
      '720p',
      '480p',
      '2160p',
    ]);
    expect(decoded.playlist).toContain('/master.m3u8');
  });

  it('rejects a payload decoded with the wrong seed', () => {
    expect(() => decryptVidyPayload(PAYLOAD, '59866522.wrongseed', 550)).toThrow(
      /could not be decoded/i,
    );
  });

  it('rejects a payload without the plaintext marker', () => {
    const bogus = btoa('not-a-vidy-payload-but-long-enough-to-fail-the-marker-check');
    expect(() => decryptVidyPayload(bogus, SEED, 550)).toThrow(/could not be decoded/i);
  });

  it('requires a positive integer media id', () => {
    expect(() => decryptVidyPayload(PAYLOAD, SEED, 0)).toThrow(/media id/i);
    expect(() => decryptVidyPayload(PAYLOAD, SEED, Number.NaN)).toThrow(/media id/i);
  });
});
