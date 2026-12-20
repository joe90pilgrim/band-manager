import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/preact';
import { App } from './App';
import { defaultStore } from '../screens/Band';

afterEach(cleanup);

function startGame() {
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play First Steps' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start the band' }));
}

describe('App shell', () => {
  it('opens on the title, starts a game and switches between the tabs', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Play First Steps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First Steps');
    fireEvent.click(screen.getByRole('button', { name: 'Start the band' }));
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Band', 'Studio', 'Release', 'Live']);
    fireEvent.click(screen.getByRole('tab', { name: 'Live' }));
    expect(screen.getByRole('heading', { name: 'Live' })).toBeTruthy();
  });

  it('has End week in the status bar, a brief strip, and no Advance Week bar', () => {
    startGame();
    const bar = document.querySelector('header.status-bar')!;
    expect(bar.textContent).toContain('End week');
    expect(document.querySelector('.advance-bar')).toBeNull();
    expect(screen.getByRole('button', { name: 'Open objectives' }).textContent).toContain('actions left');
  });

  it('asks before ending the week when actions are unused, and Not yet stays put', () => {
    startGame();
    fireEvent.click(screen.getByRole('button', { name: /End week/ }));
    const dialog = screen.getByRole('dialog', { name: 'End week 1?' });
    expect(dialog.textContent).toContain('unused');
    fireEvent.click(screen.getByRole('button', { name: 'Not yet' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ends the week once confirmed, showing the week summary', () => {
    startGame();
    fireEvent.click(screen.getByRole('button', { name: /End week/ }));
    fireEvent.click(screen.getByRole('button', { name: 'End it anyway' }));
    expect(screen.getByRole('heading', { name: /in review$/ })).toBeTruthy();
  });

  it('opens the menu as a sheet and closes it again', () => {
    startGame();
    fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
    const sheet = screen.getByRole('dialog');
    expect(sheet.getAttribute('aria-modal')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a result slip for an action, and the x clears it', () => {
    startGame();
    act(() => defaultStore.announce({ verb: 'Booked', detail: 'The Pub, week 1.' }));
    const slip = document.querySelector('.result-slip')!;
    expect(slip.getAttribute('role')).toBe('status');
    expect(slip.textContent).toContain('Booked');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('The Pub, week 1.')).toBeNull();
  });
});
