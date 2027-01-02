import { formatDay } from '../domain/day';
import { t, locale } from '../i18n';
import { score } from '../domain/progress';
import { lessonId, type LessonRecord } from '../domain/types';

export function HistoryScreen({ lessons, onOpen }: { lessons: LessonRecord[]; onOpen: (id: string) => void }) {
  return (
    <div class="screen">
      <h1 class="screen-title">{t('Historique')}</h1>
      {lessons.length === 0 ? (
        <div class="empty">
          <b>{t('Aucune leçon pour l’instant')}</b>
          <span>{t('Tes leçons passées apparaîtront ici.')}</span>
        </div>
      ) : (
        <div class="history">
          {lessons.map((record) => {
            const done = record.status === 'completed';
            const s = score(record);
            return (
              <button
                key={lessonId(record.lesson)}
                type="button"
                class="history-item"
                disabled={!done}
                onClick={() => onOpen(lessonId(record.lesson))}
              >
                <span class="grow">
                  <b>{record.lesson.title}</b>
                  <span class="muted small">{formatDay(record.lesson.day)}</span>
                </span>
                <span class="pill">{done ? `${s.points.toLocaleString(locale())} / ${s.total}` : t('En cours')}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
