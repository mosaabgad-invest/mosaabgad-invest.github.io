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
    frame.dataset.src = v.embed;
    frame.dataset.title = v.title;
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

function showVideos(raw) {
  const videos = raw.flatMap(item => {
    if (/^videos\/[^?#]+\.(mp4|webm|m4v)$/i.test(item.file || '')) {
      return [{ platform: 'local', file: item.file, poster: item.poster, title: item.title || 'فيديو عقاري' }];
    }
    const url = safeUrl(item.url);
    const info = url && parseVideo(url);
    return info ? [{ ...info, url, title: item.title || 'فيديو عقاري' }] : [];
  });
  const row = $('#video-list');
  const loader = new IntersectionObserver(entries => entries.forEach(({ isIntersecting, target }) => {
    if (!isIntersecting) return;
    loader.unobserve(target);
    target.append(el('iframe', {
      src: target.dataset.src, title: target.dataset.title, loading: 'lazy',
      allow: 'encrypted-media; picture-in-picture; fullscreen'
    }));
  }), { root: row, rootMargin: '0px 80% 0px 80%' });
  const render = key => {
    const list = videos.filter(v => key === 'all' || v.platform === key);
    loader.disconnect();
    row.replaceChildren(...(list.length ? list.map(videoCard)
      : [el('p', { className: 'empty', textContent: 'الفيديوهات هتظهر هنا قريباً.' })]));
    row.scrollLeft = 0;
    row.querySelectorAll('[data-src]').forEach(frame => loader.observe(frame));
    $('#video-arrows').hidden = list.length < 2;
  };
  const move = direction => {
    const card = row.firstElementChild;
    if (card) row.scrollBy({ left: direction * (card.offsetWidth + 16), behavior: 'smooth' });
  };
  $('#video-next').onclick = () => move(-1);
  $('#video-prev').onclick = () => move(1);
  const used = Object.keys(PLATFORMS).filter(p => videos.some(v => v.platform === p));
  if (used.length > 1) tabs($('#video-tabs'), [['all', 'الكل'], ...used.map(p => [p, PLATFORMS[p]])], render);
  render('all');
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

/* ---------- دليل المناطق ---------- */
// المعلومات في data/areas.json: "about" الموقع الجغرافي، و"sections" خانات فيها عنوان ومعاه "items" أو "text"
let whatsappPhone = Promise.resolve('');

function showAreas(areas) {
  let opened = null;
  const mark = () => buttons.forEach((b, i) => {
    b.setAttribute('aria-pressed', areas[i] === opened);
    b.setAttribute('aria-expanded', areas[i] === opened);
  });
  function close() {
    opened = null;
    mark();
    $('#area-panel').hidden = true;
    $('#area-panel').replaceChildren();
    history.replaceState(null, '', location.pathname + location.search);
  }
  const buttons = areas.map(area => {
    const button = el('button', { type: 'button', textContent: area.name });
    button.setAttribute('aria-pressed', false);
    button.setAttribute('aria-expanded', false);
    button.setAttribute('aria-controls', 'area-panel');
    // أول دوسة بتفتح التفاصيل، والتانية على نفس المنطقة بتقفلها
    button.onclick = () => {
      if (opened === area) return close();
      history.replaceState(null, '', `#area-${area.id}`);
      pick(area);
    };
    return button;
  });
  const section = part => {
    const items = (part.items || []).filter(Boolean);
    const body = items.length
      ? el('ul', {}, ...items.map(text => el('li', { textContent: text, dir: 'auto' })))
      : el('p', { textContent: part.text || '' });
    const style = ['chips', 'wide'].includes(part.style) ? part.style : 'list';
    return el('section', { className: `area-block ${style}` },
      el('h4', { textContent: [part.icon, part.title].filter(Boolean).join(' ') }), body);
  };
  function pick(area) {
    opened = area;
    mark();
    $('#area-panel').hidden = false;
    const parts = [el('h3', { textContent: area.name })];
    if (area.english) parts.push(el('span', { className: 'muted', textContent: area.english, dir: 'ltr' }));
    if (area.about) parts.push(el('div', { className: 'area-location' },
      el('h4', { textContent: '🗺️ الموقع الجغرافي' }), el('p', { textContent: area.about })));
    const sections = area.sections || [];
    if (sections.length) parts.push(el('div', { className: 'area-blocks' }, ...sections.map(section)));
    if (!area.about && !sections.length)
      parts.push(el('p', { className: 'muted', textContent: 'تفاصيل المنطقة هتتضاف قريباً.' }));
    const box = el('div', {});
    const closer = el('button', { type: 'button', className: 'area-close', textContent: 'إخفاء التفاصيل ✕' });
    // الزرار ده في آخر التفاصيل، فبعد القفل بنرجّع العميل لقايمة المناطق
    closer.onclick = () => { close(); $('#areas').scrollIntoView({ behavior: 'instant' }); };
    parts.push(box, closer);
    $('#area-panel').replaceChildren(...parts);
    whatsappPhone.then(phone => {
      if (!phone) return;
      const url = new URL(`https://wa.me/${phone}`);
      url.searchParams.set('text', `السلام عليكم، عايز أعرف تفاصيل أكتر عن ${area.name}`);
      box.replaceChildren(link(url, { className: 'btn area-ask', textContent: `اسأل عن ${area.name} على واتساب` }));
    });
  }
  $('#area-list').replaceChildren(...buttons);
  const wanted = areas.find(area => location.hash === `#area-${area.id}`);
  if (wanted) pick(wanted); // التفاصيل بتفتح لوحدها بس لو العميل داخل بلينك المنطقة
  if (wanted) setTimeout(() => $('#areas').scrollIntoView({ behavior: 'instant' }), 600);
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

// دليل المصادر بيظهر لوحده لما العميل يفتح تاب "المصادر"
function route() {
  const onSources = location.hash === '#sources';
  const wasOnSources = document.body.classList.contains('sources-view');
  document.body.classList.toggle('sources-view', onSources);
  $('nav a[href="#sources"]').classList.toggle('active', onSources);
  if (onSources) window.scrollTo({ top: 0, behavior: 'instant' });
  else if (wasOnSources) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });
}
addEventListener('hashchange', route);
route();

/* ---------- عداد سنين الخبرة ---------- */
function setupCounter() {
  const node = $('#years');
  const target = Number(node.dataset.target);
  const format = new Intl.NumberFormat('ar-EG');
  // اللي مفعّل تقليل الحركة بيشوف الرقم النهائي على طول
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  node.textContent = format.format(0);
  const watcher = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    watcher.disconnect();
    const duration = 2200;
    let start;
    const tick = now => {
      start ??= now;
      const progress = Math.min((now - start) / duration, 1);
      // بيبدأ بسرعة ويهدى قرب الآخر
      node.textContent = format.format(Math.round(target * (1 - (1 - progress) ** 2)));
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { threshold: 0.6 });
  watcher.observe(node);
}
setupCounter();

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

const config = load('config.json', {});
config.then(showProfile);
whatsappPhone = config.then(c => String(c.whatsapp || '').replace(/\D/g, ''));
load('areas.json', []).then(showAreas);
load('videos.json', []).then(showVideos);
load('sources.json', []).then(showSources);
Promise.all([load('news.json', { items: [] }), load('my-news.json', []), load('translations.json', {})])
  .then(([auto, mine, translations]) => showNews(auto, mine, translations));
