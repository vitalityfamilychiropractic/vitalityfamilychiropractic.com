import { expect, test } from 'bun:test';
import { gatedLinks, sectionInNav, showOffNav, site } from '../config/site';

test('shows turned-off nav on the dev server and on non-production Cloudflare branches', () => {
  expect(showOffNav(true, undefined)).toBe(true);
  expect(showOffNav(true, 'main')).toBe(true);
  expect(showOffNav(false, 'cursor/native-contact-form-a46d')).toBe(true);
  expect(showOffNav(false, 'preview')).toBe(true);
  expect(showOffNav(false, 'main')).toBe(false);
  expect(showOffNav(false, undefined)).toBe(false);
  expect(showOffNav(false, '')).toBe(false);
});

test('Gather & Grow is on, and only What’s Happening is a live child', () => {
  expect(site.community.inNav).toBe(true);
  expect(site.community.items.map((item) => [item.path, item.inNav])).toEqual([
    ['/our-community/classes-events/', true],
    ['/our-community/community-partners/', false],
  ]);
  expect(site.shop.inNav).toBe(false);
});

test('production menus omit community items that are still off', () => {
  const links = gatedLinks('/celebration', [
    ...site.community.items,
    { label: 'Another gathering', path: '/our-community/another/', inNav: false },
  ], false);
  expect(links.map((link) => link.href)).toEqual(['/celebration/our-community/classes-events/']);
  expect(links[0]?.devOnly).toBe(false);
});

test('preview menus keep turned-off community items in gray', () => {
  const links = gatedLinks('/college-station', site.community.items, true);
  expect(links.map((link) => [link.href, link.devOnly])).toEqual([
    ['/college-station/our-community/classes-events/', false],
    ['/college-station/our-community/community-partners/', true],
  ]);
});

test('search follows each community item, and leaves partners unpublished', () => {
  expect(sectionInNav('/celebration/our-community/')).toBe(true);
  expect(sectionInNav('/college-station/our-community/classes-events/')).toBe(true);
  expect(sectionInNav('/celebration/our-community/classes-events')).toBe(true);
  expect(sectionInNav('/celebration/our-community/community-partners/')).toBe(false);
  expect(sectionInNav('/college-station/our-community/community-partners/pebble/')).toBe(false);
  expect(sectionInNav('/celebration/shop/')).toBe(false);
  expect(sectionInNav('/college-station/contact/')).toBe(true);
  expect(sectionInNav('/celebration/our-community/classes-events/?when=soon')).toBe(true);
});
