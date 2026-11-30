/* MINIME 시작 안내 — 상황(참석 / 불참)에 따라 달라지는 안내 카드 + 개인정보 수집·이용 동의.
   - 그림은 4조 멀티모달 보고서의 캐릭터 규칙을 SVG로 다시 그렸다
     (사용자 = 진한 파랑, 팀원 = 연보라·하늘색, 미니미 = 같은 파랑이지만 반투명 + 점선 테두리로 'AI'임을 구분)
   - 동의 화면은 10주차 근거 설계 보고서 5-2 시안: 제15조 제2항 고지사항 4가지 + 제22조 제1항 항목별 동의
   app.js보다 먼저 로드되고, app.js가 window.MMGuide(ctx)를 한 번 부른다. 사용자 입력은 textContent로만 넣는다. */
'use strict';
window.MMGuide = function (ctx) {
  const { $, h: h0, fill: fill0, icon, toast, api, openModal, closeModal, store } = ctx;
  const flat = kids => kids.flat(6).filter(k => k != null && k !== false);
  const h = (t, p, ...k) => h0(t, p, ...flat(k));
  const fill = (el, ...k) => fill0(el, ...flat(k));
  const NS = 'http://www.w3.org/2000/svg';

  // ================================================================ 캐릭터 (SVG)
  let uidSeq = 0;
  function svg(tag, attrs = {}, kids = []) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
    [].concat(kids).filter(Boolean).forEach(c => el.append(typeof c === 'string' ? document.createTextNode(c) : c));
    return el;
  }
  const PALETTE = {
    me: ['#5b84ff', '#2f55e4', '#1e3bb8'],        // 사용자: 진한 파랑
    lav: ['#cbbcff', '#9f86f0', '#7b5fd6'],       // 팀원: 연보라
    sky: ['#bfe0ff', '#86bdf3', '#5a97d6'],       // 팀원: 하늘색
  };
  function grad(defs, colors) {
    const id = `mmg${++uidSeq}`;
    defs.append(svg('radialGradient', { id, cx: '35%', cy: '28%', r: '80%' }, [
      svg('stop', { offset: '0%', 'stop-color': '#ffffff', 'stop-opacity': '0.9' }),
      svg('stop', { offset: '22%', 'stop-color': colors[0] }),
      svg('stop', { offset: '70%', 'stop-color': colors[1] }),
      svg('stop', { offset: '100%', 'stop-color': colors[2] }),
    ]));
    return `url(#${id})`;
  }
  /** 말랑한 젤리 캐릭터. kind: me | lav | sky | mini(반투명 + 점선 = AI). face: dot | happy | worry */
  function blob(defs, x, y, s, kind = 'me', { face = 'dot', arm = '', look = 0 } = {}) {
    const mini = kind === 'mini';
    const fillUrl = grad(defs, PALETTE[mini ? 'me' : kind]);
    const g = svg('g', { transform: `translate(${x} ${y}) scale(${s})` });
    g.append(svg('ellipse', { cx: 0, cy: 46, rx: 34, ry: 6, fill: 'rgba(40,40,110,.12)' }));
    const body = 'M-34 30 C-38 -8 -26 -40 0 -40 C26 -40 38 -8 34 30 C33 42 20 46 0 46 C-20 46 -33 42 -34 30 Z';
    if (arm === 'wave' || arm === 'both') g.append(svg('ellipse', { cx: 33, cy: 2, rx: 9, ry: 13, fill: fillUrl, transform: 'rotate(-38 33 2)', opacity: mini ? 0.7 : 1 }));
    if (arm === 'hold' || arm === 'both') g.append(svg('ellipse', { cx: -33, cy: 12, rx: 9, ry: 12, fill: fillUrl, transform: 'rotate(30 -33 12)', opacity: mini ? 0.7 : 1 }));
    g.append(svg('path', { d: body, fill: fillUrl, opacity: mini ? 0.62 : 1 }));
    if (mini) {
      g.append(svg('path', { d: body, fill: 'none', stroke: '#2f55e4', 'stroke-width': 2.2, 'stroke-dasharray': '5 4', 'stroke-linecap': 'round' }));
      g.append(svg('path', { d: 'M27 -44 l2.4 5 5 2.4 -5 2.4 -2.4 5 -2.4 -5 -5 -2.4 5 -2.4z', fill: '#7b8cff' }));
    }
    g.append(svg('ellipse', { cx: -14, cy: -22, rx: 9, ry: 5, fill: '#ffffff', opacity: 0.45, transform: 'rotate(-25 -14 -22)' }));
    const ex = look * 4;
    const ink = mini ? '#1d2a6b' : '#141a3a';
    if (face === 'happy') {
      g.append(svg('path', { d: `M${-13 + ex} -8 q5 -6 10 0 M${4 + ex} -8 q5 -6 10 0`, stroke: ink, 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }));
    } else {
      g.append(svg('ellipse', { cx: -8 + ex, cy: -8, rx: 3.6, ry: 5.4, fill: ink }));
      g.append(svg('ellipse', { cx: 9 + ex, cy: -8, rx: 3.6, ry: 5.4, fill: ink }));
    }
    if (face === 'happy') g.append(svg('path', { d: `M${-5 + ex} 4 q5 5 10 0`, stroke: ink, 'stroke-width': 2.6, fill: 'none', 'stroke-linecap': 'round' }));
    if (face === 'worry') g.append(svg('path', { d: `M${-4 + ex} 8 q4 -3 8 0`, stroke: ink, 'stroke-width': 2.4, fill: 'none', 'stroke-linecap': 'round' }));
    return g;
  }
  function table(x, y, w = 150) {
    return svg('g', {}, [
      svg('rect', { x: x - 6, y: y + 8, width: 12, height: 40, rx: 4, fill: '#d9dcef' }),
      svg('ellipse', { cx: x, cy: y + 48, rx: 30, ry: 6, fill: 'rgba(40,40,110,.08)' }),
      svg('ellipse', { cx: x, cy: y + 4, rx: w / 2, ry: w / 7.5, fill: '#e8eaf6' }),
      svg('ellipse', { cx: x, cy: y, rx: w / 2, ry: w / 7.5, fill: '#ffffff', stroke: '#e3e5f3' }),
    ]);
  }
  function chair(x, y, empty = false) {
    return svg('g', { transform: `translate(${x} ${y})` }, [
      svg('rect', { x: -26, y: -40, width: 52, height: 50, rx: 18, fill: '#fbfbff', stroke: '#e3e5f3' }),
      svg('rect', { x: -30, y: 4, width: 60, height: 18, rx: 9, fill: '#ffffff', stroke: '#e3e5f3' }),
      svg('path', { d: 'M-20 22 l-4 18 M20 22 l4 18', stroke: '#d9b48c', 'stroke-width': 4, 'stroke-linecap': 'round' }),
      empty ? svg('path', { d: 'M-16 -2 C-18 -24 -10 -36 0 -36 C10 -36 18 -24 16 -2', fill: 'none', stroke: '#6b78ff', 'stroke-width': 2.2, 'stroke-dasharray': '4 4', 'stroke-linecap': 'round' }) : null,
    ]);
  }
  function card(x, y, w, hgt, rot = 0, kids = []) {
    return svg('g', { transform: `translate(${x} ${y}) rotate(${rot})` }, [
      svg('rect', { x: 0, y: 3, width: w, height: hgt, rx: 12, fill: 'rgba(60,60,140,.10)' }),
      svg('rect', { x: 0, y: 0, width: w, height: hgt, rx: 12, fill: '#ffffff', stroke: '#e3e5f3' }), ...kids]);
  }
  const lines = (x, y, n, w, gap = 12, color = '#dfe3f6') => Array.from({ length: n }, (_, i) =>
    svg('rect', { x, y: y + i * gap, width: i === n - 1 ? w * 0.6 : w, height: 5, rx: 2.5, fill: color }));
  const text = (x, y, t, size = 12, weight = 700, color = '#2b3170', anchor = 'start') =>
    svg('text', { x, y, 'font-size': size, 'font-weight': weight, fill: color, 'text-anchor': anchor, 'font-family': 'inherit' }, [t]);
  const check = (x, y, r = 9, color = '#22a06b') => svg('g', {}, [svg('circle', { cx: x, cy: y, r, fill: color }),
    svg('path', { d: `M${x - r * 0.45} ${y} l${r * 0.32} ${r * 0.34} ${r * 0.55} -${r * 0.62}`, stroke: '#fff', 'stroke-width': 2.4, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })]);
  const sparks = (x, y, color = '#6b78ff') => svg('g', { stroke: color, 'stroke-width': 4, 'stroke-linecap': 'round' }, [
    svg('path', { d: `M${x} ${y} l-6 -10` }), svg('path', { d: `M${x + 12} ${y - 4} l2 -12` }), svg('path', { d: `M${x + 22} ${y + 4} l9 -7` })]);

  function scene(n) {
    const root = svg('svg', { viewBox: '0 0 400 300', class: 'ob-illus', role: 'img' });
    const defs = svg('defs');
    root.append(defs);
    root.append(svg('ellipse', { cx: 210, cy: 158, rx: 182, ry: 132, fill: 'url(#obBg)' }));
    defs.append(svg('radialGradient', { id: 'obBg' }, [svg('stop', { offset: '0%', 'stop-color': '#eef0ff' }), svg('stop', { offset: '100%', 'stop-color': '#eef0ff', 'stop-opacity': '0' })]));
    const add = (...els) => els.forEach(e => root.append(e));
    if (n === 0) {
      root.setAttribute('aria-label', '팀원 둘이 탁자에 앉아 있고 빈 의자 두 개에는 점선 실루엣이 있어요. 달력에는 X 표시가 있어요.');
      add(chair(118, 172), chair(286, 172));
      add(blob(defs, 124, 142, 0.9, 'lav', { face: 'happy' }), blob(defs, 280, 142, 0.9, 'sky', { face: 'dot', look: -1 }));
      add(table(202, 196, 176));
      add(chair(150, 262, true), chair(254, 262, true));                 // 비어 있는 두 자리: 점선 실루엣 = 있어야 할 사람
      add(card(296, 26, 76, 66, 8, [svg('rect', { x: 0, y: 0, width: 76, height: 18, rx: 9, fill: '#c8ccf6' }),
        ...[0, 1, 2].flatMap(r => [0, 1, 2].map(c => svg('rect', { x: 10 + c * 20, y: 26 + r * 12, width: 14, height: 7, rx: 2, fill: '#eceefa' }))),
        svg('circle', { cx: 60, cy: 52, r: 12, fill: '#ff6b7a' }), svg('path', { d: 'M54 46 l12 12 M66 46 l-12 12', stroke: '#fff', 'stroke-width': 3, 'stroke-linecap': 'round' })]));
      add(sparks(282, 36, '#ff8a95'));
    } else if (n === 1) {
      root.setAttribute('aria-label', '자료 문서에서 화살표를 따라 체크 표시가 된 입장 카드가 만들어지고, 파란 캐릭터가 카드를 들고 있어요.');
      add(card(30, 56, 112, 136, -8, [text(18, 30, '내 자료', 16, 800, '#4b5bd6'), ...lines(18, 46, 6, 76)]));
      add(card(70, 112, 104, 118, 5, [text(16, 28, '메모·채팅', 13, 800, '#7b5fd6'), ...lines(16, 44, 5, 70, 12, '#e6e1fb')]));
      add(svg('path', { d: 'M160 248 C196 278 236 262 246 226', fill: 'none', stroke: '#8f9bff', 'stroke-width': 10, 'stroke-linecap': 'round' }),
        svg('path', { d: 'M234 228 l13 -16 10 18z', fill: '#8f9bff' }));
      add(blob(defs, 340, 206, 1.0, 'me', { face: 'happy', arm: 'hold' }));
      add(card(196, 108, 124, 96, -4, [text(14, 24, '입장 카드', 13, 800, '#2b3170'),
        check(22, 44, 8), ...lines(36, 41, 1, 66), check(22, 64, 8), ...lines(36, 61, 1, 60), svg('rect', { x: 36, y: 74, width: 40, height: 5, rx: 2.5, fill: '#dfe3f6' })]));
      add(sparks(330, 120));
    } else if (n === 2) {
      root.setAttribute('aria-label', '반투명한 미니미가 팀원들과 같은 크기로 탁자에 앉아 말하고, 말풍선 아래에 근거 자료 7쪽 칩이 붙어 있어요.');
      add(table(206, 212, 190));
      add(blob(defs, 300, 176, 0.9, 'lav', { face: 'happy', look: -1 }), blob(defs, 210, 186, 0.82, 'sky', { face: 'dot' }));
      add(blob(defs, 112, 172, 1.0, 'mini', { face: 'happy', arm: 'wave', look: 1 }));
      add(card(36, 26, 168, 70, 0, [...lines(16, 18, 3, 120, 13, '#b9c6ff'), svg('rect', { x: 14, y: 50, width: 96, height: 14, rx: 7, fill: '#eef0ff' }),
        svg('circle', { cx: 24, cy: 57, r: 4, fill: '#6b78ff' }), text(32, 61, '근거: 자료 p.7', 9.5, 700, '#3d4ab8')]));
      add(svg('path', { d: 'M108 96 l8 18 8 -18z', fill: '#ffffff' }));
      add(card(290, 30, 82, 96, 6, [text(10, 20, '자료 p.7', 11, 800, '#4b5bd6'), ...lines(10, 32, 2, 58), svg('rect', { x: 8, y: 54, width: 66, height: 9, rx: 3, fill: '#ffe69a' }), ...lines(10, 74, 1, 58)]));
      add(svg('path', { d: 'M204 66 C240 70 260 84 294 90', fill: 'none', stroke: '#8f9bff', 'stroke-width': 2, 'stroke-dasharray': '4 4' }));
    } else if (n === 3) {
      root.setAttribute('aria-label', '반투명한 미니미가 물음표 메모를 들고 있고, 말풍선에 이 부분은 본인에게 확인이 필요해요라고 쓰여 있어요.');
      add(blob(defs, 160, 176, 1.25, 'mini', { face: 'worry', arm: 'hold' }));
      add(card(104, 182, 58, 50, -10, [text(29, 38, '?', 30, 800, '#6b78ff', 'middle')]));
      add(card(196, 30, 176, 74, 0, [text(88, 32, '이 부분은 본인에게', 12.5, 700, '#2b3170', 'middle'), text(88, 52, '확인이 필요해요.', 12.5, 700, '#2b3170', 'middle')]));
      add(svg('path', { d: 'M214 102 l-14 18 26 -14z', fill: '#ffffff' }));
      add(card(278, 132, 92, 104, 6, [svg('rect', { x: 30, y: -6, width: 32, height: 12, rx: 4, fill: '#ffd36b' }),
        text(12, 26, '남긴 질문', 11, 800, '#7a5a00'), ...[0, 1, 2].flatMap(i => [svg('rect', { x: 12, y: 38 + i * 20, width: 10, height: 10, rx: 3, fill: i === 0 ? '#ffd36b' : '#eef0fa' }), ...lines(28, 40 + i * 20, 1, 50)])]));
      add(sparks(110, 92));
    } else {
      root.setAttribute('aria-label', '사용자 캐릭터가 노트북에서 직접 체크하고, 회의 요약 창에 확정된 내용, 보류된 결정, 남겨둔 질문이 나뉘어 있어요.');
      add(card(196, 26, 178, 150, 0, [text(18, 28, '회의 요약', 14, 800, '#2b3170'),
        ...[['#22a06b', '확정된 내용'], ['#f0a020', '보류된 결정'], ['#7b6cf6', '남겨둔 질문']].flatMap(([c, t], i) => [
          svg('rect', { x: 12, y: 42 + i * 34, width: 154, height: 28, rx: 14, fill: '#f6f7ff' }),
          svg('circle', { cx: 28, cy: 56 + i * 34, r: 8, fill: c }), text(44, 60 + i * 34, t, 11.5, 700, '#2b3170')])]));
      add(blob(defs, 150, 194, 1.1, 'me', { face: 'happy', arm: 'hold' }));
      add(svg('g', { transform: 'translate(176 206) rotate(-8)' }, [
        svg('rect', { x: 0, y: 0, width: 84, height: 54, rx: 8, fill: '#8d93a8' }), svg('rect', { x: 6, y: 6, width: 72, height: 42, rx: 5, fill: '#dfe3f0' }),
        svg('rect', { x: -8, y: 52, width: 100, height: 10, rx: 5, fill: '#b5bacb' }), check(42, 27, 12)]));
      add(sparks(70, 116));
    }
    return root;
  }

  // ================================================================ 시작 안내 (13주차: 상황에 맞춰 달라지는 안내)
  // 처음에 '참석해요 / 못 가요'를 고르면 그 상황에 필요한 안내 3장만 보여 준다. 카드마다 도움말(예시 · 판단 기준 · 다음 행동)을 펼쳐 볼 수 있다.
  // 문구는 생성형 AI 초안을 팀이 검토해 고쳤다 (docs/09-13주차-맞춤-안내.md).
  const MODES = {
    attend: {
      label: '회의에 참석해요', short: '참석', icon: 'users',
      desc: '미니미가 한 말을 확인하고 결정을 남기는 방법',
      cta: '회의방 들어가기',
      cards: [
        { scene: 2, title: ['미니미 말은', '출처부터 확인해요'],
          body: ['불참한 팀원 자리에는 그 사람의 미니미가 앉아요. 미니미가 한 말에는 AI 표시가 붙어서 사람 말과 구분돼요.',
            '미니미 말에서 밑줄 친 문장을 누르면 근거가 된 입장 카드나 자료 원문이 보여요.'],
          chips: [['mini', 'AI 발언은 따로 표시'], ['doc', '밑줄을 누르면 근거']],
          help: [['예시', '“1차 출시는 3개 기능으로 진행해야 한다”의 밑줄을 누르면 민수가 확인한 입장 카드가 열려요.'],
            ['판단 기준', '팀원이 한 말이 자료와 맞는지 궁금하면 그 말을 누르고 2차 검증을 맡겨요.'],
            ['다음 행동', '회의방에 들어가면 미니미 말에서 밑줄 친 문장을 하나 눌러 보세요.']] },
        { scene: 3, title: ['물어봐도 되지만', '모르면 모른다고 해요'],
          body: ['“민수 미니미, 이건 어떻게 생각해?”처럼 이름을 불러 물어볼 수 있어요.',
            '자료에 없는 내용이면 미니미는 답을 지어내지 않고 본인 확인이 필요하다고 말해요. 그 질문은 불참한 팀원에게 남아요.'],
          chips: [['msg', '이름 불러 질문'], ['help', '근거 없으면 답 보류']],
          help: [['예시', '“민수 미니미, 중간발표를 금요일로 바꿔도 괜찮아?” → “이 부분은 민수 님께 확인이 필요해요.”'],
            ['판단 기준', '확인 필요가 나온 안건은 그 자리에서 확정하지 않는 편이 안전해요.'],
            ['다음 행동', '급한 질문이면 불참한 팀원에게 따로 연락하세요.']] },
        { scene: 4, title: ['불참자와 관련된 결정은', '보류로 남아요'],
          body: ['“3개 기능으로 가자”처럼 결정하는 말을 하면 결정 기록이 생겨요.',
            '불참한 팀원이 입장이나 자료를 남긴 안건이면 결정이 보류로 기록되고, 그 팀원이 돌아와 승인해야 확정돼요.'],
          chips: [['clock', '불참자 입장이 있으면 보류'], ['check', '본인 승인 후 확정']],
          help: [['예시', '“그럼 1차 출시는 3개 기능으로 가자.” → 결정 보류 (민수 확인 전)'],
            ['판단 기준', '불참한 팀원의 입장이나 자료가 없는 안건은 바로 확정돼요.'],
            ['다음 행동', '회의가 끝나면 회의록에서 보류된 결정을 확인하세요.']] },
      ],
    },
    away: {
      label: '이번 회의는 못 가요', short: '불참', icon: 'mini',
      desc: '내 미니미를 준비해서 대신 보내는 방법',
      cta: '내 미니미 준비하기',
      cards: [
        { scene: 1, title: ['회의 전에', '내 입장을 남겨요'],
          body: ['보고서나 제안서가 있으면 올려요. AI가 읽고 입장 카드 초안을 만들어요.',
            '자료가 없으면 빠른 입장 체크에서 안건별로 내 선택만 골라도 돼요. 내가 확인한 카드만 미니미가 쓸 수 있어요.'],
          chips: [['upload', '자료 올리기'], ['bolt', '빠른 입장 체크'], ['check', '내가 확인한 것만']],
          help: [['예시', '예산안에서 “B안”을 고르고 양보 못 하는 조건에 “20만 원 이하”라고 적어요.'],
            ['판단 기준', '직접 쓴 자료가 있으면 자료 올리기, 없으면 빠른 입장 체크를 고르세요.'],
            ['다음 행동', '회의방에 들어가 내 미니미 준비를 여세요.']] },
        { scene: 2, title: ['자리 비움을 켜면', '미니미가 대신 가요'],
          body: ['준비가 끝나면 자리 비움을 켜요. 그때부터 미니미가 내 자리에서 회의에 참여해요.',
            '미니미는 내가 확인한 입장과 자료에 있는 내용만 말해요. 마감일이나 역할 분담처럼 약속이 필요한 일은 대신 정하지 않아요.'],
          chips: [['mini', '확인된 입장만 발언'], ['shield', '약속은 대신 안 해요']],
          help: [['예시', '자료에 없는 질문을 받으면 “본인에게 확인이 필요해요”라고 하고 질문을 남겨 둬요.'],
            ['판단 기준', '양보할 수 없는 조건이 있으면 입장을 만들 때 “양보 못 하는 조건” 칸에 적어 두세요.'],
            ['다음 행동', '꼭 전할 말이 있으면 전달 메모로 남기세요. 미니미가 고치지 않고 그대로 전해요.']] },
        { scene: 4, title: ['돌아와서', '내가 확인하고 결정해요'],
          body: ['회의방에 돌아와 자리 비움을 끄면 “내가 빠진 사이”가 열려요. 미니미가 한 말, 남은 질문, 보류된 결정이 모여 있어요.',
            '미니미 발언은 맞아요 또는 달라요로 확인하고, 보류된 결정은 승인하거나 이의를 남겨요.'],
          chips: [['eye', '미니미가 한 말 확인'], ['check', '보류된 결정에 승인 또는 이의']],
          help: [['예시', '“금요일로 바꿔도 괜찮아?”라는 질문이 남아 있으면 “목요일까지만 가능해”처럼 답해요.'],
            ['판단 기준', '내 생각과 다른 발언은 달라요를 누르고 한 줄로 바로잡으세요. 회의방에도 알려져요.'],
            ['다음 행동', '남은 질문에 답하면 다음 회의부터 미니미가 그 답을 근거로 써요.']] },
      ],
    },
  };
  const MODE_KEY = 'minime.guideMode';
  const getMode = () => { const m = store.get(MODE_KEY); return MODES[m] ? m : null; };
  function setMode(m) {
    if (!MODES[m]) return;
    store.set(MODE_KEY, m);
    document.dispatchEvent(new CustomEvent('minime:guide-mode', { detail: m }));
  }

  // ================================================================ 화면 미리보기 (안내 카드 오른쪽)
  // 도형 캐릭터 그림 대신 실제 회의방 화면을 줄여서 보여 준다. 어디를 보고 무엇을 누르는지가 바로 보이게.
  const MASCOT = '/static/brand/icon-512.png';
  const pv = {
    wrap: (label, ...kids) => h('div', { class: 'pv', 'aria-hidden': 'true' }, h('div', { class: 'pv-bar' }, h('span', { class: 'pv-dot' }), label), h('div', { class: 'pv-body' }, kids)),
    me: text => h('div', { class: 'pv-row me' }, h('div', { class: 'pv-bubble', text })),
    mini: (kids, { tag = '', dim = false } = {}) => h('div', { class: 'pv-row' },
      h('img', { class: 'pv-av', src: MASCOT, alt: '' }),
      h('div', { class: 'pv-col' },
        h('div', { class: 'pv-who' }, '민수 미니미', h('span', { class: 'pv-tag', text: 'AI' }), tag ? h('span', { class: 'pv-tag soft', text: tag }) : null),
        h('div', { class: `pv-bubble mini${dim ? ' dim' : ''}` }, kids))),
    note: (ic, text, cls = '') => h('div', { class: `pv-note ${cls}` }, icon(ic, 'xs'), text),
    seat: (name, sub, { mini = false, on = false } = {}) => h('div', { class: `pv-seat${mini ? ' mini' : ''}` },
      mini ? h('img', { class: 'pv-av', src: MASCOT, alt: '' }) : h('span', { class: 'pv-av txt', text: name[0] }),
      h('div', { class: 'pv-col' }, h('b', { text: name }), h('span', { text: sub })),
      on ? h('span', { class: 'pv-live' }) : null),
    btns: (...labels) => h('span', { class: 'pv-btns' }, labels.map((t, i) => h('span', { class: `pv-btn${i === 0 ? ' on' : ''}`, text: t }))),
  };
  const PREVIEWS = {
    pick: () => pv.wrap('오늘 회의방',
      pv.seat('지연', '참석 중', { on: true }), pv.seat('도윤', '참석 중', { on: true }),
      pv.seat('민수', '미니미가 대신 참석', { mini: true })),
    attend: [
      () => pv.wrap('회의방',
        pv.me('민수 미니미, 1차 출시는 어떻게 하자는 의견이야?'),
        pv.mini([h('span', { class: 'pv-src', text: '1차 출시는 3개 기능으로 진행해야 한다고 생각해요.' })]),
        h('div', { class: 'pv-pop' }, h('b', { text: '입장 카드' }), h('span', { text: '민수가 확인한 입장이에요. 1차 출시는 3개 기능으로 진행…' })),
        pv.note('doc', '밑줄 친 문장을 누르면 근거가 열려요', 'hint')),
      () => pv.wrap('회의방',
        pv.me('민수 미니미, 중간발표를 금요일로 바꿔도 괜찮아?'),
        pv.mini(['이 부분은 민수 님께 확인이 필요해요.'], { tag: '확인 필요', dim: true }),
        pv.note('help', '질문은 민수에게 남겨 뒀어요')),
      () => pv.wrap('회의방',
        pv.me('그럼 1차 출시는 3개 기능으로 가자.'),
        h('div', { class: 'pv-dec hold' }, icon('clock', 'xs'), h('b', { text: '결정 보류' }), '민수 확인 전'),
        h('div', { class: 'pv-arrow' }, '민수가 돌아와 승인하면'),
        h('div', { class: 'pv-dec ok' }, icon('check', 'xs'), h('b', { text: '결정 확정' }), '민수 승인')),
    ],
    away: [
      () => pv.wrap('내 미니미 준비',
        h('div', { class: 'pv-q' }, h('b', { text: '1차 출시 기능 범위' }), pv.btns('3개 기능', '5개 기능', '아직 모름')),
        h('div', { class: 'pv-q' }, h('b', { text: '예산안' }), pv.btns('B안', 'A안', '아직 모름')),
        pv.note('check', '내가 확인한 입장만 미니미가 써요', 'ok')),
      () => pv.wrap('오늘 회의방',
        pv.seat('지연', '참석 중', { on: true }), pv.seat('도윤', '참석 중', { on: true }),
        pv.seat('나', '미니미가 대신 참석', { mini: true }),
        h('div', { class: 'pv-toggle' }, '자리 비움', h('span', { class: 'pv-sw' }))),
      () => pv.wrap('내가 빠진 사이',
        h('div', { class: 'pv-line' }, h('span', { text: '미니미가 한 말 1개' }), pv.btns('맞아요', '달라요')),
        h('div', { class: 'pv-line' }, h('span', { text: '보류된 결정 1개' }), pv.btns('승인', '이의')),
        h('div', { class: 'pv-line' }, h('span', { text: '남은 질문 1개' }), pv.btns('답하기'))),
    ],
  };

  let OB = null;
  /** mode가 없으면 상황 선택부터, 있으면 그 상황의 안내 카드부터 연다. */
  function openOnboarding({ mode = null, pick = false, onFinish = null } = {}) {
    let el = $('#onboarding');
    if (!el) { el = h('div', { id: 'onboarding', class: 'ob', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'MINIME 시작 안내' }); document.body.append(el); }
    const m = pick ? null : (MODES[mode] ? mode : getMode());
    OB = { mode: m, i: 0, help: false, onFinish, el, prevFocus: document.activeElement };
    el.hidden = false;
    document.body.classList.add('ob-open');
    renderOb();
    document.addEventListener('keydown', onObKey, true);
    let sx = null;
    el.ontouchstart = e => { sx = e.touches[0].clientX; };
    el.ontouchend = e => {                      // 밀어서 넘기기. 마지막 카드에서 밀어도 안내가 끝나지는 않는다
      if (sx == null || !OB || !OB.mode) return;
      const dx = e.changedTouches[0].clientX - sx; sx = null;
      if (Math.abs(dx) <= 50) return;
      if (dx < 0 && OB.i === MODES[OB.mode].cards.length - 1) return;
      go(dx < 0 ? 1 : -1);
    };
  }
  // 안내가 열려 있는 동안에는 어디를 눌렀든 키보드가 듣는다. Tab은 안내 안에서만 돈다.
  function onObKey(e) {
    if (!OB) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
    if (e.key === 'ArrowRight' && OB.mode) { e.preventDefault(); go(1); return; }
    if (e.key === 'ArrowLeft' && OB.mode) { e.preventDefault(); go(-1); return; }
    if (e.key !== 'Tab') return;
    const items = [...OB.el.querySelectorAll('button:not([disabled])')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === items.length - 1)) {
      e.preventDefault();
      items[e.shiftKey ? items.length - 1 : 0].focus();
    }
  }
  // 다시 그린 뒤에도 방금 누른 곳에 초점이 남게 한다. 화면이 아래로 끌려 내려가지 않게 스크롤은 막는다.
  function focusIn(sel) {
    const t = OB && (OB.el.querySelector(sel) || OB.el.querySelector('.ob-next') || OB.el.querySelector('.ob-opt'));
    if (t) t.focus({ preventScroll: true });
    for (const sel of ['.ob-card', '.ob-main', '.ob-text']) { const e = OB && OB.el.querySelector(sel); if (e) e.scrollTop = 0; }
  }
  function choose(m) {
    if (!OB) return;
    const switching = !!OB.mode;                 // 카드 안에서 바꾼 것인지, 첫 화면에서 고른 것인지
    setMode(m);
    OB.mode = m; OB.i = 0; OB.help = false;
    renderOb();
    focusIn(switching ? `.ob-seg button[data-mode="${m}"]` : '.ob-next');
  }
  function go(d) {
    if (!OB || !OB.mode) return;
    const n = OB.i + d;
    if (n >= MODES[OB.mode].cards.length) { finish(true); return; }
    if (n < 0) { OB.mode = null; OB.help = false; renderOb(); return; }      // 첫 카드에서 이전 → 상황 선택으로
    OB.i = n; OB.help = false;
    renderOb();
  }
  function finish(done) {
    if (!OB) return;
    store.set('minime.onboarded', 1);
    OB.el.hidden = true;
    document.body.classList.remove('ob-open');
    document.removeEventListener('keydown', onObKey, true);
    const cb = OB.onFinish;
    const prev = OB.prevFocus;
    const mode = OB.mode;
    OB = null;
    const back = prev && prev.isConnected && prev !== document.body ? prev : document.querySelector('#lobbyNext .mode-seg [aria-pressed="true"], #lobbyNext .mode-seg button, #input');
    if (back && back.focus) try { back.focus({ preventScroll: true }); } catch { /* */ }
    if (cb) cb(done, mode);
  }
  function renderPick() {
    const opt = k => {
      const m = MODES[k];
      return h('button', { class: `ob-opt ${k}`, type: 'button', 'data-mode': k, on: { click: () => choose(k) } },
        h('span', { class: 'ob-opt-ic', 'aria-hidden': 'true' }, icon(m.icon)),
        h('span', { class: 'ob-opt-txt' }, h('b', { text: m.label }), h('span', { text: m.desc })),
        icon('chev', 'xs'));
    };
    fill(OB.el,
      h('div', { class: 'ob-card pick', 'data-step': 'pick' },
        h('div', { class: 'ob-head' },
          h('span', { class: 'ob-head-title', text: 'MINIME 시작 안내' }),
          h('button', { class: 'ob-skip', type: 'button', on: { click: () => finish(false) } }, '건너뛰기')),
        h('div', { class: 'ob-main' },
          h('div', { class: 'ob-text' },
            h('div', { class: 'ob-step', text: '먼저 하나만 골라 주세요' }),
            h('h2', { class: 'ob-title', id: 'obTitle', tabindex: '-1', text: '이번 회의, 어떻게 참여하나요?' }),
            h('p', { text: 'MINIME는 회의에 못 오는 팀원 대신 그 사람의 미니미가 참석하는 회의방이에요. 상황을 고르면 필요한 안내만 보여 드려요.' }),
            h('div', { class: 'ob-opts', role: 'group', 'aria-label': '내 상황 고르기' }, opt('attend'), opt('away'))),
          h('div', { class: 'ob-art' }, PREVIEWS.pick())),
        h('div', { class: 'ob-foot' }, h('span', { class: 'ob-foot-note', text: '고른 상황은 언제든 바꿀 수 있어요.' }))));
    OB.el.setAttribute('aria-labelledby', 'obTitle');
    focusIn('.ob-title');                        // 선택지 하나가 미리 골라진 것처럼 보이지 않게 제목에 초점을 둔다
  }
  function renderOb() {
    if (!OB.mode) { renderPick(); return; }
    const M = MODES[OB.mode];
    const c = M.cards[OB.i];
    const last = OB.i === M.cards.length - 1;
    const helpId = 'obHelp';
    fill(OB.el,
      h('div', { class: 'ob-card', 'data-step': String(OB.i + 1), 'data-mode': OB.mode },
        h('div', { class: 'ob-head' },
          h('div', { class: 'mode-seg ob-seg', role: 'group', 'aria-label': '내 상황' }, Object.entries(MODES).map(([k, m]) =>
            h('button', { type: 'button', 'data-mode': k, 'aria-pressed': String(k === OB.mode), on: { click: () => { if (k !== OB.mode) choose(k); } } }, icon(m.icon, 'xs'), m.label))),
          h('button', { class: 'ob-skip', type: 'button', on: { click: () => finish(false) } }, '건너뛰기')),
        h('div', { class: 'ob-main' },
          h('div', { class: 'ob-text' },
            h('div', { class: 'ob-step', text: `${M.short} 안내 ${OB.i + 1} / ${M.cards.length}` }),
            h('h2', { class: 'ob-title', id: 'obTitle', text: c.title.join(' ') }),
            c.body.map(t => h('p', { text: t })),
            h('button', { class: 'ob-help-btn', type: 'button', 'aria-expanded': String(OB.help), 'aria-controls': helpId,
              on: { click: () => { OB.help = !OB.help; renderOb(); const b = OB.el.querySelector('.ob-help-btn'); if (b) b.focus({ preventScroll: true }); } } },
              icon(OB.help ? 'x' : 'help', 'xs'), OB.help ? '도움말 닫기' : '도움말 보기')
            ),
          // 도움말은 글 칸을 늘리지 않고 오른쪽 칸을 바꿔서 보여 준다. 그래야 창 크기와 버튼 자리가 그대로다.
          h('div', { class: 'ob-art' }, OB.help
            ? h('div', { class: 'pv pv-help' },
                h('div', { class: 'pv-bar' }, icon('help', 'xs'), '도움말'),
                h('dl', { class: 'ob-help', id: helpId }, c.help.map(([k, v]) => h('div', {}, h('dt', { text: k }), h('dd', { text: v })))))
            : PREVIEWS[OB.mode][OB.i]())),
        h('div', { class: 'ob-foot' },
          h('div', { class: 'ob-dots', role: 'group', 'aria-label': '안내 카드' }, M.cards.map((_, i) => h('button', {
            type: 'button', 'aria-selected': String(i === OB.i), 'aria-label': `${i + 1}번째 카드`,
            on: { click: () => { OB.i = i; OB.help = false; renderOb(); focusIn(`.ob-dots button:nth-child(${i + 1})`); } } }))),
          h('span', { class: 'grow' }),
          h('button', { class: 'btn ghost', type: 'button', on: { click: () => go(-1) } }, '이전'),
          h('button', { class: 'btn primary ob-next', type: 'button', on: { click: () => go(1) } }, last ? M.cta : '다음'))));
    OB.el.setAttribute('aria-labelledby', 'obTitle');
    focusIn('.ob-next');
  }

  // ================================================================ 개인정보 수집·이용 동의 (10주차 보고서 5-2)
  let noticeCache = null;
  async function notice() {
    if (!noticeCache) noticeCache = await api('GET', '/api/privacy');
    return noticeCache;
  }

  /** 동의 화면. 결과: Promise<'ok' | 'observe' | 'cancel'> */
  async function openConsent(roomId, uid, { current = null, change = false } = {}) {
    let n;
    try { n = await notice(); } catch (e) { toast(e.message, 'bad'); return 'cancel'; }
    return new Promise(resolve => {
      let settled = false;
      const done = v => { if (!settled) { settled = true; resolve(v); } };
      const cur = current || {};
      const boxes = {};
      const ok = h('button', { class: 'btn primary', type: 'button', disabled: true }, icon('check', 'xs'), change ? '저장' : '동의하고 시작');
      const sync = () => { ok.disabled = !boxes.service.checked; };
      const items = n.items.map(it => {
        const box = h('input', { type: 'checkbox', checked: change ? !!cur[it.key] : false });   // 처음에는 모두 해제
        boxes[it.key] = box;
        box.addEventListener('change', sync);
        return h('section', { class: `consent-item${it.required ? ' req' : ''}` },
          h('label', { class: 'consent-head' }, box,
            h('b', { class: 'grow', text: it.title }),
            h('span', { class: `tag ${it.required ? 'warn' : 'info'}`, text: it.required ? '필수' : '선택' })),
          h('dl', { class: 'consent-table' },
            h('dt', { text: '목적' }), h('dd', { text: it.purpose }),
            h('dt', { text: '항목' }), h('dd', { text: it.fields }),
            h('dt', { text: '거부 시' }), h('dd', { text: it.refuse })));
      });
      sync();
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try {
          const member = await api('POST', `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(uid)}/consent`, {
            service: boxes.service.checked, use_reports: boxes.use_reports.checked, store_utterances: boxes.store_utterances.checked });
          settled = true; closeModal(); resolve({ result: 'ok', member });
        } catch (e) { toast(e.message, 'bad'); sync(); }
      });
      const observe = h('button', { class: 'btn ghost', type: 'button', on: { click: () => { settled = true; closeModal(); resolve('observe'); } } }, '관전만 하기');
      const fact = (ic, k, v) => h('div', { class: 'consent-fact' }, icon(ic, 'xs'), h('b', { text: k }), h('span', { text: v }));
      openModal({
        eyebrow: '개인정보 수집·이용 동의', title: change ? '동의 내용 보기·바꾸기' : '시작하기 전에 확인해 주세요', wide: true,
        body: [
          h('p', { class: 'lead-text', text: '항목마다 따로 골라 주세요. 선택 항목은 동의하지 않아도 회의에 참여할 수 있어요.' }),
          items,
          h('div', { class: 'consent-facts' },
            fact('clock', '보유 기간', n.keep || n.items[0].keep),
            fact('doc', '저장 위치', n.where),
            fact('shield', '외부 전송', n.outside.join(' · ')),
            fact('check', '내 권리', n.rights)),
          h('details', { class: 'consent-law' }, h('summary', { text: '법적 근거' }),
            h('ul', {}, n.law.map(t => h('li', { text: t }))),
            h('p', { class: 'muted sm', text: n.note })),
          h('div', { class: 'modal-actions' }, change ? h('button', { class: 'btn ghost', type: 'button', on: { click: () => { settled = true; closeModal(); resolve('cancel'); } } }, '닫기') : observe, ok),
        ],
      });
      // 모달을 다른 방법(닫기 버튼·바깥 누르기·Esc)으로 닫으면 취소로 본다
      const watch = setInterval(() => { if ($('#modal').hidden) { clearInterval(watch); done('cancel'); } }, 300);
    });
  }

  /** 자리에 앉기 전에 동의를 확인한다. 이미 지금 버전으로 동의했으면 바로 통과. */
  async function ensureConsent(roomId, uid) {
    let d;
    try { d = await api('GET', `/api/rooms/${encodeURIComponent(roomId)}/members/${encodeURIComponent(uid)}`); }
    catch (e) { toast(e.message, 'bad'); return 'cancel'; }
    if (d.consent_ok) return 'ok';
    const r = await openConsent(roomId, uid, { current: d.consent });
    return r && r.result === 'ok' ? 'ok' : r;
  }

  return { openOnboarding, openConsent, ensureConsent, scene, MODES, getMode, setMode, onboarded: () => !!store.get('minime.onboarded') };
};
