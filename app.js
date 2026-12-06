/*!
 * app.js — 2026 신년 사주 리포트 UI
 */
(function () {
  'use strict';

  /* ============================================================
     결제 설정 — 여기만 바꾸면 바로 판매할 수 있습니다.
     ============================================================ */
  var PAYMENT_CONFIG = {
    priceLabel: '3,900원',
    priceKRW: 3900,

    // ① 계좌이체 (아래 값을 바꾸면 모달에 그대로 반영됩니다)
    bank: {
      name: '신한은행',
      number: '110-436-650893',
      holder: '김*민'
    },

    // ② 송금 링크 (카카오페이·토스 링크가 생기면 주소를 넣으세요. 비워 두면 계좌 안내만 보입니다)
    payUrl: '',
    payLinkLabel: '송금 링크로 결제하기',

    // ③ 입금 확인을 받을 연락 채널 (있는 것만 채우면 버튼이 나타납니다)
    contactEmail: '',
    contactUrl: 'https://open.kakao.com/o/sQfxNc0i',
    contactLabel: '오픈채팅으로 입금 확인 보내기',

    // ④ 열람 코드 (결제 확인 후 구매자에게만 알려 주는 비공개 코드)
    //    코드는 이 파일에 적지 않습니다. 바꿀 때는 새 코드의 SHA-256 값만 아래에 넣습니다.
    //    python3 -c "import hashlib,getpass;print(hashlib.sha256(getpass.getpass().strip().upper().encode()).hexdigest())"
    unlockCodeHash: '6d1fb5b215ac2f3eaf7a5f44257f2be8a5f56dfe2743cc5be40ed0951940b753',

    orderPrefix: 'SAJU'
  };

  var C = window.SajuContent;
  var S = window.SajuCore;

  var EL_KEY = { '목': 'mok', '화': 'hwa', '토': 'to', '금': 'geum', '수': 'su' };
  var EL_COLOR = { '목': '#4fae7e', '화': '#e0644a', '토': '#d4a94e', '금': '#b9c2cc', '수': '#5b8fd6' };
  var LS = { unlock: 'saju2026.unlocked', input: 'saju2026.input', order: 'saju2026.order' };

  var state = {
    mode: 'solo',
    preview: false,
    unlocked: false,
    chartA: null,
    chartB: null,
    compat: null
  };

  var $ = function (id) { return document.getElementById(id); };
  var fid = function (p) { return String(p).toLowerCase(); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function elClass(el) { return 'el-' + (EL_KEY[el] || 'to'); }
  function bgClass(el) { return 'bg-' + (EL_KEY[el] || 'to'); }
  function pct(n) { return Math.max(0, Math.min(100, Math.round(n))); }
  function hasBatchim(w) {
    if (!w) return false;
    var c = w.charCodeAt(w.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return false;
    return (c - 0xAC00) % 28 !== 0;
  }
  function josa(w, withB, noB) { return hasBatchim(w) ? withB : noB; }

  /* ---------------------------------------------------------- 매운맛 재료 */
  function groupCount(c, group) {
    var n = 0;
    c.pillars.forEach(function (p) {
      if (p.empty) return;
      if (S.SIP_SIN_GROUP[p.ganSi] === group) n++;
      if (S.SIP_SIN_GROUP[p.zhiSi] === group) n++;
    });
    return n;
  }
  function groupBomb(c, group, fallback) {
    var g = C.BOMB.GROUP[group] || {};
    var n = groupCount(c, group);
    if (n === 0 && g.none) return g.none;
    if (n === 1 && g.one) return g.one;
    if (n >= 3 && g.over) return g.over;
    return fallback || '';
  }
  function bombBox(tag, text, rx) {
    if (!text) return '';
    return '<div class="bomb-box">' +
      '<p class="bomb-tag">' + tag + '</p>' +
      '<p class="bomb-line">' + text + '</p>' +
      (rx ? '<p class="bomb-rx"><span>처방</span>' + rx + '</p>' : '') +
      '</div>';
  }
  function negRel(m) {
    var hit = (m.rels || []).filter(function (r) { return ['충', '형', '자형', '파', '해'].indexOf(r.type) >= 0; })[0];
    return hit ? hit.type : null;
  }
  function moneyHookBomb(c) {
    var g = groupCount(c, '재성'), b = groupCount(c, '비겁');
    if (g === 0) return C.BOMB.GROUP.재성.none;
    if (b >= 3) return C.BOMB.GROUP.비겁.over;
    if (g >= 3) return C.BOMB.GROUP.재성.over;
    if (c.elements.pct[c.elements.strongest] >= 34) return C.BOMB.EL[c.elements.strongest].many;
    return C.BOMB.DAY[c.dayGan].money;
  }
  function workHookBomb(c) {
    var n = groupCount(c, '관성');
    if (n === 0) return C.BOMB.GROUP.관성.none;
    if (n >= 3) return C.BOMB.GROUP.관성.over;
    if (groupCount(c, '식상') === 0) return C.BOMB.GROUP.식상.none;
    return C.BOMB.DAY[c.dayGan].work;
  }
  function loveHookBomb(c) {
    if (c.seun.dohwa) return '2026년에 도화(桃花)가 들어옵니다. 인연이 눈에 들어오는 해라, 지금 관계를 정리하지 않으면 두 사람을 동시에 잃는 달이 생깁니다.';
    return C.BOMB.DAY[c.dayGan].love;
  }
  function rx(kind, c) {
    var list = C.BOMB.RX[kind] || [];
    if (!list.length) return '';
    var i = Math.max(0, S.GAN.indexOf(c.dayGan)) % list.length;
    return list[i];
  }
  function hookHTML(fact, bomb) {
    return '<p class="hk-fact">' + fact + '</p>' +
      (bomb ? '<p class="hk-bomb">' + bomb + '</p>' : '');
  }

  /* ---------------------------------------------------------- 토스트 */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  /* ---------------------------------------------------------- 저장/복원 */
  function saveInput(obj) {
    try { localStorage.setItem(LS.input, JSON.stringify(obj)); } catch (e) { }
  }
  function loadInput() {
    try { return JSON.parse(localStorage.getItem(LS.input) || 'null'); } catch (e) { return null; }
  }
  function setUnlocked(v) {
    state.unlocked = v;
    try { v ? localStorage.setItem(LS.unlock, '1') : localStorage.removeItem(LS.unlock); } catch (e) { }
  }

  /* ---------------------------------------------------------- 폼 초기화 */
  function fillSelect(sel, from, to, suffix, reverse) {
    var html = '';
    var i;
    if (reverse) { for (i = to; i >= from; i--) html += '<option value="' + i + '">' + i + (suffix || '') + '</option>'; }
    else { for (i = from; i <= to; i++) html += '<option value="' + i + '">' + i + (suffix || '') + '</option>'; }
    sel.innerHTML = html;
  }

  function daysInMonth(y, m, lunar) {
    if (lunar) return 30;
    return new Date(y, m, 0).getDate();
  }

  function updateDays(p) {
    var y = parseInt($('year-' + fid(p)).value, 10);
    var m = parseInt($('month-' + fid(p)).value, 10);
    var lunar = $('calendar-' + fid(p)).value === 'lunar';
    var max = daysInMonth(y, m, lunar);
    var sel = $('day-' + fid(p));
    var cur = parseInt(sel.value, 10);
    var html = '';
    for (var i = 1; i <= max; i++) html += '<option value="' + i + '">' + i + '일</option>';
    sel.innerHTML = html;
    sel.value = String(Math.min(cur || 1, max));
  }

  function initForms() {
    ['A', 'B'].forEach(function (p) {
      fillSelect($('year-' + fid(p)), 1900, 2030, '년', true);
      fillSelect($('month-' + fid(p)), 1, 12, '월');
      $('year-' + fid(p)).value = p === 'A' ? '1995' : '1995';
      $('month-' + fid(p)).value = '1';
      updateDays(p);
      $('day-' + fid(p)).value = '1';

      var t = $('time-' + fid(p));
      t.innerHTML = S.TIME_OPTIONS.map(function (o) {
        return '<option value="' + o.key + '">' + esc(o.label) + '</option>';
      }).join('');
      t.value = 'unknown';
      syncSeg(p);
      syncCal(p);
    });

    var saved = loadInput();
    if (saved) {
      ['A', 'B'].forEach(function (p) {
        var d = saved[p];
        if (!d) return;
        if (d.name) $('name-' + fid(p)).value = d.name;
        $('year-' + fid(p)).value = d.year;
        $('month-' + fid(p)).value = d.month;
        updateDays(p);
        $('day-' + fid(p)).value = d.day;
        $('time-' + fid(p)).value = d.timeKey || 'unknown';
        $('gender-' + fid(p)).value = d.gender || (p === 'A' ? 'M' : 'F');
        $('calendar-' + fid(p)).value = d.calendar || 'solar';
        $('leap-' + fid(p)).checked = !!d.leap;
        syncSeg(p);
        syncCal(p);
      });
      if (saved.mode === 'couple') setMode('couple');
    }
  }

  function syncSeg(p) {
    var g = $('gender-' + fid(p)).value;
    var btns = document.querySelectorAll('.seg-btn[data-for="' + p + '"]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-gender') === g;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
  }
  function syncCal(p) {
    var c = $('calendar-' + fid(p)).value;
    var btns = document.querySelectorAll('.cal-btn[data-for="' + p + '"]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i].getAttribute('data-cal') === c;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-checked', on ? 'true' : 'false');
    }
    $('leap-wrap-' + fid(p)).hidden = c !== 'lunar';
    updateDays(p);
  }

  function setMode(mode) {
    state.mode = mode;
    var tabs = document.querySelectorAll('.mode-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-mode') === mode;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    $('person-b').hidden = mode !== 'couple';
    $('legend-a').textContent = mode === 'couple' ? '나의 정보' : '나의 정보';
  }

  /* ---------------------------------------------------------- 이벤트 */
  function bindEvents() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('button') : null;
      if (!t) return;

      if (t.classList.contains('mode-tab')) { setMode(t.getAttribute('data-mode')); return; }

      if (t.classList.contains('seg-btn')) {
        var p = t.getAttribute('data-for');
        $('gender-' + fid(p)).value = t.getAttribute('data-gender');
        syncSeg(p);
        return;
      }
      if (t.classList.contains('cal-btn')) {
        var p2 = t.getAttribute('data-for');
        $('calendar-' + fid(p2)).value = t.getAttribute('data-cal');
        syncCal(p2);
        return;
      }
    });

    ['A', 'B'].forEach(function (p) {
      $('year-' + fid(p)).addEventListener('change', function () { updateDays(p); });
      $('month-' + fid(p)).addEventListener('change', function () { updateDays(p); });
      $('leap-' + fid(p)).addEventListener('change', function () { updateDays(p); });
    });

    $('saju-form').addEventListener('change', function () { $('form-error').hidden = true; });
    $('saju-form').addEventListener('input', function () { $('form-error').hidden = true; });

    $('saju-form').addEventListener('submit', function (e) {
      e.preventDefault();
      run();
    });

    $('back-btn').addEventListener('click', function () {
      $('result-view').hidden = true;
      $('form-view').hidden = false;
      $('sticky-cta') && $('sticky-cta').classList.remove('is-on');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    $('share-btn').addEventListener('click', openShare);
    $('share-close').addEventListener('click', function () { $('share-modal').hidden = true; });
    $('share-api').addEventListener('click', shareNative);
    $('copy-link').addEventListener('click', copyLink);

    $('pay-close').addEventListener('click', closePay);
    $('pay-modal').addEventListener('click', function (e) { if (e.target === $('pay-modal')) closePay(); });
    $('share-modal').addEventListener('click', function (e) { if (e.target === $('share-modal')) $('share-modal').hidden = true; });

    Array.prototype.forEach.call(document.querySelectorAll('.acc-head'), function (h) {
      h.addEventListener('click', function () {
        var body = h.nextElementSibling;
        var open = h.getAttribute('aria-expanded') === 'true';
        h.setAttribute('aria-expanded', open ? 'false' : 'true');
        body.hidden = open;
      });
    });

    $('copy-request').addEventListener('click', copyRequest);
    $('copy-account').addEventListener('click', function () {
      var num = (PAYMENT_CONFIG.bank && PAYMENT_CONFIG.bank.number) || '';
      copyText(num, '계좌번호를 복사했습니다');
    });
    $('unlock-btn').addEventListener('click', tryUnlock);
    $('unlock-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') tryUnlock(); });

    window.addEventListener('scroll', updateSticky, { passive: true });
  }

  function updateSticky() {
    var bar = $('sticky-cta');
    if (!bar) return;
    var on = !state.unlocked && !$('result-view').hidden;
    bar.classList.toggle('is-on', on);
  }

  /* ---------------------------------------------------------- 실행 */
  function readPerson(p) {
    return {
      name: ($('name-' + fid(p)).value || '').trim(),
      gender: $('gender-' + fid(p)).value,
      calendar: $('calendar-' + fid(p)).value,
      leap: $('leap-' + fid(p)).checked,
      year: parseInt($('year-' + fid(p)).value, 10),
      month: parseInt($('month-' + fid(p)).value, 10),
      day: parseInt($('day-' + fid(p)).value, 10),
      timeKey: $('time-' + fid(p)).value
    };
  }

  function run() {
    var errEl = $('form-error');
    errEl.hidden = true;
    var a = readPerson('A');
    var b = state.mode === 'couple' ? readPerson('B') : null;
    try {
      state.chartA = S.analyze(a);
      if (b) {
        state.chartB = S.analyze(b);
        state.compat = S.compat(state.chartA, state.chartB);
      } else {
        state.chartB = null;
        state.compat = null;
      }
    } catch (err) {
      errEl.textContent = '날짜를 계산할 수 없습니다. 생년월일을 확인해 주세요. (음력 윤달 여부 포함)';
      errEl.hidden = false;
      return;
    }
    saveInput({ A: a, B: b, mode: state.mode });
    render();
    $('form-view').hidden = true;
    $('result-view').hidden = false;
    window.scrollTo(0, 0);
    updateSticky();
  }

  /* ---------------------------------------------------------- 렌더 */
  function render() {
    if (!state.chartA) return;
    var html = '';
    if (state.mode === 'couple' && state.compat) html = renderCouple();
    else html = renderSolo();
    $('result-body').innerHTML = html;
    var bar = document.querySelector('.result-bar');
    var badge = $('preview-badge');
    if (state.preview) {
      if (!badge) {
        bar.insertAdjacentHTML('beforeend', '<span class="chip gold" id="preview-badge">미리보기 모드</span>');
      }
    } else if (badge) badge.remove();

    updateSticky();
  }

  function dayDateText(c) {
    var s = c.solarDate;
    var txt = s.y + '.' + (s.m < 10 ? '0' : '') + s.m + '.' + (s.d < 10 ? '0' : '') + s.d;
    if (c.input.calendar === 'lunar') txt = '음력 ' + c.input.year + '.' + c.input.month + '.' + c.input.day + ' → 양력 ' + txt;
    return txt;
  }

  function pillarHTML(p) {
    if (p.empty) {
      return '<div class="pillar is-empty"><div class="p-name">' + p.name + '</div>' +
        '<div class="p-si">&nbsp;</div><div class="p-gan">·</div><div class="p-kr">모름</div>' +
        '<div class="p-zhi">·</div><div class="p-kr">&nbsp;</div><div class="p-si2">&nbsp;</div></div>';
    }
    var isDay = p.name === '일주';
    return '<div class="pillar' + (isDay ? ' is-day' : '') + '">' +
      '<div class="p-name">' + p.name + '</div>' +
      '<div class="p-si">' + p.ganSi + '</div>' +
      '<div class="p-gan ' + elClass(p.ganEl) + '">' + p.gan + '</div>' +
      '<div class="p-kr">' + p.ganKr + '</div>' +
      '<div class="p-zhi ' + elClass(p.zhiEl) + '">' + p.zhi + '</div>' +
      '<div class="p-kr">' + p.zhiKr + '</div>' +
      '<div class="p-si2">' + p.zhiSi + '</div>' +
      '</div>';
  }

  function chartHTML(c) {
    var cols = c.pillars.map(pillarHTML).join('');
    var note = c.hasTime ? '' :
      '<p class="chart-note">태어난 시간을 몰라 시주(時柱)는 비워 두었습니다. 시간을 알면 오행 분포와 말년운이 조금 더 정확해집니다.</p>';
    return '<div class="chart">' + cols + '</div>' + note;
  }

  function elementBars(c) {
    return '<div class="bars">' + c.elements.order.map(function (e) {
      var v = c.elements.pct[e];
      return '<div class="bar-row">' +
        '<span class="b-label ' + elClass(e) + '">' + e + '</span>' +
        '<span class="bar-track"><i class="bar-fill ' + bgClass(e) + '" style="width:' + pct(v) + '%"></i></span>' +
        '<span class="b-val">' + Math.round(v) + '%</span>' +
        '</div>';
    }).join('') + '</div>';
  }

  function elementComment(c) {
    var pctMap = c.elements.pct;
    var strong = c.elements.strongest, weak = c.elements.weakest;
    var out = '';
    out += '<p>' + '가장 강한 기운은 <strong>' + strong + ' ' + Math.round(pctMap[strong]) + '%</strong>, 가장 적은 기운은 <strong>' + weak + ' ' + Math.round(pctMap[weak]) + '%</strong>입니다. ';
    out += C.EL[strong].core.split(' · ')[0] + '의 기운이 앞서고, ' + C.EL[weak].core.split(' · ')[0] + '의 기운이 모자란 구조입니다.</p>';

    if (pctMap[strong] >= 32) out += bombBox('넘치는 ' + strong + ' — 지금 벌어지고 있는 일', C.BOMB.EL[strong].many, C.BOMB.EL[strong].rx);
    if (pctMap[weak] <= 12) out += bombBox('모자란 ' + weak + ' — 이게 없어서 생기는 일', C.BOMB.EL[weak].few, C.BOMB.EL[weak].rx);
    out += '<p class="dim">' + C.EL[c.yong.el].care + '</p>';
    return out;
  }

  function gradeText(score) {
    if (score >= 85) return '기회가 크게 열리는 해';
    if (score >= 75) return '흐름을 타면 크게 오르는 해';
    if (score >= 65) return '차곡차곡 쌓이는 해';
    if (score >= 55) return '속도를 조절하며 가는 해';
    return '안으로 다지며 가는 해';
  }

  function scoreRing(score, label, note) {
    return '<div class="score-wrap"><div class="score-ring" style="--p:' + score + '"><span>' + score + '<small>점</small></span></div>' +
      '<div class="score-text"><p class="grade">' + label + '</p>' +
      '<p>' + (note || '2026 병오년 총운 · 오행 균형·세운 관계·십신을 종합한 값입니다.') + '</p></div></div>';
  }

  function seunParagraph(c) {
    var P = c.input.name ? esc(c.input.name) + '님' : '나';
    var sip = C.SIP[c.seun.siGan];
    var s = '<p>2026년은 <strong>병오(丙午)</strong>년입니다. 세운의 천간 <strong>병화(丙火)</strong>가 ' + P + ' 일간 <strong>' + c.dayGanKr + c.dayEl + '</strong>에게 <span class="hl">' + c.seun.siGan + '(' + c.seun.siGanHanja + ')</span>' + josa(c.seun.siGan, '으로', '로') + ' 들어옵니다. ' + sip.summary + '</p>';
    if (c.seun.rels.length) {
      s += '<p class="dim">세운의 지지 <strong>오화(午火)</strong>는 ' + relText(c.seun.rels) + '의 관계를 맺습니다.';
      var hasChung = c.seun.rels.some(function (r) { return r.type === '충'; });
      if (hasChung) s += ' 충(沖)이 걸린 해는 갑작스러운 이동·변화·계약 변경이 생기기 쉬우니, 큰 결정은 서두르지 않는 편이 좋습니다.';
      s += '</p>';
    }
    return s;
  }

  var REL_HANJA = { '충': '沖', '형': '刑', '자형': '自刑', '파': '破', '해': '害', '육합': '六合', '삼합': '三合' };
  function relText(rels) {
    return rels.map(function (r) {
      var kr = S.ZHI_KR[r.zhi] || '';
      return r.pos + ' ' + kr + '(' + r.zhi + ')' + josa(kr, '과', '와') + ' ' + r.type + (REL_HANJA[r.type] ? '(' + REL_HANJA[r.type] + ')' : '');
    }).join(', ');
  }

  function monthDetailText(m) {
    var head = C.SIP_MONTH[m.si].head;
    var tip = C.SIP_MONTH[m.si].tip;
    var neg = m.rels.filter(function (r) { return ['충', '형', '자형', '파', '해'].indexOf(r.type) >= 0; })[0];
    var pos = m.rels.filter(function (r) { return ['삼합', '육합'].indexOf(r.type) >= 0; })[0];
    if (neg) return head + '. 다만 ' + C.REL_PHRASE[neg.type] + ' ' + (C.REL_ADVICE[neg.type] || '');
    if (pos) return head + '. ' + C.REL_PHRASE[pos.type] + ' ' + tip;
    return head + '. ' + tip;
  }

  function monthListHTML(c) {
    return '<div class="month-list">' + c.months.map(function (m) {
      var color = m.level === 'warn' ? '#d9765a' : (m.level === 'good' ? '#c8a35c' : '#6f7883');
      return '<div class="month-row ' + m.level + '">' +
        '<div><div class="m-label">' + m.label + '</div><div class="m-gz">' + m.text + ' · ' + m.start + '~' + m.end + '</div></div>' +
        '<div><div class="m-bar"><i style="width:' + m.score + '%;background:' + color + '"></i></div>' +
        '<div class="month-detail">' + monthDetailText(m) + '</div></div>' +
        '<div class="m-score">' + m.score + '</div>' +
        '</div>';
    }).join('') + '</div>' +
      '<p class="chart-note">월 구분은 절기 기준입니다(1/5 소한, 2/4 입춘 …). 점수는 그 달의 간지가 내 사주에 들어오는 방식으로 계산했습니다.</p>';
  }

  function bestMonths(c, key, n) {
    var arr = c.months.slice().sort(function (a, b) { return b.score - a.score; });
    return arr.slice(0, n);
  }
  function worstMonths(c, n) {
    var arr = c.months.slice().sort(function (a, b) { return a.score - b.score; });
    return arr.slice(0, n);
  }

  function pickMonths(c, prefs) {
    var hit = c.months.filter(function (m) { return prefs.indexOf(m.si) >= 0; })
      .sort(function (a, b) { return b.score - a.score; });
    if (hit.length < 2) {
      var rest = c.months.filter(function (m) { return prefs.indexOf(m.si) < 0; })
        .sort(function (a, b) { return b.score - a.score; });
      while (hit.length < 2 && rest.length) hit.push(rest.shift());
    }
    return hit.slice(0, 2);
  }

  function moneyMonths(c) { return pickMonths(c, ['편재', '정재', '식신']); }
  function workMonths(c) { return pickMonths(c, ['정관', '편관', '정인', '편인']); }
  function loveMonths(c) {
    return pickMonths(c, c.input.gender === 'F' ? ['정관', '편관', '정재'] : ['정재', '편재', '정관']);
  }

  function monthChip(m) { return '<span class="chip gold">' + m.label + ' ' + m.text + '</span>'; }
  function byMonth(a, b) { return a.index - b.index; }
  function monthChips(arr) { return arr.slice().sort(byMonth).map(monthChip).join(' '); }
  function monthLabels(arr) { return arr.slice().sort(byMonth).map(function (m) { return m.label; }).join(', '); }

  /* 2026년 세운과 사주가 부딪히는 지점 */
  function seunRelBombs(c) {
    var out = '';
    var seen = {};
    c.seun.rels.forEach(function (r) {
      var t = C.BOMB.REL[r.type];
      if (!t || seen[r.type]) return;
      seen[r.type] = 1;
      out += '<p class="dim"><strong>' + r.pos + ' ' + (S.ZHI_KR[r.zhi] || '') + '(' + r.zhi + ') · ' + r.type + '</strong> — ' + t + '</p>';
    });
    if (!out) {
      out = '<p class="dim">2026년 세운과 정면으로 부딪히는 글자는 없습니다. 대신 넘치는 <strong>' + c.elements.strongest + '</strong> 기운이 발목을 잡습니다. ' + C.BOMB.EL[c.elements.strongest].rx + '</p>';
    }
    return out;
  }

  /* 사주 기본 카드 (개인) */
  function soloFreeBlocks(c) {
    var P = c.input.name ? esc(c.input.name) + '님' : '내';
    var d = C.DAY[c.dayGan];
    var bd = C.BOMB.DAY[c.dayGan];
    var html = '';

    html += '<div class="result-hero reveal">' +
      '<p class="who">2026 병오년 · 팩트폭격 리포트</p>' +
      '<h2>' + (c.input.name ? esc(c.input.name) + '님의 사주' : '나의 사주') + '</h2>' +
      '<p class="sub">' + dayDateText(c) + ' · ' + esc(c.timeLabel) + '</p>' +
      '<div class="big-day"><span class="han">' + c.dayPillarHanja + '</span>' +
      '<span class="kr">일간 ' + c.dayGanKr + c.dayEl + ' · ' + d.style + '</span></div>' +
      '<p class="hero-verdict">아래는 좋은 말이 아닙니다. 2026년 당신 사주에서 <strong>실제로 계산된 지점</strong>입니다.</p>' +
      '</div>';

    html += section('팔자', '사주 여덟 글자', chartHTML(c), '만세력 기준');
    html += section('일간', '나를 대표하는 기운 — ' + d.hanja, '<div class="panel">' +
      '<p class="hl" style="font-family:\'Noto Serif KR\',serif;font-size:16px">' + d.title + ' · ' + d.keyword + '</p>' +
      '<p>' + d.desc + '</p>' +
      '<div class="chips">' + d.strengths.map(function (s) { return '<span class="chip">' + s + '</span>'; }).join('') + '</div>' +
      '<p class="dim">주의할 점 — ' + d.shadow + '</p>' +
      bombBox('돈이 안 모이는 진짜 이유', bd.money, rx('money', c)) +
      '</div>', '무료');

    html += section('오행', '오행 밸런스', '<div class="panel">' + elementBars(c) +
      elementComment(c) +
      '<p class="dim">보완 오행 — <strong class="' + elClass(c.yong.el) + '">' + c.yong.el + '</strong> · ' + c.yong.reason + '</p>' +
      '</div>', '무료');

    html += section('총운', '2026년 총운 — 실제로 부딪히는 지점', '<div class="panel">' +
      scoreRing(c.scores.total, gradeText(c.scores.total)) +
      '<div class="kw-row" style="margin:14px 0 4px">' + c.keywords.map(function (k) { return '<span class="kw">' + k + '</span>'; }).join('') + '</div>' +
      seunParagraph(c) +
      seunRelBombs(c) +
      bombBox('이 사주가 2026년에 잃는 방식', C.BOMB.STRENGTH[c.strength.label], null) +
      '<p class="dim">사주 강약 — ' + c.strength.label + ' · 신강도 ' + Math.round(c.strength.ratio * 100) + '%</p>' +
      '</div>', '무료');

    return html;
  }

  function section(num, title, body, tag) {
    return '<section class="section reveal">' +
      '<div class="section-head"><span class="num">' + num + '</span><h3>' + title + '</h3>' +
      (tag ? '<span class="tag">' + tag + '</span>' : '') + '</div>' + body + '</section>';
  }

  /* 잠금 처리 */
  function lockWrap(innerHTML, title) {
    return '<div class="locked">' +
      '<div class="lock-body">' + innerHTML + '</div>' +
      '<div class="lock-cta">' +
      '<div class="lock-ico">🔒</div>' +
      '<p>' + title + '</p>' +
      '<button type="button" class="btn-primary" onclick="window.__openPay()">전체 리포트 열어보기 · ' + PAYMENT_CONFIG.priceLabel + '</button>' +
      '</div></div>';
  }

  /* ---------------------------------------------------------- 유료 장 구성 */
  var GUIDE_HINT = {
    '목': '이름에 나무·풀 계열 글자가 있거나 초록 계열을 즐기는 사람',
    '화': '사람을 밝히는 일을 하거나 붉은 계열을 즐기는 사람',
    '토': '부동산·식음료처럼 땅과 닿은 일을 하는 사람',
    '금': '금융·법·기계처럼 정확함을 다루는 사람',
    '수': '교육·연구·유통처럼 흐름을 다루는 사람'
  };

  function monthCaution(m) {
    var neg = m.rels.some(function (r) { return ['충', '형', '파', '해', '자형'].indexOf(r.type) >= 0; });
    return neg ? '사주와 부딪히는 기운이 있어' : '큰 흐름은 무난하지만';
  }

  /* 잠금 카드 — 훅 문장은 보이고, 본문은 앞부분만 블러로 깔아 둔다 */
  function previewOf(body, limit) {
    limit = limit || 760;
    if (body.length <= limit) return body;
    var cut = body.slice(0, limit);
    // 마지막으로 완전히 닫힌 블록 뒤에서 자른다
    var re = /<\/(p|li|div)>/g, m, end = -1;
    while ((m = re.exec(cut))) end = m.index + m[0].length;
    if (end > 0) cut = cut.slice(0, end);
    // 열린 태그 닫기
    var voidTags = ['br', 'img', 'input', 'meta', 'link', 'hr'];
    var stack = [];
    cut.replace(/<(\/?)([a-z0-9]+)[^>]*>/gi, function (all, slash, tag) {
      tag = tag.toLowerCase();
      if (slash) {
        if (stack[stack.length - 1] === tag) stack.pop();
      } else if (voidTags.indexOf(tag) < 0) {
        stack.push(tag);
      }
      return all;
    });
    while (stack.length) cut += '</' + stack.pop() + '>';
    return cut;
  }

  function paidCardHTML(it) {
    return '<article class="paid-card reveal">' +
      '<div class="paid-head">' +
      '<span class="pg-num">' + it.num + '</span>' +
      '<h3>' + it.title + '</h3>' +
      '<span class="paid-lock">🔒</span>' +
      '</div>' +
      '<div class="paid-hook">' + it.hook + '</div>' +
      '<div class="paid-blur" aria-hidden="true">' + previewOf(it.body) + '</div>' +
      '<button type="button" class="paid-open" onclick="window.__openPay()">' +
      '<span class="paid-open-lbl">여기서 끊겼습니다</span>' +
      '<span class="paid-open-cta">이 장 열기 · ' + PAYMENT_CONFIG.priceLabel + '</span>' +
      '</button>' +
      '</article>';
  }

  function paywallHTML(items) {
    return '<div class="paywall">' +
      '<div class="paywall-top">' +
      '<p class="paywall-kicker">잠긴 리포트 5장 · 약 4,000자</p>' +
      '<p class="paywall-lead">위 문장은 <strong>당신 사주로 실제 계산된 결과</strong>입니다. 이어지는 처방과 달·금액·행동 지침은 잠겨 있습니다.</p>' +
      '</div>' +
      items.map(paidCardHTML).join('') +
      '<div class="paywall-foot">' +
      '<button type="button" class="btn-primary" onclick="window.__openPay()">잠긴 5장 전체 열기 · ' + PAYMENT_CONFIG.priceLabel + '</button>' +
      '<p class="mini" style="text-align:center;margin-top:10px">커피 한 잔 값 · 한 번 결제로 내 사주 영구 열람</p>' +
      '</div>' +
      '</div>';
  }

  function paidSections(secs) {
    return secs.map(function (s) { return section(s.num, s.title, s.body, '유료'); }).join('');
  }

  function spouseCount(c) { return groupCount(c, c.input.gender === 'F' ? '관성' : '재성'); }

  /* 개인 리포트 - 유료 5개 장 */
  function soloPaidSections(c) {
    var POSS = c.input.name ? esc(c.input.name) + ' 님의' : '내';
    var DAT = c.input.name ? esc(c.input.name) + ' 님에게' : '내게';
    var sip = C.SIP[c.seun.siGan];
    var bd = C.BOMB.DAY[c.dayGan];
    var out = [];
    var idxBest = bestMonths(c, 1)[0];
    var idxWorst = worstMonths(c, 1)[0];
    var strongPct = Math.round(c.elements.pct[c.elements.strongest]);

    var mm = moneyMonths(c);
    out.push({
      num: '01', title: '재물 · 돈 새는 달과 막는 법',
      hook: hookHTML(
        '<b>재물운 ' + c.scores.money + '점</b> · ' + c.elements.strongest + ' ' + strongPct + '% · 돈이 새는 달 <b>' + idxWorst.label + '</b>',
        moneyHookBomb(c)
      ),
      body: '<div class="panel">' +
        '<p class="hl">재물운 ' + c.scores.money + '점 · 2026년</p>' +
        '<p>' + sip.money + '</p>' +
        '<p><strong>돈이 모이는 달</strong> — ' + monthChips(mm) + '</p>' +
        '<p class="dim">' + mm[0].label + '은 ' + C.SIP_MONTH[mm[0].si].head + '. 이 달에 들어오는 제안·결제·수입은 그대로 흘려보내지 말고 기록해 두세요. ' +
        '반대로 ' + idxWorst.label + ' ' + idxWorst.start + '~' + idxWorst.end + '은 ' + monthCaution(idxWorst) + ' 큰 지출과 보증은 미루는 편이 좋습니다.</p>' +
        '<p class="dim"><strong>2026년 막는 법</strong> — ' + rx('money', c) + '</p>' +
        '</div>'
    });

    var wm = workMonths(c);
    var guideEl = c.yong.el;
    out.push({
      num: '02', title: '직장 · 이직 · 합격운과 귀인 타이밍',
      hook: hookHTML(
        '<b>직장운 ' + c.scores.work + '점</b> · 관성 ' + groupCount(c, '관성') + '개 · 이직은 <b>' + wm[0].label + '</b>',
        workHookBomb(c)
      ),
      body: '<div class="panel">' +
        '<p class="hl">직장운 ' + c.scores.work + '점</p>' +
        '<p>' + C.BOMB.SIP[c.seun.siGan].bomb + '</p>' +
        '<p>' + sip.work + '</p>' +
        '<p><strong>귀인이 오는 달</strong> — ' + monthChips(wm) + '</p>' +
        '<p class="dim">귀인은 <strong>' + guideEl + '(' + S.EL_HANJA[guideEl] + ')</strong> 기운을 가진 사람입니다. ' +
        GUIDE_HINT[guideEl] + '과 인연이 닿을 때 일이 풀립니다. 이직·면접·발표는 ' + wm[0].label + '에 잡는 것이 가장 유리합니다.</p>' +
        '<p class="dim"><strong>2026년 처방</strong> — ' + rx('work', c) + '</p>' +
        '</div>'
    });

    var lm = loveMonths(c);
    out.push({
      num: '03', title: '연애 · 결혼 · 상대가 지치는 지점',
      hook: hookHTML(
        '<b>연애운 ' + c.scores.love + '점</b> · 배우자성 ' + spouseCount(c) + '개 · ' + (c.seun.dohwa ? '도화 <b>있음</b>' : '도화 없음'),
        loveHookBomb(c)
      ),
      body: '<div class="panel">' +
        '<p class="hl">연애운 ' + c.scores.love + '점</p>' +
        '<p>' + sip.love + '</p>' +
        (c.seun.dohwa
          ? '<p>2026년은 ' + POSS + ' 사주에 <strong>도화(桃花)</strong>가 들어오는 해입니다. 새로운 인연이 눈에 들어오고, 기존 관계에서도 설렘이 다시 올라옵니다. 다만 인연이 많아지는 만큼 선택이 흐려질 수 있으니, 기준을 먼저 정해 두세요.</p>'
          : '<p>2026년은 도화가 크게 들어오는 해는 아니지만, ' + lm[0].label + '을 중심으로 관계가 정리되는 흐름입니다. 급하게 만들기보다 이미 있는 인연을 깊게 하는 쪽이 좋습니다.</p>') +
        '<p><strong>관계가 풀리는 달</strong> — ' + monthChips(lm) + '</p>' +
        '<p class="dim">배우자성은 ' + (c.input.gender === 'F' ? '관성(정관·편관)' : '재성(정재·편재)') + '으로 봅니다. ' + spousText(c) + '</p>' +
        '<p class="dim"><strong>2026년 처방</strong> — ' + rx('love', c) + '</p>' +
        '</div>'
    });

    var worstRel = negRel(idxWorst);
    out.push({
      num: '04', title: '2026년 1~12월 월별 운세',
      hook: hookHTML(
        '가장 좋은 달 <b>' + idxBest.label + ' ' + idxBest.start + '~' + idxBest.end + '</b> · 가장 위험한 달 <b>' + idxWorst.label + ' ' + idxWorst.start + '~' + idxWorst.end + '</b>',
        worstRel ? C.BOMB.REL[worstRel] : '12개월 중 결정은 한 달에 몰립니다. 그 달을 놓치면 나머지 11개월이 복구 작업이 됩니다.'
      ),
      body: '<div class="panel">' + monthListHTML(c) + '</div>'
    });

    var f = C.FORTUNE[c.yong.el];
    out.push({
      num: '05', title: '개운 — 버릴 것과 채울 것',
      hook: hookHTML(
        '보완 오행 <b class="' + elClass(c.yong.el) + '">' + c.yong.el + '(' + S.EL_HANJA[c.yong.el] + ')</b> · 넘치는 <b>' + c.elements.strongest + ' ' + strongPct + '%</b>',
        '지금 쓰고 있는 색·소품·습관 중 ' + c.elements.strongest + ' 계열이 있으면 2026년엔 그게 독이 됩니다. 넘치는 기운에 기대는 선택은 이미 실패한 선택입니다.'
      ),
      body: '<div class="panel">' +
        '<p>2026년 ' + DAT + ' 필요한 기운은 <strong class="' + elClass(c.yong.el) + '">' + c.yong.el + '(' + S.EL_HANJA[c.yong.el] + ')</strong>입니다. ' + c.yong.reason + '</p>' +
        '<div class="fortune-grid">' +
        '<div class="f-cell"><div class="k">개운 컬러</div><div class="v">' + f.colors.map(function (co, i) { return '<span class="swatch" style="background:' + (i === 0 ? f.hex : f.hex + '88') + '"></span>' + co; }).join('<br>') + '</div></div>' +
        '<div class="f-cell"><div class="k">행운의 숫자</div><div class="v">' + f.numbers.join(' · ') + '</div></div>' +
        '<div class="f-cell"><div class="k">방향</div><div class="v">' + f.dir + '</div></div>' +
        '<div class="f-cell"><div class="k">소품</div><div class="v" style="font-size:12.5px">' + f.item + '</div></div>' +
        '</div>' +
        '<p><strong>2026년에 해 보면 좋은 것</strong></p>' +
        '<ul class="list-check">' + f.acts.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ul>' +
        '<p><strong>지금 버려야 하는 것</strong></p>' +
        '<p class="dim">' + C.BOMB.EL[c.elements.strongest].many.split('.')[0] + '. ' + C.BOMB.EL[c.elements.strongest].rx + '</p>' +
        '</div>'
    });

    return out;
  }

  function spousText(c) {
    var count = 0;
    c.pillars.forEach(function (p) {
      if (p.empty) return;
      var g = S.SIP_SIN_GROUP[p.ganSi];
      var z = S.SIP_SIN_GROUP[p.zhiSi];
      var t = c.input.gender === 'F' ? '관성' : '재성';
      if (g === t) count++;
      if (z === t) count++;
    });
    if (count >= 2) return '배우자성이 두 개 이상 자리해 인연이 여러 번 스치는 편입니다. 서두르기보다 한 사람을 오래 보는 쪽이 결혼으로 이어집니다.';
    if (count === 1) return '배우자성이 하나 있어 인연이 한 번 깊게 들어오는 편입니다. 그 사람을 놓치지 않는 것이 관건입니다.';
    return '배우자성이 겉으로 드러나 있지 않아, 스스로 다가가는 쪽이 인연이 됩니다. 소개·모임처럼 만날 자리를 만드는 것이 2026년의 과제입니다.';
  }

  function renderSolo() {
    var c = state.chartA;
    var secs = soloPaidSections(c);
    var paid = state.unlocked
      ? paidSections(secs)
      : '<section class="section">' +
      '<div class="section-head"><span class="num">잠김</span><h3>여기서부터 5장이 잠겨 있습니다</h3><span class="tag">' + PAYMENT_CONFIG.priceLabel + '</span></div>' +
      paywallHTML(secs) +
      '</section>';
    return soloFreeBlocks(c) + paid + footerNote();
  }

  function footerNote() {
    var pdf = state.unlocked ? '<button type="button" class="btn-secondary" onclick="window.print()">리포트 PDF로 저장하기</button>' : '';
    return '<p class="chart-note" style="margin-top:18px">이 리포트는 만세력(절기·음력)으로 계산한 사주를 전통 해석 체계에 따라 풀이한 것입니다. ' +
      '같은 생년월일시라면 언제 다시 계산해도 같은 결과가 나옵니다.</p>' + pdf;
  }

  /* ---------------------------------------------------------- 궁합 */
  function clashBomb(cp) {
    if (cp.zhiNote.indexOf('일지 충') >= 0) return '일지가 충입니다. 생활 리듬이 정면으로 부딪히니 같은 집·같은 시간표가 오히려 독이 됩니다.';
    if (cp.zhiNote.indexOf('일지 형') >= 0) return '일지가 형입니다. 말투 하나로 감정이 상하고, 그 감정이 사흘을 갑니다.';
    if (!cp.fill) return '서로의 부족한 기운을 채워 주지 못하는 구조입니다. 기대를 접고 각자 채워야 관계가 길어집니다.';
    return '겉으로는 무난합니다. 다만 무난함에 기대어 말을 아끼면 서운함이 쌓입니다.';
  }

  function couplePaidSections(cp) {
    var a = cp.a, b = cp.b;
    var nmA = a.input.name ? esc(a.input.name) : '나';
    var nmB = b.input.name ? esc(b.input.name) : '상대방';
    var ct = C.COMPAT[cp.element.type];
    var out = [];

    out.push({
      num: '01', title: '서로에게 어떤 사람인가',
      hook: hookHTML(
        '<b>궁합 ' + cp.score + '점</b> · 두 사람 <b>' + cp.element.type + '</b> 관계',
        C.BOMB.COMPAT[cp.element.type]
      ),
      body: '<div class="panel">' +
        '<p class="hl">' + ct.title + '</p><p>' + ct.desc + '</p>' +
        '<p><strong>' + nmA + '</strong> — ' + C.DAY[a.dayGan].title + ' · ' + C.DAY[a.dayGan].keyword + '</p>' +
        '<p><strong>' + nmB + '</strong> — ' + C.DAY[b.dayGan].title + ' · ' + C.DAY[b.dayGan].keyword + '</p>' +
        '<p class="dim">' + nmA + '의 애정 표현 — ' + C.DAY[a.dayGan].love + '</p>' +
        '<p class="dim">' + nmB + '의 애정 표현 — ' + C.DAY[b.dayGan].love + '</p>' +
        '<p class="dim"><strong>지치는 지점</strong> — ' + C.BOMB.DAY[a.dayGan].love + ' ' + C.BOMB.DAY[b.dayGan].love + '</p>' +
        '</div>'
    });

    out.push({
      num: '02', title: '채워주는 것 · 부딪히는 것',
      hook: hookHTML(
        '일지 관계 — <b>' + cp.zhiNote.join(', ') + '</b>',
        clashBomb(cp)
      ),
      body: '<div class="panel">' +
        '<p><strong>서로 채워주는 부분</strong></p>' +
        (cp.fillNote.length ? '<ul class="list-check">' + cp.fillNote.map(function (x) { return '<li>' + nameFill(x, nmA, nmB) + '</li>'; }).join('') + '</ul>'
          : '<p class="dim">두 사람의 오행이 비슷하게 채워져 있어, 서로 부족한 곳을 기대하기보다 각자 자기 기운을 관리하는 편이 좋습니다.</p>') +
        '<p><strong>부딪히기 쉬운 지점</strong></p>' +
        '<p>' + clashText(cp) + '</p>' +
        '<p class="dim">관계가 흔들릴 때는 <strong>' + a.yong.el + '</strong>' + josa(a.yong.el, '과', '와') + ' <strong>' + b.yong.el + '</strong> 기운을 함께 쓰는 것이 좋습니다. ' +
        C.FORTUNE[a.yong.el].acts[0] + '처럼 두 사람이 함께할 수 있는 행동을 하나 정해 보세요.</p>' +
        '</div>'
    });

    var wA = worstMonths(a, 1)[0], wB = worstMonths(b, 1)[0];
    var bA = bestMonths(a, 1)[0], bB = bestMonths(b, 1)[0];
    out.push({
      num: '03', title: '2026년 두 사람의 흐름',
      hook: hookHTML(
        nmA + ' <b>' + a.scores.total + '점</b> · ' + nmB + ' <b>' + b.scores.total + '점</b> · 함께 조심할 달 <b>' + wA.label + ' · ' + wB.label + '</b>',
        '두 사람이 동시에 예민해지는 달이 2026년에 두 번 있습니다. 그 달에 큰 결정을 하면, 싸운 내용이 아니라 결정 자체가 기억에 남습니다.'
      ),
      body: '<div class="panel">' +
        '<p><strong>' + nmA + '</strong> — 총운 ' + a.scores.total + '점 · ' + gradeText(a.scores.total) + ' · 키워드 ' + a.keywords.join(' / ') + '</p>' +
        '<p><strong>' + nmB + '</strong> — 총운 ' + b.scores.total + '점 · ' + gradeText(b.scores.total) + ' · 키워드 ' + b.keywords.join(' / ') + '</p>' +
        '<p><strong>두 사람이 함께 조심할 달</strong> — ' + monthChips([wA, wB]) + '</p>' +
        '<p><strong>관계가 좋아지는 달</strong> — ' + monthChips([bA, bB]) + '</p>' +
        '<p class="dim">두 사람의 월운이 모두 낮은 달에는 큰 결정(이사·결혼·동업)을 피하고, 한 사람이라도 좋은 달에 맞춰 이야기를 꺼내는 것이 좋습니다.</p>' +
        '</div>'
    });

    out.push({
      num: '04', title: '오래 가게 하는 5가지',
      hook: hookHTML(
        '이 관계에서 지켜야 할 대화·돈·타이밍 규칙 <b>5개</b>',
        '지금 넘기고 있는 이 문제는 사라지지 않습니다. 2026년에 같은 모양으로 한 번 더 돌아옵니다.'
      ),
      body: '<div class="panel"><ul class="list-check">' + compatTips(cp) + '</ul></div>'
    });

    out.push({
      num: '05', title: '각자의 개운 포인트',
      hook: hookHTML(
        nmA + ' <b>' + C.FORTUNE[a.yong.el].colors[0] + '</b> · ' + nmB + ' <b>' + C.FORTUNE[b.yong.el].colors[0] + '</b>',
        '두 사람이 함께 쓰는 물건을 한 사람의 보완 오행으로만 고르면, 그 물건은 한 사람에게만 듣습니다.'
      ),
      body: '<div class="panel">' +
        '<p><strong>' + nmA + '</strong> — 개운 컬러 ' + C.FORTUNE[a.yong.el].colors[0] + ', 숫자 ' + C.FORTUNE[a.yong.el].numbers.join('·') + ', 방향 ' + C.FORTUNE[a.yong.el].dir + '</p>' +
        '<p><strong>' + nmB + '</strong> — 개운 컬러 ' + C.FORTUNE[b.yong.el].colors[0] + ', 숫자 ' + C.FORTUNE[b.yong.el].numbers.join('·') + ', 방향 ' + C.FORTUNE[b.yong.el].dir + '</p>' +
        '<p class="dim">두 사람이 함께 쓰는 물건(커플템·집들이 선물)은 두 사람의 보완 오행 중 하나로 고르면 관계에 도움이 됩니다.</p>' +
        '</div>'
    });

    return out;
  }

  function nameFill(x, nmA, nmB) {
    return String(x)
      .replace(/A가/g, nmA + josa(nmA, '이', '가'))
      .replace(/B가/g, nmB + josa(nmB, '이', '가'))
      .replace(/\bA\b/g, nmA)
      .replace(/\bB\b/g, nmB);
  }

  function elementText(cp, nmA, nmB) {
    var t = cp.element.type, dir = cp.element.dir;
    if (t === '상생') {
      return dir === 'A→B'
        ? nmA + '의 기운이 ' + nmB + josa(nmB, '을', '를') + ' 살려주는 관계입니다.'
        : nmB + '의 기운이 ' + nmA + josa(nmA, '을', '를') + ' 살려주는 관계입니다.';
    }
    if (t === '비화') return '같은 기운끼리 통하는 관계입니다.';
    return dir === 'A→B'
      ? nmA + '의 기운이 ' + nmB + josa(nmB, '을', '를') + ' 눌러 주는 긴장 관계입니다.'
      : nmB + '의 기운이 ' + nmA + josa(nmA, '을', '를') + ' 눌러 주는 긴장 관계입니다.';
  }

  function renderCouple() {
    var a = state.compat.a, b = state.compat.b, cp = state.compat;
    var nmA = a.input.name ? esc(a.input.name) : '나';
    var nmB = b.input.name ? esc(b.input.name) : '상대방';
    var ct = C.COMPAT[cp.element.type];
    var html = '';

    html += '<div class="result-hero reveal">' +
      '<p class="who">2026 병오년 · 궁합 리포트</p>' +
      '<h2>' + nmA + ' <span style="font-family:serif;color:#b4483c">♥</span> ' + nmB + '</h2>' +
      '<p class="sub">일간 ' + a.dayGanKr + a.dayEl + ' · 일간 ' + b.dayGanKr + b.dayEl + ' | ' + cp.element.type + ' 관계</p>' +
      scoreRing(cp.score, ct.title, '두 사람의 일간·일지 관계와 오행 보완을 종합한 값입니다.') +
      '</div>';

    html += section('팔자', '두 사람의 사주', '<div class="panel"><p style="font-size:12px;color:var(--dim);margin-bottom:6px">' + nmA + '</p>' +
      chartHTML(a) +
      '<p style="font-size:12px;color:var(--dim);margin:14px 0 6px">' + nmB + '</p>' + chartHTML(b) + '</div>', '무료');

    html += section('기운', '두 사람의 기운', '<div class="panel">' +
      '<p><strong>' + nmA + '</strong>의 일간은 <span class="' + elClass(a.dayEl) + '">' + C.DAY[a.dayGan].hanja + '</span>, <strong>' + nmB + '</strong>의 일간은 <span class="' + elClass(b.dayEl) + '">' + C.DAY[b.dayGan].hanja + '</span>입니다. ' +
      elementText(cp, nmA, nmB) + '</p>' +
      '<p class="dim">' + (cp.zhiNote.length ? '일지 ' + cp.zhiNote.join(', ') : '일지 관계 — 특별한 합이나 충 없이 무난합니다') + '</p>' +
      '<p class="hero-verdict" style="margin-top:6px">점수가 높다고 안전한 관계가 아닙니다. 부딪히는 지점은 따로 있습니다.</p>' +
      '</div>', '무료');

    var secs = couplePaidSections(cp);
    var paid = state.unlocked
      ? paidSections(secs)
      : '<section class="section">' +
      '<div class="section-head"><span class="num">잠김</span><h3>여기서부터 5장이 잠겨 있습니다</h3><span class="tag">' + PAYMENT_CONFIG.priceLabel + '</span></div>' +
      paywallHTML(secs) +
      '</section>';

    return html + paid + footerNote();
  }

  function clashText(cp) {
    var out = [];
    if (cp.element.type === '상극') out.push('한쪽이 다른 쪽을 누르는 구조라, 결정권이 한 사람에게 몰리기 쉽습니다.');
    if (cp.zhiNote.indexOf('일지 충') >= 0) out.push('일지가 충이라 생활 리듬과 가치관이 자주 부딪힙니다. 같은 공간에서 각자의 시간을 확보해 주세요.');
    if (cp.zhiNote.indexOf('일지 형') >= 0) out.push('일지가 형이라 말투 하나로 감정이 상하기 쉽습니다. 문제를 미루면 더 커집니다.');
    if (!out.length) out.push('큰 충돌 없이 흐르는 구조입니다. 다만 편안함에 기대어 표현을 아끼면 서운함이 쌓입니다.');
    out.push('갈등이 생기면 그날 안에 말로 정리하는 것이 이 관계의 안전장치입니다.');
    return out.join(' ');
  }

  function compatTips(cp) {
    var tips = [];
    if (cp.element.dir === 'A→B') tips.push('한 사람이 일방적으로 주지 않도록, 받는 쪽이 먼저 "고맙다"고 말하는 날을 정해 두세요.');
    else if (cp.element.dir === 'B→A') tips.push('기운을 주는 쪽이 지치지 않도록, 받는 쪽에서 먼저 안부를 묻는 습관을 만드세요.');
    else tips.push('비슷한 기운끼리라 함께 흥분하기 쉽습니다. 결정을 내릴 때 한 사람이 일부러 하루를 묵혀 보세요.');
    tips.push('두 사람의 오행이 겹치는 부분은 서로의 단점도 겹칩니다. 같은 실수를 두 번 탓하지 않기로 정해 두세요.');
    tips.push('한 달에 한 번, 돈 이야기를 짧게라도 꺼내 놓으세요. 재물운이 엇갈리는 달에 오해가 가장 크게 생깁니다.');
    tips.push('서로의 개운 방향(동·서·남·북)이 다르면, 여행지나 집을 고를 때 번갈아 맞춰 주는 것도 방법입니다.');
    tips.push('기념일은 상대의 좋은 달에 맞춰 잡으세요. 같은 이벤트도 타이밍에 따라 기억이 달라집니다.');
    return tips.map(function (t) { return '<li>' + t + '</li>'; }).join('');
  }

  /* ---------------------------------------------------------- 공유 */
  function shareText() {
    if (state.mode === 'couple' && state.compat) {
      return '우리 궁합 ' + state.compat.score + '점 · 2026 병오년 신년 사주 리포트';
    }
    var c = state.chartA;
    return C.SHARE.text(c.input.name, c.scores.total, c.keywords);
  }
  function appUrl() {
    return location.origin + location.pathname;
  }
  function openShare() {
    $('share-preview').textContent = shareText() + '\n' + appUrl();
    $('share-modal').hidden = false;
  }
  function shareNative() {
    var data = { title: C.SHARE.title, text: shareText(), url: appUrl() };
    if (navigator.share) {
      navigator.share(data).then(function () { $('share-modal').hidden = true; })
        .catch(function () { });
    } else {
      copyText(shareText() + ' ' + appUrl(), '공유 문구를 복사했습니다');
    }
  }
  function copyLink() { copyText(appUrl(), '링크를 복사했습니다'); }

  function copyText(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(okMsg); }, function () { fallbackCopy(text, okMsg); });
    } else fallbackCopy(text, okMsg);
  }
  function fallbackCopy(text, okMsg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch (e) { toast('복사에 실패했습니다. 길게 눌러 복사해 주세요.'); }
    document.body.removeChild(ta);
  }

  /* ---------------------------------------------------------- 결제 */
  function orderId() {
    var id = null;
    try { id = localStorage.getItem(LS.order); } catch (e) { }
    if (!id) {
      var d = new Date();
      var p = function (n) { return (n < 10 ? '0' : '') + n; };
      var rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
      id = PAYMENT_CONFIG.orderPrefix + '-' + String(d.getFullYear()).slice(2) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + rnd;
      try { localStorage.setItem(LS.order, id); } catch (e) { }
    }
    return id;
  }

  window.__openPay = function openPay() {
    $('pay-price').textContent = PAYMENT_CONFIG.priceLabel;

    var bank = PAYMENT_CONFIG.bank;
    if (bank && bank.number) {
      $('bank-name').textContent = bank.name;
      $('bank-number').textContent = bank.number;
      $('bank-holder').textContent = bank.holder ? '예금주 ' + bank.holder : '';
      $('bank-holder').hidden = !bank.holder;
      $('bank-box').hidden = false;
    } else {
      $('bank-box').hidden = true;
    }

    var link = $('pay-link');
    if (PAYMENT_CONFIG.payUrl) {
      link.href = PAYMENT_CONFIG.payUrl;
      link.querySelector('span').textContent = PAYMENT_CONFIG.payLinkLabel;
      link.hidden = false;
      $('pay-ready').hidden = true;
    } else {
      link.hidden = true;
      $('pay-ready').hidden = !!(bank && bank.number);
    }
    if (PAYMENT_CONFIG.contactEmail) {
      $('contact-link').textContent = '이메일로 보내기';
      $('contact-link').hidden = false;
    } else if (PAYMENT_CONFIG.contactUrl) {
      $('contact-link').textContent = PAYMENT_CONFIG.contactLabel;
      $('contact-link').href = PAYMENT_CONFIG.contactUrl;
      $('contact-link').hidden = false;
    } else {
      $('contact-link').hidden = true;
    }
    $('order-id').textContent = orderId();
    $('pay-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  };
  function closePay() { $('pay-modal').hidden = true; document.body.style.overflow = ''; }

  function requestText() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var when = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    var payer = ($('payer-name').value || '').trim();
    var lines = [
      '[2026 신년 사주 리포트] 결제 확인 요청',
      '주문번호: ' + orderId(),
      '입금자명: ' + (payer || '(입력 필요)'),
      '상품: 2026 병오년 신년 사주·궁합 리포트 (' + PAYMENT_CONFIG.priceLabel + ')',
      '요청 시각: ' + when
    ];
    if (state.mode === 'couple') lines.push('모드: 커플·인연 궁합(2인)');
    return lines.join('\n');
  }

  function copyRequest() {
    var payer = ($('payer-name').value || '').trim();
    if (!payer) { toast('입금자명을 먼저 입력해 주세요'); $('payer-name').focus(); return; }
    var text = requestText();
    if (PAYMENT_CONFIG.contactEmail) {
      $('contact-link').href = 'mailto:' + PAYMENT_CONFIG.contactEmail +
        '?subject=' + encodeURIComponent('[사주리포트] 결제 확인 요청 ' + orderId()) +
        '&body=' + encodeURIComponent(text);
    }
    copyText(text, '확인 요청 내용을 복사했습니다');
  }

  function sha256(str) {
    if (window.crypto && window.crypto.subtle && window.crypto.subtle.digest) {
      var buf = new TextEncoder().encode(str);
      return window.crypto.subtle.digest('SHA-256', buf).then(function (h) {
        return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      }).catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function tryUnlock() {
    var code = ($('unlock-code').value || '').replace(/\s/g, '').toUpperCase();
    var msg = $('code-msg');
    if (!code) { msg.textContent = '열람 코드를 입력해 주세요.'; return; }
    var target = PAYMENT_CONFIG.unlockCodeHash;
    sha256(code).then(function (hex) {
      if (hex && hex === target) {
        unlockNow();
      } else {
        msg.textContent = '코드가 맞지 않습니다. 결제 확인 후 받은 코드를 확인해 주세요.';
        msg.style.color = '#f0b9b1';
      }
    });
  }

  function unlockNow() {
    setUnlocked(true);
    closePay();
    render();
    toast('전체 리포트가 열렸습니다');
  }

  /* ---------------------------------------------------------- 시작 */
  function boot() {
    initForms();
    bindEvents();

    var bar = document.createElement('div');
    bar.className = 'sticky-cta';
    bar.id = 'sticky-cta';
    bar.innerHTML = '<div class="inner">' +
      '<div class="price-tag">잠긴 5장<b>' + PAYMENT_CONFIG.priceLabel + '</b></div>' +
      '<button type="button" class="btn-primary" onclick="window.__openPay()">지금 열어보기</button>' +
      '</div>';
    document.body.appendChild(bar);

    state.preview = false;
    var saved = null;
    try { saved = localStorage.getItem(LS.unlock) === '1'; } catch (e) { }
    state.unlocked = saved;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 테스트·검증용 (UI에서는 쓰지 않음) */
  window.__saju = {
    analyze: function (input) { return S.analyze(input); },
    compat: function (a, b) { return S.compat(S.analyze(a), S.analyze(b)); },
    /* 렌더 문자열만 반환 — 잠금 상태나 DOM을 건드리지 않는다 */
    html: function (inputA, inputB) {
      state.chartA = S.analyze(inputA);
      if (inputB) {
        state.chartB = S.analyze(inputB);
        state.compat = S.compat(state.chartA, state.chartB);
        return renderCouple();
      }
      state.compat = null;
      return renderSolo();
    }
  };
})();
