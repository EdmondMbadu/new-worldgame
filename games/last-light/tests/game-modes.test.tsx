import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';
import RaceApp from '../src/race/RaceApp';
import { menuPath } from '../src/menu-path';
import { setLanguage } from '../src/locale';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('location', { pathname: '/games/last-light/', search: '?lang=en' });
  setLanguage('en');
});

afterEach(() => {
  setLanguage('en');
  vi.unstubAllGlobals();
});

it('offers both game modes and code entry before story chapter selection', () => {
  const home = renderToStaticMarkup(<App onRace={() => {}} />);
  const modes = home.slice(home.indexOf('class="game-modes"'), home.indexOf('class="campaign"'));
  expect(modes).toContain('Story mode');
  expect(modes).toContain('Play as guest');
  expect(modes).toContain('Race mode');
  expect(modes).toContain('Choose a race');
  expect(modes).toContain('Join with code');
});

it('groups public and private racing separately from solo choices', () => {
  const menu = renderToStaticMarkup(<RaceApp onExit={() => {}} />);
  const [online, solo] = menu.split('id="race-solo"');
  expect(online).toContain('Quick match');
  expect(online).toContain('Create private room');
  expect(online).toContain('Join with code');
  expect(solo).toContain('Race rivals');
  expect(solo).toContain('Time trial');
  expect(solo).toContain('Rival skill');
});

it('prioritizes the code form on invitations and the home shortcut', () => {
  for (const props of [{ joinByCode: true }, { code: 'bcdf' }]) {
    const menu = renderToStaticMarkup(<RaceApp {...props} onExit={() => {}} />);
    expect(menu.match(/id="race-code"/g)).toHaveLength(1);
    expect(menu.indexOf('Join with code')).toBeLessThan(menu.indexOf('Quick match'));
    if (props.code) expect(menu).toContain('value="BCDF"');
  }
});

it('includes the current language in invitations without forwarding story or player data', () => {
  vi.stubGlobal('location', { pathname: '/games/last-light/', search: '?lang=en&resume=personal&player=private&chapter=2' });
  setLanguage('fr');
  const invite = new URL(menuPath('BCDF'), 'https://example.org');
  expect(Object.fromEntries(invite.searchParams)).toEqual({ race: 'BCDF', lang: 'fr' });
  expect(menuPath()).toBe('/games/last-light/?lang=fr');
});
