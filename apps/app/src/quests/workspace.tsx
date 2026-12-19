import { router } from 'expo-router';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useLayout } from '../ui/layout';

/** Liste oder Board (Prototyp: Umschalter „Liste | Board“). */
export type QuestView = 'list' | 'board';

export interface Workspace {
  readonly view: QuestView;
  readonly setView: (view: QuestView) => void;
  /** Gewählte Quest der geteilten Ansicht auf Tablet und Desktop. */
  readonly selected: string | null;
  readonly select: (id: string | null) => void;
  /** Öffnet eine Quest: auf dem Smartphone als eigener Screen, sonst rechts neben Liste oder Board. */
  readonly open: (id: string) => void;
  readonly paletteOpen: boolean;
  readonly openPalette: () => void;
  readonly closePalette: () => void;
}

const WorkspaceContext = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const workspace = useContext(WorkspaceContext);
  if (workspace === null) {
    throw new Error('useWorkspace braucht den WorkspaceProvider aus app/(tabs)/_layout.tsx');
  }
  return workspace;
}

/** Zustand, den Quest-Screen, Seitenleiste und Befehlspalette teilen. */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const layout = useLayout();
  const [view, setView] = useState<QuestView>('list');
  const [selected, select] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const open = useCallback(
    (id: string) => {
      if (layout === 'phone') {
        router.push({ pathname: '/quest/[id]', params: { id } });
        return;
      }
      select(id);
      router.navigate('/quests');
    },
    [layout],
  );
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  const value = useMemo(
    () => ({ view, setView, selected, select, open, paletteOpen, openPalette, closePalette }),
    [view, selected, open, paletteOpen, openPalette, closePalette],
  );
  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}
