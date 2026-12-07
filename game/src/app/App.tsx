import { useState } from 'preact/hooks';
import { StatusBar } from './StatusBar';
import { TabBar, type TabId } from './TabBar';
import { Band } from '../screens/Band';
import { Studio } from '../screens/Studio';
import { Release } from '../screens/Release';
import { Gigs } from '../screens/Gigs';
import { PrFixer } from '../screens/PrFixer';

const SCREENS: Record<TabId, () => preact.JSX.Element> = {
  band: Band,
  studio: Studio,
  release: Release,
  gigs: Gigs,
  prFixer: PrFixer,
};

export function App() {
  const [tab, setTab] = useState<TabId>('band');
  const Screen = SCREENS[tab];
  return (
    <div class="shell">
      <StatusBar />
      <main class="screen" role="tabpanel">
        <Screen />
      </main>
      <TabBar active={tab} onSelect={setTab} />
    </div>
  );
}
