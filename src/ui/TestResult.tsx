import { SKILL_LABELS, SKILLS, type PlacementResult } from '../domain/placement';

interface Props {
  result: PlacementResult;
  onClose: () => void;
}

/** Outcome of a placement test: the level, why, and an estimate per skill. */
export function TestResultScreen({ result, onClose }: Props) {
  return (
    <>
      <div class="screen">
        <p class="muted small">Test de niveau</p>
        <div class="score" aria-label={`Ton niveau : ${result.level}`}>
          <b>{result.level}</b>
          <span class="muted">ton niveau en suédois</span>
        </div>

        <p class="lead">{result.justification}</p>

        <section class="skills" aria-label="Niveau par compétence">
          {SKILLS.map((skill) => (
            <div class="stat" key={skill}>
              <b>{result.skills[skill]}</b>
              <span>{SKILL_LABELS[skill]}</span>
            </div>
          ))}
        </section>

        <p class="muted small">
          {result.score.correct} bonnes réponses sur {result.score.total}. Tes prochaines leçons
          seront écrites pour le niveau {result.level}. La compréhension orale n’est pas encore évaluée.
        </p>
        {result.source === 'local' && (
          <p class="banner">
            Estimation calculée par l’application, sans l’avis du professeur IA. Elle est plus
            grossière : refais le test avec une clé API pour une évaluation détaillée.
          </p>
        )}
      </div>
      <footer class="player-foot">
        <button type="button" class="btn" onClick={onClose}>
          Terminer
        </button>
      </footer>
    </>
  );
}
