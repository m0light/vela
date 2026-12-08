import { create } from 'zustand';

interface UiState {
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  setPaletteOpen: (value: boolean) => void;
  setShortcutsOpen: (value: boolean) => void;
}

export const useUiStore = create<UiState>((set) => ({
  paletteOpen: false,
  shortcutsOpen: false,
  setPaletteOpen: (value) => set({ paletteOpen: value }),
  setShortcutsOpen: (value) => set({ shortcutsOpen: value }),
}));
