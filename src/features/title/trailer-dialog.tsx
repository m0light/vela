import { Film } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog } from '@/components/ui';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { Video } from '@/lib/types';
import { youtubeEmbedUrl } from '@/lib/utils/youtube';

export function TrailerButton({
  trailer,
  title,
  className,
}: {
  trailer: Video | null;
  title: string;
  className?: string;
}): React.JSX.Element | null {
  const [open, setOpen] = useState(false);
  const { settings } = useSettings();
  const embed = trailer
    ? youtubeEmbedUrl(trailer.key, settings.autoplayPreviews && !settings.reduceMotion)
    : null;

  if (!trailer || !embed) return null;

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)} className={className}>
        <Film size={17} aria-hidden="true" />
        {strings.title.watchTrailer}
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={strings.title.trailer}
        description={title}
        className="w-[min(900px,calc(100vw-32px))]"
      >
        <div className="aspect-video overflow-hidden rounded-md bg-media-deep">
          {open ? (
            <iframe
              src={embed}
              title={`${title} — ${strings.title.trailer}`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              className="h-full w-full border-0"
            />
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
