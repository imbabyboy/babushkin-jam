// Список в плеере: сыгранное раньше плюс очередь сайта. Отдельный файл без DOM, чтобы проверять тестами.
//
// Сайт знает только текущий альбом или плейлист. Поэтому сверху остаётся всё, что было раньше,
// а под ним идёт очередь сайта в её настоящем порядке: она учитывает и новые треки, и случайный порядок.
//
// «Моя волна» после «следующего» выбрасывает песни впереди и примерно через секунду подбирает новые
// (замер 22 декабря 2026: 5 впереди → 1 → 5). Поэтому на волне:
// - пока сайт только обрезал список, показываем прежние песни, но не дольше HOLD_MS;
// - выброшенные песни не сыграны, наверх к сыгранным они не попадают.
(function () {
  const HOLD_MS = 5000;

  // before: { tracks, currentId, heldSince } — что показано сейчас, queue — ответ readQueue из page.js.
  function mergeQueueTracks(before, queue, { maxRows, now = Date.now() }) {
    const live = new Set(queue.tracks.map((t) => t.id));
    const missing = (tracks) => tracks.filter((t) => !live.has(t.id));
    const room = Math.max(0, maxRows - queue.tracks.length);
    const join = (earlier, held, heldSince) => ({
      tracks: [...(room ? earlier.slice(-room) : []), ...queue.tracks, ...held],
      heldSince,
    });

    const at = before.tracks.findIndex((t) => t.id === before.currentId);
    if (!queue.vibe || at < 0) return join(missing(before.tracks), [], 0);

    const upcoming = before.tracks.slice(at + 1);
    const known = new Set(upcoming.map((t) => t.id));
    const dropped = missing(upcoming);
    const ahead = queue.current < 0 ? [] : queue.tracks.slice(queue.current + 1);
    const onlyTrimmed = dropped.length > 0 && ahead.every((t) => known.has(t.id));
    const heldSince = onlyTrimmed ? before.heldSince || now : 0;
    const hold = onlyTrimmed && now - heldSince < HOLD_MS;
    return join(missing(before.tracks.slice(0, at + 1)), hold ? dropped : [], hold ? heldSince : 0);
  }

  if (typeof module !== 'undefined') module.exports = { mergeQueueTracks, HOLD_MS };
  else window.mergeQueueTracks = mergeQueueTracks;
})();
