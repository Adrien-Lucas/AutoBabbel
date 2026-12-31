import { render } from 'preact';
import { parseAssessment, sameLevels } from '../domain/levels';
import { Verdict } from './Verdict';

/** Shows the screen that ends a checkpoint lesson on made-up levels, to see and hear it without playing one. */
export function preview(root: Element, mood: string): void {
  const b1 = sameLevels('B1');
  const before = mood === 'first' ? undefined : mood === 'big' ? { ...b1, reading: 'B2' as const, listening: 'B2' as const } : b1;
  const levels = { big: { ...before, writing: 'B2' }, up: { ...b1, listening: 'B2' }, down: { ...b1, writing: 'A2' }, first: { ...b1, reading: 'B2', writing: 'A2' } }[mood] ?? b1;
  const said = { levels, trends: { reading: 'strong_up', listening: 'up', rules: 'flat', writing: 'down' }, comment: 'Aperçu : ce texte est le mot de ton professeur sur tes niveaux après un bilan.' };
  render(<Verdict assessment={parseAssessment(said, '2026-01-05', 'B1', before)} sound={true} onContinue={() => location.reload()} />, root);
}
