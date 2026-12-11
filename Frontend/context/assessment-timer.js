export function assessmentTimeRemaining(endsAt, now = Date.now()) {
  const deadline = Date.parse(endsAt);
  if (!Number.isFinite(deadline)) return null;
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const pad = value => String(value).padStart(2, '0');
  return {
    seconds,
    text: `${hours ? `${pad(hours)}:` : ''}${pad(minutes)}:${pad(seconds % 60)}`,
    warning: seconds === 0 ? 'Time is up. New answers are closed.' : seconds <= 60 ? '1 minute or less remaining.' : seconds <= 300 ? '5 minutes or less remaining.' : '',
  };
}

// Patch only the clock: a one-second tick must not replace the answer form,
// move its caret, reset confirmation or interfere with media playback.
export function createAssessmentTimer({ snapshot, active, onExpired, root = document, now = Date.now, schedule = globalThis.setInterval, unschedule = globalThis.clearInterval }) {
  let interval = null, key = '', expiredKey = '';
  const current = () => {
    const s = snapshot();
    return active() && s.status === 'ready' && s.session && ['ACTIVE', 'INTERRUPTED'].includes(s.session.status) ? s : null;
  };
  const identity = s => `${s.owner}:${s.session.id}:${s.session.endsAt}`;
  function stop() {
    if (interval !== null) unschedule(interval);
    interval = null; key = '';
  }
  function tick() {
    const s = current();
    if (!s || identity(s) !== key) { stop(); return; }
    const remaining = assessmentTimeRemaining(s.session.endsAt, now());
    const clock = root.querySelector('[data-assessment-countdown]');
    if (!remaining || !clock) { stop(); return; }
    clock.textContent = remaining.text;
    clock.classList.toggle('amber', remaining.seconds <= 300);
    const warning = root.querySelector('[data-assessment-time-warning]');
    if (warning && warning.textContent !== remaining.warning) warning.textContent = remaining.warning;
    if (remaining.seconds === 0) {
      const notify = expiredKey !== key;
      expiredKey = key;
      stop();
      if (notify) onExpired();
    }
  }
  return {
    sync() {
      const s = current();
      if (!s || !assessmentTimeRemaining(s.session.endsAt, now())) { stop(); return; }
      const next = identity(s);
      if (key !== next) { stop(); key = next; }
      tick();
      if (key && interval === null) interval = schedule(tick, 1000);
    },
    stop,
  };
}
