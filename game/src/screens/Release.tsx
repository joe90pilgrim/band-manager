import en from '../content/en.json';
import { Placeholder } from './Placeholder';

export function Release() {
  return <Placeholder title={en.screens.release.title} blurb={en.screens.release.blurb} />;
}
