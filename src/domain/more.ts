import type { MoreLink, MoreSite } from './reward';

export const SITE_LABEL: Record<MoreSite, string> = {
  youtube: 'YouTube',
  wikipedia: 'Wikipédia en suédois',
  svtplay: 'SVT Play',
  radio: 'Sveriges Radio',
  web: 'Recherche web',
};

/** The address of a search on the site: the AI names what to look for, never an address it could get wrong. */
export function moreUrl(link: MoreLink): string {
  const q = encodeURIComponent(link.query);
  switch (link.site) {
    case 'youtube':
      return `https://www.youtube.com/results?search_query=${q}`;
    case 'wikipedia':
      return `https://sv.wikipedia.org/w/index.php?search=${q}`;
    case 'svtplay':
      return `https://www.svtplay.se/sok?q=${q}`;
    case 'radio':
      return `https://sverigesradio.se/sok?query=${q}`;
    default:
      return `https://duckduckgo.com/?q=${q}`;
  }
}
