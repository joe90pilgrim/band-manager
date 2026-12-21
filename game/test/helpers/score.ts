// g44 added GameState.score. The old play-through hashes were taken before it existed, so they ignore it.
export const withoutScore = <T extends { score?: unknown }>(s: T): Omit<T, 'score'> => {
  const { score: _score, ...rest } = s;
  return rest;
};
