import { useParams } from 'react-router-dom';
import { EmptyState } from '@/components/ui';
import { BrowseScreen } from '@/features/catalog/browse-screen';
import { useGenres } from '@/features/title/use-title';
import { strings } from '@/lib/strings';
import type { MediaType } from '@/lib/types';

function parseType(value: string | undefined): MediaType | null {
  if (value === 'movie' || value === 'tv') return value;
  return null;
}

export default function GenrePage(): React.JSX.Element {
  const { type, id } = useParams();
  const mediaType = parseType(type);
  const genreId = Number(id ?? '');
  const genres = useGenres(mediaType ?? 'movie');
  const name = genres.data?.find((genre) => genre.id === genreId)?.name;

  if (mediaType === null || !Number.isInteger(genreId) || genreId <= 0) {
    return (
      <EmptyState
        size="page"
        title={strings.states.notFoundTitle}
        description={strings.states.notFoundBody}
      />
    );
  }

  return (
    <BrowseScreen
      type={mediaType}
      title={name ?? `Genre #${genreId}`}
      description={`${mediaType === 'movie' ? strings.title.movie : strings.title.tvShow} in this genre.`}
      baseFilters={{ genre: genreId }}
    />
  );
}
