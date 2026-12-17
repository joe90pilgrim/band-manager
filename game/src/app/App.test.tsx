import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/preact';
import { App } from './App';

describe('App shell', () => {
  it('opens on the title, starts a game and switches between the tabs', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First Steps');
    fireEvent.click(screen.getByRole('button', { name: 'Start the band' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Band', 'Studio', 'Release', 'Gigs']);
    fireEvent.click(screen.getByRole('tab', { name: 'Gigs' }));
    expect(screen.getByRole('heading', { name: 'Gigs' })).toBeTruthy();
  });
});
