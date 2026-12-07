import en from '../content/en.json';

export function Placeholder({ title, blurb }: { title: string; blurb: string }) {
  return (
    <section>
      <h1 class="stamp">{title}</h1>
      <div>
        <span class="chip">{en.screens.soon}</span>
      </div>
      <p class="blurb">{blurb}</p>
    </section>
  );
}
