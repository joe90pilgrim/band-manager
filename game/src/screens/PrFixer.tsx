// PrFixer.tsx -- the Press tab shell (g25): its sections. The content arrives in g28.
import en from '../content/en.json';
import { Sections, type SectionDef } from '../components/Section';
import { defaultStore } from './Band';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';

export function PrFixer() {
  const state = defaultStore.state.value;
  const unlocked = (scenarioById(state.scenarioId) ?? FIRST_SCENARIO).unlockedSystems;
  const blurb = (text: string) => <p class="blurb">{text}</p>;
  // both open with the Press system until g28 gives each its own
  const defs: SectionDef[] = [
    { id: 'scandals', system: 'prFixer', title: en.sections.scandals.title, summary: en.sections.scandals.summary, body: blurb(en.sections.scandals.blurb) },
    { id: 'interviews', system: 'prFixer', title: en.sections.interviews.title, summary: en.sections.interviews.summary, body: blurb(en.sections.interviews.blurb) },
  ];
  return (
    <section class="band-screen">
      <h1 class="stamp">{en.screens.prFixer.title}</h1>
      <Sections defs={defs} unlocked={unlocked} />
    </section>
  );
}
