import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/preact';
import { Sections, shownSections, type SectionDef } from './Section';
import { UnlockCard, pendingIntros } from './UnlockCard';

afterEach(cleanup);

const defs: SectionDef[] = [
  { id: 'gigs', system: 'localGigs', title: 'Gigs', summary: 'Pick a venue', body: <p>gigs body</p> },
  { id: 'merch', system: 'merch', title: 'Merch', summary: '312 left', body: <p>merch body</p> },
  { id: 'tours', system: 'tours', title: 'Tours', body: <p>tours body</p>, waiting: true },
];

describe('Sections', () => {
  it('hides a section whose system is locked, and shows no jump row for one section', () => {
    render(<Sections defs={defs} unlocked={['localGigs']} />);
    expect(screen.getByRole('heading', { name: 'Gigs' })).toBeTruthy();
    expect(screen.queryByText('Merch')).toBeNull();
    expect(screen.queryByRole('navigation')).toBeNull();
    expect(screen.queryByRole('button', { name: /Gigs/ })).toBeNull(); // a lone header doesn't fold
  });

  it('renders nothing when every section is locked', () => {
    const { container } = render(<Sections defs={defs} unlocked={[]} />);
    expect(container.innerHTML).toBe('');
  });

  it('puts waiting sections first and opens one at a time from the jump row', () => {
    expect(shownSections(defs, ['localGigs', 'merch', 'tours']).map((d) => d.id)).toEqual(['tours', 'gigs', 'merch']);
    render(<Sections defs={defs} unlocked={['localGigs', 'merch']} />);
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeTruthy();
    expect(screen.getByText('gigs body')).toBeTruthy();
    expect(screen.queryByText('merch body')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Merch', pressed: false }));
    expect(screen.getByText('merch body')).toBeTruthy();
    expect(screen.queryByText('gigs body')).toBeNull();
  });
});

describe('UnlockCard', () => {
  it('lists only systems with a card that the player has not been introduced to', () => {
    expect(pendingIntros(['hiring', 'localGigs', 'merch', 'prFixer'], [])).toEqual(['merch', 'prFixer']);
    expect(pendingIntros(['merch', 'prFixer'], ['merch'])).toEqual(['prFixer']);
    expect(pendingIntros(['hiring', 'studio', 'label', 'localGigs', 'chart'], [])).toEqual([]); // First Steps
  });

  it('has Got it and Show me, and says how many new things there are', () => {
    const gotIt = vi.fn(); const showMe = vi.fn();
    render(<UnlockCard system="merch" index={0} total={2} onGotIt={gotIt} onShowMe={showMe} />);
    expect(screen.getByRole('dialog', { name: 'Merch' })).toBeTruthy();
    expect(screen.getByText('1 of 2 new things this level')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show me' }));
    expect(gotIt).toHaveBeenCalledTimes(1);
    expect(showMe).toHaveBeenCalledTimes(1);
  });
});
