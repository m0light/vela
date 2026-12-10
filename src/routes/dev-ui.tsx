import { Bell, Info, Play, Search, Star } from 'lucide-react';
import type { ReactNode } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Field } from '@/components/ui/field';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/ui/page-header';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toaster, toastError, toastInfo, toastSuccess } from '@/components/ui/toast';
import { Tooltip } from '@/components/ui/tooltip';

const PALETTE = [
  '--palette-graphite-deep',
  '--palette-graphite-card',
  '--palette-graphite-page',
  '--palette-graphite-raised',
  '--palette-graphite-accent',
  '--palette-graphite-ring',
  '--palette-graphite-faint',
  '--palette-graphite-muted',
  '--palette-graphite-secondary',
  '--palette-graphite-primary',
  '--palette-graphite-ink',
  '--palette-danger-dark',
];

const COLORS = [
  '--bg',
  '--bg-elevated',
  '--bg-raised',
  '--bg-hover',
  '--surface',
  '--surface-soft',
  '--surface-strong',
  '--overlay',
  '--border',
  '--border-strong',
  '--text',
  '--text-muted',
  '--text-faint',
  '--text-inverse',
  '--accent',
  '--accent-hover',
  '--accent-press',
  '--accent-soft',
  '--star',
  '--success',
  '--warning',
  '--danger',
  '--info',
];

const MEDIA_COLORS = [
  '--media-surface',
  '--media-surface-raised',
  '--media-surface-deep',
  '--media-surface-art',
  '--media-surface-art-deep',
  '--media-ink',
  '--media-ink-muted',
  '--media-ink-faint',
  '--media-border',
  '--media-border-strong',
  '--media-scrim',
  '--media-scrim-strong',
  '--media-scrim-heavy',
  '--media-scrim-soft',
  '--media-scrim-faint',
];

const TYPE_SCALE = [
  'display',
  'h1',
  'h2',
  'h3',
  'body',
  'body-strong',
  'small',
  'caption',
  'micro',
];

const SPACING = [
  '--space-1',
  '--space-2',
  '--space-3',
  '--space-4',
  '--space-6',
  '--space-8',
  '--space-12',
  '--space-16',
];
const RADII = [
  '--radius-xs',
  '--radius-sm',
  '--radius-md',
  '--radius-lg',
  '--radius-xl',
  '--radius-2xl',
  '--radius-full',
];
const MOTION = ['--dur-fast', '--dur-base', '--dur-slow', '--dur-slower'];
const CONTROLS = ['--control-xs', '--control-sm', '--control-md', '--control-lg', '--control-xl'];
const LAYOUT_WIDTHS = [
  '--layout-content',
  '--layout-settings',
  '--layout-onboarding',
  '--layout-dialog',
  '--layout-sheet',
  '--layout-tooltip',
];
const Z_LAYERS = [
  '--z-raised',
  '--z-sticky',
  '--z-header',
  '--z-overlay',
  '--z-modal',
  '--z-player',
  '--z-toast',
  '--z-tooltip',
];

function Section({ title, children }: { title: string; children: ReactNode }): ReactNode {
  return (
    <section className="rounded-lg border border-border bg-bg-elevated p-6">
      <h2 className="h3 mb-4 text-text">{title}</h2>
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }): ReactNode {
  return <p className="micro mb-2 text-faint">{children}</p>;
}

export default function DevUiRoute(): ReactNode {
  // UI_SPEC.md §11: this page is a development QA tool, never a shipped route.
  if (!import.meta.env.DEV) return null;

  return (
    <div className="mx-auto min-h-screen max-w-dev bg-bg px-4 pb-20 lg:px-8">
      <PageHeader
        title="Design system"
        description="Token and primitive QA at 1024 px. Every sample is keyboard reachable."
        actions={<Badge variant="gold">Preview</Badge>}
      />
      <Toaster />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Section title="Palette — the only six colours">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {PALETTE.map((name) => (
              <div key={name} className="rounded-md border border-border bg-bg-raised p-2">
                <div
                  className="mb-2 h-10 rounded border border-border-strong"
                  style={{ backgroundColor: `var(${name})` }}
                />
                <code className="small block text-text">{name}</code>
                <code className="micro block text-faint">var({name})</code>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Colour tokens">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {COLORS.map((name) => (
              <div key={name} className="rounded-md border border-border bg-bg-raised p-2">
                <div
                  className="mb-2 h-10 rounded border border-border-strong"
                  style={{ backgroundColor: `var(${name})` }}
                />
                <code className="small block text-text">{name}</code>
                <code className="micro block text-faint">var({name})</code>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Media tokens — always dark">
          <p className="small mb-3 text-muted">
            Artwork, subtitles and the player keep these values in both themes.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {MEDIA_COLORS.map((name) => (
              <div key={name} className="rounded-md border border-border bg-bg-raised p-2">
                <div className="mb-2 h-10 rounded border border-border-strong bg-media">
                  <div
                    className="h-full w-full rounded"
                    style={{ backgroundColor: `var(${name})` }}
                  />
                </div>
                <code className="caption block text-text">{name}</code>
              </div>
            ))}
          </div>
        </Section>

        <div className="flex flex-col gap-6">
          <Section title="Type scale">
            <div className="flex flex-col gap-3">
              {TYPE_SCALE.map((name) => (
                <div key={name} className="flex flex-wrap items-baseline gap-3">
                  <code className="micro w-24 shrink-0 text-faint">{name}</code>
                  <span className={`${name} truncate text-text`}>Vela 12345</span>
                </div>
              ))}
            </div>
          </Section>

          <Section title="Motion samples">
            <div className="flex flex-wrap gap-4">
              {MOTION.map((name) => (
                <button
                  key={name}
                  type="button"
                  tabIndex={0}
                  className="rounded-md bg-bg-raised px-4 py-3 text-left transition-transform hover:translate-x-2 focus-visible:translate-x-2"
                  style={{ transitionDuration: `var(${name})` }}
                >
                  <span className="body-strong block text-text">{name}</span>
                  <code className="micro text-faint">var({name})</code>
                </button>
              ))}
            </div>
            <p className="small mt-3 text-muted">Focus a sample with Tab to see the same motion.</p>
          </Section>
        </div>

        <Section title="Spacing">
          <div className="flex flex-col gap-2">
            {SPACING.map((name) => (
              <div key={name} className="flex items-center gap-3">
                <code className="micro w-20 shrink-0 text-faint">{name}</code>
                <span
                  className="h-3 rounded-sm bg-accent"
                  style={{ width: `var(${name})`, minWidth: 4 }}
                />
              </div>
            ))}
          </div>
        </Section>

        <Section title="Layout widths">
          <p className="small mb-3 text-muted">
            Content containers cap at these widths; cards and forms stay inside them.
          </p>
          <div className="flex flex-col gap-2">
            {LAYOUT_WIDTHS.map((name) => (
              <div key={name} className="flex items-center gap-3">
                <code className="micro w-28 shrink-0 text-faint">{name}</code>
                <span
                  className="h-3 rounded-sm bg-bg-hover"
                  style={{ width: `var(${name})`, maxWidth: '100%' }}
                />
              </div>
            ))}
          </div>
        </Section>

        <Section title="Control heights">
          <p className="small mb-3 text-muted">
            Compact tools use 32–40 px; primary actions and inputs settle at 44 px.
          </p>
          <div className="flex flex-wrap items-end gap-4">
            {CONTROLS.map((name) => (
              <div key={name} className="flex flex-col items-center gap-2">
                <div
                  className="w-16 rounded-full border border-border bg-accent-soft"
                  style={{ height: `var(${name})` }}
                />
                <code className="caption text-faint">{name.replace('--', '')}</code>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Stacking order">
          <ol className="space-y-1.5">
            {Z_LAYERS.map((name, index) => (
              <li key={name} className="flex items-center gap-3">
                <span className="w-6 text-right text-caption tabular-nums text-faint">
                  {index + 1}
                </span>
                <code className="caption text-text">{name}</code>
              </li>
            ))}
          </ol>
        </Section>

        <Section title="Radii">
          <div className="flex flex-wrap gap-4">
            {RADII.map((name) => (
              <div key={name} className="flex flex-col items-center gap-2">
                <div className="size-16 bg-bg-hover" style={{ borderRadius: `var(${name})` }} />
                <code className="micro text-faint">{name}</code>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Button — variants and sizes">
          <div className="flex flex-wrap items-center gap-3">
            {(['primary', 'secondary', 'ghost', 'danger'] as const).map((variant) => (
              <div key={variant} className="flex flex-wrap items-center gap-2">
                {(['sm', 'md', 'lg'] as const).map((size) => (
                  <Button key={size} variant={variant} size={size}>
                    <Play aria-hidden="true" size={16} /> {variant} {size}
                  </Button>
                ))}
              </div>
            ))}
            <Button loading>Loading</Button>
            <Button disabled>Disabled</Button>
            <Button asChild variant="ghost">
              <a href="#/dev/ui">As child link</a>
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Label>Icon buttons</Label>
            <IconButton
              aria-label="Search example"
              icon={<Search aria-hidden="true" size={18} />}
            />
            <IconButton
              aria-label="Notifications example"
              icon={<Bell aria-hidden="true" size={18} />}
              variant="solid"
              size="sm"
            />
            <IconButton aria-label="Busy example" icon={<Star />} loading />
          </div>
        </Section>

        <Section title="Badge, spinner and progress">
          <div className="flex flex-wrap items-center gap-2">
            {(['neutral', 'gold', 'success', 'warning', 'danger'] as const).map((variant) => (
              <Badge key={variant} variant={variant}>
                {variant}
              </Badge>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-4">
            <Spinner />
            <div className="flex-1">
              <Label>Thin 40%</Label>
              <ProgressBar value={40} label="Thin sample" />
            </div>
            <div className="flex-1">
              <Label>Seek 120% (clamped)</Label>
              <ProgressBar value={120} variant="seek" label="Seek sample" />
            </div>
          </div>
        </Section>

        <Section title="Skeleton">
          <div className="flex flex-col gap-4">
            <Skeleton variant="text" count={2} />
            <Skeleton variant="rail" count={4} />
            <Skeleton variant="card" count={3} />
          </div>
        </Section>

        <Section title="State components">
          <EmptyState
            title="Nothing here yet"
            description="This is the section empty state."
            actionLabel="Browse"
            onAction={() => toastInfo('Empty state action')}
          />
          <ErrorState
            size="inline"
            description="This is an inline error with a retry action."
            onRetry={() => toastInfo('Retry pressed')}
          />
        </Section>

        <Section title="Forms">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Title" hint="Shown on the detail page.">
              <Input placeholder="Enter a title" />
            </Field>
            <Field label="Invalid field" error="Enter a valid value.">
              <Input defaultValue="bad value" />
            </Field>
            <Field label="Disabled field">
              <Input disabled value="Read only" readOnly />
            </Field>
            <div className="flex flex-col gap-3">
              <Switch aria-label="Switch without label" />
              <Switch label="Labelled switch" description="Uses Radix Switch." defaultChecked />
              <Switch label="Disabled switch" disabled />
            </div>
            <div className="flex flex-col gap-2">
              <span className="micro text-faint">Range — range-vela</span>
              <input type="range" className="range-vela" aria-label="Token-themed range sample" />
              <input
                type="range"
                className="range-vela"
                aria-label="Disabled range sample"
                disabled
              />
            </div>
          </div>
        </Section>

        <Section title="Tabs, dialog, tooltip and toast">
          <Tabs defaultValue="one">
            <TabsList>
              <TabsTrigger value="one">One</TabsTrigger>
              <TabsTrigger value="two">Two</TabsTrigger>
            </TabsList>
            <TabsContent value="one">First panel</TabsContent>
            <TabsContent value="two">Second panel</TabsContent>
          </Tabs>
          <Tabs variant="segmented" defaultValue="one" className="mt-4">
            <TabsList>
              <TabsTrigger value="one">One</TabsTrigger>
              <TabsTrigger value="two">Two</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Dialog
              title="Dialog sample"
              description="Focus is trapped and returns to the trigger on close."
              trigger={<Button variant="secondary">Open dialog</Button>}
            >
              <p className="body text-muted">Dialog body.</p>
            </Dialog>
            <Tooltip content="Tooltip appears after 400 ms.">
              <Button variant="ghost">
                <Info aria-hidden="true" size={16} /> Hover or focus me
              </Button>
            </Tooltip>
            <Button onClick={() => toastSuccess('Success toast')}>Success toast</Button>
            <Button onClick={() => toastError('Error toast')}>Error toast</Button>
          </div>
        </Section>
      </div>
    </div>
  );
}
