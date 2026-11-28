const $ = s => document.querySelector(s);

function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

const load = (file, fallback) =>
  fetch(`data/${file}`, { cache: 'no-cache' })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .catch(e => { console.error(file, e); return fallback; });

// بنقبل لينكات http و https بس
function safeUrl(value) {
  try {
    const u = new URL(value);
    return ['http:', 'https:'].includes(u.protocol) ? u : null;
  } catch { return null; }
}

function link(url, props, ...kids) {
  return el('a', { href: url.href, target: '_blank', rel: 'noopener', ...props }, ...kids);
}

function tabs(box, options, onPick) {
  options.forEach(([key, label], i) => {
    const button = el('button', { type: 'button', textContent: label });
    button.dataset.key = key;
    button.setAttribute('aria-pressed', i === 0);
    button.onclick = () => {
      box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b === button));
      onPick(key);
    };
    box.append(button);
  });
}

/* ---------- الفيديوهات ---------- */
const PLATFORMS = { youtube: 'يوتيوب', tiktok: 'تيك توك', facebook: 'فيسبوك', instagram: 'إنستجرام' };

function parseVideo(url) {
  const host = url.hostname.replace(/^(www|m)\./, '');
  const path = url.pathname;
  let m;
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = host === 'youtu.be' ? path.slice(1)
      : url.searchParams.get('v') || (path.match(/^\/(?:shorts|embed|live)\/([\w-]+)/) || [])[1];
    if (/^[\w-]{11}$/.test(id || '')) return {
      platform: 'youtube', wide: !path.startsWith('/shorts'),
      embed: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1`,
      thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
    };
    return { platform: 'youtube' };
  }
  if (host.endsWith('tiktok.com')) {
    m = path.match(/\/video\/(\d+)/);
    return { platform: 'tiktok', direct: true, embed: m && `https://www.tiktok.com/player/v1/${m[1]}?rel=0&description=0&music_info=0` };
  }
  if (host === 'facebook.com' || host === 'fb.watch') {
    return {
      platform: 'facebook', wide: !path.startsWith('/reel'),
      embed: `https://www.facebook.com/plugins/video.php?show_text=false&href=${encodeURIComponent(url.href)}`
    };
  }
  if (host === 'instagram.com') {
    m = path.match(/\/(reel|p|tv)\/([\w-]+)/);
    return { platform: 'instagram', embed: m && `https://www.instagram.com/${m[1]}/${m[2]}/embed` };
  }
  return null;
}

// فيديو مرفوع على الموقع نفسه: { "file": "videos/name.mp4", "title": "...", "poster": "videos/name.jpg" }
function localCard(v) {
  const player = el('video', { src: v.file, controls: true, playsInline: true, preload: 'metadata', title: v.title });
  if (v.poster) player.poster = v.poster;
  // فيديو واحد بس يشتغل في نفس الوقت
  player.addEventListener('play', () => document.querySelectorAll('video').forEach(o => o !== player && o.pause()));
  const frame = el('div', { className: 'frame' }, player);
  player.addEventListener('error', () => frame.replaceChildren(
    el('p', { className: 'play', textContent: 'الفيديو غير متاح حالياً' })));
  return el('article', { className: 'video' }, frame, el('h3', { textContent: v.title }));
}

function videoCard(v) {
  if (v.platform === 'local') return localCard(v);
  const frame = el('div', { className: v.wide ? 'frame wide' : 'frame' });
  if (v.thumb) frame.append(el('img', { src: v.thumb, alt: '', loading: 'lazy' }));
  if (v.direct && v.embed) {
    frame.append(el('iframe', {
      src: v.embed, title: v.title, loading: 'lazy', allow: 'encrypted-media; picture-in-picture; fullscreen'
    }));
    return el('article', { className: 'video' }, frame, el('h3', { textContent: v.title }));
  }
  const label = [el('b', { textContent: '▶' }), el('span', { textContent: PLATFORMS[v.platform] })];
  if (v.embed) {
    // المشغل بيتحمل لما الزائر يدوس بس، عشان الصفحة تفضل سريعة
    const play = el('button', { type: 'button', className: 'play', ariaLabel: `تشغيل ${v.title}` }, ...label);
    play.onclick = () => frame.replaceChildren(el('iframe', {
      src: v.embed, title: v.title, allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen'
    }));
    frame.append(play);
  } else {
    frame.append(link(v.url, { className: 'play' }, ...label));
  }
  return el('article', { className: 'video' }, frame, el('h3', { textContent: v.title }));
}

const VIDEO_PAGE = 8;

function showVideos(raw) {
  const videos = raw.flatMap(item => {
    if (/^videos\/[^?#]+\.(mp4|webm|m4v)$/i.test(item.file || '')) {
      return [{ platform: 'local', file: item.file, poster: item.poster, title: item.title || 'فيديو عقاري' }];
    }
    const url = safeUrl(item.url);
    const info = url && parseVideo(url);
    return info ? [{ ...info, url, title: item.title || 'فيديو عقاري' }] : [];
  });
  let shown = VIDEO_PAGE, current = 'all';
  const render = key => {
    current = key;
    const list = videos.filter(v => key === 'all' || v.platform === key);
    $('#more-videos').hidden = list.length <= shown;
    $('#video-list').replaceChildren(...(list.length ? list.slice(0, shown).map(videoCard)
      : [el('p', { className: 'empty', textContent: 'الفيديوهات هتظهر هنا قريباً.' })]));
  };
  const used = Object.keys(PLATFORMS).filter(p => videos.some(v => v.platform === p));
  if (used.length > 1) tabs($('#video-tabs'), [['all', 'الكل'], ...used.map(p => [p, PLATFORMS[p]])], render);
  render('all');
  $('#more-videos').onclick = () => {
    const list = videos.filter(v => current === 'all' || v.platform === current);
    $('#video-list').append(...list.slice(shown, shown + VIDEO_PAGE).map(videoCard));
    shown += VIDEO_PAGE;
    $('#more-videos').hidden = list.length <= shown;
  };
}

/* ---------- الأخبار ---------- */
const PAGE = 12;
const day = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
const formatDate = value => (isNaN(new Date(value)) ? '' : day.format(new Date(value)));

function newsCard(n) {
  const url = safeUrl(n.url);
  const top = el('div', {});
  if (n.mine) top.append(el('span', { className: 'badge', textContent: 'من اختياري' }));
  if (n.original) top.append(el('span', { className: 'badge', textContent: 'مترجم' }));
  top.append(el('h3', { textContent: n.title, dir: 'auto' }));
  if (n.original) top.append(el('p', { className: 'original', textContent: n.original, dir: 'ltr', lang: 'en' }));
  if (n.note) top.append(el('p', { textContent: n.note }));
  const meta = el('span', { className: 'muted', textContent: [n.source, formatDate(n.date)].filter(Boolean).join(' • ') });
  const cls = n.mine ? 'item mine' : 'item';
  return url ? link(url, { className: cls }, top, meta) : el('article', { className: cls }, top, meta);
}

// الترجمة بتتعرض بس لو العنوان الأصلي لسه زي ما اتترجم
function translate(item, translations) {
  const t = translations[item.url];
  return t && t.original === item.title ? { ...item, title: t.ar, original: t.original } : item;
}

/* ---------- شريط أهم الأخبار ---------- */
const SPEED = 60; // بكسل في الثانية

// أخبارك الأول، وبعدها أحدث الأخبار المحلية من كل قسم بالتبادل مع العالمية المترجمة
function pickTop(all) {
  const newest = (test, count) => all.filter(n => !n.mine && test(n)).slice(0, count);
  const local = ['realestate', 'gold', 'markets', 'economy'].map(c => newest(n => n.category === c, 3));
  const lists = [0, 1, 2].flatMap(i => local.map(list => list[i])).filter(Boolean);
  const world = newest(n => n.category === 'global' && n.original, 12);
  const mixed = Array.from({ length: Math.max(lists.length, world.length) }, (_, i) => [lists[i], world[i]])
    .flat().filter(Boolean);
  return [...all.filter(n => n.mine).slice(0, 3), ...mixed];
}

function showBreaking(news) {
  if (!news.length) return;
  const group = copy => el('ul', {}, ...news.map(n => {
    const url = safeUrl(n.url);
    const text = `${n.title}${n.source ? ` — ${n.source}` : ''}`;
    const item = url ? link(url, { textContent: text }) : el('span', { textContent: text });
    if (copy) item.tabIndex = -1;
    return el('li', {}, item);
  }));
  const first = group(false), second = group(true);
  second.setAttribute('aria-hidden', 'true'); // نسخة تانية عشان الحركة تبقى متصلة
  $('#track').replaceChildren(first, second);
  $('#breaking').hidden = false;
  const setSpeed = () => $('#track').style.setProperty('--time', `${first.offsetWidth / SPEED}s`);
  document.fonts.ready.then(setSpeed);
  $('#pause').onclick = () => {
    const paused = $('#breaking').classList.toggle('paused');
    $('#pause').setAttribute('aria-pressed', paused);
    $('#pause').textContent = paused ? '▶' : '❚❚';
  };
}

function showNews(auto, mine, translations) {
  const items = (auto.items || []).map(n => translate(n, translations));
  const all = [...mine.map(n => ({ ...n, mine: true })), ...items];
  showBreaking(pickTop(all));
  let key = 'all', source = '', limit = PAGE;
  const render = () => {
    // "الكل" بيعرض الأخبار العالمية المترجمة بس، وقسم "عالمي" بيعرض المترجم الأول
    const list = all.filter(n => (key === 'all' ? n.lang !== 'en' || n.original : n.category === key)
      && (!source || n.source === source));
    if (key === 'global') list.sort((a, b) => Boolean(b.original) - Boolean(a.original));
    $('#news-list').replaceChildren(...(list.length ? list.slice(0, limit).map(newsCard)
      : [el('p', { className: 'empty', textContent: 'لا توجد أخبار حالياً.' })]));
    $('#more').hidden = list.length <= limit;
  };
  tabs($('#news-tabs'), [['all', 'الكل'], ['realestate', 'عقارات'], ['economy', 'اقتصاد'],
    ['markets', 'البورصة'], ['gold', 'الذهب والعملات'], ['global', 'أخبار عالمية']],
    picked => { key = picked; limit = PAGE; render(); });
  const names = [...new Set(all.map(n => n.source).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  $('#source-filter').append(new Option('كل المصادر', ''), ...names.map(n => new Option(n, n)));
  $('#source-filter').onchange = e => { source = e.target.value; limit = PAGE; render(); };
  $('#more').onclick = () => { limit += PAGE; render(); };
  document.querySelectorAll('[data-news]').forEach(a => a.addEventListener('click', () => {
    $('#source-filter').value = source = '';
    $(`#news-tabs [data-key="${a.dataset.news}"]`).click();
  }));
  if (auto.updated) $('#updated').textContent = `آخر تحديث: ${formatDate(auto.updated)}`;
  render();
}

/* ---------- مقالاتي ---------- */
function articleCard(a) {
  const card = el('details', { className: 'article', id: `article-${a.id}` },
    el('summary', {},
      el('h3', { textContent: a.title }),
      ...(a.section ? [el('span', { className: 'section-tag', textContent: a.section })] : []),
      el('span', { className: 'muted', textContent: formatDate(a.date) }),
      el('p', { textContent: a.summary || '' })),
    ...(a.body || []).map(text => el('p', { textContent: text })));
  if (a.opinion) card.append(el('div', { className: 'opinion' },
    el('b', { textContent: 'رأيي' }), el('p', { textContent: a.opinion })));
  card.append(el('h4', { textContent: 'المصادر' }), el('ul', {}, ...a.sources.map(s =>
    el('li', {}, link(s.url, { textContent: s.name, dir: 'auto' })))));
  // لينك خاص بكل مقال للمشاركة
  card.addEventListener('toggle', () => { if (card.open) history.replaceState(null, '', `#${card.id}`); });
  return card;
}

function showArticles(raw) {
  // المسودات والمقالات اللي من غير مصدر مش بتظهر
  const list = raw.filter(a => !a.draft && a.title && /^[\w-]+$/.test(a.id || ''))
    .map(a => ({ ...a, sources: (a.sources || []).flatMap(s => {
      const url = safeUrl(s.url);
      return url ? [{ url, name: s.name || url.hostname }] : [];
    }) }))
    .filter(a => a.sources.length)
    .sort((x, y) => String(y.date).localeCompare(String(x.date)));
  $('#article-list').replaceChildren(...(list.length ? list.map(articleCard)
    : [el('p', { className: 'empty', textContent: 'المقالات هتظهر هنا قريباً.' })]));
  const target = location.hash.startsWith('#article-') && document.getElementById(location.hash.slice(1));
  if (target) {
    target.open = true;
    // الفيديوهات اللي فوق ممكن تتحمل بعد المقال وتغيّر مكانه، فبنعيد الضبط بعد شوية
    const jump = () => target.scrollIntoView({ behavior: 'instant' });
    jump();
    setTimeout(jump, 800);
  }
}

/* ---------- دليل المصادر ---------- */
const CHANNELS = { url: 'الموقع', facebook: 'فيسبوك', x: 'تويتر (X)', youtube: 'يوتيوب' };

function showSources(groups) {
  $('#source-list').replaceChildren(...groups.map(group => el('div', { className: 'group' },
    el('h3', { textContent: group.group }),
    ...group.sites.map(site => el('div', { className: 'source' },
      el('b', { textContent: site.name }),
      el('span', {}, ...Object.entries(CHANNELS).flatMap(([field, label]) => {
        const url = safeUrl(site[field]);
        return url ? [link(url, { textContent: label })] : [];
      })))))));
}

/* ---------- بياناتك ---------- */
const SOCIAL = { tiktok: 'تيك توك', youtube: 'يوتيوب', facebook: 'فيسبوك', instagram: 'إنستجرام' };

function showProfile(c) {
  if (c.name) {
    document.querySelectorAll('[data-name]').forEach(n => (n.textContent = c.name));
    document.title = `${c.name} | عقارات واقتصاد مصر`;
  }
  // الصورة: حط الملف جوه فولدر site واكتب اسمه في "photo" في config.json
  if (c.photo) {
    const img = el('img', { src: c.photo, alt: '' });
    img.onload = () => $('#avatar').replaceChildren(img);
  }
  if (c.headline) $('[data-headline]').textContent = c.headline;
  if (c.bio) $('[data-bio]').textContent = c.bio;
  const links = [];
  const phone = String(c.whatsapp || '').replace(/\D/g, '');
  if (phone) {
    const top = $('#whatsapp');
    top.href = `https://wa.me/${phone}`;
    // الرقم بيظهر بكود البلد عشان اللي برا مصر
    $('#whatsapp-number').textContent = phone.replace(/^20(\d{3})(\d{3})(\d{4})$/, '+20 $1 $2 $3');
    if (!$('#whatsapp-number').textContent.startsWith('+')) $('#whatsapp-number').textContent = `+${phone}`;
    top.hidden = false;
  }
  if (phone) links.push(link(new URL(`https://wa.me/${phone}`), { className: 'btn', textContent: 'واتساب' }));
  for (const [key, label] of Object.entries(SOCIAL)) {
    const url = safeUrl(c[key]);
    if (url) links.push(link(url, { className: 'btn', textContent: label }));
  }
  $('#contact').hidden = !links.length;
  $('nav a[href="#contact"]').hidden = !links.length;
  $('#links').replaceChildren(...links);
}

load('config.json', {}).then(showProfile);
load('videos.json', []).then(showVideos);
load('sources.json', []).then(showSources);
load('articles.json', []).then(showArticles);
Promise.all([load('news.json', { items: [] }), load('my-news.json', []), load('translations.json', {})])
  .then(([auto, mine, translations]) => showNews(auto, mine, translations));
