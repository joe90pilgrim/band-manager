import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/preact';
import { App } from './App';

describe('App shell', () => {
  it('renders four tabs and switches between them', () => {
    render(<App />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Band', 'Studio', 'Release', 'Gigs']);
    fireEvent.click(screen.getByRole('tab', { name: 'Gigs' }));
    expect(screen.getByRole('heading', { name: 'Gigs' })).toBeTruthy();
  });
});
