/**
 * Brand-wide settings. Anything here is identical across every location.
 * Per-office values live in `locations.ts`.
 *
 * Contact-form mail uses the constants below. The Pages Function imports them.
 * Production is the `main` branch. Every other branch, including previews and
 * local `wrangler pages dev`, uses the preview inbox.
 */

/** Cloudflare Pages production branch. Preview branches are everything else. */
export const PRODUCTION_BRANCH = 'main';

/**
 * Menu items with `inNav: false` still appear on the dev server and on a
 * Cloudflare Pages build of any branch other than `main`. A local production
 * build does not set `CF_PAGES_BRANCH`, so those items stay out of the menu.
 */
export function showOffNav(dev: boolean, branch: string | undefined): boolean {
  if (dev) return true;
  return typeof branch === 'string' && branch.length > 0 && branch !== PRODUCTION_BRANCH;
}

export interface GatedLink {
  label: string;
  href: string;
  /** Drawn in gray. True when `inNav` is false and the link is still shown. */
  devOnly: boolean;
}

/**
 * Child links for a menu group. An item with `inNav: false` is left out of
 * production menus. Pass `offNav` from `showOffNav` to keep that item, in gray.
 */
export function gatedLinks(
  base: string,
  items: readonly { label: string; path: string; inNav: boolean }[],
  offNav: boolean,
): GatedLink[] {
  const links: GatedLink[] = [];
  for (const entry of items) {
    if (!entry.inNav && !offNav) continue;
    links.push({
      label: entry.label,
      href: `${base}${entry.path}`,
      devOnly: !entry.inNav,
    });
  }
  return links;
}

/** Inbox for contact-form mail when `CF_PAGES_BRANCH` is `main`. */
export const CONTACT_TO = 'info@vitalityfamilychiropractic.com';

/** Inbox for contact-form mail on any non-production branch. */
export const PREVIEW_CONTACT_TO = 'nick@vitalityfamilychiropractic.com';

/** From address. `CONTACT_FROM` may override this at runtime. */
export const DEFAULT_CONTACT_FROM_EMAIL = 'website@vitalityfamilychiropractic.com';

export const site = {
  name: 'Vitality Family Chiropractic',
  legalName: 'Vitality Family Chiropractic, LLC',
  tagline: 'Premier Prenatal, Pediatric, and Family Wellness Chiropractic Care',
  description:
    'Vitality Family Chiropractic offers prenatal, pediatric, and family wellness care in Celebration, Florida and College Station, Texas. Choose your office to see hours, team, and pricing.',
  url: 'https://www.vitalityfamilychiropractic.com',
  email: CONTACT_TO,
  /** Measurement id used on pages that are not inside one office. */
  analyticsId: 'G-D120PL4X89',
  logo: '/assets/img/logo.svg',
  /** Raster logo for JSON-LD; Google does not treat SVG as a logo image. */
  logoRaster: '/assets/img/logo-square.png',
  /** Default Open Graph image. */
  ogImage: '/assets/img/logo.png',
  social: {
    facebook: 'vitalityfamilychiropractic',
  },
  /**
   * Gather & Grow and Shop. Set `inNav` to false to leave an item out of
   * production menus. The dev server and non-production Cloudflare Pages
   * branches still show it, in gray.
   *
   * `community.inNav` is the Gather & Grow item, linking to
   * `/{office}/our-community/`. Each entry in `community.items` is one child.
   * A child with `inNav: false` stays out of production menus, and its page
   * stays out of search, even when the parent is on.
   */
  community: {
    inNav: true,
    path: '/our-community/',
    items: [
      {
        label: 'What’s Happening at VFC',
        path: '/our-community/classes-events/',
        inNav: true,
      },
      {
        label: 'Community Partners',
        path: '/our-community/community-partners/',
        inNav: false,
      },
    ],
  },
  shop: {
    inNav: false,
  },
} as const;

/** From display name. Same text the old form sent as `from_name`. */
export const DEFAULT_CONTACT_FROM_NAME = `${site.name} website`;

/** Pathname with the query, hash, and a trailing slash, for flag checks. */
function pathOnly(pathname: string): string {
  const bare = pathname.split('?')[0]!.split('#')[0]!;
  return (bare.endsWith('/') ? bare : `${bare}/`).toLowerCase();
}

/**
 * Whether a built page is in the sitemap and open to search.
 * Shop follows `shop.inNav`. The community hub follows `community.inNav`.
 * A community child follows that child's `inNav`, including pages under it.
 * Every other path is published.
 */
export function sectionInNav(pathname: string): boolean {
  const path = pathOnly(pathname);
  const office = path.match(/^\/[^/]+(\/.*)$/);
  const rest = office ? office[1]! : path;

  if (rest.startsWith('/shop/')) return site.shop.inNav;

  if (rest.startsWith('/our-community/')) {
    const items = [...site.community.items].sort((a, b) => b.path.length - a.path.length);
    const item = items.find((entry) => rest === entry.path || rest.startsWith(entry.path));
    if (item) return item.inNav;
    return site.community.inNav;
  }

  return true;
}
