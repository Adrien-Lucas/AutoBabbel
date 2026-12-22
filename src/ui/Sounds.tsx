import { playSound, SOUND_EVENTS, SOUND_THEMES } from './sounds';

/** Preview page (`#sounds`): every proposed answer sound, to listen to and compare. */
export function Sounds() {
  return (
    <main class="screen sounds-page">
      <h1>Sons de réponse</h1>
      <p>Touche un bouton pour écouter. Pense à monter le volume des médias du téléphone.</p>
      {SOUND_THEMES.map((theme, i) => (
        <section class="card" key={theme.id}>
          <h2>
            {i + 1}. {theme.name}
          </h2>
          <p class="small">{theme.description}</p>
          <div class="sound-row">
            {SOUND_EVENTS.map((event) => (
              <button class="btn ghost" key={event.id} onClick={() => playSound(theme.id, event.id)}>
                {event.name}
              </button>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
