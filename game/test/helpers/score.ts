// g44 added GameState.score and g46 added GameState.letters. The old play-through hashes were taken before they
// existed, so they ignore both.
export const withoutScore = <T extends { score?: unknown; letters?: unknown }>(s: T): Omit<T, 'score' | 'letters'> => {
  const { score: _score, letters: _letters, ...rest } = s;
  return rest;
};
