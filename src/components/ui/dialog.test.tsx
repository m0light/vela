import '@testing-library/jest-dom/vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { handleBack } from '@/lib/hooks/use-back-handler';
import { Dialog } from './dialog';

beforeAll(() => {
  // jsdom lacks the pointer APIs Radix uses for its dismissable layer.
  if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
  if (!Element.prototype.setPointerCapture) Element.prototype.setPointerCapture = () => {};
  if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});

describe('Dialog', () => {
  it('is labelled, closes on Escape and returns focus to the trigger', async () => {
    const user = userEvent.setup();
    render(
      <Dialog
        title="Connect Jellyfin"
        description="Enter your server details."
        trigger={<button type="button">Open dialog</button>}
      >
        <p>Body</p>
      </Dialog>,
    );

    const trigger = screen.getByRole('button', { name: 'Open dialog' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAccessibleName('Connect Jellyfin');
    expect(dialog).toHaveTextContent('Enter your server details.');

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it('renders a custom close button label via shared copy', async () => {
    const user = userEvent.setup();
    render(
      <Dialog title="Sample" trigger={<button type="button">Open</button>}>
        <p>Body</p>
      </Dialog>,
    );
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  it('closes a controlled dialog when Android back is handled', async () => {
    function Harness(): React.JSX.Element {
      const [open, setOpen] = useState(true);
      return (
        <Dialog open={open} onOpenChange={setOpen} title="Connect Jellyfin">
          <p>Body</p>
        </Dialog>
      );
    }

    render(<Harness />);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Connect Jellyfin');

    act(() => {
      expect(handleBack()).toBe(true);
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
