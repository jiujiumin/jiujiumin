/* =========================================================
   氿氿的直播空间 · 数据仪表盘脚本
   数据：js/data.js（自动抓取）+ js/extra.js（手工补充）
   ========================================================= */
(function () {
  'use strict';

  var DATA = window.SITE_DATA || {};
  var NOTES = window.SITE_NOTES || {};
  var EXTRA = window.SITE_EXTRA || {};
  var REPLAYS = mergeReplays(DATA.replays || [], EXTRA.replays || []);
  var DYNAMICS = mergeDynamics(DATA.dynamics || [], EXTRA.dynamics || []);
  var OWNER = DATA.owner || {};
  var ROOM = DATA.room || {};
  var STATS = computeStats(REPLAYS, DYNAMICS);
  var SLOTS = ['早台', '下午', '晚间', '深夜'];
  var SLOT_COLOR = { '早台': 'var(--c-early)', '下午': 'var(--c-afternoon)', '晚间': 'var(--c-evening)', '深夜': 'var(--c-late)' };
  var COLLECTIONS = [
    { id: 'tsurezure', title: '徒然喜欢你', cover: 'img/collection-tsurezure.jpg', chibi: 'img/collection-tsurezure-chibi.png', keywords: ['徒然喜欢你'] },
    { id: 'oregairu', title: '我的青春恋爱物语果然有问题', cover: 'img/collection-oregairu.jpg', chibi: 'img/collection-iroha-chibi.png', keywords: ['春物'], wide: true, chibiBelowTitle: true },
    { id: 'revue', title: '少女歌剧', cover: 'img/collection-revue.jpg', chibi: 'img/collection-revue-chibi.png', keywords: ['少女歌剧'], poster: true },
    { id: 'tiga', title: '迪迦', cover: 'img/collection-tiga.jpg', chibi: 'img/collection-tiga-chibi.png', keywords: ['迪迦'], wide: true },
    { id: 'mygo', title: 'MyGO!!!!!', cover: 'img/collection-mygo.jpg', chibi: 'img/collection-mygo-chibi.png', keywords: ['mygo'], banner: true },
  ];

  /* ---------- 工具 ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function el(tag, cls, html) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html != null) n.innerHTML = html;
    return n;
  }
  function esc(t) {
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function fmtInt(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function num(n) {
    n = Number(n) || 0;
    if (n >= 10000) return (n / 10000).toFixed(n >= 100000 ? 1 : 2).replace(/\.0+$/, '') + ' 万';
    return fmtInt(n);
  }
  function splitDur(secs) {
    secs = Math.max(0, Number(secs) || 0);
    var totalMin = Math.round(secs / 60);
    return { h: Math.floor(totalMin / 60), m: totalMin % 60 };
  }
  function durOf(secs) {
    var d = splitDur(secs);
    if (d.h && d.m) return d.h + ' 小时 ' + d.m + ' 分';
    if (d.h) return d.h + ' 小时';
    return d.m + ' 分钟';
  }
  function shortDur(secs) {
    var d = splitDur(secs);
    return d.h ? d.h + 'h' + (d.m ? d.m + 'm' : '') : d.m + 'm';
  }
  /* B 站表情是 [氿氿ayumiko_xxx] 这种标记，去掉 */
  function cleanText(t) {
    return String(t == null ? '' : t)
      .replace(/\[[^\[\]\s]{1,30}\]/g, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* ---------- 手工补充 ---------- */
  function guessHour(title) {
    var m = String(title || '').match(/(\d{1,2})\s*[点:：]\s*场?/);
    if (!m) return null;
    var h = +m[1];
    return h >= 0 && h <= 23 ? h : null;
  }
  function slotOfHour(hour) {
    if (hour == null) return '晚间';
    if (hour < 12) return '早台';
    if (hour < 18) return '下午';
    if (hour < 23) return '晚间';
    return '深夜';
  }
  function cleanTitle(t) {
    return String(t || '')
      .replace(/^\s*【直播回放】\s*/, '')
      .replace(/\s*20\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日\s*\d{1,2}\s*点场\s*$/, '')
      .trim();
  }
  function normalizeReplay(r) {
    var title = String(r.title || '');
    var date = String(r.date || '').slice(0, 10);
    var hour = (r.hour == null || r.hour === '') ? guessHour(title) : Number(r.hour);
    if (hour == null || isNaN(hour)) hour = 20;
    var bvid = String(r.bvid || '');
    var file = String(r.file || '');
    return {
      bvid: bvid || ('manual-' + date + '-' + title.slice(0, 12)),
      title: title,
      display: r.display || cleanTitle(title),
      date: date,
      pub_ts: Number(r.pub_ts) || 0,
      hour: hour,
      slot: r.slot || slotOfHour(hour),
      duration: Number(r.duration) || 0,
      views: Number(r.views) || 0,
      tags: Array.isArray(r.tags) ? r.tags.slice(0, 3) : [],
      url: r.url || file || (bvid ? 'https://www.bilibili.com/video/' + bvid : ''),
      file: file,
      manual: true,
    };
  }
  function sortReplays(list) {
    return list.sort(function (a, b) {
      return String(b.date).localeCompare(String(a.date)) || (b.hour || 0) - (a.hour || 0);
    });
  }
  function mergeReplays(base, extra) {
    var seen = {}, out = [];
    base.forEach(function (r) {
      if (!r || !r.date) return;
      if (r.bvid && seen[r.bvid]) return;
      if (r.bvid) seen[r.bvid] = true;
      out.push(r);
    });
    extra.forEach(function (r) {
      if (!r || !r.date) return;
      var n = normalizeReplay(r);
      if (n.bvid && seen[n.bvid]) return;
      if (n.bvid) seen[n.bvid] = true;
      out.push(n);
    });
    return sortReplays(out);
  }
  function mergeDynamics(base, extra) {
    var seen = {}, out = [];
    base.forEach(function (d) {
      if (!d || !d.time) return;
      var k = d.id || d.time + d.text;
      if (seen[k]) return;
      seen[k] = true;
      out.push(d);
    });
    extra.forEach(function (d) {
      if (!d || !d.time) return;
      var time = String(d.time).replace('T', ' ').slice(0, 16);
      var k = d.id || time + (d.text || '');
      if (seen[k]) return;
      seen[k] = true;
      out.push({ id: String(d.id || ('manual-' + time)), time: time, text: d.text || '', cover: d.cover || '', like: Number(d.like) || 0, url: d.url || '', manual: true });
    });
    return out.sort(function (a, b) { return String(b.time).localeCompare(String(a.time)); });
  }
  function computeStats(replays, dynamics) {
    var secs = 0, days = {}, months = {};
    replays.forEach(function (r) {
      secs += Number(r.duration) || 0;
      days[r.date] = true;
      months[String(r.date).slice(0, 7)] = true;
    });
    var dates = replays.map(function (r) { return r.date; }).sort();
    return {
      replayCount: replays.length,
      totalSecs: secs,
      days: Object.keys(days).length,
      dynCount: dynamics.length,
      months: Object.keys(months).sort(),
      firstDate: dates[0] || '',
      lastDate: dates[dates.length - 1] || '',
    };
  }

  /* 手写补注：把 2022 年那批标题换成内容描述，原标题留作悬停 */
  REPLAYS.forEach(function (r) {
    // 优先按「日期@小时」精确匹配某一场，其次退回按日期
    var hourKey = r.hour == null ? '' : pad2(r.hour);
    var note = NOTES[r.date + '@' + hourKey] || NOTES[r.date + '@' + r.hour] || NOTES[r.date];
    if (note) { r.note = note; r.hasNote = true; }
  });
  function titleOf(r) { return r.note || r.display || r.title || '未命名'; }

  /* ---------- 头部 ---------- */
  function renderHero() {
    var name = OWNER.name || '主播';
    $('#owner-name').textContent = name;
    $('#footer-owner').textContent = name;
    document.title = name + ' · 直播回放与动态';

    var sign = $('#owner-sign');
    if (sign) { sign.textContent = OWNER.sign || ''; sign.hidden = !OWNER.sign; }

    var avatar = $('#avatar');
    if (avatar) {
      // 用主播官方头像（B 站图床），失败时退回站点本地备份，最后退回首字母
      if (OWNER.face) {
        avatar.src = OWNER.face;
        avatar.alt = name + ' 的头像';
      } else {
        avatar.src = 'img/avatar.jpg';
        avatar.alt = name + ' 的头像';
      }
      avatar.addEventListener('error', function () {
        if (avatar.src.indexOf('img/avatar.jpg') < 0) {
          avatar.src = 'img/avatar.jpg';
          return;
        }
        var fb = el('div', 'avatar-fb', esc(name.slice(0, 1)));
        if (avatar.parentNode) avatar.parentNode.replaceChild(fb, avatar);
      });
    }

    var live = Number(ROOM.live_status) === 1;
    var pill = $('#live-pill');
    if (pill) {
      pill.className = 'pill' + (live ? ' live' : '');
      pill.innerHTML = '<i class="dot"></i><span>' + (live ? '正在直播' : '未开播') + '</span>';
    }
    var roomPill = $('#room-pill');
    if (roomPill) {
      roomPill.textContent = ROOM.area || (ROOM.title || '').slice(0, 8) || '直播间';
      roomPill.hidden = !roomPill.textContent;
    }

    var roomUrl = ROOM.url || ('https://live.bilibili.com/' + (ROOM.roomid || ''));
    $$('[data-room-link]').forEach(function (a) { a.href = roomUrl; });
    var roomBtn = $('#room-btn');
    if (roomBtn) { roomBtn.href = roomUrl; roomBtn.title = ROOM.title || ''; }
    var spaceBtn = $('#space-btn');
    if (spaceBtn && OWNER.uid) spaceBtn.href = 'https://space.bilibili.com/' + OWNER.uid;

    $('#meta-fans').textContent = num(OWNER.fans);
    $('#meta-level').textContent = OWNER.level ? 'Lv' + OWNER.level : '—';
    $('#meta-days').textContent = STATS.days;
    $('#meta-range').textContent = STATS.firstDate.replace(/-/g, '.') + ' — ' + STATS.lastDate.replace(/-/g, '.');

    var sync = $('#sync-time');
    if (sync) sync.textContent = DATA.updated || '—';
  }

  /* ---------- 全部回放 ---------- */
  var filter = { q: '', slot: '全部', year: '全部' };

  function yearsOfData() {
    var s = {};
    REPLAYS.forEach(function (r) { s[r.date.slice(0, 4)] = true; });
    return Object.keys(s).sort().reverse();
  }

  function renderYearChips() {
    var box = $('#year-chips');
    if (!box) return;
    box.innerHTML = '';
    ['全部'].concat(yearsOfData()).forEach(function (y) {
      var b = el('button', 'chip' + (filter.year === y ? ' is-on' : ''), y === '全部' ? '全部年份' : y);
      b.type = 'button';
      b.addEventListener('click', function () {
        filter.year = y;
        renderYearChips();
        renderReplayList();
        if (y !== '全部') { var f = $('#replay-list details'); if (f) f.open = true; }
      });
      box.appendChild(b);
    });
  }

  function renderSlotChips() {
    var box = $('#slot-chips');
    if (!box) return;
    box.innerHTML = '';
    ['全部'].concat(SLOTS).forEach(function (s) {
      var b = el('button', 'chip' + (filter.slot === s ? ' is-on' : ''), s === '全部' ? '全部时段' : s);
      b.type = 'button';
      b.addEventListener('click', function () {
        filter.slot = s;
        renderSlotChips();
        renderReplayList();
      });
      box.appendChild(b);
    });
  }

  function matches(r) {
    if (filter.year !== '全部' && r.date.slice(0, 4) !== filter.year) return false;
    if (filter.slot !== '全部' && r.slot !== filter.slot) return false;
    if (filter.q) {
      var hay = ((r.title || '') + ' ' + (r.display || '') + ' ' + (r.note || '') + ' ' + (r.tags || []).join(' ')).toLowerCase();
      if (hay.indexOf(filter.q) < 0) return false;
    }
    return true;
  }

  function renderReplayList() {
    var box = $('#replay-list');
    if (!box) return;
    box.innerHTML = '';
    var list = REPLAYS.filter(matches);

    var hint = $('#replay-hint');
    if (hint) {
      hint.textContent = list.length === REPLAYS.length
        ? '共 ' + REPLAYS.length + ' 场 · 点任意一条跳 B 站'
        : '筛选出 ' + list.length + ' / ' + REPLAYS.length + ' 场';
    }

    if (!list.length) {
      box.appendChild(el('div', 'empty', '<b>没有匹配的回放</b>换个关键词、年份或时段试试。'));
      return;
    }

    var groups = {}, order = [];
    list.forEach(function (r) {
      var m = r.date.slice(0, 7);
      if (!groups[m]) { groups[m] = []; order.push(m); }
      groups[m].push(r);
    });
    order.sort().reverse();

    order.forEach(function (m, idx) {
      var wrap = document.createElement('details');
      wrap.className = 'month-group';
      if (idx === 0 || filter.q || filter.slot !== '全部' || filter.year !== '全部') wrap.open = true;

      var head = document.createElement('summary');
      head.className = 'month-head';
      head.appendChild(el('h3', null, m.slice(0, 4) + ' 年 ' + (+m.slice(5, 7)) + ' 月'));
      head.appendChild(el('span', 'count', groups[m].length + ' 场'));
      head.appendChild(el('span', 'line'));
      wrap.appendChild(head);

      var table = el('div', 'replay-table');
      groups[m].forEach(function (r) { table.appendChild(replayRow(r)); });
      wrap.appendChild(table);
      box.appendChild(wrap);
    });
  }

  function replayRow(r) {
    var a = el('a', 'rcard');
    a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    a.style.setProperty('--slot', SLOT_COLOR[r.slot] || 'var(--violet)');
    a.title = r.title || r.display || '';

    a.appendChild(el('span', 'd', String(+r.date.slice(8, 10)).padStart(2, '0')));
    a.appendChild(el('span', 'mon', (+r.date.slice(5, 7)) + ' 月'));
    a.appendChild(el('span', 'slot', esc(r.slot)));
    var th = el('span', 'th');
    if (r.hasNote) th.appendChild(el('span', 'badge', '补注'));
    th.appendChild(document.createTextNode(titleOf(r) + (r.manual ? (r.file ? '（本地）' : '（手工）') : '')));
    a.appendChild(th);
    a.appendChild(el('span', 'dur', shortDur(r.duration)));
    a.appendChild(el('span', 'views', r.views ? num(r.views) : '—'));
    return a;
  }

  /* ---------- 合集 ---------- */
  function collectionReplays(c) {
    var kws = (c.keywords || [c.title]).map(function (k) { return String(k).toLowerCase(); });
    return REPLAYS.filter(function (r) {
      var hay = ((r.title || '') + ' ' + (r.display || '') + ' ' + (r.note || '') + ' ' + (r.tags || []).join(' ')).toLowerCase();
      return kws.some(function (k) { return hay.indexOf(k) >= 0; });
    });
  }

  function collectionById(id) {
    for (var i = 0; i < COLLECTIONS.length; i++) if (COLLECTIONS[i].id === id) return COLLECTIONS[i];
    return null;
  }

  /* 点击时的星星特效 */
  function burstSparks(card, stage) {
    var chars = ['✦', '✧', '❀', '♡', '✿', '✦'];
    for (var i = 0; i < 6; i++) {
      var s = el('span', 'spark');
      s.textContent = chars[i % chars.length];
      var ang = (-165 + i * 33) * Math.PI / 180;
      var dist = 24 + Math.random() * 20;
      s.style.setProperty('--dx', Math.round(Math.cos(ang) * dist) + 'px');
      s.style.setProperty('--dy', Math.round(Math.sin(ang) * dist) + 'px');
      s.style.animationDelay = (i * 16) + 'ms';
      s.style.fontSize = (9 + Math.random() * 5) + 'px';
      stage.appendChild(s);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 950);
      })(s);
    }
  }
  function renderCollections() {
    var box = $('#collection-grid');
    if (!box) return;
    box.innerHTML = '';
    COLLECTIONS.forEach(function (c) {
      var list = collectionReplays(c);
      var a = el('a', 'collection-card');
      a.href = '#collections/' + c.id;
      var cover = el('div', 'collection-cover');
      if (c.wide) cover.classList.add('is-wide');
      if (c.poster) cover.classList.add('is-poster');
      if (c.banner) cover.classList.add('is-banner');
      var img = document.createElement('img');
      img.src = c.cover; img.alt = c.title + ' 合集封面'; img.loading = 'lazy';
      cover.appendChild(img);
      a.appendChild(cover);

      var stage = el('div', 'collection-chibi');
      var chibi = document.createElement('img');
      chibi.src = c.chibi || 'img/collection-tsurezure-chibi.png';
      chibi.alt = '';
      chibi.setAttribute('aria-hidden', 'true');
      stage.appendChild(chibi);

      a.addEventListener('click', function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (a.dataset.entering) return;
        a.dataset.entering = '1';

        var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        var done = false, timer;

        function go() {
          if (done) return;
          done = true;
          clearTimeout(timer);
          stage.classList.remove('is-jumping');
          a.classList.remove('is-entering');
          a.dataset.entering = '';
          location.hash = a.getAttribute('href');
        }

        if (reduced) { go(); return; }

        // ① 卡片轻微按下去
        a.classList.add('is-entering');
        // ② 小人跳起来
        stage.classList.add('is-jumping');
        // ③ 星星从脚下炸开
        burstSparks(a, stage);

        chibi.addEventListener('animationend', go, { once: true });
        timer = setTimeout(go, 1100);
      });

      var meta = el('div', 'collection-meta');
      meta.appendChild(el('b', null, esc(c.title)));
      meta.appendChild(el('span', null, list.length + ' 场'));
      if (c.chibiBelowTitle) {
        a.appendChild(meta);
        a.appendChild(stage);
      } else {
        a.appendChild(stage);
        a.appendChild(meta);
      }
      box.appendChild(a);
    });
    var hint = $('#collection-hint');
    if (hint) hint.textContent = '点封面查看合集里的回放';
  }

  function renderCollectionView() {
    var grid = $('#collection-grid');
    var detail = $('#collection-detail');
    if (!grid || !detail) return;

    var parts = String(location.hash || '').replace('#', '').split('/');
    var c = parts[0] === 'collections' && parts[1] ? collectionById(parts[1]) : null;
    grid.hidden = !!c;
    detail.hidden = !c;
    if (c) {
      detail.classList.remove('is-entering');
      void detail.offsetWidth;
      detail.classList.add('is-entering');
      setTimeout(function () { detail.classList.remove('is-entering'); }, 420);
    }
    if (!c) {
      detail.innerHTML = '';
      var gridHint = $('#collection-hint');
      if (gridHint) gridHint.textContent = '点封面查看合集里的回放';
      return;
    }

    var list = collectionReplays(c);
    detail.innerHTML = '';
    var back = el('a', 'collection-back', '← 返回合集');
    back.href = '#collections';
    detail.appendChild(back);

    var head = el('div', 'collection-detail-head');
    var thumb = el('div', 'collection-detail-cover');
    if (c.wide) thumb.classList.add('is-wide');
    var timg = document.createElement('img');
    timg.src = c.cover; timg.alt = '';
    thumb.appendChild(timg);
    head.appendChild(thumb);
    var info = document.createElement('div');
    info.appendChild(el('h3', null, esc(c.title)));
    info.appendChild(el('p', null, '共 ' + list.length + ' 场相关回放'));
    head.appendChild(info);
    detail.appendChild(head);

    var card = el('div', 'card');
    card.style.padding = '6px 10px 4px';
    card.appendChild(el('div', 'table-head', '<span class="c-d">日</span><span class="c-mon">月</span><span class="c-slot">时段</span><span class="c-th">标题</span><span class="c-dur" style="text-align:right">时长</span><span class="c-views" style="text-align:right">播放</span>'));
    var table = el('div', 'replay-table');
    if (list.length) list.forEach(function (r) { table.appendChild(replayRow(r)); });
    else table.appendChild(el('div', 'empty', '<b>还没有相关回放</b>等下次同步后再来看看。'));
    card.appendChild(table);
    detail.appendChild(card);

    var hint = $('#collection-hint');
    if (hint) hint.textContent = '共 ' + list.length + ' 场';
  }

  /* ---------- 动态 ---------- */
  function renderDynList() {
    var box = $('#dyn-list');
    if (!box) return;
    box.innerHTML = '';
    var groups = {}, order = [];
    DYNAMICS.forEach(function (d) {
      var m = (d.time || '').slice(0, 7);
      if (!m) return;
      if (!groups[m]) { groups[m] = []; order.push(m); }
      groups[m].push(d);
    });
    order.sort().reverse();

    var hint = $('#dyn-hint');
    if (hint) hint.textContent = '共 ' + DYNAMICS.length + ' 条，按月归档';

    order.forEach(function (m, idx) {
      var wrap = document.createElement('details');
      wrap.className = 'month-group';
      if (idx === 0) wrap.open = true;

      var head = document.createElement('summary');
      head.className = 'month-head';
      head.appendChild(el('h3', null, m.slice(0, 4) + ' 年 ' + (+m.slice(5, 7)) + ' 月'));
      head.appendChild(el('span', 'count', groups[m].length + ' 条'));
      head.appendChild(el('span', 'line'));
      wrap.appendChild(head);

      var grid = el('div', 'dyn-grid');
      grid.style.padding = '2px 4px 10px';
      groups[m].forEach(function (d) { grid.appendChild(dynCard(d)); });
      wrap.appendChild(grid);
      box.appendChild(wrap);
    });
  }

  function dynCard(d) {
    var card = el('a', 'dcard');
    card.href = d.url || '#';
    card.target = '_blank';
    card.rel = 'noopener noreferrer';
    if (d.cover) {
      var cover = el('div', 'dcard-cover');
      var img = document.createElement('img');
      img.src = d.cover; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      cover.appendChild(img);
      card.appendChild(cover);
    }
    var body = el('div', 'dcard-body');
    body.appendChild(el('div', 'dcard-text', esc(cleanText(d.text) || '（这条动态没有文字）')));
    var foot = el('div', 'dcard-foot');
    foot.appendChild(el('span', null, (d.time || '').slice(5, 16)));
    if (d.like) foot.appendChild(el('span', null, '♥ ' + num(d.like)));
    foot.appendChild(el('span', 'go', 'B 站 ↗'));
    body.appendChild(foot);
    card.appendChild(body);
    return card;
  }

  /* ---------- 交互 ---------- */
  function initEvents() {
    var search = $('#replay-search');
    var timer = null;
    search.addEventListener('input', function () {
      var v = this.value.trim().toLowerCase();
      clearTimeout(timer);
      timer = setTimeout(function () { filter.q = v; renderReplayList(); }, 160);
    });

    var toggle = $('.nav-toggle');
    var nav = $('#nav');
    if (toggle && nav) {
      toggle.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = nav.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); }
      });
    }
  }

  /* ---------- 视图切换 ---------- */
  function currentView() {
    var h = String(location.hash || '').replace('#', '').split('/')[0];
    if (h === 'replays' || h === 'dynamics' || h === 'collections') return h;
    if (h === 'main') return document.body.dataset.view || 'home';
    return 'home';
  }

  function showView(view, opts) {
    document.body.dataset.view = view;
    $$('.nav a[data-view]').forEach(function (a) {
      var on = a.dataset.view === view;
      a.classList.toggle('is-on', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    if (opts && opts.scroll) window.scrollTo(0, 0);
  }

  function initNav() {
    var view = currentView();
    showView(view, {});
    if (view !== 'home') window.scrollTo(0, 0);
    window.addEventListener('hashchange', function () {
      showView(currentView(), { scroll: true });
      renderCollectionView();
    });
  }

  /* ---------- 启动 ---------- */
  function init() {
    initNav();
    renderHero();

    if (!REPLAYS.length) {
      var box = $('#replay-list');
      if (box) box.appendChild(el('div', 'empty', '<b>还没有数据</b>先运行 node sync-bilibili.mjs。'));
      return;
    }

    renderYearChips();
    renderSlotChips();
    renderReplayList();
    renderDynList();
    renderCollections();
    renderCollectionView();
    initEvents();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();




