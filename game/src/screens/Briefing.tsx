// Briefing.tsx -- the patron's letter, the objectives and a Start button. Words come from the scenario and en.json.

import en from '../content/en.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { objectiveLabel, textAt } from '../components/objectives';

const t = en.frame.briefing;

export function Briefing({ levelId, onStart, onBack }: { levelId: string; onStart: () => void; onBack: () => void }) {
  const scenario = scenarioById(levelId) ?? FIRST_SCENARIO;
  return (
    <section class="frame-screen briefing">
      <h1 class="stamp">{textAt(scenario.titleKey)}</h1>
      <article class="letter">
        <p class="letter-from">{t.from}: {textAt(scenario.patronKey)}</p>
        <p>{textAt(scenario.briefingKey)}</p>
      </article>
      <h2 class="frame-sub">{t.goals}</h2>
      <ul class="goal-list">
        {[...scenario.objectives, ...scenario.secondaryObjectives].map((o) => (
          <li key={o.id}>{objectiveLabel(o)}</li>
        ))}
      </ul>
      <div class="frame-actions">
        <button type="button" class="btn" onClick={onBack}>{t.back}</button>
        <button type="button" class="btn primary big" onClick={onStart}>{t.start}</button>
      </div>
    </section>
  );
}
