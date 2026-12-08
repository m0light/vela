import { Plus } from 'lucide-react';
import { useState } from 'react';
import {
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  Switch,
  toastError,
  toastSuccess,
} from '@/components/ui';
import { useProfile } from '@/lib/profile/provider';
import { strings } from '@/lib/strings';
import { SettingsGroup, SettingsSection } from '../settings-layout';

export function ProfilesSection(): React.JSX.Element {
  const { profiles, activeProfile, switchProfile, createProfile, updateProfile, removeProfile } =
    useProfile();
  const [name, setName] = useState('');
  const [kids, setKids] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  const create = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createProfile({ name: name.trim(), isKids: kids });
      setName('');
      setKids(false);
      toastSuccess(strings.profile.created);
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setBusy(false);
    }
  };

  const saveRename = async (): Promise<void> => {
    if (!editing) return;
    setBusy(true);
    try {
      await updateProfile(editing.id, { name: editing.name.trim() });
      setEditing(null);
      toastSuccess(strings.states.saved);
    } catch {
      toastError(strings.states.errorBody);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (): Promise<void> => {
    if (deleting === null) return;
    setBusy(true);
    try {
      await removeProfile(deleting);
      setDeleting(null);
      toastSuccess(strings.profile.removed);
    } catch (error) {
      toastError(
        error instanceof Error && error.message === 'cannot_delete_last_profile'
          ? strings.profile.cannotDeleteLast
          : strings.states.errorBody,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsSection
      id="profiles"
      title={strings.settings.nav.profiles}
      description={strings.settings.sectionDescriptions.profiles}
    >
      <SettingsGroup
        title={strings.settings.groups.profiles}
        description={strings.settings.profilesHint}
      >
        {profiles.map((profile) => (
          <div
            key={profile.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-3 py-4 sm:py-5"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[image:var(--avatar-gradient)] text-small font-semibold text-media-ink">
              {profile.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate body-strong text-text">{profile.name}</p>
              <p className="text-caption text-muted">
                {profile.isKids ? strings.profile.kids : strings.profile.standard}
              </p>
            </div>
            {profile.id === activeProfile?.id ? (
              <Badge variant="success">{strings.profile.active}</Badge>
            ) : null}
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Button
                size="sm"
                variant="secondary"
                disabled={profile.id === activeProfile?.id}
                aria-label={`${strings.profile.switchTo} ${profile.name}`}
                onClick={() => {
                  void switchProfile(profile.id)
                    .then(() => toastSuccess(strings.profile.switched))
                    .catch(() => toastError(strings.states.errorBody));
                }}
              >
                {strings.profile.switchTo}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${strings.actions.rename} ${profile.name}`}
                onClick={() => setEditing({ id: profile.id, name: profile.name })}
              >
                {strings.actions.rename}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="text-danger hover:text-danger"
                disabled={profiles.length <= 1}
                aria-label={`${strings.actions.delete} ${profile.name}`}
                onClick={() => setDeleting(profile.id)}
              >
                {strings.actions.delete}
              </Button>
            </div>
          </div>
        ))}
      </SettingsGroup>

      <SettingsGroup title={strings.settings.groups.addProfile}>
        <form
          onSubmit={(event) => void create(event)}
          className="grid gap-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end sm:py-5"
        >
          <Field label={strings.profile.profileName}>
            <Input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={strings.profile.namePlaceholder}
            />
          </Field>
          <div className="flex h-control-lg items-center">
            <Switch
              checked={kids}
              onCheckedChange={setKids}
              label={strings.profile.kids}
              className="shrink-0"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            loading={busy}
            disabled={!name.trim()}
            className="justify-self-start sm:justify-self-end"
          >
            <Plus size={15} aria-hidden="true" />
            {strings.actions.create}
          </Button>
        </form>
      </SettingsGroup>

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={strings.profile.renameTitle}
      >
        <div className="space-y-4">
          <Field label={strings.profile.profileName}>
            <Input
              value={editing?.name ?? ''}
              onChange={(event) =>
                setEditing((current) =>
                  current ? { ...current, name: event.target.value } : current,
                )
              }
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditing(null)}>
              {strings.actions.cancel}
            </Button>
            <Button loading={busy} onClick={() => void saveRename()}>
              {strings.actions.saveChanges}
            </Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={strings.actions.delete}
        description={strings.profile.deleteConfirm}
      >
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setDeleting(null)}>
            {strings.actions.cancel}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void remove()}>
            {strings.actions.delete}
          </Button>
        </div>
      </Dialog>
    </SettingsSection>
  );
}
