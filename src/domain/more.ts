import { langs } from '../lang/langs';
import { PACKS, target } from '../lang/packs';
import type { MoreLink } from './reward';

/** The name of the site a link searches, for the language being learned. */
export function siteLabel(site: string): string {
  if (site === 'youtube') return 'YouTube';
  if (site === 'wikipedia') return `Wikipédia en ${target().name}`;
  const own = Object.values(PACKS).flatMap((p) => p.sites).find((s) => s.id === site);
  return own ? own.label : 'Recherche web';
}

/** The address of a search on the site: the AI names what to look for, never an address it could get wrong. */
export function moreUrl(link: MoreLink): string {
  const q = encodeURIComponent(link.query);
  if (link.site === 'youtube') return `https://www.youtube.com/results?search_query=${q}`;
  if (link.site === 'wikipedia') return `https://${langs().target}.wikipedia.org/w/index.php?search=${q}`;
  const own = Object.values(PACKS).flatMap((p) => p.sites).find((s) => s.id === link.site);
  return own ? `${own.search}${q}` : `https://duckduckgo.com/?q=${q}`;
}
