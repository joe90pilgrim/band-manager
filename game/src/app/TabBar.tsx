import en from '../content/en.json';
import tuning from '../content/tuning.json';

export type TabId = 'band' | 'studio' | 'release' | 'gigs' | 'prFixer';

const ALL_TABS: { id: TabId; label: string; system?: 'prFixer' }[] = [
  { id: 'band', label: en.tabs.band },
  { id: 'studio', label: en.tabs.studio },
  { id: 'release', label: en.tabs.release },
  { id: 'gigs', label: en.tabs.gigs },
  { id: 'prFixer', label: en.tabs.prFixer, system: 'prFixer' },
];

export function visibleTabs(unlocked: Record<string, boolean> = tuning.unlockedSystems) {
  return ALL_TABS.filter((t) => !t.system || unlocked[t.system]);
}

export function TabBar({ active, onSelect }: { active: TabId; onSelect: (id: TabId) => void }) {
  return (
    <nav class="tab-bar" role="tablist" aria-label={en.tabs.navLabel}>
      {visibleTabs().map((t) => (
        <button
          key={t.id}
          class="tab"
          type="button"
          role="tab"
          aria-selected={t.id === active}
          onClick={() => onSelect(t.id)}
        >
          {t.label}
        </button>
      ))}
    </nav>
  );
}
