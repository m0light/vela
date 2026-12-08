import { BrowseScreen } from '@/features/catalog/browse-screen';
import { strings } from '@/lib/strings';

export default function TvPage(): React.JSX.Element {
  return (
    <BrowseScreen type="tv" title={strings.nav.tv} description={strings.browse.tvDescription} />
  );
}
