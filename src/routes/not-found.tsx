import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Input } from '@/components/ui';
import { strings } from '@/lib/strings';

export default function NotFoundPage(): React.JSX.Element {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const next = query.trim();
    if (next) navigate(`/search?q=${encodeURIComponent(next)}`);
  };

  return (
    <section aria-labelledby="page-title" className="mx-auto max-w-[720px] py-20 text-center">
      <h1 id="page-title" className="text-page-title font-semibold">
        {strings.states.notFoundTitle}
      </h1>
      <p className="mt-3 text-body leading-6 text-muted">{strings.states.notFoundBody}</p>

      <form
        role="search"
        onSubmit={submit}
        className="mx-auto mt-8 flex max-w-[460px] items-center gap-2"
      >
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={strings.notFound.searchPlaceholder}
          aria-label={strings.notFound.searchLabel}
          className="h-11 rounded-none border-0 border-b border-border bg-transparent px-0 focus-visible:border-text focus-visible:ring-0"
        />
        <Button type="submit">{strings.nav.search}</Button>
      </form>

      <div className="mt-6 flex justify-center gap-3">
        <Link
          to="/"
          className="grid h-11 place-items-center rounded-full bg-[var(--accent)] px-6 text-body font-semibold text-[var(--text-inverse)]"
        >
          {strings.actions.backHome}
        </Link>
        <Link
          to="/movies"
          className="grid h-11 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-soft)] px-6 text-body font-semibold"
        >
          {strings.nav.movies}
        </Link>
      </div>
    </section>
  );
}
