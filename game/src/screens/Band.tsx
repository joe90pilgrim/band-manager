import en from '../content/en.json';
import { Placeholder } from './Placeholder';

export function Band() {
  return <Placeholder title={en.screens.band.title} blurb={en.screens.band.blurb} />;
}
