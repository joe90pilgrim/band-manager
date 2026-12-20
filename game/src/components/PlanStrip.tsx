// PlanStrip.tsx -- "This week's plan": a black strip at the top of a tab, one line for each thing booked this
// week. Hidden when nothing is booked.

import en from '../content/en.json';

export function PlanStrip({ lines }: { lines: readonly string[] }) {
  if (lines.length === 0) return null;
  return (
    <section class="plan-strip" aria-label={en.plan.heading}>
      <span class="plan-label">{en.plan.heading}</span>
      <ul class="plan-lines">
        {lines.map((l, i) => <li key={i}>{l}</li>)}
      </ul>
    </section>
  );
}
