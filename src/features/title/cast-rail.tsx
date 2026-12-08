import { useState, type MouseEvent as ReactMouseEvent } from 'react';
import { ChevronRight, Rotate3d } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Artwork } from '@/components/media/artwork';
import { Rail } from '@/components/media/rail';
import { FlipCard } from '@/components/ui';
import { useSettings } from '@/lib/settings/use-settings';
import { strings } from '@/lib/strings';
import type { CastMember } from '@/lib/types';
import { cn } from '@/lib/utils/cn';
import { initials } from '@/lib/utils/initials';

const CARD_WIDTH = 'w-[var(--layout-poster-sm)] shrink-0 snap-start sm:w-[var(--layout-poster-md)]';

function CastPhoto({ member }: { member: CastMember }): React.JSX.Element {
  return (
    <div className="relative h-full w-full">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-br from-media-art via-media-art-deep to-media-surface"
      />
      <Artwork
        path={member.profilePath}
        alt=""
        size="w342"
        srcSizes={['w185', 'w342']}
        sizes="(max-width: 640px) 148px, 164px"
        className="absolute inset-0 transition-transform duration-[var(--dur-slow)] ease-out group-hover:scale-[1.05] group-focus-within:scale-[1.05]"
        fallback={
          <span
            aria-hidden="true"
            className="absolute inset-0 grid place-items-center px-4 text-center text-h2 font-bold text-media-ink/80"
          >
            {initials(member.name)}
          </span>
        }
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-media-surface/70 via-transparent to-transparent"
      />
    </div>
  );
}

function CastBack({ member }: { member: CastMember }): React.JSX.Element {
  return (
    <div className="flex h-full flex-col p-4 pb-16 text-start">
      <p className="micro text-media-ink-faint">{strings.title.cast}</p>
      <p className="mt-1.5 text-small font-semibold text-media-ink">{member.name}</p>
      {member.character ? (
        <p className="mt-2 line-clamp-4 text-small text-media-ink-muted">{member.character}</p>
      ) : null}
    </div>
  );
}

/** Cast cover with the same tilt, glare and flip controls as the title cards. */
function CastCard({ member }: { member: CastMember }): React.JSX.Element {
  const { settings } = useSettings();
  const navigate = useNavigate();
  const [flipped, setFlipped] = useState(false);
  const profilePath = `/person/${member.id}`;

  const openProfile = (event: ReactMouseEvent<HTMLDivElement>): void => {
    if ((event.target as HTMLElement).closest('a, button')) return;
    navigate(profilePath);
  };

  return (
    <div className="group relative block w-full">
      <div className="relative aspect-[2/3] cursor-pointer" onClick={openProfile}>
        <FlipCard
          className="absolute inset-0 touch-auto"
          width="100%"
          height="100%"
          radius="var(--radius-md)"
          background="var(--media-surface-raised)"
          color="var(--media-ink)"
          shadowColor="var(--media-surface-deep)"
          shadowOpacity={0.35}
          reduceMotion={settings.reduceMotion}
          flipped={flipped}
          onFlipChange={setFlipped}
          interactive={false}
          front={<CastPhoto member={member} />}
          back={<CastBack member={member} />}
        />
        <button
          type="button"
          aria-label={`${strings.actions.flipCard}: ${member.name}`}
          aria-pressed={flipped}
          onClick={() => setFlipped((value) => !value)}
          className={cn(
            'absolute z-raised grid cursor-pointer place-items-center rounded-full border border-media-border-strong bg-media-ink/20 text-media-ink shadow-card backdrop-blur transition-opacity duration-[var(--dur-fast)] hover:bg-media-ink/30 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100 motion-reduce:transition-none',
            flipped
              ? 'bottom-3 start-3 size-control-md'
              : 'inset-0 m-auto size-12 pointer-events-none opacity-0',
          )}
        >
          <Rotate3d size={18} aria-hidden="true" />
        </button>
        {flipped ? (
          <Link
            to={profilePath}
            aria-label={`${strings.actions.viewProfile}: ${member.name}`}
            className="absolute bottom-3 start-14 end-3 z-raised inline-flex h-control-md items-center justify-center gap-1 rounded-full bg-accent px-3 text-caption font-semibold text-inverse shadow-card transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-media-ink focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--media-surface-raised)]"
          >
            {strings.actions.profile}
            <ChevronRight size={14} aria-hidden="true" className="rtl:rotate-180" />
          </Link>
        ) : null}
      </div>
      <Link
        to={profilePath}
        className="mt-2.5 block rounded-sm px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
      >
        <p className="truncate text-body font-medium leading-5 text-[var(--text)]">{member.name}</p>
        {member.character ? (
          <p className="mt-0.5 truncate text-caption text-faint">{member.character}</p>
        ) : null}
      </Link>
    </div>
  );
}

/** Portrait cast cards read as film stills, not generic avatars. */
export function CastRail({ cast }: { cast: CastMember[] }): React.JSX.Element | null {
  if (cast.length === 0) return null;

  return (
    <Rail title={strings.title.topCast}>
      {cast.slice(0, 20).map((member) => (
        <div key={member.id} role="listitem" className={CARD_WIDTH}>
          <CastCard member={member} />
        </div>
      ))}
    </Rail>
  );
}
