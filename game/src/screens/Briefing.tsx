// Briefing.tsx -- the patron's letter, the objectives and a Start button. Words come from the scenario and en.json.

import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import en from '../content/en.json';
import { scenarioById, FIRST_SCENARIO } from '../content/scenarios';
import { objectiveLabel, textAt } from '../components/objectives';
import { ActionBar } from '../components/ActionBar';

const t = en.frame.briefing;

export function Briefing({ levelId, onStart, onBack }: { levelId: string; onStart: () => void; onBack: () => void }) {
  const scenario = scenarioById(levelId) ?? FIRST_SCENARIO;
  // g69: the letter scrolls inside its box; "more" drives the fade that says there's still some to read
  const body = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  function check() {
    const el = body.current;
    if (el) setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 1);
  }
  useLayoutEffect(() => {
    check();
    if (typeof ResizeObserver === 'undefined' || !body.current) return;
    const watch = new ResizeObserver(check);   // the box (screen size) and the words (web fonts arriving)
    watch.observe(body.current);
    if (body.current.firstElementChild) watch.observe(body.current.firstElementChild);
    return () => watch.disconnect();
  }, [levelId]);

  return (
    <section class="frame-screen briefing">
      <h1 class="stamp">{textAt(scenario.titleKey)}</h1>
      <article class="letter">
        <p class="letter-from">{t.from}: {textAt(scenario.patronKey)}</p>
        <div class="letter-scroll" data-more={more ? 'true' : 'false'}>
          <div class="letter-body" ref={body} tabIndex={0} role="region" aria-label={t.letterLabel} onScroll={check}>
            <div class="rm-read"><p>{textAt(scenario.briefingKey)}</p></div>
          </div>
        </div>
      </article>
      <h2 class="frame-sub">{t.goals}</h2>
      <ul class="goal-list">
        {[...scenario.objectives, ...scenario.secondaryObjectives].map((o) => (
          <li key={o.id}>{objectiveLabel(o)}</li>
        ))}
      </ul>
      <ActionBar>
        <button type="button" class="btn rm-actionbar__back" onClick={onBack}>{t.back}</button>
        <button type="button" class="btn primary rm-actionbar__main" onClick={onStart}>{t.start}</button>
      </ActionBar>
    </section>
  );
}
