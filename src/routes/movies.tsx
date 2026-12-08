import { BrowseScreen } from '@/features/catalog/browse-screen';
import { strings } from '@/lib/strings';

export default function MoviesPage(): React.JSX.Element {
  return (
    <BrowseScreen
      type="movie"
      title={strings.nav.movies}
      description={strings.browse.moviesDescription}
    />
  );
}
