import { skillLabels, SKILLS, type PlacementResult } from '../domain/placement';
import { learned, t } from '../i18n';

interface Props {
  result: PlacementResult;
  onClose: () => void;
}

/** Outcome of a placement test: the level, why, and an estimate per skill. */
export function TestResultScreen({ result, onClose }: Props) {
  const labels = skillLabels();
  return (
    <>
      <div class="screen">
        <p class="muted small">{t('Test de niveau')}</p>
        <div class="score" aria-label={t('Ton niveau : {niveau}', { niveau: result.level })}>
          <b>{result.level}</b>
          <span class="muted">{t('ton niveau en {langue}', { langue: learned() })}</span>
        </div>

        <p class="lead">{result.justification}</p>

        <section class="skills" aria-label={t('Niveau par compétence')}>
          {SKILLS.map((skill) => (
            <div class="stat" key={skill}>
              <b>{result.skills[skill]}</b>
              <span>{labels[skill]}</span>
            </div>
          ))}
        </section>

        <p class="muted small">
          {t('{n} bonnes réponses sur {total}. Tes prochaines leçons seront écrites pour le niveau {niveau}. La compréhension orale n’est pas encore évaluée.', { n: result.score.correct, total: result.score.total, niveau: result.level })}
        </p>
        {result.source === 'local' && (
          <p class="banner">
            {t('Estimation calculée par l’application, sans l’avis du professeur IA. Elle est plus grossière : refais le test avec une clé API pour une évaluation détaillée.')}
          </p>
        )}
      </div>
      <footer class="player-foot">
        <button type="button" class="btn" onClick={onClose}>
          {t('Terminer')}
        </button>
      </footer>
    </>
  );
}
