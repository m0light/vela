import type {
  TmdbDetail,
  TmdbMediaItem,
  TmdbPaged,
  TmdbWatchProviders,
} from '@/lib/api/tmdb/types';

export const movie550: TmdbDetail = {
  id: 550,
  adult: false,
  title: 'Fight Club',
  original_title: 'Fight Club',
  overview: 'A ticking-time-bomb insomniac and a slippery soap salesman.',
  poster_path: '/pB8BM7pdSp6B6Ih7QZ4DrQ3PmJK.jpg',
  backdrop_path: '/fCayJrkfRaCRCTh8GqN30f8oyQF.jpg',
  release_date: '1999-10-15',
  vote_average: 8.4,
  vote_count: 26280,
  genre_ids: [18, 53],
  popularity: 61.4,
  tagline: 'How much can you know about yourself if you have never been in a fight?',
  runtime: 139,
  status: 'Released',
  homepage: 'https://www.foxmovies.com/movies/fight-club',
  genres: [
    { id: 18, name: 'Drama' },
    { id: 53, name: 'Thriller' },
  ],
  external_ids: { imdb_id: 'tt0137523' },
  credits: {
    cast: [
      {
        id: 819,
        name: 'Edward Norton',
        character: 'The Narrator',
        order: 0,
        profile_path: '/x.jpg',
      },
      { id: 287, name: 'Brad Pitt', character: 'Tyler Durden', order: 1, profile_path: null },
      { id: 999, name: 'Beyond Thirty', order: 30 },
    ],
  },
  videos: {
    results: [
      { id: 'a', key: 'teaser-key', site: 'YouTube', type: 'Teaser', official: true },
      { id: 'b', key: 'unofficial-key', site: 'YouTube', type: 'Trailer', official: false },
      { id: 'c', key: 'official-key', site: 'YouTube', type: 'Trailer', official: true },
      { id: 'd', key: 'vimeo-key', site: 'Vimeo', type: 'Trailer', official: true },
    ],
  },
  recommendations: { results: [{ id: 1, title: 'Se7en', release_date: '1995-09-22' }] },
  similar: {
    results: [
      { id: 1, title: 'Se7en' },
      { id: 550, title: 'Fight Club' },
    ],
  },
};

export const show1399: TmdbDetail = {
  id: 1399,
  name: 'Game of Thrones',
  original_name: 'Game of Thrones',
  first_air_date: '2011-04-17',
  overview: 'Nine noble families fight for control of the mythical land of Westeros.',
  poster_path: '/gwPSoYUHn7jA1wGJ6vPUdQ4Xy5B.jpg',
  backdrop_path: null,
  vote_average: 8.3,
  vote_count: 17000,
  genre_ids: [18, 10765],
  popularity: 500,
  status: 'Ended',
  number_of_seasons: 8,
  number_of_episodes: 73,
  genres: [{ id: 10765, name: 'Sci-Fi & Fantasy' }],
  aggregate_credits: {
    cast: [
      {
        id: 239019,
        name: 'Kit Harington',
        roles: [{ character: 'Jon Snow', episode_count: 73 }],
        order: 0,
      },
    ],
  },
  credits: {
    cast: [{ id: 1, name: 'Wrong Source', character: 'Should not be used', order: 0 }],
  },
  seasons: [
    {
      id: 3624,
      season_number: 1,
      name: 'Season 1',
      episode_count: 10,
      air_date: '2011-04-17',
      poster_path: '/olJ6id6F0gq3MhbgqA4XKowPf1T.jpg',
    },
  ],
};

export const trending: TmdbPaged<TmdbMediaItem> = {
  page: 1,
  total_pages: 1,
  results: [
    { id: 550, title: 'Fight Club', media_type: 'movie', release_date: '1999-10-15', adult: false },
    { id: 1399, name: 'Game of Thrones', media_type: 'tv', first_air_date: '2011-04-17' },
    { id: 666, title: 'Adult Item', media_type: 'movie', adult: true },
    { id: 777, media_type: 'movie' },
  ],
};

export const providers: TmdbWatchProviders = {
  results: {
    US: {
      link: 'https://www.themoviedb.org/movie/550-fight-club/watch?locale=US',
      flatrate: [{ provider_id: 119, provider_name: 'Prime Video', logo_path: '/prime.jpg' }],
      rent: [{ provider_id: 2, provider_name: 'Apple TV' }],
      free: [{ provider_id: 73, provider_name: 'Tubi' }],
      ads: [{ provider_id: 73, provider_name: 'Tubi' }],
      buy: [],
    },
    DE: { link: 'https://evil.example.com/' },
  },
};
