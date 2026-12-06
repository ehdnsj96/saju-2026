/*!
 * saju.js — 2026 병오년 사주 계산 엔진
 * 만세력(절기·음력) 계산은 vendor/lunar.js (lunar-javascript, MIT) 를 사용하고,
 * 사주 해석에 필요한 오행 분포·십신·세운·월운·강약 판정은 이 파일에서 직접 계산한다.
 * 결과는 입력값에 대해 항상 동일하다(난수 없음).
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  else { root.SajuCore = api; }
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  /* ---------------------------------------------------------------- 기본 상수 */
  var GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
  var ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

  var GAN_KR = { '甲': '갑', '乙': '을', '丙': '병', '丁': '정', '戊': '무', '己': '기', '庚': '경', '辛': '신', '壬': '임', '癸': '계' };
  var ZHI_KR = { '子': '자', '丑': '축', '寅': '인', '卯': '묘', '辰': '진', '巳': '사', '午': '오', '未': '미', '申': '신', '酉': '유', '戌': '술', '亥': '해' };

  var GAN_EL = { '甲': '목', '乙': '목', '丙': '화', '丁': '화', '戊': '토', '己': '토', '庚': '금', '辛': '금', '壬': '수', '癸': '수' };
  var ZHI_EL = { '子': '수', '丑': '토', '寅': '목', '卯': '목', '辰': '토', '巳': '화', '午': '화', '未': '토', '申': '금', '酉': '금', '戌': '토', '亥': '수' };
  // +1 = 양, -1 = 음
  var GAN_POL = { '甲': 1, '乙': -1, '丙': 1, '丁': -1, '戊': 1, '己': -1, '庚': 1, '辛': -1, '壬': 1, '癸': -1 };
  var ZHI_POL = { '子': 1, '丑': -1, '寅': 1, '卯': -1, '辰': 1, '巳': -1, '午': 1, '未': -1, '申': 1, '酉': -1, '戌': 1, '亥': -1 };

  var ANIMAL = { '子': '쥐', '丑': '소', '寅': '호랑이', '卯': '토끼', '辰': '용', '巳': '뱀', '午': '말', '未': '양', '申': '원숭이', '酉': '닭', '戌': '개', '亥': '돼지' };

  // 지장간(地藏干) — 지지 안에 숨어 있는 천간
  var HIDE = {
    '子': ['癸'], '丑': ['己', '癸', '辛'], '寅': ['甲', '丙', '戊'], '卯': ['乙'],
    '辰': ['戊', '乙', '癸'], '巳': ['丙', '庚', '戊'], '午': ['丁', '己'], '未': ['己', '丁', '乙'],
    '申': ['庚', '壬', '戊'], '酉': ['辛'], '戌': ['戊', '辛', '丁'], '亥': ['壬', '甲']
  };
  var HIDE_W = { 1: [1], 2: [0.7, 0.3], 3: [0.6, 0.25, 0.15] };

  var EL_ORDER = ['목', '화', '토', '금', '수'];
  var EL_GEN = { '목': '화', '화': '토', '토': '금', '금': '수', '수': '목' };   // 내가 생하는
  var EL_CTRL = { '목': '토', '토': '수', '수': '화', '화': '금', '금': '목' };  // 내가 극하는
  var GEN_OF = { '화': '목', '토': '화', '금': '토', '수': '금', '목': '수' };   // 나를 생하는
  var CTRL_OF = { '토': '목', '수': '토', '화': '수', '금': '화', '목': '금' };  // 나를 극하는

  var EL_HANJA = { '목': '木', '화': '火', '토': '土', '금': '金', '수': '水' };

  // 관계 표
  var PAIR_CHUNG = [['子', '午'], ['丑', '未'], ['寅', '申'], ['卯', '酉'], ['辰', '戌'], ['巳', '亥']];
  var PAIR_HAP = [['子', '丑'], ['寅', '亥'], ['卯', '戌'], ['辰', '酉'], ['巳', '申'], ['午', '未']];
  var TRIO = [['寅', '午', '戌', '화'], ['申', '子', '辰', '수'], ['亥', '卯', '未', '목'], ['巳', '酉', '丑', '금']];
  var TRIO_HYUNG = [['寅', '巳', '申'], ['丑', '戌', '未']];
  var PAIR_HYUNG = [['子', '卯']];
  var SELF_HYUNG = ['辰', '午', '酉', '亥'];
  var PAIR_PA = [['子', '酉'], ['卯', '午'], ['辰', '丑'], ['未', '戌'], ['寅', '亥'], ['巳', '申']];
  var PAIR_HAE = [['子', '未'], ['丑', '午'], ['寅', '巳'], ['卯', '辰'], ['申', '亥'], ['酉', '戌']];
  // 도화(桃花): 寅午戌→卯, 申子辰→酉, 巳酉丑→午, 亥卯未→子
  var DOHWA = [['寅', '午', '戌', '卯'], ['申', '子', '辰', '酉'], ['巳', '酉', '丑', '午'], ['亥', '卯', '未', '子']];

  var SIP_SIN_GROUP = {
    '비견': '비겁', '겁재': '비겁', '식신': '식상', '상관': '식상',
    '편재': '재성', '정재': '재성', '편관': '관성', '정관': '관성',
    '편인': '인성', '정인': '인성'
  };
  var SIP_SIN_HANJA = {
    '비견': '比肩', '겁재': '劫財', '식신': '食神', '상관': '傷官',
    '편재': '偏財', '정재': '正財', '편관': '偏官', '정관': '正官',
    '편인': '偏印', '정인': '正印'
  };

  // 위치별 무게(오행 분포·강약 계산에 사용)
  var W = {
    yearGan: 0.8, monthGan: 1.1, dayGan: 1.2, timeGan: 0.8,
    yearZhi: 0.9, monthZhi: 1.6, dayZhi: 1.3, timeZhi: 0.9
  };

  /* ---------------------------------------------------------------- 유틸 */
  function has(arr, v) { return arr.indexOf(v) >= 0; }

  function pairMatch(table, a, b) {
    for (var i = 0; i < table.length; i++) {
      var t = table[i];
      if ((t[0] === a && t[1] === b) || (t[0] === b && t[1] === a)) return true;
    }
    return false;
  }

  function trioGroup(zhi) {
    for (var i = 0; i < TRIO.length; i++) {
      if (has([TRIO[i][0], TRIO[i][1], TRIO[i][2]], zhi)) return TRIO[i];
    }
    return null;
  }

  function inTrioHyung(a, b) {
    for (var i = 0; i < TRIO_HYUNG.length; i++) {
      var t = TRIO_HYUNG[i];
      if (has(t, a) && has(t, b) && a !== b) return true;
    }
    return false;
  }

  /**
   * 두 지지 사이의 관계를 모두 돌려준다.
   * type: 충 / 육합 / 삼합 / 형 / 자형 / 파 / 해 / 도화
   */
  function relation(a, b) {
    var out = [];
    if (!a || !b) return out;
    if (pairMatch(PAIR_CHUNG, a, b)) out.push({ type: '충', el: null });
    if (pairMatch(PAIR_HAP, a, b)) out.push({ type: '육합', el: null });
    var ga = trioGroup(a), gb = trioGroup(b);
    if (ga && gb && ga === gb && ga[3] && a !== b) out.push({ type: '삼합', el: ga[3] });
    if (inTrioHyung(a, b)) out.push({ type: '형', el: null });
    if (a === b && has(SELF_HYUNG, a)) out.push({ type: '자형', el: null });
    if (pairMatch(PAIR_PA, a, b)) out.push({ type: '파', el: null });
    if (pairMatch(PAIR_HAE, a, b)) out.push({ type: '해', el: null });
    return out;
  }

  /** 세운·월운 지지가 사주 지지들과 맺는 관계 */
  function relationToNatal(zhi, natalZhiList) {
    var out = [];
    for (var i = 0; i < natalZhiList.length; i++) {
      var n = natalZhiList[i];
      if (!n) continue;
      var rs = relation(zhi, n.zhi);
      for (var j = 0; j < rs.length; j++) {
        out.push({ type: rs[j].type, el: rs[j].el, pos: n.pos, posName: n.name, zhi: n.zhi });
      }
    }
    return out;
  }

  /* ---------------------------------------------------------------- 십신 */
  function shiShen(dayGan, targetGan) {
    if (!dayGan || !targetGan) return '';
    var de = GAN_EL[dayGan], te = GAN_EL[targetGan];
    var same = GAN_POL[dayGan] === GAN_POL[targetGan];
    if (de === te) return same ? '비견' : '겁재';
    if (EL_GEN[de] === te) return same ? '식신' : '상관';
    if (EL_CTRL[de] === te) return same ? '편재' : '정재';
    if (EL_CTRL[te] === de) return same ? '편관' : '정관';
    if (EL_GEN[te] === de) return same ? '편인' : '정인';
    return '비견';
  }

  function elOfSipSin(dayEl, sipsin) {
    switch (SIP_SIN_GROUP[sipsin]) {
      case '비겁': return dayEl;
      case '식상': return EL_GEN[dayEl];
      case '재성': return EL_CTRL[dayEl];
      case '관성': return CTRL_OF[dayEl];
      case '인성': return GEN_OF[dayEl];
    }
    return dayEl;
  }

  /* ---------------------------------------------------------------- 입력 정규화 */
  var TIME_OPTIONS = [
    { key: 'unknown', label: '모름 (시간 미입력)', branch: null, hh: null, mm: null },
    { key: 'ja_before', label: '자시 (23:00~24:00)', branch: '子', hh: 23, mm: 30 },
    { key: 'ja_after', label: '자시 (00:00~01:00)', branch: '子', hh: 0, mm: 30 },
    { key: 'chuk', label: '축시 (01:00~03:00)', branch: '丑', hh: 2, mm: 0 },
    { key: 'in', label: '인시 (03:00~05:00)', branch: '寅', hh: 4, mm: 0 },
    { key: 'myo', label: '묘시 (05:00~07:00)', branch: '卯', hh: 6, mm: 0 },
    { key: 'jin', label: '진시 (07:00~09:00)', branch: '辰', hh: 8, mm: 0 },
    { key: 'sa', label: '사시 (09:00~11:00)', branch: '巳', hh: 10, mm: 0 },
    { key: 'o', label: '오시 (11:00~13:00)', branch: '午', hh: 12, mm: 0 },
    { key: 'mi', label: '미시 (13:00~15:00)', branch: '未', hh: 14, mm: 0 },
    { key: 'sin', label: '신시 (15:00~17:00)', branch: '申', hh: 16, mm: 0 },
    { key: 'yu', label: '유시 (17:00~19:00)', branch: '酉', hh: 18, mm: 0 },
    { key: 'sul', label: '술시 (19:00~21:00)', branch: '戌', hh: 20, mm: 0 },
    { key: 'hae', label: '해시 (21:00~23:00)', branch: '亥', hh: 22, mm: 0 }
  ];

  function timeOption(key) {
    for (var i = 0; i < TIME_OPTIONS.length; i++) if (TIME_OPTIONS[i].key === key) return TIME_OPTIONS[i];
    return TIME_OPTIONS[0];
  }

  /* ---------------------------------------------------------------- 본체 */
  function analyze(input) {
    var Solar = root.Solar, Lunar = root.Lunar;
    if (!Solar || !Lunar) throw new Error('만세력 라이브러리를 불러오지 못했습니다.');

    var year = parseInt(input.year, 10);
    var month = parseInt(input.month, 10);
    var day = parseInt(input.day, 10);
    if (!(year >= 1900 && year <= 2030)) throw new Error('1900년부터 2030년까지의 생년만 계산할 수 있습니다.');
    if (!(month >= 1 && month <= 12)) throw new Error('태어난 달을 확인해 주세요.');
    if (!(day >= 1 && day <= 31)) throw new Error('태어난 날을 확인해 주세요.');

    var isLunar = input.calendar === 'lunar';
    var solarY = year, solarM = month, solarD = day;
    var lunarText = '';

    if (isLunar) {
      var lMonth = input.leap ? -month : month;
      var lunarObj = Lunar.fromYmd(year, lMonth, day);   // 잘못된 날짜면 예외
      var sObj = lunarObj.getSolar();
      solarY = sObj.getYear(); solarM = sObj.getMonth(); solarD = sObj.getDay();
      lunarText = solarY + '.' + solarM + '.' + solarD;
    }

    var tOpt = timeOption(input.timeKey || 'unknown');
    var hh = tOpt.hh === null ? 12 : tOpt.hh;
    var mm = tOpt.mm === null ? 0 : tOpt.mm;
    if (tOpt.key === 'unknown') { hh = 12; mm = 0; }

    var solar = Solar.fromYmdHms(solarY, solarM, solarD, hh, mm, 0);
    var lunar = solar.getLunar();
    var ec = lunar.getEightChar();
    ec.setSect(1);   // 조자시설: 23시 이후는 다음 날 일주

    var yGZ = ec.getYear(), mGZ = ec.getMonth(), dGZ = ec.getDay();
    var tGZ = tOpt.key === 'unknown' ? null : ec.getTime();

    var dGan = dGZ.charAt(0);
    var dayEl = GAN_EL[dGan];

    /* --- 사주 네 기둥 --- */
    var pillars = [];
    function pushPillar(name, gz, hasTime) {
      if (!gz) { pillars.push({ name: name, empty: true }); return; }
      var g = gz.charAt(0), z = gz.charAt(1);
      var hide = HIDE[z].map(function (h) { return { gan: h, kr: GAN_KR[h], el: GAN_EL[h], si: shiShen(dGan, h) }; });
      pillars.push({
        name: name, empty: false,
        gan: g, zhi: z,
        ganKr: GAN_KR[g], zhiKr: ZHI_KR[z],
        text: GAN_KR[g] + ZHI_KR[z],
        hanja: g + z,
        ganEl: GAN_EL[g], zhiEl: ZHI_EL[z],
        ganSi: shiShen(dGan, g), zhiSi: shiShen(dGan, hide[0].gan),
        hide: hide
      });
    }
    pushPillar('년주', yGZ, true);
    pushPillar('월주', mGZ, true);
    pushPillar('일주', dGZ, true);
    pushPillar('시주', tGZ, tOpt.key !== 'unknown');

    /* --- 오행 분포 --- */
    var elTotals = { '목': 0, '화': 0, '토': 0, '금': 0, '수': 0 };
    var elDetail = [];
    function addEl(el, w) { elTotals[el] += w; }

    // 천간
    addEl(GAN_EL[yGZ.charAt(0)], W.yearGan);
    addEl(GAN_EL[mGZ.charAt(0)], W.monthGan);
    addEl(GAN_EL[dGZ.charAt(0)], W.dayGan);
    if (tGZ) addEl(GAN_EL[tGZ.charAt(0)], W.timeGan);

    // 지지 (지장간 비율대로)
    function addZhi(z, w) {
      var hs = HIDE[z], ws = HIDE_W[hs.length];
      for (var i = 0; i < hs.length; i++) addEl(GAN_EL[hs[i]], w * ws[i]);
    }
    addZhi(yGZ.charAt(1), W.yearZhi);
    addZhi(mGZ.charAt(1), W.monthZhi);
    addZhi(dGZ.charAt(1), W.dayZhi);
    if (tGZ) addZhi(tGZ.charAt(1), W.timeZhi);

    var elSum = 0;
    EL_ORDER.forEach(function (e) { elSum += elTotals[e]; });
    var elPct = {};
    EL_ORDER.forEach(function (e) { elPct[e] = elSum > 0 ? (elTotals[e] / elSum) * 100 : 0; });

    var sortedEl = EL_ORDER.slice().sort(function (a, b) { return elTotals[b] - elTotals[a]; });
    var strongestEl = sortedEl[0], weakestEl = sortedEl[4];

    /* --- 신강/신약 --- */
    var supportW = 0, drainW = 0;
    function strengthAdd(el, w) {
      var grp = (el === dayEl) ? '비겁' : (GEN_OF[dayEl] === el) ? '인성'
        : (EL_GEN[dayEl] === el) ? '식상' : (EL_CTRL[dayEl] === el) ? '재성' : '관성';
      if (grp === '비겁' || grp === '인성') supportW += w; else drainW += w;
    }
    strengthAdd(GAN_EL[yGZ.charAt(0)], W.yearGan);
    strengthAdd(GAN_EL[mGZ.charAt(0)], W.monthGan);
    strengthAdd(GAN_EL[dGZ.charAt(0)], W.dayGan);
    if (tGZ) strengthAdd(GAN_EL[tGZ.charAt(0)], W.timeGan);
    function strengthAddZhi(z, w) {
      var hs = HIDE[z], ws = HIDE_W[hs.length];
      for (var i = 0; i < hs.length; i++) strengthAdd(GAN_EL[hs[i]], w * ws[i]);
    }
    strengthAddZhi(yGZ.charAt(1), W.yearZhi);
    strengthAddZhi(mGZ.charAt(1), W.monthZhi);
    strengthAddZhi(dGZ.charAt(1), W.dayZhi);
    if (tGZ) strengthAddZhi(tGZ.charAt(1), W.timeZhi);

    var ratio = supportW / (supportW + drainW);
    var strengthLabel, strengthDesc;
    if (ratio >= 0.62) { strengthLabel = '신강'; strengthDesc = '기운이 단단하고 자기 색이 뚜렷한 사주'; }
    else if (ratio >= 0.52) { strengthLabel = '중강'; strengthDesc = '중심이 잡혀 있으면서 주변 기운도 받는 사주'; }
    else if (ratio >= 0.45) { strengthLabel = '중화'; strengthDesc = '기운이 고르게 섞인 균형형 사주'; }
    else if (ratio >= 0.35) { strengthLabel = '중약'; strengthDesc = '주변을 받아들이며 유연하게 움직이는 사주'; }
    else { strengthLabel = '신약'; strengthDesc = '기운이 여린 대신 감수성과 흡수력이 높은 사주'; }

    /* --- 용신(간이 억부) --- */
    var yongEl, yongReason;
    if (ratio >= 0.56) {
      var cand = [
        { el: EL_CTRL[dayEl], name: '재성', w: 1.0 },
        { el: EL_GEN[dayEl], name: '식상', w: 1.15 },
        { el: CTRL_OF[dayEl], name: '관성', w: 1.25 }
      ].sort(function (a, b) { return (elTotals[a.el] * a.w) - (elTotals[b.el] * b.w); });
      yongEl = cand[0].el;
      yongReason = '기운이 강해 ' + cand[0].name + '(' + cand[0].el + ')으로 흘려보내는 것이 좋습니다.';
    } else if (ratio < 0.44) {
      var cand2 = [
        { el: GEN_OF[dayEl], name: '인성', w: 1.0 },
        { el: dayEl, name: '비겁', w: 1.2 }
      ].sort(function (a, b) { return (elTotals[a.el] * a.w) - (elTotals[b.el] * b.w); });
      yongEl = cand2[0].el;
      yongReason = '기운이 여려 ' + cand2[0].name + '(' + cand2[0].el + ')의 도움을 받는 것이 좋습니다.';
    } else {
      yongEl = weakestEl;
      yongReason = '균형형이라 가장 적은 ' + weakestEl + ' 기운을 보태면 흐름이 열립니다.';
    }
    var helperEl = GEN_OF[yongEl];  // 희신

    /* --- 오행 균형 점수 --- */
    var variance = 0;
    EL_ORDER.forEach(function (e) { variance += Math.pow(elPct[e] - 20, 2); });
    variance = variance / 5;
    var balanceScore = Math.max(0, Math.min(15, 15 - Math.sqrt(variance) * 0.62));

    /* --- 2026 세운 --- */
    var SEUN_GAN = '丙', SEUN_ZHI = '午';
    var seunGanEl = GAN_EL[SEUN_GAN], seunZhiEl = ZHI_EL[SEUN_ZHI];
    var seunSiGan = shiShen(dGan, SEUN_GAN);
    var seunSiZhi = shiShen(dGan, HIDE[SEUN_ZHI][0]);

    var natalZhi = [
      { zhi: yGZ.charAt(1), pos: '년지', name: '년지(사회·조상)' },
      { zhi: mGZ.charAt(1), pos: '월지', name: '월지(환경·직장)' },
      { zhi: dGZ.charAt(1), pos: '일지', name: '일지(나·배우자)' }
    ];
    if (tGZ) natalZhi.push({ zhi: tGZ.charAt(1), pos: '시지', name: '시지(미래·자녀)' });

    var seunRels = relationToNatal(SEUN_ZHI, natalZhi);
    // 도화 여부
    var dohwaHit = false;
    for (var d = 0; d < DOHWA.length; d++) {
      var g = DOHWA[d];
      if (has([yGZ.charAt(1), mGZ.charAt(1), dGZ.charAt(1)], g[0]) || has([yGZ.charAt(1), mGZ.charAt(1), dGZ.charAt(1)], g[1]) || has([yGZ.charAt(1), mGZ.charAt(1), dGZ.charAt(1)], g[2])) {
        if (SEUN_ZHI === g[3]) dohwaHit = true;
      }
    }

    var relScore = 0;
    var relNotes = [];
    seunRels.forEach(function (r) {
      if (r.type === '충') { relScore -= 9; relNotes.push(r.pos + ' ' + r.zhi + '과 충(沖)'); }
      else if (r.type === '형') { relScore -= 5; relNotes.push(r.pos + ' ' + r.zhi + '과 형(刑)'); }
      else if (r.type === '자형') { relScore -= 4; relNotes.push(r.pos + ' ' + r.zhi + '과 자형(自刑)'); }
      else if (r.type === '파') { relScore -= 2; relNotes.push(r.pos + ' ' + r.zhi + '과 파(破)'); }
      else if (r.type === '해') { relScore -= 2; relNotes.push(r.pos + ' ' + r.zhi + '과 해(害)'); }
      else if (r.type === '육합') { relScore += 4; relNotes.push(r.pos + ' ' + r.zhi + '과 육합(六合)'); }
      else if (r.type === '삼합') { relScore += 7; relNotes.push(r.pos + ' ' + r.zhi + '과 삼합(三合)'); }
    });
    relScore = Math.max(-14, Math.min(14, relScore));

    var seunUse = 0;
    if (seunGanEl === yongEl || seunZhiEl === yongEl) seunUse += 6;
    else if (seunGanEl === helperEl || seunZhiEl === helperEl) seunUse += 3;
    else if (seunGanEl === strongestEl && elPct[strongestEl] > 32) seunUse -= 5;

    var TONE = {
      '비견': 2, '겁재': -2, '식신': 6, '상관': 1, '편재': 3, '정재': 5,
      '편관': -3, '정관': 4, '편인': 0, '정인': 4
    };
    var seunTone = (TONE[seunSiGan] || 0);

    var totalScore = Math.round(64 + balanceScore * 0.45 + relScore * 0.75 + seunUse + seunTone);
    totalScore = Math.max(46, Math.min(95, totalScore));

    /* --- 영역별 점수 --- */
    var natalReGroup = { '재성': 0, '관성': 0, '인성': 0, '식상': 0, '비겁': 0 };
    var natalGanSi = [shiShen(dGan, yGZ.charAt(0)), shiShen(dGan, mGZ.charAt(0)), shiShen(dGan, dGZ.charAt(0))];
    if (tGZ) natalGanSi.push(shiShen(dGan, tGZ.charAt(0)));
    natalGanSi.forEach(function (s) { natalReGroup[SIP_SIN_GROUP[s]] += 1; });
    var natalZhiSi = [HIDE[yGZ.charAt(1)][0], HIDE[mGZ.charAt(1)][0], HIDE[dGZ.charAt(1)][0]];
    if (tGZ) natalZhiSi.push(HIDE[tGZ.charAt(1)][0]);
    natalZhiSi.forEach(function (gz) { natalReGroup[SIP_SIN_GROUP[shiShen(dGan, gz)]] += 1; });

    function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(n))); }

    var moneyScore = clamp(
      52 + natalReGroup['재성'] * 4 + (SIP_SIN_GROUP[seunSiGan] === '재성' ? 7 : 0) +
      (SIP_SIN_GROUP[seunSiGan] === '식상' ? 5 : 0) +
      (seunUse > 0 ? 4 : -2) + relScore * 0.5, 42, 95);

    var workScore = clamp(
      52 + natalReGroup['관성'] * 4 + natalReGroup['인성'] * 2 +
      (SIP_SIN_GROUP[seunSiGan] === '관성' ? 7 : 0) +
      (SIP_SIN_GROUP[seunSiGan] === '인성' ? 6 : 0) +
      (seunUse > 0 ? 3 : -1) + relScore * 0.45, 42, 95);

    var loveBase = (input.gender === 'F')
      ? natalReGroup['관성'] * 4
      : natalReGroup['재성'] * 4;
    var loveScore = clamp(
      52 + loveBase + (dohwaHit ? 8 : 0) +
      (SIP_SIN_GROUP[seunSiGan] === '재성' || SIP_SIN_GROUP[seunSiGan] === '관성' ? 5 : 0) +
      relScore * 0.5 + 2, 42, 95);

    /* --- 2026 월운 --- */
    var months = buildMonths(dGan, dayEl, yongEl, helperEl, natalZhi);

    /* --- 키워드 3개 --- */
    var keywords = pickKeywords(seunSiGan, seunRels, ratio, dayEl, yongEl, dohwaHit);

    return {
      input: {
        name: input.name || '', gender: input.gender, calendar: input.calendar || 'solar',
        leap: !!input.leap, year: year, month: month, day: day, timeKey: tOpt.key
      },
      solarDate: { y: solarY, m: solarM, d: solarD },
      lunarDate: lunarText,
      timeLabel: tOpt.label,
      hasTime: tOpt.key !== 'unknown',
      pillars: pillars,
      dayGan: dGan, dayGanKr: GAN_KR[dGan], dayEl: dayEl,
      dayHanja: dGZ,
      dayPillarText: GAN_KR[dGan] + ZHI_KR[dGZ.charAt(1)],
      dayPillarHanja: dGZ,
      animal: ANIMAL[dGZ.charAt(1)],
      yearAnimal: ANIMAL[yGZ.charAt(1)],
      elements: { totals: elTotals, pct: elPct, order: EL_ORDER, strongest: strongestEl, weakest: weakestEl, pct2: round1(elPct) },
      strength: { ratio: Math.round(ratio * 1000) / 1000, label: strengthLabel, desc: strengthDesc },
      yong: { el: yongEl, helper: helperEl, reason: yongReason },
      seun: {
        year: 2026, gan: SEUN_GAN, zhi: SEUN_ZHI, text: '병오(丙午)',
        ganEl: seunGanEl, zhiEl: seunZhiEl,
        siGan: seunSiGan, siZhi: seunSiZhi,
        siGanHanja: SIP_SIN_HANJA[seunSiGan], siZhiHanja: SIP_SIN_HANJA[seunSiZhi],
        rels: seunRels, relNotes: relNotes, relScore: relScore,
        dohwa: dohwaHit
      },
      scores: { total: totalScore, money: moneyScore, work: workScore, love: loveScore },
      months: months,
      keywords: keywords,
      balanceScore: Math.round(balanceScore)
    };
  }

  function round1(o) {
    var r = {};
    Object.keys(o).forEach(function (k) { r[k] = Math.round(o[k] * 10) / 10; });
    return r;
  }

  function ZHI_KR_ZHI(gz) { return gz ? ZHI_KR[gz.charAt(1)] : ''; }

  /* ---------------------------------------------------------------- 월운 */
  function buildMonths(dGan, dayEl, yongEl, helperEl, natalZhi) {
    var Solar = root.Solar;
    var segs = [];
    var prev = null;
    var start = null;
    // 2025-12-01 ~ 2027-01-31 구간에서 절기월 경계를 훑는다
    var d = new Date(Date.UTC(2025, 11, 1));
    var end = new Date(Date.UTC(2027, 0, 31));
    while (d <= end) {
      var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
      var gz = Solar.fromYmdHms(y, m, dd, 12, 0, 0).getLunar().getMonthInGanZhiExact();
      if (gz !== prev) {
        if (prev !== null && start) {
          segs.push({ gz: prev, startY: start.y, startM: start.m, startD: start.d, endY: y, endM: m, endD: dd });
        }
        start = { y: y, m: m, d: dd };
        prev = gz;
      }
      d.setUTCDate(d.getUTCDate() + 1);
    }
    if (prev && start) {
      segs.push({ gz: prev, startY: start.y, startM: start.m, startD: start.d, endY: 2027, endM: 1, endD: 31 });
    }

    var out = [];
    var siTone = {
      '비견': 0, '겁재': -1, '식신': 2, '상관': 0, '편재': 1, '정재': 2,
      '편관': -2, '정관': 2, '편인': -1, '정인': 1
    };

    segs.forEach(function (s) {
      // 2026년 안에서 시작하는 절기월만 사용
      if (s.startY !== 2026) return;
      var gan = s.gz.charAt(0), zhi = s.gz.charAt(1);
      var si = shiShen(dGan, gan);
      var siHide = shiShen(dGan, HIDE[zhi][0]);
      var ganEl = GAN_EL[gan], zhiEl = ZHI_EL[zhi];
      var rels = relationToNatal(zhi, natalZhi);

      var sc = 58;
      sc += siTone[si] * 3.2;
      sc += siTone[siHide] * 1.6;
      rels.forEach(function (r) {
        if (r.type === '충') sc -= 12;
        else if (r.type === '형') sc -= 6;
        else if (r.type === '자형') sc -= 5;
        else if (r.type === '파') sc -= 3;
        else if (r.type === '해') sc -= 3;
        else if (r.type === '육합') sc += 7;
        else if (r.type === '삼합') sc += 10;
      });
      if (ganEl === yongEl || zhiEl === yongEl) sc += 6;
      else if (ganEl === helperEl || zhiEl === helperEl) sc += 3;

      // 월별 순번에 따른 완만한 변동(같은 점수 반복 방지, 값은 고정)
      var idx = out.length;
      sc += [0, 2, -1, 3, 1, -2, 2, 0, 1, -1, 2, 1][idx % 12];

      sc = Math.max(40, Math.min(92, Math.round(sc)));
      out.push({
        index: idx + 1,
        label: s.startM + '월',
        gz: s.gz,
        text: GAN_KR[gan] + ZHI_KR[zhi] + '월',
        hanja: s.gz,
        start: s.startM + '/' + s.startD,
        end: s.endM + '/' + s.endD,
        ganEl: ganEl, zhiEl: zhiEl,
        si: si, siHide: siHide,
        rels: rels,
        score: sc,
        level: sc >= 78 ? 'good' : sc >= 66 ? 'ok' : sc >= 54 ? 'flat' : 'warn'
      });
    });
    return out;
  }

  /* ---------------------------------------------------------------- 키워드 */
  function pickKeywords(si, rels, ratio, dayEl, yongEl, dohwa) {
    var pool = [];
    var bySi = {
      '비견': ['주도권', '동료', '독립'],
      '겁재': ['경쟁', '속도', '결단'],
      '식신': ['여유', '표현', '맛있는 한 해'],
      '상관': ['아이디어', '반항심', '재능 발휘'],
      '편재': ['기회', '외부 확장', '큰 그림'],
      '정재': ['성실', '축적', '현실 감각'],
      '편관': ['압박', '돌파', '책임'],
      '정관': ['자리', '평판', '안정'],
      '편인': ['직관', '공부', '내면'],
      '정인': ['보호', '후원', '정리']
    };
    pool = (bySi[si] || ['균형']).slice();
    if (dohwa) pool.push('인연');
    var hasChung = false, hasHap = false;
    rels.forEach(function (r) { if (r.type === '충') hasChung = true; if (r.type === '육합' || r.type === '삼합') hasHap = true; });
    if (hasChung) pool.push('변화');
    if (hasHap) pool.push('연결');
    if (ratio >= 0.56) pool.push('밀어붙이기');
    if (ratio < 0.44) pool.push('쉬어가기');
    // 중복 제거 후 앞의 3개
    var seen = {};
    var out = [];
    for (var i = 0; i < pool.length && out.length < 3; i++) {
      if (!seen[pool[i]]) { seen[pool[i]] = 1; out.push(pool[i]); }
    }
    while (out.length < 3) out.push('균형');
    return out;
  }

  /* ---------------------------------------------------------------- 궁합 */
  function compat(a, b) {
    var dElA = a.dayEl, dElB = b.dayEl;
    var relEl;
    if (EL_GEN[dElA] === dElB) relEl = { type: '상생', dir: 'A→B', score: 11, text: 'A의 기운이 B를 살려주는 관계' };
    else if (EL_GEN[dElB] === dElA) relEl = { type: '상생', dir: 'B→A', score: 11, text: 'B의 기운이 A를 살려주는 관계' };
    else if (dElA === dElB) relEl = { type: '비화', dir: '동질', score: 6, text: '같은 기운끼리 통하는 관계' };
    else if (EL_CTRL[dElA] === dElB) relEl = { type: '상극', dir: 'A→B', score: -9, text: 'A가 B를 눌러 주는 긴장 관계' };
    else relEl = { type: '상극', dir: 'B→A', score: -9, text: 'B가 A를 눌러 주는 긴장 관계' };

    var zhiA = a.dayPillarHanja.charAt(1), zhiB = b.dayPillarHanja.charAt(1);
    var rels = relation(zhiA, zhiB);
    var zhiScore = 0, zhiNote = [];
    rels.forEach(function (r) {
      if (r.type === '육합') { zhiScore += 13; zhiNote.push('일지 육합'); }
      else if (r.type === '삼합') { zhiScore += 11; zhiNote.push('일지 삼합'); }
      else if (r.type === '충') { zhiScore -= 13; zhiNote.push('일지 충'); }
      else if (r.type === '형') { zhiScore -= 7; zhiNote.push('일지 형'); }
      else if (r.type === '해') { zhiScore -= 5; zhiNote.push('일지 해'); }
      else if (r.type === '파') { zhiScore -= 4; zhiNote.push('일지 파'); }
    });
    if (!rels.length) zhiNote.push('일지 무난');

    // 오행 보완: 서로의 부족한 기운을 채워주는가
    var fill = 0, fillNote = [];
    EL_ORDER.forEach(function (e) {
      if (a.elements.pct[e] < 12 && b.elements.pct[e] > 26) { fill += 4; fillNote.push('B가 A의 ' + e + ' 기운을 채워줌'); }
      if (b.elements.pct[e] < 12 && a.elements.pct[e] > 26) { fill += 4; fillNote.push('A가 B의 ' + e + ' 기운을 채워줌'); }
    });
    fill = Math.min(12, fill);

    // 띠(년지) 관계
    var yA = a.pillars[0].zhi, yB = b.pillars[0].zhi;
    var yRels = relation(yA, yB);
    var yearScore = 0, yearNote = [];
    yRels.forEach(function (r) {
      if (r.type === '삼합') { yearScore += 6; yearNote.push('띠 삼합'); }
      else if (r.type === '육합') { yearScore += 5; yearNote.push('띠 육합'); }
      else if (r.type === '충') { yearScore -= 6; yearNote.push('띠 충'); }
      else if (r.type === '해') { yearScore -= 2; }
    });

    var loveA = a.scores.love, loveB = b.scores.love;
    var base = 52 + relEl.score + zhiScore + fill + yearScore + ((loveA + loveB) / 2 - 55) * 0.35;
    var score = Math.max(38, Math.min(97, Math.round(base)));

    return {
      score: score,
      element: relEl,
      zhiRels: rels, zhiNote: zhiNote,
      fill: fill, fillNote: fillNote,
      yearNote: yearNote,
      a: a, b: b
    };
  }

  return {
    GAN: GAN, ZHI: ZHI, GAN_KR: GAN_KR, ZHI_KR: ZHI_KR,
    GAN_EL: GAN_EL, ZHI_EL: ZHI_EL, EL_ORDER: EL_ORDER, EL_HANJA: EL_HANJA,
    EL_GEN: EL_GEN, EL_CTRL: EL_CTRL, GEN_OF: GEN_OF, CTRL_OF: CTRL_OF,
    ANIMAL: ANIMAL, HIDE: HIDE, TIME_OPTIONS: TIME_OPTIONS,
    SIP_SIN_GROUP: SIP_SIN_GROUP, SIP_SIN_HANJA: SIP_SIN_HANJA,
    shiShen: shiShen, relation: relation, elOfSipSin: elOfSipSin,
    analyze: analyze, compat: compat
  };
}));
