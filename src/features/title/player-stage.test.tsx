import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { strings } from '@/lib/strings';
import { renderWithProviders } from '@/test/render';
import { PlayerStage } from './player-stage';

describe('PlayerStage', () => {
  it('names the source while connecting', () => {
    renderWithProviders(
      <PlayerStage mode="resolving" title="Fight Club" sourceLabel="Wattson" />,
    );

    expect(
      screen.getByText(strings.title.sourceConnecting.replace('{server}', 'Wattson')),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('says it is choosing a source when nothing is pinned', () => {
    renderWithProviders(
      <PlayerStage mode="resolving" title="Fight Club" sourceLabel={null} />,
    );

    expect(screen.getByText(strings.title.sourceChoosing)).toBeInTheDocument();
  });

  it('shows the slow hint and source actions after 15 seconds', () => {
    const onCancel = vi.fn();
    const onChooseSource = vi.fn();
    renderWithProviders(
      <PlayerStage
        mode="resolving"
        title="Fight Club"
        sourceLabel="Wattson"
        slow
        onCancel={onCancel}
        onChooseSource={onChooseSource}
      />,
    );

    expect(screen.getByText(strings.title.slowSource)).toBeInTheDocument();
    screen.getByRole('button', { name: strings.title.chooseServer }).click();
    screen.getByRole('button', { name: strings.title.cancel }).click();
    expect(onChooseSource).toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });

  it('uses generic failure copy when no source is named', () => {
    renderWithProviders(
      <PlayerStage mode="failed" title="Fight Club" sourceLabel={null} />,
    );

    expect(screen.getByText(strings.title.noSourceWorked)).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('names the pinned source in the failure copy', () => {
    renderWithProviders(
      <PlayerStage mode="failed" title="Fight Club" sourceLabel="Wattson" />,
    );

    expect(screen.getByText(strings.title.playbackUnavailableTitle)).toBeInTheDocument();
    expect(
      screen.getByText(`${strings.title.source}: Wattson`),
    ).toBeInTheDocument();
  });

  it('puts the retry glyph inside the reactive icon frame', () => {
    renderWithProviders(
      <PlayerStage mode="failed" title="Fight Club" sourceLabel="Wattson" onRetry={vi.fn()} />,
    );

    const retry = screen.getByRole('button', { name: strings.title.tryAgain });
    expect(retry.querySelector('.vela-player-icon')).not.toBeNull();
  });
});
