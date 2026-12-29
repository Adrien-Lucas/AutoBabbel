/** A review offered right after a lesson, when words are waiting. */
export interface ReviewOffer {
  count: number;
  start: () => void;
}

/** What the button that starts the offered review says. */
export function reviewLabel(count: number): string {
  return count > 1 ? `Réviser ${count} mots` : 'Réviser 1 mot';
}
