// Страница сервиса: читает параметры из адреса, спрашивает API и показывает ссылки.
(() => {
  const SERVICES = {
    yandex: 'Яндекс Музыка',
    spotify: 'Spotify',
    apple: 'Apple Music',
    deezer: 'Deezer',
    soundcloud: 'SoundCloud',
    youtube: 'YouTube',
    ytmusic: 'YouTube Music',
  };
  const QUERY_PARAMS = ['q', 'singer', 'songname', 'album', 'year', 'duration', 'ym', 'link'];
  const COPIED_MS = 1200;
  const SHORT_PATH = /\/[0-9A-Za-z]{7}$/;
  // Бот скачивает песню по коду короткой ссылки: сам открывает её страницу и читает мета-тег song-query.
  const TELEGRAM_BOT = 'minusFourDwnldrBot';
  const $ = (id) => document.getElementById(id);
  let requestId = 0;
  let shortening = Promise.resolve();

  // На короткой ссылке параметров в адресе нет: при переходах по истории они в history.state,
  // при первом открытии — в мета-теге от сервера.
  function params() {
    if (location.search) return new URLSearchParams(location.search);
    if (history.state && history.state.search) return new URLSearchParams(history.state.search);
    const meta = document.querySelector('meta[name="song-query"]');
    return new URLSearchParams(meta && SHORT_PATH.test(location.pathname) ? meta.content : '');
  }
  // Ссылка на сервис вместо текста: сервер узнаёт по ней исполнителя и название, дальше обычный поиск.
  // Слово с точкой и косой чертой, без пробелов: «music.yandex.ru/album/…» без https:// тоже ссылка.
  const LINK = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\/\S*$/i;
  const linkIn = (p) => {
    const q = (p.get('q') || '').trim();
    return LINK.test(q) && !['singer', 'songname', 'album'].some((name) => p.get(name)) ? q : null;
  };
  const hasText = (p) => ['q', 'singer', 'songname', 'album'].some((name) => p.get(name));

  function queryLine(p) {
    return p.get('q') || [p.get('singer'), p.get('songname') || p.get('album')].filter(Boolean).join(' ');
  }

  function showStatus(text) {
    $('status').textContent = text;
    $('status').hidden = !text;
  }

  // Как в мини-плеере приложения: подпись не трогаем, значок копирования на время сменяется галочкой.
  async function copy(text, button) {
    await navigator.clipboard.writeText(text);
    button.classList.add('copied');
    clearTimeout(button.copiedTimer);
    button.copiedTimer = setTimeout(() => button.classList.remove('copied'), COPIED_MS);
  }

  // Два квадратика и галочка, как у кнопки «Скопировать ссылку на страницу» в index.html.
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function icon(className, shapes) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const [tag, attrs] of shapes) {
      const shape = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
      svg.append(shape);
    }
    return svg;
  }
  const copyIcons = () => [
    icon('copy-icon', [['rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }], ['path', { d: 'M5 15V6a2 2 0 0 1 2-2h9' }]]),
    icon('copy-icon done-icon', [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]]),
  ];

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function serviceRow(result) {
    const li = element('li', 'service');
    const name = element('span', 'service-name', SERVICES[result.service] || result.service);
    if (result.explicit) {
      const mark = element('span', 'explicit', 'E');
      mark.title = 'Версия без цензуры';
      name.append(mark);
    }
    // Сервис отдал только версию с цензурой: лучше предупредить, чем выдать её за оригинал.
    if (result.clean) {
      const mark = element('span', 'clean', 'с цензурой');
      mark.title = 'Другой версии сервис не отдал';
      name.append(mark);
    }
    li.append(name);

    if (result.status === 'found') {
      const actions = element('span', 'actions');
      const open = element('a', 'open', 'Открыть');
      open.href = result.url;
      open.target = '_blank';
      open.rel = 'noopener noreferrer';
      const copyButton = element('button', 'ghost copy');
      copyButton.append(...copyIcons(), element('span', 'label', 'Скопировать'));
      copyButton.type = 'button';
      copyButton.onclick = () => copy(result.url, copyButton);
      actions.append(open, copyButton);
      li.append(actions);
    } else if (result.searchUrl) {
      // Сервис не проверяли: прочерк соврал бы, что песни там нет.
      const find = element('a', 'find', 'Искать');
      find.href = result.searchUrl;
      find.target = '_blank';
      find.rel = 'noopener noreferrer';
      find.title = 'Проверить этот сервис не удалось: откроется поиск на нём';
      li.append(find);
    } else {
      li.append(element('span', 'dash', '—'));
    }
    return li;
  }

  function renderResult(data) {
    $('title').textContent = data.title || '';
    $('artist').textContent = data.artist || '';
    $('cover').hidden = !data.cover;
    if (data.cover) $('cover').src = data.cover;
    else $('cover').removeAttribute('src');
    $('services').replaceChildren(...data.results.map(serviceRow));
    $('result').hidden = false;
  }

  // Длинный адрес с параметрами меняем на короткий, чтобы делиться было удобно. Не вышло — остаётся длинный.
  // Возвращает код короткой ссылки или null.
  async function shorten(search, id) {
    try {
      const res = await fetch('api/short?' + search);
      if (!res.ok) return null;
      const { code } = await res.json();
      if (!SHORT_PATH.test('/' + code)) return null;
      if (id === requestId) history.replaceState({ search: String(search) }, '', code);
      return code;
    } catch {
      return null;
    }
  }

  const shortCode = () => (location.pathname.match(SHORT_PATH) || [''])[0].slice(1) || null;

  // Кнопка бота под названием трека. Бот качает только песню, поэтому для альбома или исполнителя
  // (нет songname или q) их нет. Без кода — тоже: ссылка на прошлую песню хуже, чем никакой.
  function showTelegram(code, p) {
    const on = !!code && !!(p.get('songname') || p.get('q'));
    for (const block of document.querySelectorAll('.tg')) {
      block.hidden = !on;
      const link = block.querySelector('.tg-button');
      if (on) link.href = `https://t.me/${TELEGRAM_BOT}?start=j${code}`;
      else link.removeAttribute('href');
    }
  }

  async function load() {
    const p = params();
    const id = ++requestId;
    $('q').value = queryLine(p);
    $('result').hidden = true;
    showTelegram(null, p);
    if (!hasText(p)) {
      showStatus('');
      return;
    }
    const link = linkIn(p);
    if (link) return resolve(link, id);
    showStatus('Ищем на сервисах…');
    const search = new URLSearchParams();
    for (const name of QUERY_PARAMS) if (p.get(name)) search.set(name, p.get(name));
    shortening = location.search ? shorten(search, id) : Promise.resolve(shortCode());
    shortening.then((code) => { if (id === requestId) showTelegram(code, p); });
    try {
      const res = await fetch('api/search?' + search);
      const data = await res.json();
      if (id !== requestId) return; // пока ждали, начали новый поиск
      if (!res.ok) {
        showStatus(data.error || 'Не получилось выполнить поиск');
        return;
      }
      showStatus('');
      renderResult(data);
    } catch {
      if (id === requestId) showStatus('Не получилось выполнить поиск. Проверьте интернет и попробуйте ещё раз.');
    }
  }

  // Подменяем ?q=<ссылка> на найденные параметры, как будто ввели название: дальше короткая ссылка, бот и обложка
  // работают как обычно. replaceState, а не pushState: «назад» не должен возвращать на разбор ссылки.
  async function resolve(link, id) {
    showStatus('Узнаём песню по ссылке…');
    try {
      const res = await fetch('api/resolve?' + new URLSearchParams({ url: link }));
      const data = await res.json();
      if (id !== requestId) return;
      if (!res.ok) {
        showStatus(data.error || 'Не получилось узнать песню по ссылке');
        return;
      }
      const search = new URLSearchParams();
      for (const name of QUERY_PARAMS) if (data.query[name]) search.set(name, data.query[name]);
      history.replaceState(null, '', location.pathname + '?' + search);
      load();
    } catch {
      if (id === requestId) showStatus('Не получилось узнать песню по ссылке. Проверьте интернет и попробуйте ещё раз.');
    }
  }

  $('form').onsubmit = (e) => {
    e.preventDefault();
    const text = $('q').value.trim();
    // С короткой ссылки уходим на корень сервиса, иначе пустой поиск снова покажет её песню.
    const base = location.pathname.replace(SHORT_PATH, '/');
    history.pushState(null, '', base + (text ? '?' + new URLSearchParams({ q: text }) : ''));
    load();
  };
  // Вставили ссылку — ищем сразу, без кнопки «Найти». Текст ждёт кнопку: его часто дописывают.
  $('q').addEventListener('paste', () => setTimeout(() => {
    if (LINK.test($('q').value.trim())) $('form').requestSubmit();
  }));
  $('share').onclick = async (e) => {
    const button = e.currentTarget;
    await shortening;
    copy(location.href, button);
  };
  window.addEventListener('popstate', load);
  load();
})();
