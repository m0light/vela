import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { RequestHandler } from 'msw';

function emptyPage(): Response {
  return HttpResponse.json({ page: 1, total_pages: 0, total_results: 0, results: [] });
}

/**
 * Shared MSW server. Tests add their own handlers via `server.use(...)`.
 * The related-title endpoints have quiet defaults so title-page tests never
 * reach the real TMDB for recommendations they do not assert on.
 */
export const server = setupServer(
  http.post('https://graphql.anilist.co', () =>
    HttpResponse.json({
      data: {
        Page: {
          pageInfo: { currentPage: 1, lastPage: 1, hasNextPage: false, total: 0, perPage: 30 },
          media: [],
        },
      },
    }),
  ),
  http.get('https://api.themoviedb.org/3/:type/:id/recommendations', emptyPage),
  http.get('https://api.themoviedb.org/3/:type/:id/similar', emptyPage),
  http.get('https://api.themoviedb.org/3/discover/:type', emptyPage),
  http.get('https://api.themoviedb.org/3/movie/now_playing', emptyPage),
  http.get('https://api.themoviedb.org/3/movie/upcoming', emptyPage),
  http.get('https://api.themoviedb.org/3/tv/on_the_air', emptyPage),
  http.get('https://api.themoviedb.org/3/watch/providers/:type', () =>
    HttpResponse.json({ results: [] }),
  ),
);

/** Reset all request handlers, optionally installing fresh ones. */
export function resetMswHandlers(...handlers: RequestHandler[]): void {
  server.resetHandlers(...handlers);
}
