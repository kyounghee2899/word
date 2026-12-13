/* 브레인 루틴 — 활동(게임) 11가지
 *
 * 각 활동은 { id, name, domain, icon, max, short, how[], tip, lowerBetter?, play(ctx) } 형태입니다.
 * domain: 'ps' 처리속도 · 'wm' 작업기억 · 'ef' 실행기능
 * play(ctx)는 화면(ctx.stage)에 활동을 그리고, 끝나면 ctx.finish(결과)를 한 번 부릅니다.
 * 레벨(ctx.st.level, 1~max)은 활동 끝에 정확도·속도에 따라 한 칸씩 오르내립니다(적응형 난이도).
 */
window.BR_GAMES = (function () {
  'use strict';

  /* ---------- 공용 도구 ---------- */
  const R = n => Math.floor(Math.random() * n);
  const pick = a => a[R(a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = R(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const median = a => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const now = () => performance.now();

  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c.nodeType ? c : document.createTextNode(c)); }
    return e;
  }
  /* 누르는 순간 반응(click보다 빠름). 기본 동작을 막아 더블탭 확대·고스트 클릭을 없앰 */
  const tap = fn => function (ev) { ev.preventDefault(); fn(ev); };

  function adapt(st, max, up, down) {
    const before = st.level;
    if (up) st.level = Math.min(max, st.level + 1);
    else if (down) st.level = Math.max(1, st.level - 1);
    return st.level - before;
  }

  /* 정해진 시간 동안 문제를 계속 내는 활동용 */
  function timed(ctx, seconds, onEnd) {
    const t0 = now();
    const stats = { n: 0, ok: 0, rts: [], log: [] };
    let over = false;
    const upd = () => {
      const left = Math.max(0, seconds - (now() - t0) / 1000);
      ctx.hud({ frac: left / seconds, label: Math.ceil(left) + '초' });
      if (left <= 0 && !over) { over = true; onEnd(stats); }
    };
    ctx.every(upd, 100); upd();
    return {
      record(ok, rt, extra) {
        if (over) return false;
        stats.n++; if (ok) stats.ok++;
        stats.rts.push(rt); stats.log.push(Object.assign({ ok, rt }, extra || {}));
        ctx.hud({ score: stats.ok });
        return true;
      },
      get over() { return over; },
      elapsed: () => (now() - t0) / 1000,
      stats
    };
  }

  /* 글자판을 남은 화면에 꼭 맞추기: 실제 화면 끝 기준, 화면 회전·글꼴 로딩 때 다시 맞춤 */
  function fitBoard(ctx, wrap, board, C, Rr, minCell) {
    const fit = () => {
      if (!wrap.isConnected) return;
      const top = wrap.getBoundingClientRect().top;
      const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
      const avH = Math.max(80, Math.min(wrap.clientHeight || 9999, vh - top - 18));
      const avW = wrap.clientWidth;
      const cs = Math.max(minCell || 18, Math.floor(Math.min(avW / C, avH / Rr)));
      board.style.width = cs * C + 'px'; board.style.height = cs * Rr + 'px'; board.style.fontSize = Math.round(cs * 0.5) + 'px';
    };
    fit();
    ctx.later(fit, 60); ctx.later(fit, 400);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => fit());
    if (window.ResizeObserver) { const ro = new ResizeObserver(() => fit()); ro.observe(wrap); ctx.later(() => { }, 0); ctx.onCleanup && ctx.onCleanup(() => ro.disconnect()); }
    window.addEventListener('resize', fit);
    ctx.onCleanup && ctx.onCleanup(() => window.removeEventListener('resize', fit));
    return fit;
  }

  /* ---------- 기호(SVG) 36개: 바깥 모양 6 × 안쪽 표시 6 ---------- */
  const SHAPES = [
    '<circle cx="20" cy="20" r="15"/>',
    '<rect x="6" y="6" width="28" height="28" rx="2"/>',
    '<polygon points="20,4 36,34 4,34"/>',
    '<polygon points="20,3 37,20 20,37 3,20"/>',
    '<path d="M5 34 L5 20 A15 15 0 0 1 35 20 L35 34 Z"/>',
    '<polygon points="20,4 35,15 29,34 11,34 5,15"/>'
  ];
  const CY = [20, 20, 25, 20, 24, 21];
  const MARKS = [
    () => '',
    c => `<circle cx="20" cy="${c}" r="3.3" fill="currentColor" stroke="none"/>`,
    c => `<line x1="13" y1="${c}" x2="27" y2="${c}"/>`,
    c => `<line x1="20" y1="${c - 7}" x2="20" y2="${c + 7}"/>`,
    c => `<line x1="13" y1="${c}" x2="27" y2="${c}"/><line x1="20" y1="${c - 7}" x2="20" y2="${c + 7}"/>`,
    c => `<line x1="15" y1="${c - 5}" x2="25" y2="${c + 5}"/><line x1="25" y1="${c - 5}" x2="15" y2="${c + 5}"/>`
  ];
  const NSYM = 36;
  const shapeOf = id => Math.floor(id / 6), markOf = id => id % 6;
  function symSVG(id, size, color) {
    const s = shapeOf(id), m = markOf(id);
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" fill="none" stroke="${color || 'currentColor'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SHAPES[s]}${MARKS[m](CY[s])}</svg>`;
  }
  const sym = (id, size, color) => h('span', { class: 'sym', html: symSVG(id, size, color) });
  const isSimilar = (a, b) => a !== b && (shapeOf(a) === shapeOf(b) || markOf(a) === markOf(b));
  function distinct(n, from) { return shuffle(from || [...Array(NSYM).keys()]).slice(0, n); }

  /* 결과 묶음 */
  function result(o) { return Object.assign({ acc: null, rt: null, metrics: {} }, o); }

  /* =====================================================================
   * 처리속도 1. 기호 찾기 (Symbol Search 형)
   * ===================================================================== */
  const SS = [null, [1, 3, 0], [1, 4, 0], [1, 5, 1], [2, 3, 0], [2, 4, 1], [2, 5, 1], [2, 5, 2], [3, 4, 1], [3, 5, 2], [3, 6, 2]];
  function genSS(L) {
    const [t, g, sim] = SS[L];
    const targets = distinct(t);
    const present = Math.random() < 0.5;
    const others = [...Array(NSYM).keys()].filter(i => !targets.includes(i));
    const simPool = others.filter(i => targets.some(tg => isSimilar(i, tg)));
    const pSim = sim === 0 ? 0 : sim === 1 ? 0.5 : 0.85;
    const group = [];
    while (group.length < g) {
      const pool = Math.random() < pSim ? simPool : others;
      const c = pick(pool);
      if (!group.includes(c)) group.push(c);
    }
    if (present) group[R(g)] = pick(targets);
    return { targets, group, present };
  }
  const symbol = {
    id: 'symbol', name: '기호 찾기', domain: 'ps', icon: '🔍', max: 10, sec: 60,
    short: '왼쪽 기호가 오른쪽 줄에 있는지 빠르게 판단',
    how: ['위쪽 <b>찾을 기호</b>를 봐요.', '아래 줄에 같은 기호가 <b>하나라도 있으면 “있어요”</b>, 없으면 <b>“없어요”</b>.', '1분 동안 빠르고 정확하게! 틀리면 점수가 1점 빠져요.'],
    tip: '기호를 “세모-점”, “네모-십자”처럼 바깥 모양과 안쪽 표시로 나눠 보면 비슷한 기호에 속지 않아요.',
    play(ctx) {
      const L = ctx.st.level;
      let cur, t0;
      const tBox = h('div', { class: 'ss-targets' }), gBox = h('div', { class: 'ss-group' });
      const answer = yes => {
        if (T.over) return;
        const ok = yes === cur.present;
        T.record(ok, now() - t0); ctx.fb(ok); next();
      };
      ctx.stage.append(h('div', { class: 'g-col' },
        h('div', { class: 'g-label' }, '찾을 기호'), tBox,
        h('div', { class: 'g-label' }, '이 줄에 있나요?'), gBox,
        h('div', { class: 'ans2' },
          h('button', { class: 'ans yes', onpointerdown: tap(() => answer(true)) }, '있어요', h('small', null, '← / F')),
          h('button', { class: 'ans no', onpointerdown: tap(() => answer(false)) }, '없어요', h('small', null, '→ / J')))));
      function next() {
        cur = genSS(L);
        tBox.replaceChildren(...cur.targets.map(id => sym(id, 54)));
        gBox.replaceChildren(...cur.group.map(id => sym(id, 46)));
        t0 = now();
      }
      ctx.onKey(e => { if (e.key === 'ArrowLeft' || e.key === 'f') answer(true); else if (e.key === 'ArrowRight' || e.key === 'j') answer(false); });
      const T = timed(ctx, this.sec, s => {
        const wrong = s.n - s.ok, acc = s.n ? s.ok / s.n : 0;
        const delta = adapt(ctx.st, 10, acc >= 0.9 && s.ok >= 12, acc < 0.75 || s.ok < 5);
        ctx.finish(result({ score: Math.max(0, s.ok - wrong), label: `${Math.max(0, s.ok - wrong)}점`, sub: `정답 ${s.ok} · 오답 ${wrong}`, acc, rt: median(s.rts), delta, metrics: { n: s.n, ok: s.ok } }));
      });
      next();
    }
  };

  /* =====================================================================
   * 처리속도 2. 기호 바꾸기 (Coding 형)
   * ===================================================================== */
  const coding = {
    id: 'coding', name: '기호 암호', domain: 'ps', icon: '🔑', max: 10, sec: 60,
    short: '암호표를 보고 기호에 맞는 숫자를 빠르게 누르기',
    how: ['위쪽 <b>암호표</b>에 숫자마다 기호가 정해져 있어요.', '가운데 기호를 보고 맞는 <b>숫자 버튼</b>을 눌러요.', '높은 레벨에서는 중간에 <b>암호표가 바뀌어요</b>. 다시 확인!'],
    tip: '자주 나온 기호 2~3개는 외워 두고, 헷갈리는 것만 암호표를 보면 훨씬 빨라져요.',
    play(ctx) {
      const L = ctx.st.level;
      const N = L <= 6 ? 3 + L : 9;
      let pool;
      if (L >= 8) { const [a, b] = distinct(2, [0, 1, 2, 3, 4, 5]); pool = shuffle([...Array(6).keys()].map(m => a * 6 + m).concat([...Array(6).keys()].map(m => b * 6 + m))).slice(0, N); }
      else if (L >= 7) { const a = R(6); pool = [...Array(6).keys()].map(m => a * 6 + m).concat(distinct(3, [...Array(NSYM).keys()].filter(i => shapeOf(i) !== a))); pool = shuffle(pool); }
      else pool = distinct(N);
      let key = pool.slice(0, N); // key[d-1] = 기호
      let cur = -1, t0, remapped = false;
      const keyBox = h('div', { class: 'cd-key' }), stim = h('div', { class: 'cd-stim' }), pad = h('div', { class: 'cd-pad', style: `grid-template-columns:repeat(${N <= 5 ? N : Math.ceil(N / 2)},1fr)` });
      const drawKey = () => keyBox.replaceChildren(...key.map((id, i) => h('div', { class: 'cd-cell' }, sym(id, 34), h('b', null, String(i + 1)))));
      for (let d = 1; d <= N; d++) pad.append(h('button', { class: 'pad-btn', onpointerdown: tap(() => answer(d)) }, String(d)));
      ctx.stage.append(h('div', { class: 'g-col' }, h('div', { class: 'g-label' }, '암호표'), keyBox, stim, pad));
      drawKey();
      function next() { let k; do { k = R(N); } while (k === cur && N > 1); cur = k; stim.replaceChildren(sym(key[cur], 84)); t0 = now(); }
      function answer(d) {
        if (T.over) return;
        const ok = d === cur + 1; T.record(ok, now() - t0); ctx.fb(ok);
        if (L >= 9 && !remapped && T.elapsed() > 30) {
          remapped = true; key = shuffle(key); drawKey(); keyBox.classList.add('pulse');
          ctx.msg('암호표가 바뀌었어요!', 1200);
        }
        next();
      }
      ctx.onKey(e => { const d = +e.key; if (d >= 1 && d <= N) answer(d); });
      const T = timed(ctx, this.sec, s => {
        const acc = s.n ? s.ok / s.n : 0;
        const delta = adapt(ctx.st, 10, acc >= 0.9 && s.ok >= 16, acc < 0.75 || s.ok < 6);
        ctx.finish(result({ score: s.ok, label: `${s.ok}개`, sub: `1분에 ${s.ok}개 · 오답 ${s.n - s.ok}`, acc, rt: median(s.rts), delta }));
      });
      next();
    }
  };

  /* =====================================================================
   * 처리속도 3. 같을까 다를까 (빠른 비교)
   * ===================================================================== */
  const CMP = [null, [3, 'd', 'sub'], [4, 'd', 'sub'], [5, 'd', 'sim'], [5, 'd', 'trans'], [6, 'd', 'mix'], [5, 'k', 'sim'], [6, 'm', 'mix'], [7, 'm', 'trans'], [8, 'm', 'mix'], [9, 'm', 'mix']];
  const DIG = '123456789'.split(''), KOR = 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'.split('');
  const SIMC = { '1': '7', '7': '1', '3': '8', '8': '3', '6': '9', '9': '6', '5': '6', '2': '5', '4': '9', 'ㄱ': 'ㅋ', 'ㅋ': 'ㄱ', 'ㄷ': 'ㅌ', 'ㅌ': 'ㄷ', 'ㅂ': 'ㅍ', 'ㅍ': 'ㅂ', 'ㅈ': 'ㅊ', 'ㅊ': 'ㅈ', 'ㅇ': 'ㅎ', 'ㅎ': 'ㅇ', 'ㅁ': 'ㅂ', 'ㄴ': 'ㄷ', 'ㄹ': 'ㅌ', 'ㅅ': 'ㅈ' };
  function genCmp(L) {
    const [len, cs, type] = CMP[L];
    const set = cs === 'd' ? DIG : cs === 'k' ? KOR : DIG.concat(KOR);
    const a = []; for (let i = 0; i < len; i++) { let c; do { c = pick(set); } while (c === a[i - 1]); a.push(c); }
    const same = Math.random() < 0.5; const b = a.slice();
    if (!same) {
      const t = type === 'mix' ? pick(['sub', 'sim', 'trans']) : type;
      const i = R(len);
      if (t === 'trans') { let j = i < len - 1 ? i + 1 : i - 1; if (b[i] === b[j]) { b[i] = SIMC[b[i]] || pick(set.filter(x => x !== b[i])); } else [b[i], b[j]] = [b[j], b[i]]; }
      else if (t === 'sim' && SIMC[b[i]]) b[i] = SIMC[b[i]];
      else b[i] = pick(set.filter(x => x !== b[i]));
    }
    return { a: a.join(''), b: b.join(''), same: a.join('') === b.join('') };
  }
  const compare = {
    id: 'compare', name: '같을까 다를까', domain: 'ps', icon: '👀', max: 10, sec: 60,
    short: '두 줄의 숫자·글자가 똑같은지 빠르게 비교',
    how: ['위아래 두 줄을 비교해요.', '한 글자도 안 틀리고 <b>똑같으면 “같아요”</b>, 하나라도 다르면 <b>“달라요”</b>.', '자리가 바뀐 것(12 → 21)도 다른 거예요!'],
    tip: '앞에서부터 2~3글자씩 끊어서 비교하면 빠르고, 자리 바뀜도 잘 잡아요.',
    play(ctx) {
      const L = ctx.st.level; let cur, t0;
      const A = h('div', { class: 'cmp-line' }), B = h('div', { class: 'cmp-line' });
      const answer = same => { if (T.over) return; const ok = same === cur.same; T.record(ok, now() - t0); ctx.fb(ok); next(); };
      ctx.stage.append(h('div', { class: 'g-col' }, h('div', { class: 'cmp-box' }, A, B),
        h('div', { class: 'ans2' },
          h('button', { class: 'ans yes', onpointerdown: tap(() => answer(true)) }, '같아요', h('small', null, '← / F')),
          h('button', { class: 'ans no', onpointerdown: tap(() => answer(false)) }, '달라요', h('small', null, '→ / J')))));
      function next() { cur = genCmp(L); A.textContent = cur.a; B.textContent = cur.b; t0 = now(); }
      ctx.onKey(e => { if (e.key === 'ArrowLeft' || e.key === 'f') answer(true); else if (e.key === 'ArrowRight' || e.key === 'j') answer(false); });
      const T = timed(ctx, this.sec, s => {
        const wrong = s.n - s.ok, acc = s.n ? s.ok / s.n : 0;
        const delta = adapt(ctx.st, 10, acc >= 0.9 && s.ok >= 14, acc < 0.75 || s.ok < 6);
        ctx.finish(result({ score: Math.max(0, s.ok - wrong), label: `${Math.max(0, s.ok - wrong)}점`, sub: `정답 ${s.ok} · 오답 ${wrong}`, acc, rt: median(s.rts), delta }));
      });
      next();
    }
  };

  /* =====================================================================
   * 작업기억 공용: 따라하기 → 거꾸로 순서 (계단식 난이도)
   * ===================================================================== */
  const spanLevel = (f, b) => Math.max(1, Math.min(10, f + b - 4));

  /* 작업기억 1. 숫자 기억 (Digit Span 형) */
  function genDigits(n) {
    const out = [];
    while (out.length < n) {
      const d = 1 + R(9);
      const p = out[out.length - 1];
      if (d === p || (p && Math.abs(d - p) === 1 && Math.random() < 0.7)) continue;
      out.push(d);
    }
    return out;
  }
  const digits = {
    id: 'digits', name: '숫자 기억', domain: 'wm', icon: '🔢', max: 10,
    short: '숫자를 외워 순서대로, 그다음 거꾸로 입력',
    how: ['숫자가 하나씩 나와요. 잘 보고 머릿속에 담아요.', '앞의 5번은 <b>나온 순서대로</b>, 뒤의 5번은 <b>거꾸로(마지막부터)</b> 눌러요.', '맞히면 한 자리 늘고, 틀리면 한 자리 줄어요.'],
    tip: '전화번호처럼 3개씩 묶어 외우고(372 / 95), 거꾸로는 묶음을 뒤에서부터 꺼내요.',
    async play(ctx) {
      const st = ctx.st; st.fwd = st.fwd || 3; st.bwd = st.bwd || 2;
      const span = { f: Math.max(2, st.fwd - 1), b: Math.max(2, st.bwd - 1) }, best = { f: 0, b: 0 };
      const plan = ['f', 'f', 'f', 'f', 'f', 'b', 'b', 'b', 'b', 'b'];
      let okc = 0;
      const mode = h('div', { class: 'wm-mode' }), disp = h('div', { class: 'ds-disp' }), slots = h('div', { class: 'ds-slots' }), pad = h('div', { class: 'num-pad' });
      let onDigit = null;
      for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9]) pad.append(h('button', { class: 'pad-btn', onpointerdown: tap(() => onDigit && onDigit(d)) }, String(d)));
      const back = h('button', { class: 'pad-btn ghost', onpointerdown: tap(() => onDigit && onDigit(-1)) }, '⌫ 지우기');
      pad.append(back);
      ctx.stage.append(h('div', { class: 'g-col' }, mode, disp, slots, pad));
      ctx.onKey(e => { const d = +e.key; if (d >= 1 && d <= 9 && onDigit) onDigit(d); else if (e.key === 'Backspace' && onDigit) onDigit(-1); });
      for (let i = 0; i < plan.length; i++) {
        const m = plan[i], n = span[m];
        ctx.hud({ frac: 1 - i / plan.length, label: `${i + 1}/${plan.length}` });
        if (i === 5) { await ctx.say('이번엔 거꾸로!', '마지막 숫자부터 눌러요', 1800); }
        mode.innerHTML = m === 'f' ? `<b class="tag f">순서대로</b> ${n}자리` : `<b class="tag b">거꾸로</b> ${n}자리`;
        pad.classList.add('off'); slots.replaceChildren(); disp.textContent = '';
        const seq = genDigits(n);
        await ctx.wait(700);
        for (const d of seq) {
          disp.textContent = d; disp.classList.add('show'); ctx.speak(String(d));
          await ctx.wait(850);
          disp.textContent = ''; disp.classList.remove('show');
          await ctx.wait(280);
        }
        disp.textContent = m === 'f' ? '순서대로 눌러요' : '거꾸로 눌러요';
        disp.classList.add('ask');
        const ans = m === 'f' ? seq : seq.slice().reverse();
        slots.replaceChildren(...ans.map(() => h('span', { class: 'slot' })));
        pad.classList.remove('off');
        const input = await new Promise(res => {
          const got = [];
          onDigit = d => {
            if (d === -1) { got.pop(); } else got.push(d);
            [...slots.children].forEach((s, k) => { s.textContent = got[k] || ''; s.classList.toggle('on', k < got.length); });
            if (got.length === ans.length) { onDigit = null; res(got.slice()); }
          };
        });
        disp.classList.remove('ask');
        pad.classList.add('off');
        const ok = input.every((d, k) => d === ans[k]);
        ctx.fb(ok);
        if (ok) { okc++; best[m] = Math.max(best[m], n); span[m] = Math.min(10, n + 1); disp.textContent = '정답!'; }
        else { span[m] = Math.max(2, n - 1); disp.innerHTML = `<span class="small">정답 ${ans.join(' ')}</span>`; }
        await ctx.wait(ok ? 650 : 1500);
        disp.textContent = '';
      }
      const prev = st.level;
      st.fwd = best.f || Math.max(2, st.fwd - 1); st.bwd = best.b || Math.max(2, st.bwd - 1);
      st.level = spanLevel(st.fwd, st.bwd);
      ctx.finish(result({ score: best.f + best.b, label: best.f + best.b ? `순서 ${best.f || '-'} · 거꾸로 ${best.b || '-'}자리` : '다시 도전해요', sub: `10번 중 ${okc}번 성공`, acc: okc / plan.length, delta: st.level - prev, metrics: { fwd: best.f, bwd: best.b } }));
    }
  };

  /* 작업기억 2. 위치 기억 (Corsi 형) */
  const grid = {
    id: 'grid', name: '불빛 순서', domain: 'wm', icon: '💡', max: 10,
    short: '켜지는 칸의 순서를 기억해 똑같이, 그다음 거꾸로',
    how: ['칸에 불이 하나씩 켜져요. 순서를 기억해요.', '앞의 5번은 <b>켜진 순서대로</b>, 뒤의 5번은 <b>거꾸로</b> 눌러요.', '틀린 칸을 누르면 그 문제는 끝나요.'],
    tip: '불빛이 지나간 길을 “ㄱ자, 대각선”처럼 모양으로 기억하면 길게도 외울 수 있어요.',
    async play(ctx) {
      const st = ctx.st; st.fwd = st.fwd || 3; st.bwd = st.bwd || 2;
      const span = { f: Math.max(2, st.fwd - 1), b: Math.max(2, st.bwd - 1) }, best = { f: 0, b: 0 };
      const plan = ['f', 'f', 'f', 'f', 'f', 'b', 'b', 'b', 'b', 'b'];
      let okc = 0;
      const mode = h('div', { class: 'wm-mode' }), board = h('div', { class: 'grid-board' }), msg = h('div', { class: 'grid-msg' });
      ctx.stage.append(h('div', { class: 'g-col' }, mode, board, msg));
      let onCell = null;
      for (let i = 0; i < plan.length; i++) {
        const m = plan[i], n = span[m], size = n <= 4 ? 3 : 4;
        ctx.hud({ frac: 1 - i / plan.length, label: `${i + 1}/${plan.length}` });
        if (i === 5) await ctx.say('이번엔 거꾸로!', '마지막에 켜진 칸부터 눌러요', 1800);
        mode.innerHTML = m === 'f' ? `<b class="tag f">순서대로</b> ${n}개` : `<b class="tag b">거꾸로</b> ${n}개`;
        board.style.gridTemplateColumns = `repeat(${size},1fr)`;
        const cells = [];
        board.replaceChildren();
        for (let c = 0; c < size * size; c++) { const el = h('button', { class: 'cell', onpointerdown: tap(() => onCell && onCell(c)) }); cells.push(el); board.append(el); }
        board.classList.add('off'); msg.textContent = '잘 보세요';
        const seq = distinct(n, [...Array(size * size).keys()]);
        await ctx.wait(800);
        for (const c of seq) { cells[c].classList.add('lit'); ctx.sfx.blip(); await ctx.wait(650); cells[c].classList.remove('lit'); await ctx.wait(260); }
        const ans = m === 'f' ? seq : seq.slice().reverse();
        msg.textContent = m === 'f' ? '켜진 순서대로 눌러요' : '거꾸로 눌러요';
        board.classList.remove('off');
        const ok = await new Promise(res => {
          let k = 0;
          onCell = c => {
            if (c === ans[k]) { cells[c].classList.add('hit'); cells[c].textContent = k + 1; k++; if (k === ans.length) { onCell = null; res(true); } }
            else { cells[c].classList.add('miss'); onCell = null; res(false); }
          };
        });
        board.classList.add('off');
        ctx.fb(ok);
        if (ok) { okc++; best[m] = Math.max(best[m], n); span[m] = Math.min(9, n + 1); msg.textContent = '정답!'; }
        else { span[m] = Math.max(2, n - 1); ans.forEach((c, k) => { cells[c].classList.add('show'); cells[c].textContent = k + 1; }); msg.textContent = '정답 순서를 확인해요'; }
        await ctx.wait(ok ? 650 : 1700);
      }
      const prev = st.level;
      st.fwd = best.f || Math.max(2, st.fwd - 1); st.bwd = best.b || Math.max(2, st.bwd - 1);
      st.level = spanLevel(st.fwd, st.bwd);
      ctx.finish(result({ score: best.f + best.b, label: best.f + best.b ? `순서 ${best.f || '-'} · 거꾸로 ${best.b || '-'}개` : '다시 도전해요', sub: `10번 중 ${okc}번 성공`, acc: okc / plan.length, delta: st.level - prev, metrics: { fwd: best.f, bwd: best.b } }));
    }
  };

  /* 작업기억 3. 몇 개 전 그림? (N-back) */
  const NB = [null, [1, 2600, 20], [1, 2200, 22], [1, 1850, 24], [2, 3000, 22], [2, 2600, 24], [2, 2250, 26], [2, 1950, 28], [3, 3200, 26], [3, 2750, 28], [3, 2350, 30]];
  const NB_ITEMS = [[0, '#e5533d'], [7, '#2f6fde'], [14, '#1f9d55'], [21, '#c98a00'], [28, '#8e44ad'], [30, '#0b9aa8']];
  const nback = {
    id: 'nback', name: '몇 개 전 그림?', domain: 'wm', icon: '🧠', max: 10,
    short: '지금 그림이 N개 전 그림과 같으면 누르기',
    how: ['그림이 하나씩 지나가요.', '<b>지금 그림이 정해진 개수 전 그림과 같을 때만</b> “같아요!”를 눌러요.', '1개 전 → 2개 전 → 3개 전으로 레벨이 올라가요. (스페이스바도 돼요)'],
    tip: '마지막 그림들을 “빨강-파랑”처럼 이름으로 속으로 되뇌면서, 새 그림이 오면 맨 앞을 버리고 뒤에 붙여요.',
    async play(ctx) {
      const L = ctx.st.level, [n, isi, len] = NB[L];
      const showMs = Math.min(1100, isi * 0.5);
      const seq = [];
      for (let k = 0; k < len; k++) {
        if (k >= n && Math.random() < 0.32) seq.push(seq[k - n]);
        else {
          let c, tries = 0;
          do {
            c = (n >= 2 && k >= 1 && Math.random() < 0.18) ? seq[k - 1] : R(NB_ITEMS.length);
            tries++;
          } while (k >= n && c === seq[k - n] && tries < 20);
          if (k >= n && c === seq[k - n]) c = (c + 1) % NB_ITEMS.length;
          seq.push(c);
        }
      }
      const frame = h('div', { class: 'nb-frame' }), hint = h('div', { class: 'wm-mode', html: `<b class="tag f">${n}개 전</b> 그림과 같으면 눌러요` });
      let responded = false, k = -1, hits = 0, miss = 0, fa = 0, cr = 0;
      const press = () => {
        if (k < 0 || responded) return; responded = true;
        const isT = k >= n && seq[k] === seq[k - n];
        btn.classList.add('pressed'); ctx.later(() => btn.classList.remove('pressed'), 150);
        if (k >= n) { if (isT) { hits++; ctx.fb(true); } else { fa++; ctx.fb(false); } }
      };
      const btn = h('button', { class: 'big-tap', onpointerdown: tap(press) }, '같아요!');
      ctx.onKey(e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(); } });
      ctx.stage.append(h('div', { class: 'g-col' }, hint, frame, btn));
      await ctx.wait(900);
      for (k = 0; k < seq.length; k++) {
        responded = false;
        ctx.hud({ frac: 1 - k / seq.length, label: `${k + 1}/${seq.length}`, score: hits });
        const [id, col] = NB_ITEMS[seq[k]];
        frame.replaceChildren(sym(id, 120, col));
        await ctx.wait(showMs);
        frame.replaceChildren();
        await ctx.wait(isi - showMs);
        if (k >= n) {
          const isT = seq[k] === seq[k - n];
          if (isT && !responded) { miss++; ctx.miss(); }
          if (!isT && !responded) cr++;
        }
      }
      const targets = hits + miss, total = hits + miss + fa + cr;
      const hitRate = targets ? hits / targets : 0, acc = total ? (hits + cr) / total : 0;
      const delta = adapt(ctx.st, 10, hitRate >= 0.8 && fa <= 2, hitRate < 0.5 || fa >= 5);
      ctx.finish(result({ score: Math.round(acc * 100), label: `${n}개 전 · 정확도 ${Math.round(acc * 100)}%`, sub: `찾음 ${hits}/${targets} · 잘못 누름 ${fa}`, acc, delta, metrics: { n, hits, miss, fa, cr } }));
    }
  };

  /* =====================================================================
   * 실행기능 1. 색깔 글자 (Stroop 형) — 억제
   * ===================================================================== */
  const COLORS = [['빨강', '#e0352b'], ['파랑', '#1f5fd6'], ['초록', '#178a48'], ['노랑', '#e9b100']];
  const STR = [null, [0.5, 0, 0], [0.7, 0, 0], [0.85, 0, 0], [0.85, 3000, 0], [0.85, 2200, 0], [0.75, 0, 0.2], [0.75, 3000, 0.25], [0.75, 2500, 0.35], [0.8, 2000, 0.4], [0.8, 1700, 0.5]];
  const stroop = {
    id: 'stroop', name: '색깔 글자', domain: 'ef', icon: '🎨', max: 10, sec: 45,
    short: '글자 뜻에 속지 않고 글자 색깔 누르기',
    how: ['<b style="color:#1f5fd6">빨강</b>처럼 글자의 뜻과 색이 달라요.', '<b>글자의 색깔</b>을 눌러요. (위 예시는 “파랑”)', '높은 레벨: 카드에 <b>⭐ 뜻 읽기</b>가 나오면 그때만 글자 뜻을 눌러요.'],
    tip: '글자를 “읽지” 말고 그림처럼 “색만 본다”고 생각해요. 서두르기보다 한 박자 멈추는 게 실수를 줄여요.',
    note: '색을 구별하기 어려운 학생은 선생님 메뉴에서 이 활동을 빼 주세요.',
    play(ctx) {
      const L = ctx.st.level, [pInc, limit, pSw] = STR[L];
      let cur, t0, lim = null;
      const card = h('div', { class: 'st-card' }), cue = h('div', { class: 'st-cue' }), word = h('div', { class: 'st-word' });
      card.append(cue, word);
      const btns = h('div', { class: 'st-btns' }, COLORS.map((c, i) => h('button', { class: 'st-btn', style: `--c:${c[1]}`, onpointerdown: tap(() => answer(i)) }, h('i'), c[0], h('small', null, String(i + 1)))));
      ctx.stage.append(h('div', { class: 'g-col' }, card, btns));
      function next() {
        const w = R(4); let c = w;
        if (Math.random() < pInc) { do { c = R(4); } while (c === w); }
        const rule = Math.random() < pSw ? 'word' : 'color';
        cur = { w, c, rule, ans: rule === 'word' ? w : c, inc: w !== c };
        card.className = 'st-card ' + rule;
        cue.textContent = rule === 'word' ? '⭐ 뜻 읽기' : '색깔은?';
        word.textContent = COLORS[w][0]; word.style.color = COLORS[c][1];
        t0 = now();
        if (lim) ctx.cancel(lim);
        if (limit) lim = ctx.later(() => answer(-1), limit);
      }
      function answer(i) {
        if (T.over) return;
        const ok = i === cur.ans; T.record(ok, now() - t0, { inc: cur.inc, rule: cur.rule, timeout: i === -1 }); ctx.fb(ok);
        if (i === -1) ctx.msg('시간 초과', 500);
        next();
      }
      ctx.onKey(e => { const d = +e.key; if (d >= 1 && d <= 4) answer(d - 1); });
      const T = timed(ctx, this.sec, s => {
        if (lim) ctx.cancel(lim);
        const acc = s.n ? s.ok / s.n : 0;
        const inc = s.log.filter(x => x.inc && x.ok && x.rule === 'color'), con = s.log.filter(x => !x.inc && x.ok && x.rule === 'color');
        const interf = inc.length && con.length ? Math.round(median(inc.map(x => x.rt)) - median(con.map(x => x.rt))) : null;
        const delta = adapt(ctx.st, 10, acc >= 0.9 && s.ok >= 15, acc < 0.75 || s.ok < 6);
        ctx.finish(result({ score: s.ok, label: `${s.ok}개 정답`, sub: `정확도 ${Math.round(acc * 100)}%` + (interf != null ? ` · 헷갈림 시간 +${Math.max(0, interf)}ms` : ''), acc, rt: median(s.rts), delta, metrics: { interference: interf } }));
      });
      next();
    }
  };

  /* =====================================================================
   * 실행기능 2. 규칙 바꾸기 (DCCS / 과제 전환) — 인지 유연성
   * ===================================================================== */
  const SW = [null, ['block', 8, 0], ['block', 6, 0], ['block', 4, 0], ['rand', 0.3, 0], ['rand', 0.4, 0], ['rand', 0.5, 0], ['rand', 0.5, 3000], ['rand', 0.5, 2500], ['rand', 0.5, 2000], ['rand', 0.5, 1700]];
  const SWC = { red: '#e0352b', blue: '#1f5fd6' };
  const shapeSVG = (shape, col, size) => `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${shape === 'circle' ? `<circle cx="20" cy="20" r="16" fill="${col}"/>` : `<polygon points="20,3 37,35 3,35" fill="${col}"/>`}</svg>`;
  const switcher = {
    id: 'switch', name: '규칙 바꾸기', domain: 'ef', icon: '🔄', max: 10, sec: 60,
    short: '색깔 규칙과 모양 규칙을 번갈아 바꿔 가며 분류',
    how: ['카드 위에 <b>규칙</b>이 나와요: <b>🎨 색깔</b> 또는 <b>🔷 모양</b>.', '왼쪽 버튼은 <b>빨간 동그라미</b>, 오른쪽 버튼은 <b>파란 세모</b>예요.', '규칙에 맞는 쪽을 눌러요. 예) 색깔 규칙인데 빨간 세모 → 왼쪽(빨강)'],
    tip: '카드를 보기 전에 규칙 이름을 먼저 속으로 말해요. “색깔!” 하고 나서 카드를 보면 덜 헷갈려요.',
    play(ctx) {
      const L = ctx.st.level, [modeT, param, limit] = SW[L];
      let cur, t0, lim = null, rule = Math.random() < 0.5 ? 'color' : 'shape', blockN = 0, prevRule = null;
      const cue = h('div', { class: 'sw-cue' }), stim = h('div', { class: 'sw-stim' }), card = h('div', { class: 'sw-card' }, cue, stim);
      const left = h('button', { class: 'sw-btn', onpointerdown: tap(() => answer(0)) }, h('span', { html: shapeSVG('circle', SWC.red, 54) }), h('small', null, '빨강 · 동그라미'));
      const right = h('button', { class: 'sw-btn', onpointerdown: tap(() => answer(1)) }, h('span', { html: shapeSVG('tri', SWC.blue, 54) }), h('small', null, '파랑 · 세모'));
      ctx.stage.append(h('div', { class: 'g-col' }, card, h('div', { class: 'ans2' }, left, right)));
      function next() {
        prevRule = rule;
        if (modeT === 'block') { if (blockN >= param) { rule = rule === 'color' ? 'shape' : 'color'; blockN = 0; } blockN++; }
        else if (Math.random() < param) rule = rule === 'color' ? 'shape' : 'color';
        const conflict = Math.random() < 0.7;
        const color = Math.random() < 0.5 ? 'red' : 'blue';
        const shape = conflict ? (color === 'red' ? 'tri' : 'circle') : (color === 'red' ? 'circle' : 'tri');
        const ans = rule === 'color' ? (color === 'red' ? 0 : 1) : (shape === 'circle' ? 0 : 1);
        cur = { ans, rule, sw: prevRule !== rule };
        card.className = 'sw-card ' + rule;
        cue.textContent = rule === 'color' ? '🎨 색깔로!' : '🔷 모양으로!';
        stim.innerHTML = shapeSVG(shape, SWC[color], 110);
        t0 = now();
        if (lim) ctx.cancel(lim);
        if (limit) lim = ctx.later(() => answer(-1), limit);
      }
      function answer(i) {
        if (T.over) return;
        const ok = i === cur.ans; T.record(ok, now() - t0, { sw: cur.sw }); ctx.fb(ok);
        if (i === -1) ctx.msg('시간 초과', 500);
        next();
      }
      ctx.onKey(e => { if (e.key === 'ArrowLeft' || e.key === 'f') answer(0); else if (e.key === 'ArrowRight' || e.key === 'j') answer(1); });
      const T = timed(ctx, this.sec, s => {
        if (lim) ctx.cancel(lim);
        const acc = s.n ? s.ok / s.n : 0;
        const sw = s.log.filter(x => x.sw), rp = s.log.filter(x => !x.sw);
        const swAcc = sw.length ? sw.filter(x => x.ok).length / sw.length : null;
        const swOk = sw.filter(x => x.ok), rpOk = rp.filter(x => x.ok);
        const cost = swOk.length && rpOk.length ? Math.round(median(swOk.map(x => x.rt)) - median(rpOk.map(x => x.rt))) : null;
        const delta = adapt(ctx.st, 10, acc >= 0.9 && s.ok >= 18, acc < 0.75 || s.ok < 7);
        ctx.finish(result({ score: s.ok, label: `${s.ok}개 정답`, sub: `정확도 ${Math.round(acc * 100)}%` + (swAcc != null ? ` · 규칙 바뀔 때 ${Math.round(swAcc * 100)}%` : ''), acc, rt: median(s.rts), delta, metrics: { switchAcc: swAcc, switchCost: cost } }));
      });
      next();
    }
  };

  /* =====================================================================
   * 실행기능 3. 멈춰! (Go/No-go) — 반응 억제
   * ===================================================================== */
  const GNG = [null, [1300, 1000, 0.2, 0, 0], [1150, 900, 0.25, 0, 0], [1000, 800, 0.25, 0, 0], [1000, 750, 0.25, 1, 0], [900, 700, 0.3, 1, 0], [850, 650, 0.3, 1, 0], [850, 650, 0.3, 1, 1], [750, 600, 0.3, 1, 1], [700, 550, 0.3, 1, 1], [620, 500, 0.3, 1, 1]];
  const GO_ITEMS = [['circle', '#1f9d55'], ['tri', '#1f5fd6'], ['diamond', '#8e44ad'], ['circle', '#0b9aa8'], ['tri', '#c98a00']];
  const shapeSVG2 = (shape, col, size) => {
    const inner = shape === 'circle' ? `<circle cx="20" cy="20" r="16" fill="${col}"/>` : shape === 'tri' ? `<polygon points="20,3 37,35 3,35" fill="${col}"/>` : shape === 'square' ? `<rect x="4" y="4" width="32" height="32" rx="3" fill="${col}"/>` : `<polygon points="20,2 38,20 20,38 2,20" fill="${col}"/>`;
    return `<svg viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true">${inner}</svg>`;
  };
  const gonogo = {
    id: 'gonogo', name: '멈춰!', domain: 'ef', icon: '✋', max: 10,
    short: '모양이 나오면 톡! 단, 멈춤 신호에는 참기',
    how: ['모양이 나올 때마다 화면 아래 <b>“톡!”</b>을 빨리 눌러요.', '단, <b>빨간 네모</b>가 나오면 <b>누르지 말고 참아요</b>.', '높은 레벨에서는 중간에 멈춤 신호가 바뀌어요!'],
    tip: '손가락을 버튼 위에 살짝 띄워 두고, 빨간색이 보이면 “멈춰”라고 속으로 말해요.',
    async play(ctx) {
      const L = ctx.st.level, [soa, showMs, pNo, lure, change] = GNG[L];
      const total = Math.round(52000 / soa);
      let nogo = ['square', '#e0352b'], nogoLabel = '빨간 네모';
      const frame = h('div', { class: 'gng-frame' }), rule = h('div', { class: 'wm-mode' });
      const setRule = () => { rule.innerHTML = `<span class="gng-stop" >${shapeSVG2(nogo[0], nogo[1], 26)}</span> <b>${nogoLabel}</b>에는 참기`; };
      setRule();
      let k = -1, responded = false, cur = null, hits = 0, miss = 0, com = 0, cr = 0, rts = [], t0 = 0;
      const press = () => {
        if (!cur || responded) return; responded = true;
        btn.classList.add('pressed'); ctx.later(() => btn.classList.remove('pressed'), 120);
        if (cur.go) { hits++; rts.push(now() - t0); ctx.sfx.blip(); } else { com++; ctx.fb(false); }
      };
      const btn = h('button', { class: 'big-tap go', onpointerdown: tap(press) }, '톡!');
      ctx.onKey(e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); press(); } });
      ctx.stage.append(h('div', { class: 'g-col' }, rule, frame, btn));
      await ctx.wait(900);
      for (k = 0; k < total; k++) {
        if (change && k === Math.floor(total / 2)) {
          cur = null; frame.replaceChildren();
          nogo = ['tri', '#1f5fd6']; nogoLabel = '파란 세모'; setRule();
          await ctx.say('규칙이 바뀌어요!', '이제는 파란 세모에서 참아요', 2200);
        }
        ctx.hud({ frac: 1 - k / total, label: `${k + 1}/${total}`, score: hits });
        const isNo = Math.random() < pNo;
        let item;
        if (isNo) item = nogo;
        else {
          const pool = GO_ITEMS.filter(x => !(x[0] === nogo[0] && x[1] === nogo[1]));
          if (lure && Math.random() < 0.25) item = nogo[1] === '#e0352b' ? pick([['circle', '#e0352b'], ['square', '#e8731a']]) : pick([['tri', '#0b9aa8'], ['circle', '#1f5fd6']]);
          else item = pick(pool);
        }
        cur = { go: !isNo }; responded = false; t0 = now();
        frame.innerHTML = shapeSVG2(item[0], item[1], 120);
        await ctx.wait(showMs);
        frame.replaceChildren();
        await ctx.wait(soa - showMs);
        if (cur.go && !responded) { miss++; ctx.miss(); }
        if (!cur.go && !responded) { cr++; }
      }
      cur = null;
      const n = hits + miss + com + cr, acc = n ? (hits + cr) / n : 0, noN = com + cr;
      const comRate = noN ? com / noN : 0;
      const delta = adapt(ctx.st, 10, acc >= 0.92 && comRate <= 0.2, acc < 0.8 || comRate > 0.5);
      ctx.finish(result({ score: Math.round(acc * 100), label: `정확도 ${Math.round(acc * 100)}%`, sub: `참기 성공 ${cr}/${noN} · 놓침 ${miss}`, acc, rt: median(rts), delta, metrics: { commission: com, omission: miss, stopRate: noN ? cr / noN : null } }));
    }
  };

  /* =====================================================================
   * 실행기능 4. 순서 잇기 (Trail Making 형) — 전환 + 속도
   * ===================================================================== */
  const TR = [null, { n: 8 }, { n: 12 }, { n: 16 }, { p: 5 }, { p: 6 }, { p: 8 }, { p: 10 }, { p: 12 }, { p: 12, d: 5 }, { p: 14, d: 6 }];
  const SYL = '가나다라마바사아자차카타파하'.split('');
  const trail = {
    id: 'trail', name: '순서 잇기', domain: 'ef', icon: '🧵', max: 10, lowerBetter: true,
    short: '1→2→3… 또는 1→가→2→나… 순서대로 빠르게 잇기',
    how: ['흩어진 동그라미를 <b>순서대로</b> 눌러 이어요.', '낮은 레벨: 1 → 2 → 3 …', '높은 레벨: <b>숫자와 글자를 번갈아</b> 1 → 가 → 2 → 나 → 3 …'],
    tip: '방금 누른 것과 “다음에 올 것” 두 개를 같이 말하면서(2 다음 나!) 찾으면 덜 헤매요.',
    play(ctx) {
      const L = ctx.st.level, cfg = TR[L];
      const order = cfg.n ? [...Array(cfg.n)].map((_, i) => String(i + 1)) : [].concat(...[...Array(cfg.p)].map((_, i) => [String(i + 1), SYL[i]]));
      const decoys = [];
      if (cfg.d) for (let i = 0; i < cfg.d; i++) decoys.push(i % 2 ? SYL[cfg.p + (i >> 1)] || String(cfg.p + 2 + i) : String(cfg.p + 1 + (i >> 1)));
      const labels = order.concat(decoys.filter(x => !order.includes(x)));
      const field = h('div', { class: 'tr-field' });
      const svgNS = 'http://www.w3.org/2000/svg';
      const lines = document.createElementNS(svgNS, 'svg'); lines.setAttribute('class', 'tr-lines');
      field.append(lines);
      const nextLbl = h('div', { class: 'wm-mode', html: `다음: <b class="tag f">${order[0]}</b> 그다음 ${order[1]}` });
      ctx.stage.append(h('div', { class: 'g-col fill' }, nextLbl, field));
      const W = field.clientWidth, H = field.clientHeight;
      lines.setAttribute('viewBox', `0 0 ${W} ${H}`);
      const D = Math.max(40, Math.min(54, Math.floor(Math.sqrt((W * H) / (labels.length * 4.2)))));
      const pos = [];
      for (const _ of labels) {
        let p, tries = 0, minD = D * 1.35;
        do { p = [D / 2 + 4 + Math.random() * (W - D - 8), D / 2 + 4 + Math.random() * (H - D - 8)]; tries++; if (tries % 400 === 0) minD *= 0.9; }
        while (pos.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < minD) && tries < 4000);
        pos.push(p);
      }
      let k = 0, errors = 0, t0 = now(), done = false;
      const nodes = labels.map((lb, i) => {
        const el = h('button', { class: 'tr-node' + (/\d/.test(lb) ? '' : ' kor'), style: `width:${D}px;height:${D}px;left:${pos[i][0] - D / 2}px;top:${pos[i][1] - D / 2}px`, onpointerdown: tap(() => hit(i)) }, lb);
        field.append(el); return el;
      });
      nodes[0].classList.add('start');
      const showNext = () => { nextLbl.innerHTML = k < order.length ? `다음: <b class="tag f">${order[k]}</b>` + (k + 1 < order.length ? ` 그다음 ${order[k + 1]}` : ' (마지막)') : '완료!'; };
      showNext();
      function hit(i) {
        if (done) return;
        if (labels[i] === order[k]) {
          nodes[i].classList.add('done');
          if (k > 0) { const a = pos[labels.indexOf(order[k - 1])], b = pos[i]; const ln = document.createElementNS(svgNS, 'line'); ln.setAttribute('x1', a[0]); ln.setAttribute('y1', a[1]); ln.setAttribute('x2', b[0]); ln.setAttribute('y2', b[1]); lines.append(ln); }
          ctx.sfx.blip(); k++; showNext();
          if (k === order.length) { done = true; finish(); }
        } else if (!nodes[i].classList.contains('done')) {
          errors++; nodes[i].classList.remove('shake'); void nodes[i].offsetWidth; nodes[i].classList.add('shake'); ctx.fb(false);
        }
      }
      const cap = 150;
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: t.toFixed(0) + '초', score: k }); if (t >= cap && !done) { done = true; finish(true); } }, 200);
      function finish(timeout) {
        const t = Math.round((now() - t0) / 100) / 10, N = order.length;
        const up = !timeout && errors <= 1 && t <= N * 1.6, down = timeout || errors >= 4 || t > N * 3.5;
        const delta = adapt(ctx.st, 10, up, down);
        ctx.later(() => ctx.finish(result({ score: timeout ? cap : t, label: timeout ? '시간 초과' : `${t}초`, sub: `${N}개 잇기 · 실수 ${errors}번`, acc: N / (N + errors), delta, metrics: { n: N, errors, done: k } })), 400);
      }
    }
  };

  /* =====================================================================
   * 실행기능 5. 탑 옮기기 (하노이의 탑) — 계획
   * ===================================================================== */
  const HN = [null, [3, false], [3, true], [4, false], [4, true], [5, false], [5, true]];
  const DISK_COL = ['#e5533d', '#f08c2e', '#e9b100', '#1f9d55', '#1f5fd6'];
  const hanoi = {
    id: 'hanoi', name: '탑 옮기기', domain: 'ef', icon: '🗼', max: 6, lowerBetter: true,
    short: '작은 원판 위에 큰 원판을 올리지 않고 탑 전체 옮기기',
    how: ['왼쪽 기둥의 탑을 <b>오른쪽 기둥</b>으로 모두 옮겨요.', '기둥을 눌러 맨 위 원판을 들고, 다른 기둥을 눌러 내려놓아요.', '<b>작은 원판 위에 큰 원판은 못 올려요.</b> 가장 적은 횟수에 도전!'],
    tip: '움직이기 전에 “맨 아래 큰 원판이 가려면 위의 것들을 어디에 둬야 하지?”를 먼저 생각해요. 원판이 홀수면 가장 작은 원판은 먼저 오른쪽으로!',
    play(ctx) {
      const L = Math.min(ctx.st.level, 6), [D, strict] = HN[L];
      const min = 2 ** D - 1, limit = Math.ceil(min * 1.3);
      const pegs = [[...Array(D)].map((_, i) => D - i), [], []];
      let held = null, moves = 0, errors = 0, t0 = now(), done = false;
      const info = h('div', { class: 'wm-mode' });
      const board = h('div', { class: 'hn-board' });
      const restart = h('button', { class: 'btn ghost sm', onclick: () => { if (done) return; pegs[0] = [...Array(D)].map((_, i) => D - i); pegs[1] = []; pegs[2] = []; held = null; moves = 0; draw(); } }, '처음부터');
      const quit = h('button', { class: 'btn ghost sm', onclick: () => end(false) }, '그만하기');
      ctx.stage.append(h('div', { class: 'g-col' }, info, board, h('div', { class: 'row' }, restart, quit)));
      const pegEls = [0, 1, 2].map(p => { const el = h('button', { class: 'hn-peg', onpointerdown: tap(() => pick(p)) }); board.append(el); return el; });
      function draw() {
        info.innerHTML = `움직인 횟수 <b>${moves}</b> · 최소 ${min}번` + (strict ? ` · <b class="tag b">${limit}번 안에</b>` : '');
        pegEls.forEach((el, p) => {
          el.replaceChildren(h('i', { class: 'hn-pole' }));
          if (p === 2) el.append(h('em', { class: 'hn-goal' }, '도착'));
          el.classList.toggle('sel', held === p);
          const stack = h('div', { class: 'hn-stack' });
          pegs[p].forEach((d, idx) => stack.append(h('div', { class: 'hn-disk' + (held === p && idx === pegs[p].length - 1 ? ' up' : ''), style: `width:${28 + d * (64 / D)}%;background:${DISK_COL[(d - 1) % 5]}` })));
          el.append(stack);
        });
        ctx.hud({ score: moves });
      }
      function pick(p) {
        if (done) return;
        if (held === null) { if (pegs[p].length) { held = p; ctx.sfx.blip(); } }
        else if (held === p) held = null;
        else {
          const d = pegs[held][pegs[held].length - 1], top = pegs[p][pegs[p].length - 1];
          if (top && top < d) { errors++; ctx.fb(false); pegEls[p].classList.remove('shake'); void pegEls[p].offsetWidth; pegEls[p].classList.add('shake'); held = null; }
          else { pegs[p].push(pegs[held].pop()); moves++; held = null; ctx.sfx.blip(); if (pegs[2].length === D) { done = true; draw(); ctx.later(() => end(true), 500); return; } }
        }
        draw();
      }
      const cap = 240;
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }); if (t >= cap && !done) { done = true; end(false); } }, 250);
      function end(ok) {
        done = true;
        const good = ok && (strict ? moves <= limit : moves <= Math.ceil(min * 1.6));
        const delta = adapt(ctx.st, 6, good, !ok || moves > min * 2.5);
        const t = Math.round((now() - t0) / 1000);
        ctx.finish(result({ score: ok ? moves : 999, label: ok ? `${moves}번 만에 성공` : '다음에 다시!', sub: `원판 ${D}개 · 최소 ${min}번 · ${t}초`, acc: null, delta, metrics: { disks: D, min, moves, errors, solved: ok, efficiency: ok ? Math.round(min / moves * 100) / 100 : 0 } }));
      }
      draw();
    }
  };

  /* =====================================================================
   * 실행기능 6. 타일 맞추기 (자기 점검형 짝 맞추기 — 뒤집어 무늬로 확인)
   * 문제 타일을 답 칸에 놓고, 다 놓으면 뒤집어 '완성 무늬'와 비교해 스스로 틀린 칸을 찾습니다.
   * ===================================================================== */
  const TL_COLORS = ['#FF7A45', '#2E9BFF', '#9B5CF6', '#12B76A', '#FFB400', '#F0447A'];
  function tlDesigns() {
    const cols = shuffle(TL_COLORS), out = new Array(12);
    let k = 0;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
      const shape = pick(['q', 't', 'h']);
      const d = { color: cols[k++], shape, corner: shape === 'h' ? R(2) : R(4) };
      out[r * 4 + c] = d; out[r * 4 + (3 - c)] = Object.assign({}, d, { mirror: true });
    }
    return out;
  }
  function tlSVG(d) {
    const M = d.mirror, mc = c => (M ? [1, 0, 3, 2][c] : c);
    let shape;
    if (d.shape === 'q') { const cs = [[0, 0], [100, 0], [100, 100], [0, 100]][mc(d.corner)]; shape = `<circle cx="${cs[0]}" cy="${cs[1]}" r="80" fill="${d.color}"/>`; }
    else if (d.shape === 't') { const tris = ['0,0 100,0 0,100', '0,0 100,0 100,100', '100,0 100,100 0,100', '0,0 100,100 0,100']; shape = `<polygon points="${tris[mc(d.corner)]}" fill="${d.color}"/>`; }
    else { const side = M ? 1 - d.corner : d.corner; shape = `<rect x="${side ? 50 : 0}" y="0" width="50" height="100" fill="${d.color}"/>`; }
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="100" fill="${d.color}" fill-opacity=".16"/>${shape}</svg>`;
  }
  function uniqItems(n, make) {
    const out = [], seen = new Set(); let guard = 0;
    while (out.length < n && guard++ < 8000) { const it = make(); if (!seen.has(it.key)) { seen.add(it.key); out.push(it); } }
    return out;
  }
  const between = (a, b) => a + R(b - a + 1);
  function dotsSVG(n) {
    const per = n <= 4 ? n : n <= 8 ? 4 : 4, rows = Math.ceil(n / per), W = 64, H = 16 * rows + 6;
    let c = '';
    for (let i = 0; i < n; i++) { const r = Math.floor(i / per), k = i % per, inRow = Math.min(per, n - r * per); const x = W / 2 + (k - (inRow - 1) / 2) * 15; c += `<circle cx="${x}" cy="${11 + r * 16}" r="5.5" fill="currentColor"/>`; }
    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true">${c}</svg>`;
  }
  function clockSVG(hh, mm) {
    const ha = ((hh % 12) + mm / 60) * 30 * Math.PI / 180, ma = mm * 6 * Math.PI / 180;
    let ticks = '';
    for (let i = 0; i < 12; i++) { const a = i * 30 * Math.PI / 180; ticks += `<line x1="${25 + 17 * Math.sin(a)}" y1="${25 - 17 * Math.cos(a)}" x2="${25 + 20 * Math.sin(a)}" y2="${25 - 20 * Math.cos(a)}" stroke="currentColor" stroke-width="${i % 3 ? 1.2 : 2.2}"/>`; }
    return `<svg viewBox="0 0 50 50" width="46" height="46" aria-hidden="true"><circle cx="25" cy="25" r="23" fill="none" stroke="currentColor" stroke-width="2.4"/>${ticks}<line x1="25" y1="25" x2="${25 + 10 * Math.sin(ha)}" y2="${25 - 10 * Math.cos(ha)}" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/><line x1="25" y1="25" x2="${25 + 16 * Math.sin(ma)}" y2="${25 - 16 * Math.cos(ma)}" stroke="#F04438" stroke-width="2.2" stroke-linecap="round"/><circle cx="25" cy="25" r="2.2" fill="currentColor"/></svg>`;
  }
  function pieSVG(n, d) {
    let s = '';
    for (let i = 0; i < d; i++) {
      const a0 = (i / d) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / d) * 2 * Math.PI - Math.PI / 2;
      const p = `M20 20 L${20 + 17 * Math.cos(a0)} ${20 + 17 * Math.sin(a0)} A17 17 0 0 1 ${20 + 17 * Math.cos(a1)} ${20 + 17 * Math.sin(a1)} Z`;
      s += `<path d="${p}" fill="${i < n ? '#2E9BFF' : 'none'}" stroke="currentColor" stroke-width="1.6"/>`;
    }
    return `<svg viewBox="0 0 40 40" width="42" height="42" aria-hidden="true">${s}</svg>`;
  }
  const frac = (n, d) => `<span class="fr"><i>${n}</i><i>${d}</i></span>`;
  const TL_GEN = [null,
    () => distinct(12).map(id => ({ q: symSVG(id, 32), a: symSVG(id, 28), key: id })),
    () => shuffle([...Array(12)].map((_, i) => i + 1)).map(n => ({ q: dotsSVG(n), a: String(n), key: n })),
    () => uniqItems(12, () => { const s = between(3, 18), a = between(Math.max(1, s - 9), Math.min(9, s - 1)); return { q: `${a}+${s - a}`, a: String(s), key: s }; }),
    () => uniqItems(12, () => { const ans = between(0, 13), b = between(1, 9); return { q: `${ans + b}−${b}`, a: String(ans), key: ans }; }),
    () => uniqItems(12, () => { const hh = between(1, 12), mm = pick([0, 30]); return { q: clockSVG(hh, mm), a: `${hh}:${mm ? '30' : '00'}`, key: hh * 60 + mm }; }),
    () => uniqItems(12, () => { const st = between(1, 12), sp = between(2, 6), ans = st + sp * 3; return { q: `${st}, ${st + sp}, ${st + 2 * sp}, □`, a: String(ans), key: ans }; }),
    () => uniqItems(12, () => { const a = between(2, 9), b = between(2, 9); return { q: `${a}×${b}`, a: String(a * b), key: a * b }; }),
    () => uniqItems(12, () => { const d = between(2, 8), n = between(1, d - 1); return { q: pieSVG(n, d), a: frac(n, d), key: n + '/' + d }; }),
    () => uniqItems(12, () => { const c = between(2, 13), b = between(2, 7); return { q: `${b * c}÷${b}`, a: String(c), key: c }; }),
    () => uniqItems(12, () => {
      const t = R(4), x = between(2, 9), y = between(2, 9), z = between(2, 9);
      const q = [`(${x}+${y})×${z}`, `${x}×${y}−${z}`, `${x * y}÷${y}+${z}`, `${x}+${y}×${z}`][t];
      const a = [(x + y) * z, x * y - z, x + z, x + y * z][t];
      return { q, a: String(a), key: a };
    })
  ];
  const tiles = {
    id: 'tiles', name: '타일 맞추기', domain: 'ef', icon: '🧩', max: 10,
    initLevel: g => ({ '7세': 1, '초1': 2, '초2': 4, '초3': 6, '초4': 8, '초5': 9, '초6': 10, '중1+': 10, '중1 이상': 10 })[g] || 1,
    short: '문제 타일을 답 칸에 놓고, 뒤집어서 무늬로 스스로 확인',
    how: ['위쪽 <b>문제 타일</b>을 누르고, 아래 판에서 <b>그 답이 적힌 칸</b>을 눌러 놓아요.', '12개를 다 놓으면 <b>뒤집어 확인</b>! 다 맞으면 <b>완성 무늬</b>와 똑같은 무늬가 나와요.', '무늬가 다른 칸을 <b>스스로 찾아</b> 누르고, 다시 뒤집어 고쳐요.'],
    tip: '쉬운 문제부터 놓으면 남은 답 칸이 줄어들어 어려운 문제도 쉬워져요. 놓기 전에 답을 속으로 한 번 더 말해요.',
    play(ctx) {
      const L = Math.min(10, Math.max(1, ctx.st.level));
      let items = TL_GEN[L]();
      if (items.length < 12) items = TL_GEN[Math.max(1, L - 1)]().slice(0, 12);
      items = items.slice(0, 12);
      const designs = tlDesigns();
      const slotOf = shuffle([...Array(12).keys()]);        // 문제 i의 정답 칸
      const itemAt = new Array(12); slotOf.forEach((s, i) => { itemAt[s] = i; });
      const placed = new Array(12).fill(null), where = new Array(12).fill(null);
      let sel = null, checks = 0, firstOk = null, found = 0, wrongTotal = 0, phase = 'place', marks = new Set(), wrong = [];
      const t0 = now();
      const info = h('div', { class: 'tl-info' });
      const target = h('div', { class: 'tl-target', 'aria-label': '완성 무늬' }, designs.map(d => h('i', { html: tlSVG(d) })));
      const tray = h('div', { class: 'tl-tray' }), board = h('div', { class: 'tl-board' });
      const btn = h('button', { class: 'btn pri lg wide tl-go', onclick: () => action() }, '뒤집어 확인');
      const big = h('div', { class: 'tl-big' }, h('small', null, '완성 무늬 — 아래 판과 비교해 보세요'), h('div', { class: 'tl-big-grid' }, designs.map(d => h('i', { html: tlSVG(d) }))));
      const wrapEl = h('div', { class: 'g-col fill tl' }, h('div', { class: 'tl-head' }, info, h('div', { class: 'tl-tgt-wrap' }, h('small', null, '완성 무늬'), target)), tray, big, board, btn);
      ctx.stage.append(wrapEl);
      const cards = items.map((it, i) => { const c = h('button', { class: 'tl-card', onpointerdown: tap(() => pickCard(i)) }, h('b', null, String(i + 1)), h('span', { class: 'tl-q', html: it.q })); tray.append(c); return c; });
      const slots = [...Array(12)].map((_, s) => {
        const num = h('span', { class: 'tl-num' });
        const front = h('div', { class: 'tl-front' }, h('span', { class: 'tl-a', html: items[itemAt[s]].a }), num);
        const back = h('div', { class: 'tl-back' });
        const el = h('button', { class: 'tl-slot', onpointerdown: tap(() => pickSlot(s)) }, h('div', { class: 'tl-inner' }, front, back));
        board.append(el); return { el, back, num };
      });
      function update() {
        const n = placed.filter(x => x != null).length;
        cards.forEach((c, i) => { c.classList.toggle('sel', sel === i); c.classList.toggle('used', where[i] != null); });
        slots.forEach((o, s) => { o.el.classList.toggle('filled', placed[s] != null); o.num.textContent = placed[s] != null ? placed[s] + 1 : ''; o.el.classList.toggle('mark', marks.has(s)); });
        if (phase === 'place') info.innerHTML = sel != null ? `<b class="tag f">${sel + 1}번</b> 답이 적힌 칸을 눌러요` : `문제 타일을 고르세요 · <b>${n}</b>/12`;
        btn.disabled = phase === 'place' && n < 12;
        ctx.hud({ score: n });
      }
      function pickCard(i) {
        if (phase !== 'place') return;
        if (where[i] != null) { const s = where[i]; placed[s] = null; where[i] = null; }
        sel = sel === i ? null : i; ctx.sfx.blip(); update();
      }
      function pickSlot(s) {
        if (phase === 'find') { marks.has(s) ? marks.delete(s) : marks.add(s); ctx.sfx.blip(); update(); return; }
        if (phase !== 'place') return;
        if (sel != null) {
          if (placed[s] != null) where[placed[s]] = null;
          placed[s] = sel; where[sel] = s; sel = null; ctx.sfx.blip();
          slots[s].el.classList.remove('drop'); void slots[s].el.offsetWidth; slots[s].el.classList.add('drop');
        } else if (placed[s] != null) { where[placed[s]] = null; placed[s] = null; }
        update();
      }
      function action() {
        if (phase === 'place') {
          if (placed.some(x => x == null)) return;
          checks++;
          slots.forEach((o, s) => { o.back.innerHTML = tlSVG(designs[slotOf[placed[s]]]); o.el.classList.remove('bad', 'got'); });
          wrong = [...Array(12).keys()].filter(s => slotOf[placed[s]] !== s);
          if (firstOk == null) firstOk = 12 - wrong.length;
          board.classList.add('flipped'); wrapEl.classList.add('checking'); ctx.sfx.blip();
          if (!wrong.length) {
            phase = 'done'; info.innerHTML = '<b class="tag ok">완성!</b> 무늬가 똑같아요'; btn.disabled = true; ctx.fb(true);
            ctx.later(finish, 1300);
          } else {
            phase = 'find'; marks = new Set();
            info.innerHTML = '완성 무늬와 <b>다른 칸</b>을 모두 찾아 눌러요';
            btn.textContent = '다 찾았어요'; btn.disabled = false;
          }
        } else if (phase === 'find') {
          const got = wrong.filter(s => marks.has(s)).length;
          found += got; wrongTotal += wrong.length;
          wrong.forEach(s => slots[s].el.classList.add('bad'));
          [...marks].filter(s => !wrong.includes(s)).forEach(s => slots[s].el.classList.add('extra'));
          info.innerHTML = got === wrong.length && marks.size === wrong.length ? `<b class="tag ok">정확해요!</b> 다른 칸 ${wrong.length}개를 다 찾았어요` : `다른 칸 <b>${wrong.length}개</b> 중 <b>${got}개</b>를 찾았어요`;
          ctx.fb(got === wrong.length);
          phase = 'review'; marks = new Set(); btn.textContent = checks >= 4 ? '결과 보기' : '다시 뒤집어 고치기';
          update();
        } else if (phase === 'review') {
          if (checks >= 4) return finish();
          board.classList.remove('flipped'); wrapEl.classList.remove('checking');
          wrong.forEach(s => { const i = placed[s]; where[i] = null; placed[s] = null; slots[s].el.classList.remove('bad'); });
          slots.forEach(o => o.el.classList.remove('extra', 'got'));
          phase = 'place'; btn.textContent = '뒤집어 확인'; update();
        }
      }
      const cap = 480;
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }); if (t >= cap && phase !== 'over') finish(); }, 250);
      function finish() {
        if (phase === 'over') return;
        phase = 'over';
        const t = Math.round((now() - t0) / 1000), fo = firstOk == null ? 0 : firstOk;
        const delta = adapt(ctx.st, 10, fo === 12 && t <= 240, fo <= 7);
        ctx.finish(result({ score: fo, label: `${fo}/12 한 번에 정답`, sub: `확인 ${checks}번` + (wrongTotal ? ` · 다른 칸 찾기 ${found}/${wrongTotal}` : '') + ` · ${t}초`, acc: fo / 12, delta, metrics: { firstOk: fo, checks, selfFound: found, selfWrong: wrongTotal } }));
      }
      update();
    }
  };

  /* =====================================================================
   * 실행기능 7. 순서대로 낱말 찾기 (글자숲) — 주의집중 · 행동 억제
   * 기호와 비슷한 가짜 낱말이 섞인 글자판에서, 눈에 띄는 낱말이 아니라 목록 순서대로 찾습니다.
   * 순서를 어기고 다른 낱말을 먼저 고르면 '순서 실수'(억제 실수)로 기록합니다.
   * ===================================================================== */
  const WS_BANK = {
    '나라': ['프랑스', '스위스', '대한민국', '영국', '미국', '중국', '인도', '그리스', '이탈리아', '러시아', '일본', '태국', '칠레', '독일', '캐나다', '브라질', '멕시코', '이집트', '호주', '스페인', '몽골', '베트남'],
    '과일': ['사과', '바나나', '포도', '딸기', '수박', '참외', '복숭아', '키위', '망고', '자두', '앵두', '레몬', '체리', '파인애플', '블루베리', '석류', '오렌지', '멜론'],
    '동물': ['호랑이', '사자', '코끼리', '기린', '원숭이', '토끼', '거북이', '고양이', '강아지', '다람쥐', '펭귄', '하마', '얼룩말', '캥거루', '판다', '여우', '부엉이', '돌고래'],
    '채소': ['당근', '오이', '감자', '고구마', '양파', '배추', '시금치', '호박', '가지', '토마토', '상추', '버섯', '브로콜리', '옥수수', '양배추', '파프리카'],
    '탈것': ['자동차', '기차', '비행기', '자전거', '버스', '택시', '지하철', '오토바이', '헬리콥터', '트럭', '유모차', '킥보드', '잠수함', '구급차', '소방차', '여객선'],
    '학용품': ['연필', '지우개', '공책', '가위', '크레파스', '색연필', '필통', '스케치북', '물감', '볼펜', '형광펜', '테이프', '클립', '각도기', '컴퍼스', '풀통'],
    '운동': ['축구', '야구', '농구', '배구', '수영', '태권도', '줄넘기', '달리기', '탁구', '스키', '체조', '배드민턴', '볼링', '스케이트', '씨름', '양궁'],
    '직업': ['의사', '경찰관', '소방관', '선생님', '요리사', '과학자', '화가', '가수', '농부', '기자', '조종사', '미용사', '간호사', '건축가', '판사', '작가'],
    '옛이야기 말': ['산신령', '삼년고개', '세뱃돈', '도깨비', '혹부리', '나무꾼', '두레박', '은혜', '욕심', '지혜', '재치', '장승', '곶감', '선녀', '방망이', '아궁이', '짚신', '부지깽이', '장독대', '외양간'],
    '흉내말': ['오들오들', '살금살금', '데굴데굴', '꼬불꼬불', '깡충깡충', '출렁출렁', '보송보송', '아장아장', '엉금엉금', '와글와글', '뒤뚱뒤뚱', '사각사각', '부슬부슬', '반들반들', '울긋불긋', '쿨쿨', '졸졸', '펄럭'],
    '수학': ['삼각형', '사각형', '원기둥', '분수', '소수', '곱셈', '나눗셈', '덧셈', '뺄셈', '직각', '각도', '들이', '무게', '넓이', '둘레', '평균', '약수', '배수', '수직선', '대칭']
  };
  // [가로칸, 세로칸, 낱말 수, 방향(h 가로·v 세로·d 대각선), 기호 비율, 가짜 낱말 수]
  const WS = [null, [6, 6, 3, 'h', 0.14, 0], [7, 7, 4, 'hv', 0.16, 1], [8, 8, 5, 'hv', 0.18, 1], [9, 9, 5, 'hv', 0.2, 2], [9, 10, 6, 'hv', 0.22, 2], [10, 10, 7, 'hv', 0.24, 3], [10, 11, 8, 'hvd', 0.26, 3], [11, 12, 8, 'hvd', 0.27, 4], [12, 13, 9, 'hvd', 0.28, 4], [12, 14, 10, 'hvd', 0.3, 5]];   // 기호 비율은 '빈칸' 기준
  const WS_SYMS = ['♥', '♦', '♣', '♠'];
  // 처음 보는 낱말(뜻 없는 말): 뜻으로 짐작할 수 없어서 한 글자씩 맞춰 봐야 찾을 수 있음
  const PSEUDO_SYL = '라몬투핀쿠레잔도미소타벨누고펀지카롬세달빈무깁단포헤리잡토순키녹마벤수구렁미터'.split('');
  function pseudoWord(n) { let w = ''; while (w.length < n) { const c = pick(PSEUDO_SYL); if (!w.includes(c)) w += c; } return w; }
  const UNFAMILIAR = ['옛이야기 말', '흉내말'];
  const PSEUDO_CAT = '처음 보는 낱말';
  // 낱말 묶음 고르기: 처음 보는 낱말 1/3, 생소한 낱말 1/3, 익숙한 낱말 1/3
  function pickCat() { const x = Math.random(); if (x < 0.34) return PSEUDO_CAT; if (x < 0.67) return pick(UNFAMILIAR); return pick(Object.keys(WS_BANK).filter(k => !UNFAMILIAR.includes(k))); }
  function catWords(cat, maxLen) { return cat === PSEUDO_CAT ? [...Array(30)].map(() => pseudoWord(between(2, Math.max(2, Math.min(4, maxLen))))) : WS_BANK[cat]; }
  // 고른 것이 찾을 낱말과 한두 글자만 다르면 어느 글자가 다른지 알려 줌
  function diffHint(sel, targets) {
    for (const t of targets) for (const s0 of [sel, sel.split('').reverse().join('')]) {
      if (s0.length !== t.length) continue;
      const d = [...t].map((ch, i) => ch !== s0[i] ? i : -1).filter(i => i >= 0);
      if (d.length >= 1 && d.length <= 2) return `비슷하지만 달라요! ${d[0] + 1}번째 글자: ${s0[d[0]]} ≠ ${t[d[0]]}`;
    }
    return null;
  }
  const sylBoxes = w => [...w].map(c => `<span class="syl">${c}</span>`).join('');
  const WS_COMMON = '가나다라마바사아자차카타파하고노도로모보소오조초코토포호구누두루무부수우주추투푸후기니디리미비시이지치키티피히개대래매배새재태해강장상방당명정성영금은들산원국선감약참원타들'.split('');
  const WS_DIR = { h: [0, 1], v: [1, 0], d: [1, 1] };
  function wsCount(g, w) {
    const R0 = g.length, C0 = g[0].length, rev = w.split('').reverse().join('');
    let n = 0;
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) for (let r = 0; r < R0; r++) for (let c = 0; c < C0; c++) {
      let s = '';
      for (let i = 0; i < w.length; i++) { const rr = r + dr * i, cc = c + dc * i; if (rr < 0 || rr >= R0 || cc < 0 || cc >= C0) { s = null; break; } s += g[rr][cc]; }
      if (s === w) n++; if (s === rev && rev !== w) n++;
    }
    return n;
  }
  function wsBuild(L, nOver) {
    const [C, Rr, n0, dirs, sym, lures] = WS[L], n = nOver || n0;
    for (let attempt = 0; attempt < 120; attempt++) {
      const cat = pickCat();
      const words = shuffle([...new Set(catWords(cat, Math.min(C, Rr)))].filter(w => w.length >= 2 && w.length <= Math.min(C, Rr) - (L <= 2 ? 1 : 0))).slice(0, n);
      if (words.length < n) continue;
      const g = Array.from({ length: Rr }, () => Array(C).fill(null));
      const cellsOf = {}; let ok = true;
      for (const w of words.slice().sort((a, b) => b.length - a.length)) {
        let done = false;
        for (let t = 0; t < 300 && !done; t++) {
          const [dr, dc] = WS_DIR[pick(dirs.split(''))];
          const r0 = R(Rr - dr * (w.length - 1)), c0 = R(C - dc * (w.length - 1));
          let fit = true;
          for (let i = 0; i < w.length; i++) { const ch = g[r0 + dr * i][c0 + dc * i]; if (ch != null && ch !== w[i]) { fit = false; break; } }
          if (!fit) continue;
          cellsOf[w] = [];
          for (let i = 0; i < w.length; i++) { g[r0 + dr * i][c0 + dc * i] = w[i]; cellsOf[w].push([r0 + dr * i, c0 + dc * i]); }
          done = true;
        }
        if (!done) { ok = false; break; }
      }
      if (!ok) continue;
      const wordChars = words.join('').split('');
      const nLure = lures + (cat === PSEUDO_CAT || UNFAMILIAR.includes(cat) ? 2 : 0);
      for (let k = 0; k < nLure; k++) {        // 비슷한 가짜 낱말: 한 글자만 비슷한 글자로 바꾸거나(산신령→산신렁) 앞부분만 있음
        const w = pick(words.filter(x => x.length >= 3)) || pick(words);
        const i = R(w.length), sim = similarSyl(w[i]);
        const lw = (w.length >= 3 && Math.random() < 0.25) ? w.slice(0, -1) : w.slice(0, i) + (sim && sim !== w[i] ? sim : pick(WS_COMMON.concat(wordChars).filter(ch => ch !== w[i]))) + w.slice(i + 1);
        for (let t = 0; t < 120; t++) {
          const [dr, dc] = WS_DIR[pick(dirs.split(''))];
          const r0 = R(Rr - dr * (lw.length - 1)), c0 = R(C - dc * (lw.length - 1));
          let fit = true;
          for (let j = 0; j < lw.length; j++) if (g[r0 + dr * j][c0 + dc * j] != null) { fit = false; break; }
          if (!fit) continue;
          for (let j = 0; j < lw.length; j++) g[r0 + dr * j][c0 + dc * j] = lw[j];
          break;
        }
      }
      // 빈칸: ♥♦♣ 기호로 시선을 흩뜨리고(레벨마다 늘어남), 나머지는 찾을 낱말과 '비슷한 글자'(섬·션·산 등)와 같은 글자를 섞어 감으로 찾기 어렵게 함
      for (let r = 0; r < Rr; r++) for (let c = 0; c < C; c++) if (g[r][c] == null) {
        const x = Math.random();
        g[r][c] = x < sym ? pick(WS_SYMS) : x < sym + 0.28 ? (similarSyl(pick(wordChars)) || pick(wordChars)) : x < sym + 0.52 ? pick(wordChars) : pick(WS_COMMON);
      }
      if (words.every(w => wsCount(g, w) === 1)) return { g, words, cellsOf, cat, C, Rr };
    }
    return null;
  }
  const WS_COL = ['#FF7A45', '#2E9BFF', '#9B5CF6', '#12B76A', '#FFB400', '#F0447A', '#0BA5B5', '#7C5CFA', '#E5602B', '#1A7FE0'];
  const WS_DIR8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  /* 글자숲 공용 엔진: 판 그리기, 긋기/두 번 누르기로 고르기, 찾은 줄 표시, 전략 도우미
   * 전략 도우미 — ① 한 줄씩 보기(다른 줄 흐리게) ② 첫 글자 힌트 ③ 첫 글자를 누르면 다음 글자 방향 표시
   * ♥♦♣ 방해 기호는 모든 레벨에 들어가고, 레벨이 오를수록 많아집니다. */
  function wsCore(ctx, P, o) {
    const { g, C, Rr } = P, L = o.level;
    const svgNS = 'http://www.w3.org/2000/svg';
    const over = document.createElementNS(svgNS, 'svg'); over.setAttribute('class', 'ws-over'); over.setAttribute('viewBox', `0 0 ${C * 100} ${Rr * 100}`); over.setAttribute('preserveAspectRatio', 'none');
    const selLine = document.createElementNS(svgNS, 'line'); selLine.setAttribute('class', 'ws-sel'); over.append(selLine);
    const gridEl = h('div', { class: 'ws-grid', style: `grid-template-columns:repeat(${C},1fr);grid-template-rows:repeat(${Rr},1fr)` });
    const symOp = L <= 2 ? 0.7 : 1;   // 방해 기호는 그대로 보여 줌(처음 두 레벨만 살짝 연하게)
    const cells = [];
    for (let r = 0; r < Rr; r++) for (let c = 0; c < C; c++) {
      const ch = g[r][c], sym = WS_SYMS.includes(ch);
      const el = h('span', { class: 'ws-c' + (sym ? ' sym' : ''), 'data-r': r, 'data-c': c, style: sym && symOp < 1 ? `opacity:${symOp}` : null }, ch);
      cells.push(el); gridEl.append(el);
    }
    const board = h('div', { class: 'ws-board' }, gridEl, over);
    const boardWrap = h('div', { class: 'ws-wrap' }, board);
    let done = false, hints = 0, guide = null, nbs = [];
    // 도우미 버튼
    const guideBtn = h('button', { class: 'ws-tool', onclick: () => { guide = guide == null ? 0 : null; drawGuide(); ctx.sfx.tap(); } }, '🔦 한 줄씩');
    const upBtn = h('button', { class: 'ws-tool sm', onclick: () => { guide = (guide - 1 + Rr) % Rr; drawGuide(); } }, '▲');
    const downBtn = h('button', { class: 'ws-tool sm', onclick: () => { guide = (guide + 1) % Rr; drawGuide(); } }, '▼ 다음 줄');
    const hintBtn = h('button', { class: 'ws-tool', onclick: () => hint() }, '💡 첫 글자');
    const tools = h('div', { class: 'ws-tools' }, guideBtn, upBtn, downBtn, hintBtn);
    function drawGuide() {
      cells.forEach((el, i) => el.classList.toggle('dim', guide != null && Math.floor(i / C) !== guide));
      guideBtn.classList.toggle('on', guide != null); guideBtn.textContent = guide == null ? '🔦 한 줄씩' : `🔦 ${guide + 1}번째 줄`;
      upBtn.style.display = downBtn.style.display = guide == null ? 'none' : '';
    }
    function hint() {
      if (done) return;
      hints++; ctx.sfx.blip();
      const fl = o.firsts();
      cells.forEach((el, i) => { if (fl.includes(g[Math.floor(i / C)][i % C])) { el.classList.remove('hint'); void el.offsetWidth; el.classList.add('hint'); } });
      ctx.later(() => cells.forEach(el => el.classList.remove('hint')), 3200);
      o.onHint && o.onHint(hints);
    }
    const clearNb = () => { nbs.forEach(el => el.classList.remove('nb')); nbs = []; };
    function showNb(r, c) {   // 첫 글자를 누르면 둘째 글자가 있는 쪽을 깜빡여 '8방향 확인' 전략을 보여 줌
      clearNb();
      if (!o.autoDir) return;
      o.pairs().forEach(([a, b]) => {
        if (g[r][c] !== a) return;
        WS_DIR8.forEach(([dr, dc]) => { const rr = r + dr, cc = c + dc; if (rr >= 0 && rr < Rr && cc >= 0 && cc < C && g[rr][cc] === b) { const el = cells[rr * C + cc]; el.classList.add('nb'); nbs.push(el); } });
      });
    }
    const cellAt = (x, y) => { const el = document.elementFromPoint(x, y); const c = el && el.closest && el.closest('.ws-c'); return c && gridEl.contains(c) ? [+c.dataset.r, +c.dataset.c] : null; };
    const lineCells = (a, b) => {
      const dr = Math.sign(b[0] - a[0]), dc = Math.sign(b[1] - a[1]), n = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      if (!(a[0] === b[0] || a[1] === b[1] || Math.abs(b[0] - a[0]) === Math.abs(b[1] - a[1]))) return null;
      return [...Array(n + 1)].map((_, i) => [a[0] + dr * i, a[1] + dc * i]);
    };
    const setLine = (el, a, b) => { el.setAttribute('x1', a[1] * 100 + 50); el.setAttribute('y1', a[0] * 100 + 50); el.setAttribute('x2', b[1] * 100 + 50); el.setAttribute('y2', b[0] * 100 + 50); };
    let start = null, dragging = false, hl = [];
    const clearHl = () => { hl.forEach(([r, c]) => cells[r * C + c].classList.remove('hl')); hl = []; selLine.style.display = 'none'; };
    const showSel = b => { clearHl(); const cs = lineCells(start, b) || [start]; hl = cs; cs.forEach(([r, c]) => cells[r * C + c].classList.add('hl')); selLine.style.display = ''; setLine(selLine, start, lineCells(start, b) ? b : start); };
    function judge(a, b) {
      clearHl(); clearNb(); start = null;
      const cs = lineCells(a, b);
      if (!cs || cs.length < 2) return;
      const s = cs.map(([r, c]) => g[r][c]).join('');
      o.onPick(cs, s, s.split('').reverse().join(''));
    }
    gridEl.addEventListener('pointerdown', e => {
      if (done) return; const cell = cellAt(e.clientX, e.clientY); if (!cell) return;
      e.preventDefault();
      if (start && !dragging) { judge(start, cell); return; }   // 두 번 눌러 고르기
      start = cell; dragging = true; showSel(cell); showNb(cell[0], cell[1]);
      try { gridEl.setPointerCapture(e.pointerId); } catch (er) { }
    });
    gridEl.addEventListener('pointermove', e => { if (!dragging || !start) return; const cell = cellAt(e.clientX, e.clientY); if (cell) showSel(cell); });
    gridEl.addEventListener('pointerup', e => {
      if (!dragging) return; dragging = false;
      const cell = cellAt(e.clientX, e.clientY);
      if (cell && (cell[0] !== start[0] || cell[1] !== start[1])) judge(start, cell);   // 그어서 고르기
    });
    gridEl.addEventListener('pointercancel', () => { dragging = false; });
    drawGuide();
    return {
      tools, boardWrap,
      fit: () => fitBoard(ctx, boardWrap, board, C, Rr, 18),
      mark(cs, color) { const ln = document.createElementNS(svgNS, 'line'); ln.setAttribute('class', 'ws-found'); ln.style.stroke = color; setLine(ln, cs[0], cs[cs.length - 1]); over.insertBefore(ln, selLine); cs.forEach(([r, c]) => cells[r * C + c].classList.add('got')); },
      stop() { done = true; clearHl(); clearNb(); },
      hints: () => hints
    };
  }
  const WS_HOW_STRATEGY = '<b>전략</b>: ① 찾을 낱말의 <b>첫 글자</b>를 정해요 → ② <b>한 줄씩</b> 왼쪽부터 훑어요 → ③ 첫 글자를 찾으면 <b>주위 8방향</b>에서 둘째 글자를 찾아요. 막히면 🔦 한 줄씩, 💡 첫 글자 도우미를 써요(쓰면 기록돼요).';
  const wordsearch = {
    id: 'wordsearch', name: '순서대로 낱말 찾기', domain: 'ef', icon: '🔤', max: 10, lowerBetter: true,
    initLevel: g => ({ '7세': 1, '초1': 2, '초2': 3, '초3': 4, '초4': 5, '초5': 6, '초6': 7, '중1+': 8, '중1 이상': 8 })[g] || 1,
    short: '글자숲에서 낱말을 보이는 대로가 아니라 목록 순서대로 찾기',
    how: ['위에 나온 <b>“지금 찾을 낱말”</b>만 찾아요. 다른 낱말이 먼저 눈에 띄어도 <b>참고 순서대로!</b>', '<b>처음 보는 낱말</b>과 <b>한 글자만 다른 가짜</b>가 나와요. 감으로 찾지 말고 <b>글자를 하나씩 맞춰 본 뒤</b> 그어요.', WS_HOW_STRATEGY],
    tip: '긋기 전에 손가락으로 한 글자씩 짚으며 “산-신-령” 하고 낱말 칸과 맞춰 봐요. 처음 보는 낱말일수록 감보다 확인! 다른 낱말이 보이면 “지금은 아니야” 하고 넘어가요.',
    play(ctx) {
      let L = Math.min(10, Math.max(1, ctx.st.level)), P = null;
      while (!P && L >= 1) { P = wsBuild(L); if (!P) L--; }
      const { words, cat } = P;
      let cur = 0, orderErr = 0, wrong = 0, nearMiss = 0, done = false;
      const t0 = now();
      const target = h('div', { class: 'ws-target' });
      const listEl = h('div', { class: 'ws-list' }, words.map(w => h('span', { class: 'ws-w' }, w)));
      const core = wsCore(ctx, P, {
        level: L, autoDir: L <= 4,
        firsts: () => cur < words.length ? [words[cur][0]] : [],
        pairs: () => cur < words.length ? [[words[cur][0], words[cur][1]]] : [],
        onPick(cs, s, rs) {
          const idx = words.findIndex((w, i) => i >= cur && (w === s || w === rs));
          if (idx === cur) {
            core.mark(cs, WS_COL[cur % WS_COL.length]);
            cur++; ctx.fb(true); drawList();
            if (cur === words.length) { done = true; core.stop(); ctx.later(finish, 700); }
          } else if (idx > cur) { orderErr++; ctx.fb(false); ctx.msg(`순서대로! 지금은 “${words[cur]}” 차례`, 1300, 'ws-msg'); }
          else { wrong++; ctx.fb(false); const dh = diffHint(s, [words[cur]]); if (dh) { nearMiss++; ctx.msg(dh, 1800, 'ws-msg'); } }
        }
      });
      ctx.stage.append(h('div', { class: 'g-col fill ws' }, h('div', { class: 'ws-side' }, h('div', { class: 'ws-head' }, h('small', null, `주제: ${cat}`), target), listEl, core.tools), core.boardWrap));
      core.fit();
      function drawList() {
        target.innerHTML = cur < words.length ? `<small>지금 찾을 낱말 · ${cur + 1}/${words.length}</small><b class="syls">${sylBoxes(words[cur])}</b>` : '<small>완료</small><b>다 찾았어요!</b>';
        [...listEl.children].forEach((el, i) => { el.className = 'ws-w' + (i < cur ? ' found' : i === cur ? ' now' : ''); });
        ctx.hud({ score: cur });
      }
      const cap = 360;
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }); if (t >= cap && !done) { done = true; core.stop(); finish(); } }, 250);
      function finish() {
        const t = Math.round((now() - t0) / 100) / 10, N = words.length, all = cur === N, hints = core.hints();
        const up = all && orderErr === 0 && wrong <= 1 && hints === 0 && t <= N * 14, down = !all || orderErr + wrong >= 4 || hints >= N;
        const delta = adapt(ctx.st, 10, up, down);
        ctx.finish(result({ score: all ? t : 999, label: all ? `${t}초` : `${cur}/${N}개 찾음`, sub: `${cat} ${N}개 · 순서 실수 ${orderErr} · 잘못 고름 ${wrong}` + (nearMiss ? `(한 글자 차이 ${nearMiss})` : '') + (hints ? ` · 힌트 ${hints}번` : ''), acc: N ? cur / (cur + orderErr + wrong || 1) : 0, delta, metrics: { n: N, found: cur, orderErr, wrong, nearMiss, hints, cat } }));
      }
      drawList();
    }
  };

  /* =====================================================================
   * 작업기억 4. 여러 낱말 동시에 찾기 — 낱말 묶음(2~4개)을 머릿속에 함께 올려 두고 한 번에 훑으며 찾기
   * 낮은 레벨: 첫 글자 묶음(예: 프·까·기)을 보여 줘 전략을 익힘 / 높은 레벨: 낱말을 잠깐 보여 주고 가림(기억해서 찾기)
   * ===================================================================== */
  // [판 레벨(WS), 묶음 크기, 묶음 수, 가리기(ms, 0=안 가림), 첫 글자 묶음 보여 주기]
  const WM = [null, [2, 2, 2, 0, 1], [3, 2, 2, 0, 1], [4, 2, 3, 0, 1], [5, 3, 2, 0, 1], [6, 3, 2, 0, 0], [6, 3, 2, 6000, 0], [7, 3, 3, 5000, 0], [8, 3, 3, 4500, 0], [9, 4, 2, 5500, 0], [10, 4, 3, 5000, 0]];
  const wsmulti = {
    id: 'wsmulti', name: '여러 낱말 동시에 찾기', domain: 'wm', icon: '🧺', max: 10, lowerBetter: true,
    initLevel: g => ({ '7세': 1, '초1': 1, '초2': 2, '초3': 3, '초4': 4, '초5': 5, '초6': 6, '중1+': 7, '중1 이상': 7 })[g] || 1,
    short: '낱말 2~4개를 한꺼번에 머릿속에 담고, 판을 한 번 훑으며 모두 찾기',
    how: ['낱말 <b>묶음</b>(2~4개)이 나와요. 묶음 안에서는 <b>순서 상관없이</b> 찾아요.', '<b>첫 글자들을 묶어서 외우고</b>(예: 프·까·기), 한 줄씩 훑다가 <b>그중 하나라도 보이면</b> 멈춰서 확인해요.', '높은 레벨에서는 낱말을 <b>잠깐 보여 주고 가려요</b>. 기억해서 찾아요! (👀 다시 보기는 기록돼요)'],
    tip: '낱말을 하나씩 따로 찾지 말고, 첫 글자 묶음을 속으로 되뇌며 판을 한 번에 훑어요. 찾은 낱말은 빼고 남은 것만 되뇌면 머리가 가벼워져요.',
    play(ctx) {
      const L = Math.min(10, Math.max(1, ctx.st.level)), [wl, gs, ng, hideMs, showFirst] = WM[L];
      let P = null, WL = wl; while (!P && WL >= 1) { P = wsBuild(WL, gs * ng); WL--; }
      const words = P.words, groups = [];
      for (let i = 0; i < ng; i++) groups.push(words.slice(i * gs, i * gs + gs));
      let gi = 0, found = new Set(), early = 0, wrong = 0, peeks = 0, done = false, hidden = false, hideTimer = null;
      const t0 = now();
      const gTitle = h('small', null), chips = h('div', { class: 'wm-chips' }), firstStrip = h('div', { class: 'wm-first' });
      const peekBtn = h('button', { class: 'ws-tool', onclick: () => peek() }, '👀 다시 보기');
      const head = h('div', { class: 'ws-head' }, h('div', { class: 'wm-box' }, gTitle, chips, firstStrip), peekBtn);
      const cur = () => groups[gi].filter(w => !found.has(w));
      const core = wsCore(ctx, P, {
        level: WL + 1, autoDir: L <= 3,
        firsts: () => gi < ng ? cur().map(w => w[0]) : [],
        pairs: () => gi < ng ? cur().map(w => [w[0], w[1]]) : [],
        onPick(cs, s, rs) {
          const w = gi < ng ? cur().find(x => x === s || x === rs) : null;
          if (w) {
            found.add(w); core.mark(cs, WS_COL[words.indexOf(w) % WS_COL.length]); ctx.fb(true); drawGroup();
            if (!cur().length) {
              gi++;
              if (gi >= ng) { done = true; core.stop(); ctx.later(finish, 700); }
              else { ctx.msg(`묶음 ${gi}/${ng} 완료! 다음 묶음`, 1100); ctx.later(() => newGroup(), 600); }
            }
          } else if (words.some(x => !found.has(x) && (x === s || x === rs))) { early++; ctx.fb(false); ctx.msg('그 낱말은 다음 묶음이에요', 1200, 'ws-msg'); }
          else { wrong++; ctx.fb(false); const dh = gi < ng ? diffHint(s, cur()) : null; if (dh) ctx.msg(dh, 1800, 'ws-msg'); }
        }
      });
      ctx.stage.append(h('div', { class: 'g-col fill ws' }, h('div', { class: 'ws-side' }, head, core.tools), core.boardWrap));
      core.fit();
      function drawGroup() {
        if (gi >= ng) return;
        gTitle.textContent = `이번 묶음 · ${gi + 1}/${ng} · 순서 상관없이`;
        chips.replaceChildren(...groups[gi].map(w => h('span', { class: 'wm-chip' + (found.has(w) ? ' found' : hidden ? ' hid' : '') }, found.has(w) || !hidden ? w : '●'.repeat(w.length))));
        const fl = cur().map(w => w[0]);
        firstStrip.innerHTML = showFirst && fl.length ? `첫 글자 묶음: <b>${fl.join(' · ')}</b>` : hidden ? '기억한 낱말을 찾아요' : '';
        peekBtn.style.display = hideMs ? '' : 'none';
        ctx.hud({ score: found.size });
      }
      function newGroup() {
        hidden = false; drawGroup();
        if (hideMs) { if (hideTimer) ctx.cancel(hideTimer); hideTimer = ctx.later(() => { hidden = true; drawGroup(); }, hideMs); }
      }
      function peek() {
        if (!hidden || done) return;
        peeks++; hidden = false; drawGroup(); ctx.sfx.blip();
        hideTimer = ctx.later(() => { hidden = true; drawGroup(); }, 1800);
      }
      const cap = 360;
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }); if (t >= cap && !done) { done = true; core.stop(); finish(); } }, 250);
      function finish() {
        const t = Math.round((now() - t0) / 100) / 10, N = words.length, all = found.size === N, hints = core.hints();
        const up = all && early + wrong <= 1 && hints === 0 && peeks <= 1 && t <= N * 14, down = !all || early + wrong >= 4 || hints + peeks >= N;
        const delta = adapt(ctx.st, 10, up, down);
        ctx.finish(result({ score: all ? t : 999, label: all ? `${t}초` : `${found.size}/${N}개 찾음`, sub: `${gs}개씩 ${ng}묶음 · 잘못 고름 ${early + wrong}` + (hints ? ` · 힌트 ${hints}번` : '') + (hideMs ? ` · 다시 보기 ${peeks}번` : ''), acc: N ? found.size / (found.size + early + wrong || 1) : 0, delta, metrics: { n: N, found: found.size, early, wrong, hints, peeks, groupSize: gs } }));
      }
      newGroup();
    }
  };

  /* =====================================================================
   * 처리속도 4. 다른 글자 찾기 — 비슷한 글자들 사이에서 목표를 빠짐없이 찾기(시각적 주의력)
   * 다 찾았다고 하면 못 찾은 개수만 알려 주고 한 번 더 찾게 합니다(스스로 점검). 첫 확인 결과로 평가합니다.
   * ===================================================================== */
  // 숫자·자음보다 '한글 글자'를 더 자주 내도록 글자 쌍을 많이 둠(글자로 시각적 주의력 훈련)
  const OD_TIER = [null,
    [['8', '4'], ['ㄱ', 'ㅎ'], ['가', '나'], ['물', '불'], ['사', '자'], ['O', 'X']],
    [['8', '9'], ['ㅂ', 'ㅁ'], ['가', '기'], ['나', '니'], ['고', '구'], ['물', '몰'], ['도', '두'], ['머', '마']],
    [['b', 'd'], ['ㅈ', 'ㅊ'], ['밥', '밤'], ['같', '갈'], ['곰', '공'], ['말', '밀'], ['손', '송'], ['달', '닭'], ['병', '벙']],
    [['ㅓ', 'ㅕ'], ['랑', '량'], ['됩', '됨'], ['꽃', '꽂'], ['읽', '잃'], ['깊', '깁'], ['넋', '넉'], ['왜', '외'], ['쇠', '쇄'], ['협', '헙']]];
  const OD_EXTRA = { '밥': ['밭', '반'], '밤': ['범', '반'], '같': ['갇', '갓'], '갈': ['걸', '골'], '곰': ['곤', '굼'], '공': ['궁', '콩'], '말': ['멀', '맏'], '밀': ['빌', '믿'], '손': ['솜', '순'], '송': ['숭', '종'], '달': ['닳', '덜'], '닭': ['닮', '닥'], '병': ['볍', '평'], '벙': ['빙', '범'], '랑': ['량', '랭'], '량': ['랑', '령'], '됩': ['됨', '됫'], '됨': ['됩', '됭'], '꽃': ['꼿', '꽁'], '꽂': ['꽃', '꼬'], '읽': ['잃', '읾'], '잃': ['읽', '잂'], '깊': ['깁', '깃'], '깁': ['깊', '김'], '넋': ['넉', '넓'], '넉': ['넋', '녁'], '왜': ['외', '웨'], '외': ['왜', '위'], '쇠': ['쇄', '쉬'], '쇄': ['쇠', '쉐'], '협': ['헙', '협'], '헙': ['협', '혐'], '8': ['3', '0', '6'], '9': ['6', '0'], '6': ['5', '0', 'b'], '1': ['7', 'l'], 'b': ['h', 'p'], 'd': ['q', 'o'], 'p': ['b', 'q'], 'q': ['g', 'd'], 'ㅈ': ['ㅅ', 'ㅊ'], 'ㅊ': ['ㅈ', 'ㅎ'], 'M': ['W', 'N'], 'N': ['H', 'M'], 'ㄷ': ['ㄹ', 'ㄴ'], 'ㅌ': ['ㄹ', 'ㄷ'], 'm': ['n', 'r'], 'n': ['h', 'u'], 'ㅓ': ['ㅏ', 'ㅕ'], 'ㅕ': ['ㅑ', 'ㅓ'], 'O': ['D', 'C'], 'Q': ['O', 'G'], 'ㅐ': ['ㅒ', 'ㅖ'], 'ㅔ': ['ㅖ', 'ㅐ'], 'u': ['n', 'v'], 'v': ['y', 'u'], 'ㅂ': ['ㅁ', 'ㅃ'], 'ㅍ': ['ㅂ', 'ㅌ'], 'C': ['O', 'G'], 'G': ['C', 'Q'], '5': ['6', 'S'], '3': ['8', 'B'], '7': ['1', 'T'] };
  // [가로, 세로, 단계, 목표 수 최소, 최대, 비슷한 방해 것 추가]
  const OD = [null, [6, 7, 1, 4, 6, 0], [7, 8, 1, 5, 8, 0], [8, 9, 2, 6, 9, 0], [8, 10, 2, 8, 11, 0], [9, 11, 3, 8, 12, 0], [9, 12, 3, 10, 13, 0], [10, 12, 3, 10, 14, 1], [10, 13, 4, 11, 15, 1], [11, 14, 4, 12, 16, 1], [12, 15, 4, 13, 18, 1]];
  function oddPlay(ctx, cfg) {
    const L = Math.min(10, Math.max(1, ctx.st.level)), [C, Rr, tier, tmin, tmax, extra] = OD[L];
    let [base, target] = pick(cfg.tiers[tier]); if (Math.random() < 0.5 && tier >= 2) [base, target] = [target, base];
    const exPool = extra ? cfg.extraOf(base, target, tier) : [];
    const ex = exPool.length ? pick(exPool) : null;
    const N = C * Rr, nT = between(tmin, tmax);
    const tpos = new Set(distinct(nT, [...Array(N).keys()]));
    const toks = [...Array(N)].map((_, i) => tpos.has(i) ? target : (ex && Math.random() < 0.18 ? ex : base));
    const marked = new Set();
    let retried = false, firstMiss = null, firstFa = 0, done = false;
    const t0 = now();
    const info = h('div', { class: 'od-info' });
    const head = h('div', { class: 'od-head' }, h('div', { class: 'od-target' + (cfg.svg ? ' svg' : '') }, h('small', null, cfg.label), h('b', { html: cfg.render(target) })), info);
    const gridEl = h('div', { class: 'od-grid' + (cfg.svg ? ' svg' : ''), style: `grid-template-columns:repeat(${C},1fr);grid-template-rows:repeat(${Rr},1fr)` });
    const cells = toks.map((tk, i) => { const el = h('button', { class: 'od-c', onpointerdown: tap(() => toggle(i)), html: cfg.render(tk) }); gridEl.append(el); return el; });
    const board = h('div', { class: 'od-board' }, gridEl), wrap = h('div', { class: 'ws-wrap' }, board);
    const btn = h('button', { class: 'btn pri lg wide', onclick: () => submit() }, '다 찾았어요');
    ctx.stage.append(h('div', { class: 'g-col fill od ws' }, h('div', { class: 'ws-side' }, head), wrap, btn));
    fitBoard(ctx, wrap, board, C, Rr, 20);
    const draw = () => { info.innerHTML = `표시한 것 <b>${marked.size}</b>개`; ctx.hud({ score: marked.size }); };
    function toggle(i) { if (done) return; marked.has(i) ? marked.delete(i) : marked.add(i); cells[i].classList.toggle('on', marked.has(i)); ctx.sfx.tap(); draw(); }
    function submit() {
      if (done) return;
      const miss = [...tpos].filter(i => !marked.has(i)), fa = [...marked].filter(i => !tpos.has(i));
      if (firstMiss == null) { firstMiss = miss.length; firstFa = fa.length; }
      if ((miss.length || fa.length) && !retried) {
        retried = true; ctx.fb(false);
        const parts = []; if (miss.length) parts.push(`못 찾은 것 ${miss.length}개`); if (fa.length) parts.push(`잘못 표시 ${fa.length}개`);
        ctx.msg(`${parts.join(', ')}! 한 번 더 찾아봐요`, 1800, 'ws-msg');
        btn.textContent = '이제 다 찾았어요';
        return;
      }
      done = true;
      miss.forEach(i => cells[i].classList.add('miss')); fa.forEach(i => cells[i].classList.add('bad'));
      ctx.fb(!miss.length && !fa.length);
      ctx.later(finish, miss.length || fa.length ? 1600 : 500);
    }
    const cap = cfg.cap || 240;
    ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap), label: `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}` }); if (t >= cap && !done) { retried = true; submit(); } }, 250);
    function finish() {
      const t = Math.round((now() - t0) / 100) / 10, fm = firstMiss || 0;
      const hits = nT - fm, acc = nT ? Math.max(0, (hits - firstFa) / nT) : 0;
      const up = fm === 0 && firstFa === 0 && t <= nT * 4 + N * 0.15, down = fm + firstFa >= 3;
      const delta = adapt(ctx.st, 10, up, down);
      ctx.finish(result({ score: t, label: fm === 0 && firstFa === 0 ? `${t}초 · 한 번에 모두!` : `${t}초`, sub: `${cfg.name(target)} ${nT}개 · 첫 확인에서 못 찾음 ${fm} · 잘못 표시 ${firstFa}`, acc, delta, metrics: { target, base, n: nT, firstMiss: fm, firstFa, retried } }));
    }
    draw();
  }
  const ODD_INIT = g => ({ '7세': 1, '초1': 2, '초2': 3, '초3': 4, '초4': 5, '초5': 6, '초6': 7, '중1+': 8, '중1 이상': 8 })[g] || 1;
  const escH = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const oddfind = {
    id: 'oddfind', name: '다른 글자 찾기', domain: 'ps', icon: '🔎', max: 10, lowerBetter: true, initLevel: ODD_INIT,
    short: '비슷한 글자들 사이에서 목표 글자를 빠짐없이 찾기',
    how: ['위에 나온 <b>찾을 글자</b>를 판에서 <b>모두</b> 찾아 눌러요. 잘못 누르면 한 번 더 눌러 지워요.', '<b>왼쪽 위부터 한 줄씩</b> 차례로 훑어요. 여기저기 보면 빠뜨려요.', '다 찾았으면 <b>“다 찾았어요”</b>. 못 찾은 게 있으면 개수를 알려 주니 한 번 더 찾아요.'],
    tip: '손가락으로 줄을 따라가며 한 칸씩 확인해요. 한 줄이 끝나면 다음 줄 맨 앞으로! 빠르게보다 빠짐없이가 먼저예요.',
    play(ctx) { oddPlay(ctx, { tiers: OD_TIER, extraOf: (b, t) => (OD_EXTRA[b] || []).filter(x => x !== t), render: escH, label: '찾을 글자', name: t => `“${t}”` }); }
  };

  /* =====================================================================
   * 처리속도 5. 나를 찾아줘 — 이어진 글자 속에서 보기 낱말과 똑같은 것만 찾기(비슷한 가짜 낱말 참기)
   * 가짜 낱말은 비슷한 자음·모음으로 한 글자를 바꾸거나(선생님→선샘님), 글자 순서를 바꿔 만듭니다.
   * ===================================================================== */
  const HB = 0xAC00;
  const dec = ch => { const c = ch.charCodeAt(0) - HB; return c < 0 || c > 11171 ? null : [Math.floor(c / 588), Math.floor((c % 588) / 28), c % 28]; };
  const com = (l, v, t) => String.fromCharCode(HB + (l * 21 + v) * 28 + t);
  // 초성 ㄱ0 ㄴ2 ㄷ3 ㄹ5 ㅁ6 ㅂ7 ㅅ9 ㅇ11 ㅈ12 ㅊ14 ㅋ15 ㅌ16 ㅍ17 ㅎ18 / 중성 ㅏ0 ㅐ1 ㅑ2 ㅓ4 ㅔ5 ㅕ6 ㅗ8 ㅜ13 ㅡ18 ㅣ20 / 종성 없음0 ㄴ4 ㄹ8 ㅁ16 ㅇ21
  const SIM_L = { 0: [15], 15: [0], 3: [16, 2], 16: [3], 7: [17, 6], 17: [7], 6: [7], 9: [12], 12: [9, 14], 14: [12], 11: [18], 18: [11], 2: [3], 5: [2] };
  const SIM_V = { 0: [2, 4], 2: [0], 4: [0, 6], 6: [4], 8: [13], 13: [8, 18], 18: [13], 1: [5], 5: [1], 20: [18] };
  const SIM_T = { 0: [4], 4: [0, 21, 16], 16: [21, 4], 21: [16, 4], 8: [0] };
  function similarSyl(ch) {
    const d = dec(ch); if (!d) return null;
    const o = [];
    (SIM_L[d[0]] || []).forEach(l => o.push(com(l, d[1], d[2])));
    (SIM_V[d[1]] || []).forEach(v => o.push(com(d[0], v, d[2])));
    (SIM_T[d[2]] || []).forEach(t => o.push(com(d[0], d[1], t)));
    return o.length ? pick(o) : null;
  }
  function lureOf(w) {
    const r = Math.random();
    if (r < 0.7) for (let t = 0; t < 12; t++) { const i = R(w.length), s = similarSyl(w[i]); if (s && s !== w[i]) return w.slice(0, i) + s + w.slice(i + 1); }
    if (r < 0.88 && w.length >= 2) { const i = R(w.length - 1), a = w.split(''); [a[i], a[i + 1]] = [a[i + 1], a[i]]; const s = a.join(''); if (s !== w) return s; }
    return w.slice(0, -1) + pick(WS_COMMON.filter(c => c !== w[w.length - 1]));
  }
  // [낱말 길이 최소, 최대, 가로, 세로, 정답 수 최소, 최대, 가짜 낱말 수]
  const FM = [null, [2, 2, 8, 3, 2, 3, 2], [2, 3, 9, 3, 2, 4, 3], [2, 3, 10, 4, 3, 4, 4], [3, 3, 10, 4, 3, 5, 5], [3, 3, 11, 5, 3, 5, 6], [3, 4, 12, 5, 4, 6, 7], [3, 4, 12, 6, 4, 6, 8], [3, 4, 13, 6, 4, 7, 9], [3, 5, 14, 6, 5, 7, 10], [3, 5, 14, 7, 5, 8, 12]];
  function fmBuild(L) {
    const [lmin, lmax, C, Rr, omin, omax, nl] = FM[L];
    const all = [...new Set(Object.values(WS_BANK).flat())].filter(w => w.length >= lmin && w.length <= lmax && /^[가-힣]+$/.test(w));
    for (let a = 0; a < 300; a++) {
      const w = Math.random() < 0.4 ? pseudoWord(between(Math.max(2, lmin), Math.min(4, lmax))) : pick(all), N = C * Rr, occ = between(omin, omax), arr = new Array(N).fill(null);
      const put = s => {
        for (let t = 0; t < 200; t++) {
          const st = R(N - s.length + 1);
          let ok = true; for (let j = -1; j <= s.length; j++) { const k = st + j; if (k >= 0 && k < N && arr[k] != null) { ok = false; break; } }
          if (!ok) continue;
          for (let j = 0; j < s.length; j++) arr[st + j] = s[j];
          return true;
        }
        return false;
      };
      let ok = true;
      for (let k = 0; k < occ && ok; k++) ok = put(w);
      if (!ok) continue;
      for (let k = 0; k < nl; k++) { const lw = lureOf(w); if (lw !== w) put(lw); }
      const pool = w.split('').concat(w.split('').map(c => similarSyl(c) || c), WS_COMMON);
      for (let i = 0; i < N; i++) if (arr[i] == null) arr[i] = Math.random() < 0.55 ? pick(pool.slice(0, w.length * 2)) : pick(pool);
      const str = arr.join(''), starts = [];
      for (let i = 0; i + w.length <= N; i++) if (str.substr(i, w.length) === w) starts.push(i);
      if (starts.length === occ && starts.every((s, i) => i === 0 || s >= starts[i - 1] + w.length)) return { w, arr, starts, C, Rr };
    }
    return null;
  }
  const findme = {
    id: 'findme', name: '나를 찾아줘', domain: 'ps', icon: '🎯', max: 10, lowerBetter: false,
    initLevel: g => ({ '7세': 1, '초1': 2, '초2': 3, '초3': 4, '초4': 5, '초5': 6, '초6': 7, '중1+': 8, '중1 이상': 8 })[g] || 1,
    short: '이어진 글자 속에서 보기 낱말과 똑같은 것만 찾기',
    how: ['<b>보기 낱말</b>과 글자 하나까지 <b>똑같은 것</b>만 찾아 눌러요. 낱말 아무 글자나 눌러도 돼요.', '<b>선샘님, 생선님</b>처럼 비슷한 가짜에 속지 마세요. 글자가 줄을 넘어 이어지기도 해요.', '다 찾았으면 <b>“다 찾았어요”</b>. 못 찾은 게 있으면 한 번 더 기회가 있어요. 3번 해요.'],
    tip: '보기 낱말을 속으로 또박또박 읽고, 첫 글자를 찾으면 나머지 글자를 하나씩 맞춰 봐요. 줄 끝에서 다음 줄로 이어지는지도 확인!',
    async play(ctx) {
      const L = Math.min(10, Math.max(1, ctx.st.level)), rounds = L <= 2 ? 2 : 3;
      let tot = 0, firstMissT = 0, faT = 0, retriedAny = false;
      const t0 = now();
      const roundEl = h('small', null), word = h('b', null), info = h('div', { class: 'od-info' });
      const head = h('div', { class: 'od-head' }, h('div', { class: 'od-target fm' }, roundEl, word), info);
      const board = h('div', { class: 'fm-board' }), wrap = h('div', { class: 'ws-wrap' }, board);
      const btn = h('button', { class: 'btn pri lg wide' }, '다 찾았어요');
      ctx.stage.append(h('div', { class: 'g-col fill od ws' }, h('div', { class: 'ws-side' }, head), wrap, btn));
      const cap = 360; let capped = false, curResolve = null;   // 제한 시간: 6분
      ctx.every(() => { const t = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - t / cap) }); if (t >= cap && !capped) { capped = true; if (curResolve) curResolve(); } }, 500);
      for (let r = 0; r < rounds && !capped; r++) {
        let P = null, LL = L; while (!P && LL >= 1) { P = fmBuild(LL); LL--; }
        const { w, arr, starts, C, Rr } = P;
        tot += starts.length;
        roundEl.textContent = `보기 낱말 · ${r + 1}/${rounds}`; word.textContent = w;
        ctx.hud({ label: `${r + 1}/${rounds}` });
        const gridEl = h('div', { class: 'fm-grid', style: `grid-template-columns:repeat(${C},1fr);grid-template-rows:repeat(${Rr},1fr)` });
        const found = new Set();
        const cells = arr.map((ch, i) => { const el = h('button', { class: 'fm-c', onpointerdown: tap(() => hit(i)) }, ch); gridEl.append(el); return el; });
        board.replaceChildren(gridEl);
        fitBoard(ctx, wrap, board, C, Rr, 22);
        let fa = 0, retried = false, firstMiss = null;
        const draw = () => { info.innerHTML = `찾은 낱말 <b>${found.size}</b>개`; };
        const occOf = i => starts.find(s => i >= s && i < s + w.length);
        function hit(i) {
          const s = occOf(i);
          if (s != null) {
            if (found.has(s)) return;
            found.add(s);
            for (let j = 0; j < w.length; j++) cells[s + j].classList.add('got', ...(j === 0 ? ['gs'] : []), ...(j === w.length - 1 ? ['ge'] : []));
            ctx.fb(true); draw();
          } else { fa++; cells[i].classList.remove('no'); void cells[i].offsetWidth; cells[i].classList.add('no'); ctx.fb(false); }
        }
        draw();
        await new Promise(res => {
          curResolve = () => { firstMiss = firstMiss == null ? starts.filter(s => !found.has(s)).length : firstMiss; btn.onclick = null; res(); };
          btn.textContent = '다 찾았어요';
          btn.onclick = () => {
            const miss = starts.filter(s => !found.has(s));
            if (firstMiss == null) firstMiss = miss.length;
            if (miss.length && !retried) { retried = true; retriedAny = true; ctx.fb(false); ctx.msg(`아직 ${miss.length}개 더 있어요! 줄 끝까지 다시 봐요`, 1800, 'ws-msg'); btn.textContent = '이제 다 찾았어요'; return; }
            btn.onclick = null;
            miss.forEach(s => { for (let j = 0; j < w.length; j++) cells[s + j].classList.add('miss'); });
            ctx.later(res, miss.length ? 1500 : 500);
          };
        });
        firstMissT += firstMiss || 0; faT += fa;
      }
      btn.onclick = null;
      const t = Math.round((now() - t0) / 1000), hits = tot - firstMissT;
      const acc = tot ? Math.max(0, (hits - faT) / tot) : 0;
      const delta = adapt(ctx.st, 10, firstMissT === 0 && faT <= 1 && t <= rounds * 45, firstMissT + faT >= 4);
      ctx.finish(result({ score: Math.round(acc * 100), label: `${hits}/${tot}개 한 번에`, sub: `가짜에 속음 ${faT}번 · 다시 찾기 ${retriedAny ? '있음' : '없음'} · ${t}초`, acc, delta, metrics: { total: tot, firstMiss: firstMissT, fa: faT } }));
    }
  };

  /* =====================================================================
   * 실행기능 7. 읽고 정리하기 — 긴 글에서 필요한 정보만 골라 결과물(표·순서·목록)로 정리
   * 실행기능이 약할 때 흔한 실수를 '함정'으로 넣고, 어떤 실수를 했는지 종류별로 기록합니다.
   *  바뀐 정보 놓침 / 관계없는 정보 / 빼라는 것을 넣음 / 순서 혼동 / 빠뜨림
   * 과정: ① 채울 표 먼저 보기 → ② 형광펜 긋기 → ③ 정리하기(글 다시 보기 가능) → ④ 스스로 점검 체크리스트 → 근거와 함께 채점
   * ===================================================================== */
  const hasB = w => { const d = dec(w[w.length - 1]); return d ? d[2] > 0 : /[136780]$/.test(w); };
  const J = (w, a, b) => w + (hasB(w) ? a : b);
  const RO_LABEL = { changed: '바뀐 정보 놓침', irrelevant: '관계없는 정보', not: '빼라는 것을 넣음', order: '순서 혼동', empty: '빠뜨림', wrong: '잘못 고름', missedAdd: '추가된 것 빠뜨림' };
  const RO_EV = ['과학 체험', '숲 체험', '박물관 견학', '줄넘기 대회', '독서 캠프', '요리 교실', '미술관 견학', '물놀이 체험'];
  const RO_DAY = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
  const RO_TIME = ['오전 9시', '오전 10시', '오전 11시', '오후 1시', '오후 2시', '오후 3시'];
  const RO_PLACE = ['강당', '운동장', '도서관', '과학실', '체육관', '시청 광장', '음악실'];
  const RO_ITEM = ['물병', '모자', '필통', '도시락', '실내화', '공책', '우비', '돗자리'];
  const RO_FILL = ['선생님은 즐거운 시간이 될 거라고 말씀하셨습니다.', '점심은 급식실에서 먹습니다.', '궁금한 점은 담임 선생님께 여쭤보세요.', '활동이 끝나면 느낀 점을 한 줄 써 봅니다.', '친구와 사이좋게 참여해 주세요.', '안전을 위해 선생님 말씀을 잘 들어야 합니다.'];
  const others = (arr, not, n) => shuffle(arr.filter(x => !not.includes(x))).slice(0, n);
  function roTable(L) {
    const nF = L <= 2 ? 3 : L <= 4 ? 4 : 5, nTrap = L <= 2 ? 0 : L <= 4 ? 1 : L <= 6 ? 2 : 3, nFill = L <= 2 ? 0 : L <= 5 ? 1 : L <= 8 ? 2 : 4;
    const v = { 행사: pick(RO_EV), 요일: pick(RO_DAY), 시간: pick(RO_TIME), 장소: pick(RO_PLACE), 준비물: pick(RO_ITEM) };
    const fields = ['행사', '요일', '장소', '시간', '준비물'].slice(0, nF);
    const trapKinds = shuffle(['요일변경', '시간변경', '작년장소', '준비물빼기', '다른행사'].filter(k => (k !== '시간변경' || fields.includes('시간')) && (k !== '준비물빼기' || fields.includes('준비물')))).slice(0, nTrap);
    const trapVal = {};   // 필드 → {값: 실수 종류}
    const S = [], ev = {};
    const add = (t, f) => { if (f) ev[f] = S.length; S.push(t); };
    add(`우리 반은 다음 주에 ${J(v.행사, '을', '를')} 합니다.`, '행사');
    if (trapKinds.includes('다른행사')) { const o = others(RO_EV, [v.행사], 1)[0]; trapVal.행사 = { [o]: 'irrelevant' }; S.push(`${J(o, '은', '는')} 다음 달에 할 예정입니다.`); }
    if (trapKinds.includes('요일변경')) { const d0 = others(RO_DAY, [v.요일], 1)[0]; trapVal.요일 = { [d0]: 'changed' }; add(`처음에는 ${d0}에 하기로 했지만, 비 소식 때문에 ${v.요일}로 바뀌었습니다.`, '요일'); }
    else add(`${J(v.행사, '은', '는')} ${v.요일}에 합니다.`, '요일');
    if (fields.includes('시간')) {
      if (trapKinds.includes('시간변경')) { const t0 = others(RO_TIME, [v.시간], 1)[0]; trapVal.시간 = { [t0]: 'changed' }; add(`시작 시간은 ${t0}였는데, 버스 사정으로 ${v.시간}로 바뀌었습니다.`, '시간'); }
      else add(`시작 시간은 ${v.시간}입니다.`, '시간');
    }
    if (trapKinds.includes('작년장소')) { const p0 = others(RO_PLACE, [v.장소], 1)[0]; trapVal.장소 = { [p0]: 'irrelevant' }; add(`작년에는 ${p0}에서 했는데, 올해는 ${v.장소}에서 합니다.`, '장소'); }
    else add(`장소는 ${v.장소}입니다.`, '장소');
    if (fields.includes('준비물')) {
      if (trapKinds.includes('준비물빼기')) { const i0 = others(RO_ITEM, [v.준비물], 1)[0]; trapVal.준비물 = { [i0]: 'not' }; add(`${J(i0, '은', '는')} 학교에서 나눠 주니 가져오지 않아도 됩니다. 대신 ${J(v.준비물, '을', '를')} 꼭 챙기세요.`, '준비물'); }
      else add(`준비물은 ${v.준비물}입니다.`, '준비물');
    }
    // 관계없는 문장 끼워 넣기(근거 문장 순서는 유지)
    const fills = shuffle(RO_FILL).slice(0, nFill).concat(L >= 5 ? [`참가하는 학생은 모두 ${between(18, 29)}명입니다.`] : []);
    const sentences = S.slice();
    fills.forEach(f => { const at = 1 + R(sentences.length); sentences.splice(at, 0, f); });
    const evIdx = {}; fields.forEach(f => { evIdx[f] = sentences.indexOf(S[ev[f]]); });
    const pool = { 행사: RO_EV, 요일: RO_DAY, 시간: RO_TIME, 장소: RO_PLACE, 준비물: RO_ITEM };
    const nOpt = L <= 4 ? 3 : 4;
    const rows = fields.map(f => {
      const traps = Object.keys(trapVal[f] || {});
      const opts = shuffle([v[f], ...traps, ...others(pool[f], [v[f], ...traps], nOpt - 1 - traps.length)]);
      return { label: f, answer: v[f], options: opts, trapOf: trapVal[f] || {}, ev: evIdx[f] };
    });
    return { kind: 'table', title: `[학교 소식] ${v.행사} 안내`, goal: '안내문을 읽고 아래 표를 채워요.', sentences, rows };
  }
  const RO_PROC = {
    '화분에 씨앗 심기': ['화분 바닥에 돌 깔기', '흙을 화분에 담기', '손가락으로 구멍 내기', '씨앗을 넣고 흙 덮기', '물을 흠뻑 주기', '햇빛 드는 곳에 두기'],
    '샌드위치 만들기': ['손 씻기', '빵에 버터 바르기', '양상추 올리기', '햄과 치즈 올리기', '빵으로 덮기', '반으로 자르기'],
    '색 섞기 실험': ['컵 두 개에 물 담기', '한 컵에 빨간 물감 풀기', '다른 컵에 파란 물감 풀기', '두 물을 큰 컵에 섞기', '바뀐 색 관찰하기', '관찰한 것 공책에 적기'],
    '종이비행기 접기': ['종이를 반으로 접었다 펴기', '위 두 모서리를 가운데로 접기', '한 번 더 가운데로 접기', '전체를 반으로 접기', '날개를 양쪽으로 내려 접기', '날개 끝을 살짝 올리기'],
    '책가방 싸기': ['시간표 확인하기', '교과서 챙기기', '공책과 필통 넣기', '숙제 넣기', '준비물 넣기', '가방을 현관에 두기']
  };
  function roOrder(L) {
    const name = pick(Object.keys(RO_PROC)), k = L <= 3 ? 4 : L <= 6 ? 5 : 6, steps = RO_PROC[name].slice(0, k);
    const q = x => `‘${x}’`;
    const rel = [`가장 먼저 ${J(q(steps[0]), '을', '를')} 해요.`];
    for (let i = 1; i < k; i++) {
      const before = L >= 4 && Math.random() < (L >= 7 ? 0.6 : 0.4);
      rel.push(before ? `${J(q(steps[i]), '을', '를')} 하기 전에 ${J(q(steps[i - 1]), '을', '를')} 먼저 해요.` : `${q(steps[i - 1])} 다음에는 ${J(q(steps[i]), '을', '를')} 해요.`);
    }
    rel.push(`마지막은 ${q(steps[k - 1])}예요.`);
    let sentences = rel.slice();
    if (L >= 3) { const head = sentences.shift(); sentences = L >= 6 ? shuffle(rel) : [head, ...shuffle(sentences)]; }
    if (L >= 5) sentences.splice(1 + R(sentences.length), 0, pick(['다 하는 데 10분쯤 걸려요.', '어른과 함께하면 더 안전해요.', '천천히 해도 괜찮아요.']));
    return { kind: 'order', title: `${name} 순서`, goal: '글을 읽고 할 일을 순서대로 놓아요.', sentences, steps, ev: steps.map((st, i) => sentences.findIndex(x => x.includes(`‘${st}’`))) };
  }
  const RO_SHOP = ['사과', '우유', '달걀', '두부', '바나나', '당근', '빵', '요구르트', '감자', '양파'];
  function roList(L) {
    const m = L <= 2 ? 3 : L <= 5 ? 4 : 5, nMod = L <= 2 ? 1 : L <= 4 ? 2 : L <= 7 ? 3 : 4;
    const base = shuffle(RO_SHOP).slice(0, m), qty = {}, final = {}, kind = {}, ev = {};
    base.forEach(x => { qty[x] = between(2, 4); final[x] = qty[x]; });
    const S = [`엄마가 ${base.map(x => `${x} ${qty[x]}개`).join(', ')}를 사 오라고 하셨어요.`];
    base.forEach(x => { ev[x] = 0; });
    const pool = shuffle(base);
    const mods = shuffle(['reduce', 'cancel', 'add', 'more', 'other']).slice(0, nMod);
    let extra = [];
    mods.forEach(md => {
      if (md === 'reduce') { const x = pool.pop(); if (!x) return; final[x] = qty[x] - 1; kind[x] = 'changed'; ev[x] = S.length; S.push(`냉장고를 보니 ${J(x, '이', '가')} 1개 있어서 ${J(x, '은', '는')} ${final[x]}개만 사면 돼요.`); }
      if (md === 'cancel') { const x = pool.pop(); if (!x) return; final[x] = 0; kind[x] = 'not'; ev[x] = S.length; S.push(`${J(x, '은', '는')} 집에 있으니 사지 않아도 돼요.`); }
      if (md === 'more') { const x = pool.pop(); if (!x) return; const k = between(1, 2); final[x] = qty[x] + k; kind[x] = 'changed'; ev[x] = S.length; S.push(`손님이 오셔서 ${J(x, '을', '를')} ${k}개 더 사야 해요.`); }
      if (md === 'add') { const x = others(RO_SHOP, [...base, ...extra], 1)[0]; extra.push(x); final[x] = between(1, 3); kind[x] = 'missedAdd'; ev[x] = S.length; S.push(`가는 길에 ${x} ${final[x]}개도 사 오라고 하셨어요.`); }
      if (md === 'other') { const x = others(RO_SHOP, [...base, ...extra], 1)[0]; extra.push(x); final[x] = 0; kind[x] = 'irrelevant'; ev[x] = S.length; S.push(`옆집은 어제 ${x} ${between(2, 5)}개를 샀대요.`); }
    });
    if (L >= 6) S.splice(1 + R(S.length), 0, pick(['가게는 저녁 6시에 문을 닫아요.', '장바구니를 꼭 챙겨 가요.', '거스름돈은 지갑에 잘 넣어 와요.']));
    const items = [...base, ...extra];
    const evIdx = {}; items.forEach(x => { const sIdx = S.findIndex((t, i) => i > 0 && t.includes(x)); evIdx[x] = sIdx >= 0 ? sIdx : 0; });
    return { kind: 'list', title: '심부름 목록', goal: '글을 다 읽고, 최종으로 사야 할 개수를 정리해요.', sentences: S, items, final, trap: kind, ev: evIdx };
  }
  const readorg = {
    id: 'readorg', name: '읽고 정리하기', domain: 'ef', icon: '📝', max: 10,
    initLevel: g => ({ '7세': 1, '초1': 1, '초2': 2, '초3': 3, '초4': 4, '초5': 5, '초6': 6, '중1+': 7, '중1 이상': 7 })[g] || 1,
    short: '글을 읽고 필요한 정보만 골라 표·순서·목록으로 정리하기',
    how: ['먼저 <b>채울 표(목표)</b>를 보고 글을 읽어요. 무엇을 찾을지 알고 읽으면 덜 헤매요.', '중요한 문장은 눌러서 <b>형광펜</b>을 칠해요. 정리할 때 <b>글을 다시 볼 수 있어요</b>. 기억에 기대지 말고 확인!', '<b>바뀐 정보, 관계없는 정보, 빼라는 것, ‘~전에’</b>를 조심해요. 내기 전에 <b>점검 목록</b>을 꼭 확인해요.'],
    tip: '“처음에는, 바뀌었다, 대신, 하지 않아도, 전에, 작년에” 같은 말에 형광펜을 칠해요. 이런 말 뒤에 진짜 답이 바뀌어요.',
    play(ctx) {
      const L = Math.min(10, Math.max(1, ctx.st.level));
      const kinds = ['table', 'order', 'list'];
      ctx.st.lastKind = kinds[(kinds.indexOf(ctx.st.lastKind) + 1) % 3] || 'table';
      const T = ctx.st.lastKind === 'table' ? roTable(L) : ctx.st.lastKind === 'order' ? roOrder(L) : roList(L);
      const t0 = now(); let phase = 'read';
      const marks = new Set();
      const wrap = h('div', { class: 'ro' });
      ctx.stage.append(wrap);
      const passage = (evHi) => h('div', { class: 'ro-text' }, h('b', { class: 'ro-title' }, T.title),
        T.sentences.map((t, i) => { const el = h('span', { class: 'ro-s' + (marks.has(i) ? ' mk' : '') + (evHi && evHi.has(i) ? ' evd' : ''), onclick: () => { if (phase !== 'read' && phase !== 'org') return; marks.has(i) ? marks.delete(i) : marks.add(i); el.classList.toggle('mk', marks.has(i)); ctx.sfx.tap(); } }, t + ' '); return el; }));
      const goalBox = () => h('div', { class: 'ro-goal' }, h('small', null, '목표'), h('b', null, T.goal),
        T.kind === 'table' ? h('div', { class: 'ro-chips' }, T.rows.map(r => h('span', null, r.label)))
          : T.kind === 'order' ? h('div', { class: 'ro-chips' }, T.steps.map((_, i) => h('span', null, `${i + 1}번째`)))
            : h('div', { class: 'ro-chips' }, h('span', null, '물건'), h('span', null, '최종 개수')));
      // ① 읽기
      function readView() {
        phase = 'read'; ctx.hud({ label: '1 읽기' });
        wrap.replaceChildren(goalBox(), h('p', { class: 'ro-tip' }, '🖍 중요한 문장을 눌러 형광펜을 칠해요'), passage(),
          h('button', { class: 'btn pri lg wide', onclick: orgView }, '다 읽었어요 → 정리하기'));
        wrap.scrollTop = 0;
      }
      // ③ 정리
      const ans = T.kind === 'table' ? {} : T.kind === 'order' ? [] : Object.fromEntries(T.items.map(x => [x, 0]));
      let showText = false;
      function orgView() {
        phase = 'org'; ctx.hud({ label: '2 정리' });
        const body = h('div', { class: 'ro-org' });
        if (T.kind === 'table') {
          T.rows.forEach(r => body.append(h('div', { class: 'ro-row' }, h('b', null, r.label), h('div', { class: 'ro-opts' }, r.options.map(o => h('button', { class: 'ro-opt' + (ans[r.label] === o ? ' on' : ''), onclick: () => { ans[r.label] = o; ctx.sfx.tap(); orgView(); } }, o))))));
        } else if (T.kind === 'order') {
          const slots = h('div', { class: 'ro-slots' }, T.steps.map((_, i) => h('button', { class: 'ro-slot' + (ans[i] ? ' on' : ''), onclick: () => { if (ans[i]) { ans[i] = null; while (ans.length && !ans[ans.length - 1]) ans.pop(); orgView(); } } }, h('i', null, i + 1), ans[i] || '빈칸')));
          if (!T.cards) T.cards = shuffle(T.steps);
          const cards = h('div', { class: 'ro-cards' }, T.cards.map(c => h('button', { class: 'ro-card' + (ans.includes(c) ? ' used' : ''), onclick: () => { if (ans.includes(c)) return; const i = ans.findIndex(x => !x); if (i >= 0) ans[i] = c; else if (ans.length < T.steps.length) ans.push(c); ctx.sfx.tap(); orgView(); } }, c)));
          body.append(h('small', { class: 'muted' }, '카드를 누르면 빈칸에 차례로 들어가요. 칸을 누르면 빠져요.'), slots, cards);
        } else {
          T.items.forEach(x => body.append(h('div', { class: 'ro-row list' }, h('b', null, x), h('div', { class: 'ro-step' }, h('button', { onclick: () => { ans[x] = Math.max(0, ans[x] - 1); orgView(); } }, '−'), h('span', null, `${ans[x]}개`), h('button', { onclick: () => { ans[x] = Math.min(9, ans[x] + 1); orgView(); } }, '+')))));
          body.append(h('small', { class: 'muted' }, '사지 않아도 되는 것은 0개로 두어요.'));
        }
        const filled = T.kind === 'table' ? T.rows.every(r => ans[r.label]) : T.kind === 'order' ? ans.filter(Boolean).length === T.steps.length : true;
        wrap.replaceChildren(
          h('div', { class: 'ro-bar' }, h('b', null, T.title), h('button', { class: 'ws-tool' + (showText ? ' on' : ''), onclick: () => { showText = !showText; if (showText) looks++; orgView(); } }, showText ? '📄 글 접기' : '📄 글 다시 보기')),
          showText ? passage() : null, body,
          h('button', { class: 'btn pri lg wide', onclick: () => { if (!filled) { ctx.msg('빈칸이 남아 있어요', 1100, 'ws-msg'); return; } checkView(); } }, '다 정리했어요 → 점검하기'));
      }
      let looks = 0;
      // ④ 스스로 점검
      const CHECK = { table: ['바뀐 정보(처음에는~, 바뀌었다)를 반영했나요?', '작년·다른 행사처럼 관계없는 정보를 빼고 골랐나요?', '칸마다 글에서 근거 문장을 찾아 확인했나요?'], order: ['‘~하기 전에’는 순서를 거꾸로 말한다는 것을 확인했나요?', '가장 먼저와 마지막을 글에서 다시 확인했나요?', '빠진 단계 없이 모두 놓았나요?'], list: ['줄거나 늘어난 개수를 반영했나요?', '사지 않아도 되는 것은 0개로 했나요?', '추가된 물건과 옆집 이야기를 구별했나요?'] };
      function checkView() {
        phase = 'check'; ctx.hud({ label: '3 점검' });
        const boxes = CHECK[T.kind].map(t => { const c = h('input', { type: 'checkbox', class: 'tg' }); return [t, c]; });
        const go = h('button', { class: 'btn pri lg wide', disabled: '' , onclick: () => grade() }, '제출하기');
        const upd = () => { go.disabled = !boxes.every(([, c]) => c.checked); };
        boxes.forEach(([, c]) => c.addEventListener('change', upd));
        wrap.replaceChildren(h('div', { class: 'ro-goal' }, h('small', null, '내기 전에'), h('b', null, '스스로 점검해요')),
          h('div', { class: 'ro-check' }, boxes.map(([t, c]) => h('label', { class: 'set-row' }, h('span', null, h('b', null, t)), c))),
          h('button', { class: 'btn soft lg wide', onclick: orgView }, '← 다시 고치기'), go);
      }
      // 채점: 칸마다 맞음/실수 종류 + 근거 문장
      let firstGrade = null;
      function grade() {
        phase = 'done';
        const res = [], mistakes = {};
        const bump = k => { mistakes[k] = (mistakes[k] || 0) + 1; };
        if (T.kind === 'table') T.rows.forEach(r => { const a = ans[r.label]; const ok = a === r.answer; const ty = ok ? null : !a ? 'empty' : (r.trapOf[a] || 'wrong'); if (ty) bump(ty); res.push({ label: r.label, got: a || '—', want: r.answer, ok, ty, ev: r.ev }); });
        else if (T.kind === 'order') T.steps.forEach((st, i) => { const a = ans[i]; const ok = a === st; if (!ok) bump(a ? 'order' : 'empty'); res.push({ label: `${i + 1}번째`, got: a || '—', want: st, ok, ty: ok ? null : a ? 'order' : 'empty', ev: T.ev[i] }); });
        else T.items.forEach(x => { const a = ans[x], ok = a === T.final[x]; const ty = ok ? null : (!T.trap[x] && a === 0 ? 'empty' : (T.trap[x] || 'wrong')); if (ty) bump(ty); res.push({ label: x, got: `${a}개`, want: `${T.final[x]}개`, ok, ty, ev: T.ev[x] }); });
        const okN = res.filter(r => r.ok).length;
        if (!firstGrade) firstGrade = { okN, mistakes };
        const evHi = new Set(res.filter(r => !r.ok).map(r => r.ev).filter(i => i >= 0));
        ctx.fb(okN === res.length);
        const keyEv = new Set(res.map(r => r.ev).filter(i => i >= 0)), markedKey = [...keyEv].filter(i => marks.has(i)).length;
        wrap.replaceChildren(
          h('div', { class: 'ro-goal ' + (okN === res.length ? 'ok' : '') }, h('small', null, '결과'), h('b', null, `${res.length}칸 중 ${okN}칸 정답`)),
          h('div', { class: 'ro-res' }, res.map(r => h('div', { class: 'ro-rr' + (r.ok ? ' ok' : ' no') }, h('b', null, r.label), h('span', null, r.ok ? `✓ ${r.got}` : `✗ ${r.got} → ${r.want}`), r.ty ? h('em', null, RO_LABEL[r.ty]) : null))),
          evHi.size ? h('p', { class: 'ro-tip' }, '노란 칸이 답의 근거 문장이에요. 다시 읽어 봐요.') : null,
          evHi.size ? passage(evHi) : null,
          h('p', { class: 'fine' }, `형광펜: 근거 문장 ${keyEv.size}개 중 ${markedKey}개 표시 · 글 다시 보기 ${looks}번`),
          h('button', { class: 'btn pri lg wide', onclick: () => finish(markedKey, keyEv.size) }, '결과 보기'));
        wrap.scrollTop = 0;
      }
      function finish(markedKey, keyN) {
        const t = Math.round((now() - t0) / 1000), N = T.kind === 'table' ? T.rows.length : T.kind === 'order' ? T.steps.length : T.items.length;
        const { okN, mistakes } = firstGrade, acc = okN / N;
        const delta = adapt(ctx.st, 10, okN === N, acc < 0.5);
        const mtxt = Object.entries(mistakes).map(([k, n]) => `${RO_LABEL[k]} ${n}`).join(', ');
        ctx.finish(result({ score: Math.round(acc * 100), label: `${okN}/${N}칸 정답`, sub: `${T.title}` + (mtxt ? ` · ${mtxt}` : ' · 실수 없음') + ` · ${t}초`, acc, delta, metrics: { kind: T.kind, n: N, ok: okN, mistakes, marked: markedKey, keyN, looks } }));
      }
      const cap = 900;
      ctx.every(() => { const tt = (now() - t0) / 1000; ctx.hud({ frac: Math.max(0, 1 - tt / cap) }); }, 1000);
      readView();
    }
  };

  const list = [symbol, coding, compare, oddfind, findme, digits, grid, nback, wsmulti, stroop, switcher, gonogo, trail, hanoi, tiles, wordsearch, readorg];
  const byId = {}; list.forEach(g => { byId[g.id] = g; });
  return { list, byId, DOMAINS: { ps: { name: '처리속도', color: 'var(--ps)', desc: '보고 판단하고 손으로 반응하는 속도' }, wm: { name: '작업기억', color: 'var(--wm)', desc: '머릿속에 잠깐 담아 두고 바꾸는 힘' }, ef: { name: '실행기능', color: 'var(--ef)', desc: '참기·규칙 바꾸기·계획하기' } }, symSVG, h };
})();
