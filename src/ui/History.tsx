import { formatDay } from '../domain/day';
import { score } from '../domain/progress';
import type { LessonRecord } from '../domain/types';

export function HistoryScreen({ lessons, onOpen }: { lessons: LessonRecord[]; onOpen: (day: string) => void }) {
  return (
    <div class="screen">
      <h1 class="screen-title">Historique</h1>
      {lessons.length === 0 ? (
        <div class="empty">
          <b>Aucune leçon pour l’instant</b>
          <span>Tes leçons passées apparaîtront ici.</span>
        </div>
      ) : (
        <div class="history">
          {lessons.map((record) => {
            const done = record.status === 'completed';
            const s = score(record);
            return (
              <button
                key={record.lesson.day}
                type="button"
                class="history-item"
                disabled={!done}
                onClick={() => onOpen(record.lesson.day)}
              >
                <span class="grow">
                  <b>{record.lesson.title}</b>
                  <span class="muted small">{formatDay(record.lesson.day)}</span>
                </span>
                <span class="pill">{done ? `${s.correct} / ${s.total}` : 'En cours'}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
