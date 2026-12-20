import en from '../content/en.json';

export type TabId = 'band' | 'studio' | 'release' | 'gigs' | 'prFixer';

const ALL_TABS: { id: TabId; label: string; system?: 'prFixer' }[] = [
  { id: 'band', label: en.tabs.band },
  { id: 'studio', label: en.tabs.studio },
  { id: 'release', label: en.tabs.release },
  { id: 'gigs', label: en.tabs.gigs },
  { id: 'prFixer', label: en.tabs.prFixer, system: 'prFixer' },
];

/** The tabs a level shows: the four always-on tabs, plus a system tab only if the level unlocks it. */
export function visibleTabs(unlocked: readonly string[]) {
  return ALL_TABS.filter((t) => !t.system || unlocked.includes(t.system));
}

export function TabBar({ active, unlocked, onSelect }: { active: TabId; unlocked: readonly string[]; onSelect: (id: TabId) => void }) {
  return (
    <nav class="tab-bar" role="tablist" aria-label={en.tabs.navLabel}>
      {visibleTabs(unlocked).map((t) => (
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
