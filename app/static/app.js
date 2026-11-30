/* MINIME 클라이언트 (코어) — 로비 · 연결 · 회의방(사이드바·헤더·대화·입력) · 시연 가이드.
   머릿속 패널·준비 시트·내가 빠진 사이·초대·안건 편집은 panels.js (window.MMPanels)에 있다.
   사용자 입력은 모두 textContent로만 넣는다(XSS 방지). */
'use strict';
(() => {
  // ================================================================ 도구
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const SVGNS = 'http://www.w3.org/2000/svg';

  function h(tag, props = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === 'style') el.style.cssText = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'open') el[k] = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(3)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  function fill(el, ...kids) {
    el.replaceChildren(...kids.flat(3).filter(k => k != null && k !== false)
      .map(k => (k instanceof Node ? k : document.createTextNode(String(k)))));
    return el;
  }
  function icon(name, cls = '') {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('class', `ic ${cls}`);
    s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(SVGNS, 'use');
    u.setAttribute('href', `#i-${name}`);
    s.append(u);
    return s;
  }
  const pad = n => String(n).padStart(2, '0');
  const fmtTime = ts => { const d = new Date(ts * 1000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtDur = sec => { sec = Math.max(0, Math.floor(sec)); const m = Math.floor(sec / 60); return m >= 60 ? `${Math.floor(m / 60)}:${pad(m % 60)}:${pad(sec % 60)}` : `${m}:${pad(sec % 60)}`; };
  const clip = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const store = {
    get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* */ } },
  };
  // 접속한 자리는 탭마다 따로 기억한다 (같은 PC에서 탭 여러 개로 여러 사람이 접속해도 섞이지 않게).
  // 새로고침해도 그 탭의 자리는 유지되고, 새 탭은 자리 고르기부터 시작한다.
  const tabStore = {
    get(k, d = null) { try { const v = sessionStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 불가 환경 */ } },
    del(k) { try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch { /* */ } },
  };
  function toast(text, kind = '') {
    const t = h('div', { class: `toast ${kind}`, role: 'status', text });
    $('#toasts').append(t);
    setTimeout(() => t.remove(), kind === 'bad' ? 5200 : 3000);
  }
  async function api(method, path, body, isForm = false) {
    const opt = { method, headers: {} };
    if (body !== undefined) {
      if (isForm) opt.body = body;
      else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    }
    const r = await fetch(path, opt);
    let data = null;
    try { data = await r.json(); } catch { /* 본문 없음 */ }
    if (!r.ok) throw new Error((data && data.detail) || `요청 실패 (${r.status})`);
    return data;
  }
  function busy(btn, on, label) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; if (label) btn.textContent = label; }
    else { btn.disabled = false; if (btn.dataset.label != null && label) btn.textContent = btn.dataset.label; }
  }
  const tag = (text, kind = '') => h('span', { class: `tag ${kind}`, text });

  const ACT = { rebuttal: '반론', opinion: '의견', answer: '답변', agree_add: '동의 + 조건' };
  const VERDICT = { supported: ['근거 있음', 'ok'], weak: ['근거 약함', 'warn'], conflict: ['충돌', 'bad'], none: ['근거 없음', 'warn'] };
  const DSTATUS = { confirmed: ['확정', 'ok'], pending: ['보류', 'warn'], needs_check: ['확인 필요', 'info'], objected: ['이의', 'bad'] };
  const ISTATUS = { open: ['논의 전', 'plain'], discussing: ['논의 중', 'info'], pending: ['보류', 'warn'], decided: ['결정', 'ok'] };
  const RSTATE = { confirmed: ['확인된 입장', 'ok'], report: ['보고서 근거', 'info'], candidate: ['초안만', 'warn'], none: ['근거 없음', 'bad'] };
  const MODE_KO = { intervene: '개입형', interactive: '상호작용형', call: '호출형' };

  const VERIFIER_KO = { nli: 'NLI', lexical: '핵심어', off: '끔' };
  function engineLabel(e) {
    if (!e || e === 'rule') return '규칙';
    const [kind, ...rest] = e.split(':');
    return `${kind === 'ollama' ? '로컬' : kind === 'api' ? 'API' : kind} ${rest.join(':')}`;
  }

  // ================================================================ 상태
  const S = {
    roomId: null, me: null, observer: false, room: null, members: [], byId: {},
    messages: [], msgEls: new Map(), drift: [], gate: null, gateByMsg: new Map(), selGate: null,
    status: null, demo: null, demoSel: 0, ws: null, retry: 0, pingT: null, closedByUser: false,
    typing: {}, cmode: 'direct', dash: 'gate', prep: null, digest: null, mention: null, typingSent: 0, typingOffT: null,
  };
  const me = () => S.byId[S.me];
  const nameOf = uid => { if (S.byId[uid]) return S.byId[uid].name; if (uid) S.unknownSeen = true; return '알 수 없음'; };
  const colorOf = uid => (S.byId[uid] ? S.byId[uid].color : 0) || 0;

  const MASCOT = '/static/brand/icon-64.png';
  // 프로필 캐릭터. 사진을 올리지 않고 준비된 그림 중에서 고른다.
  const AVATARS = ['bear', 'cat', 'dog', 'rabbit', 'fox', 'penguin', 'otter', 'hamster', 'owl'].map(id => ({ id, src: `/static/avatars/${id}.png` }));
  const avatarOf = id => AVATARS.find(a => a.id === id);
  // 미니미는 마스코트 얼굴로, 누구 미니미인지는 오른쪽 아래 이름 첫 글자로 보여 준다
  function avatar(m, { mini = false, size = '', online = null } = {}) {
    const init = ((m && m.name) || '?').slice(0, 1);
    if (mini) return h('span', { class: `av ${size} c${(m && m.color) || 0} mini`, 'aria-hidden': 'true' },
      h('img', { src: MASCOT, alt: '' }), h('span', { class: 'who-badge', text: init }));
    const pic = avatarOf(m && m.avatar);
    const el = pic
      ? h('span', { class: `av ${size} c${(m && m.color) || 0} pic`, 'aria-hidden': 'true' }, h('img', { src: pic.src, alt: '' }))
      : h('span', { class: `av ${size} c${(m && m.color) || 0}`, 'aria-hidden': 'true' }, init);
    if (online != null) el.append(h('span', { class: `dot${online ? ' on' : ''}` }));
    return el;
  }

  let P = null;   // panels.js
  function panels() {
    if (!P) {
      P = window.MMPanels({
        $, $$, h, fill, icon, avatar, tag, toast, api, busy, S, send, me, nameOf, engineLabel, fmtTime, clip,
        openModal, closeModal, confirmModal, openSheet, closeSheet, toggleAway, setTab, openRight,
        renderCited, decideForm, ACT, VERDICT, DSTATUS, ISTATUS, RSTATE, MODE_KO, speakBtn, guide, store,
      });
    }
    return P;
  }
  let G = null;   // guide.js: 온보딩 카드 · 개인정보 동의
  function guide() {
    if (!G) G = window.MMGuide({ $, h, fill, icon, toast, api, openModal, closeModal, store });
    return G;
  }

  // ---- 미니미 말 소리로 듣기: 켜 두면 미니미가 말할 때마다 브라우저 기본 목소리로 읽는다.
  // 사람 목소리를 흉내 내지 않고 기기에 있는 한국어 음성을 그대로 쓴다. 여러 말이 겹치면 차례로 읽는다.
  const voiceOn = () => !!store.get('minime.voice', false);
  function syncVoiceBtn() { const b = $('#voiceBtn'); if (b) { b.setAttribute('aria-checked', String(voiceOn())); b.classList.toggle('on', voiceOn()); } }
  function sayMini(m) {
    const synth = window.speechSynthesis;
    if (!voiceOn() || !synth || typeof SpeechSynthesisUtterance === 'undefined' || !m.text) return;
    const who = nameOf(m.user_id);
    const u = new SpeechSynthesisUtterance(`${who} 미니미. ${m.text.replace(/\s*\[[^\]]{1,30}\]/g, '').replace(/[·•]/g, ', ')}`);
    u.lang = 'ko-KR'; u.rate = 1.05; u.pitch = 1.15;
    const v = synth.getVoices().find(x => /^ko/i.test(x.lang)); if (v) u.voice = v;
    const row = S.msgEls.get(m.id);
    const eq = h('span', { class: 'eq', title: '소리로 읽는 중', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
    u.onstart = () => { const w = row && row.querySelector('.who'); if (w) w.append(eq); };
    u.onend = u.onerror = () => eq.remove();
    synth.speak(u);
  }

  // ---- 음성 브리핑: 브라우저 음성 합성(ko-KR)으로 요약을 읽어 준다 (계획서의 '요약 음성 브리핑')
  const tts = { on: null };
  function speakText(text, btn) {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { toast('이 브라우저는 음성 읽기를 지원하지 않아요.', 'bad'); return; }
    if (tts.on) { synth.cancel(); const was = tts.on; tts.on = null; if (was === btn) return; }
    const u = new SpeechSynthesisUtterance(text.replace(/\s*\[[^\]]{1,30}\]/g, '').replace(/[·•]/g, ', '));
    u.lang = 'ko-KR'; u.rate = 1.05;
    const voice = synth.getVoices().find(v => /ko/i.test(v.lang));
    if (voice) u.voice = voice;
    const reset = () => { if (tts.on === btn) tts.on = null; if (btn && btn.isConnected) btn.setAttribute('aria-pressed', 'false'); };
    u.onend = reset; u.onerror = reset;
    tts.on = btn;
    if (btn) btn.setAttribute('aria-pressed', 'true');
    synth.speak(u);
  }
  function speakBtn(getText, label = '음성으로 듣기') {
    const b = h('button', { class: 'btn sm ghost speak-btn', type: 'button', 'aria-pressed': 'false', title: '브라우저 음성으로 읽어 줘요. 다시 누르면 멈춰요.' },
      icon('play', 'xs'), label);
    b.addEventListener('click', () => speakText(getText(), b));
    return b;
  }

  // ================================================================ 시작
  function init() {
    const theme = store.get('minime.theme');
    document.documentElement.dataset.theme = theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    bindStatic();
    const qs = new URLSearchParams(location.search);
    const roomQ = qs.get('room');
    const sess = tabStore.get('minime.session');
    if (sess && (!roomQ || roomQ === sess.room) && !qs.has('lobby')) join(sess.room, sess.uid, sess.observer);
    else showLobby(roomQ || (sess && sess.room) || '');      // 기본 방 없음: 방 코드를 직접 넣거나 새로 만든다
    if (qs.has('guide') || (!guide().onboarded() && !qs.has('observer'))) openGuide();   // 처음 온 사람에게 시작 안내 (상황 선택 → 안내 3장)
  }
  // 시작 안내: 상황(참석 / 불참)을 고르면 그 상황의 안내만 보여 준다. 마지막 버튼은 상황별 다음 행동으로 이어진다.
  function openGuide(opts = {}) {
    guide().openOnboarding({ ...opts, onFinish: (done, mode) => {
      if (!done) return;
      const inRoom = S.me && !S.observer && !$('#app').hidden;
      if (inRoom) {
        if (mode === 'away') panels().openPrep(S.me, { tab: 1 });               // 불참: 바로 내 미니미 준비
        else toast('미니미가 말하면 밑줄 친 문장을 눌러 출처를 확인해 보세요.');
      } else if (!$('#lobby').hidden) {
        if (!$('#lobbyRoom').hidden) toast(mode === 'away' ? '내 이름을 누르면 내 미니미 준비가 열려요.' : '내 이름을 눌러 들어가요.');
        else { toast(mode === 'away' ? '방 코드를 넣고 들어가면 내 미니미 준비가 열려요.' : '방 코드를 넣고 방 찾기를 눌러요.'); const r = $('#roomInput'); if (r) r.focus(); }
      }
    } });
  }

  // ================================================================ 로비
  // 시작 안내에서 고른 상황(참석 / 불참)에 따라 첫 화면의 '다음 할 일'이 달라진다. 여기서 바로 상황을 바꿀 수도 있다.
  const LOBBY_STEPS = {
    attend: ['프로필을 만들고 열린 방을 눌러 들어가요.', '미니미가 말하면 밑줄 친 문장을 눌러 근거를 확인해요.', '“~로 가자”라고 말하면 결정이 기록돼요.'],
    away: ['프로필을 만들고 열린 방을 눌러 들어가요.', '바로 열리는 내 미니미 준비에서 입장을 남겨요.', '자리 비움을 켜면 미니미가 대신 참석해요.'],
  };
  function renderLobbyNext() {
    const box = $('#lobbyNext');
    if (!box) return;
    const G = guide();
    const mode = G.getMode();
    const seg = h('div', { class: 'mode-seg', role: 'group', 'aria-label': '내 상황' }, Object.entries(G.MODES).map(([k, m]) =>
      h('button', { type: 'button', 'data-mode': k, 'aria-pressed': String(k === mode), on: { click: () => { G.setMode(k); const b = $(`#lobbyNext .mode-seg button[data-mode="${k}"]`); if (b) b.focus({ preventScroll: true }); } } }, icon(m.icon, 'xs'), m.label)));
    if (!mode) {
      fill(box, h('div', { class: 'lobby-next-head' }, h('b', { text: '내 상황을 고르면 할 일을 알려 드려요' })), seg,
        h('button', { class: 'text-btn', id: 'guideBtn', type: 'button', on: { click: () => openGuide({ pick: true }) } }, icon('help', 'xs'), '처음이라면 시작 안내 보기'));
      return;
    }
    fill(box, h('div', { class: 'lobby-next-head' }, h('b', { text: '다음 할 일' })),
      seg,
      h('ol', { class: 'lobby-steps', 'data-mode': mode }, LOBBY_STEPS[mode].map((t, i) => h('li', {}, h('span', { class: 'n', 'aria-hidden': 'true', text: String(i + 1) }), h('span', { text: t })))),
      h('button', { class: 'text-btn', id: 'guideBtn', type: 'button', on: { click: () => openGuide({ mode }) } }, icon('help', 'xs'), '자세한 안내와 도움말 보기'));
  }
  // 자리에 앉은 직후: 고른 상황에 맞는 다음 행동으로 이어 준다.
  // 불참 → 준비가 덜 됐으면 내 미니미 준비를 열고, 이미 자리 비움 중이면 돌아온 사람으로 안내한다. 참석 → 출처 확인 안내.
  function afterSeat(uid, m = {}) {
    const mode = guide().getMode();
    const r = m.readiness;
    if (mode === 'away') {
      if (m.mini_on) toast('자리 비움을 끄면 “내가 빠진 사이”가 열려요.');
      else if (r && r.total && r.covered >= r.total) toast('준비가 끝나 있어요. 자리 비움을 켜면 미니미가 대신 참석해요.');
      else {
        toast('먼저 내 미니미를 준비해요. 끝나면 자리 비움을 켜면 돼요.');
        setTimeout(() => { if (S.me === uid && $('#modal').hidden) panels().openPrep(uid, { tab: 1 }); }, 700);
      }
    } else if (mode === 'attend') toast('미니미가 말하면 밑줄 친 문장을 눌러 출처를 확인해 보세요.');
    else if (m.isNew) {                                   // 상황을 안 고른 새 팀원은 예전처럼 준비부터 권한다
      toast(`${m.name} 님, 환영해요. 먼저 내 미니미를 준비해 보세요.`);
      setTimeout(() => panels().openPrep(uid, { tab: 1 }), 500);
    }
  }

  // 첫 화면 오른쪽 칸: 방 들어가기 / 새 방 만들기. 예시 자료 채우기는 관리자 화면에서 켠다.
  function lobbyTab(which, { seed = false } = {}) {
    const create = which === 'create';
    $('#tabJoin').setAttribute('aria-selected', String(!create));
    $('#tabCreate').setAttribute('aria-selected', String(create));
    $('#joinPane').hidden = create;
    $('#createPane').hidden = !create;
    const final = create && seed === 'final';
    $('#newRoomSeedLive').checked = create && !!seed && !final;
    $('#newRoomForm').dataset.seed = final ? 'final' : '';
    $('#seedNote').hidden = !(create && seed);
    $('#seedNote').textContent = final ? '발표 주제의 안건과 쟁점이 채워져요. 팀원은 각자 프로필로 들어와요.' : '예시 팀원 4명과 자료가 함께 채워져요.';
    if (final && !$('#newRoomId').value) $('#newRoomId').value = 'final';
    const f = $(create ? '#newRoomId' : '#roomInput');
    if (f) f.focus();
  }

  // ---- 내 프로필: 닉네임과 캐릭터를 이 브라우저에 기억해 두고, 방에 들어갈 때 서버로 보낸다
  const getProfile = () => { const p = store.get('minime.profile'); return p && p.name ? p : null; };
  function renderMeStrip() {
    const p = getProfile();
    fill($('#meStrip'), p
      ? [avatar(p, { size: 'lg' }), h('div', { class: 'grow' }, h('div', { class: 'nm', text: p.name }), h('div', { class: 'rl', text: '이 프로필로 방에 들어가요' })),
        h('button', { class: 'btn sm', type: 'button', on: { click: () => openProfile() } }, '프로필 바꾸기')]
      : [h('span', { class: 'av lg empty', 'aria-hidden': 'true' }, icon('users')), h('div', { class: 'grow' }, h('div', { class: 'nm', text: '프로필이 아직 없어요' }), h('div', { class: 'rl', text: '닉네임과 캐릭터만 정하면 돼요' })),
        h('button', { class: 'btn sm primary', type: 'button', on: { click: () => openProfile() } }, '프로필 만들기')]);
    syncEnterBtn();
  }
  function openProfile(after) {
    const cur = getProfile() || { name: '', avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)].id };
    let picked = cur.avatar;
    const name = h('input', { id: 'profName', maxlength: '12', placeholder: '회의방에서 보일 이름', value: cur.name, autocomplete: 'off' });
    const grid = h('div', { class: 'avatar-grid', role: 'radiogroup', 'aria-label': '캐릭터' }, AVATARS.map(a => {
      const b = h('button', { type: 'button', role: 'radio', class: 'avatar-opt', 'aria-checked': String(a.id === picked), 'aria-label': a.id },
        avatar({ avatar: a.id }, { size: 'fill' }));
      b.addEventListener('click', () => { picked = a.id; grid.querySelectorAll('.avatar-opt').forEach(x => x.setAttribute('aria-checked', String(x === b))); });
      return b;
    }));
    const save = () => {
      const v = name.value.trim().slice(0, 12);
      if (!v) { toast('닉네임을 적어 주세요.', 'bad'); name.focus(); return; }
      store.set('minime.profile', { name: v, avatar: picked });
      closeModal(); renderMeStrip();
      if (after) after(); else toast('프로필을 저장했어요.');
    };
    name.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) save(); });
    openModal({ eyebrow: '내 프로필', title: '닉네임과 캐릭터를 골라 주세요', body: [
      h('label', { class: 'field' }, h('span', { text: '닉네임' }), name),
      h('div', { class: 'field' }, h('span', { text: '캐릭터' }), grid),
      h('p', { class: 'lobby-hint', text: '프로필은 이 브라우저에만 저장되고 방에 들어갈 때 팀원에게 보여요. 사진은 올리지 않아요.' }),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn', type: 'button', on: { click: closeModal } }, '취소'),
        h('button', { class: 'btn primary', type: 'button', on: { click: save } }, '저장'))] });
    setTimeout(() => name.focus(), 50);
  }

  // ---- 열린 방 목록
  const STATUS_KO = { live: '회의 중', running: '회의 중', ended: '회의 끝', idle: '시작 전' };
  async function loadRoomList() {
    const box = $('#roomList');
    let rooms;
    try { rooms = await api('GET', '/api/lobby/rooms'); } catch { return; }
    fill(box, rooms.length ? rooms.map(r => h('button', { class: 'room-item', type: 'button', 'data-room': r.room_id, on: { click: () => { $('#roomInput').value = r.room_id; loadLobbyRoom(r.room_id); } } },
      h('span', { class: `rstate ${r.status === 'live' ? 'running' : r.status}`, text: STATUS_KO[r.status] || '시작 전' }),
      h('span', { class: 'grow' }, h('b', { text: r.title || r.room_id }), h('span', { class: 'rl', text: r.agenda || '안건이 아직 없어요' })),
      h('span', { class: 'room-count', title: `팀원 ${r.members}명 중 ${r.online}명 접속` }, icon('users', 'xs'), `${r.online}/${r.members}`),
      icon('chev', 'xs')))
      : h('div', { class: 'room-empty' }, h('b', { text: '아직 열린 방이 없어요' }), h('span', { text: '새 방 만들기로 첫 방을 열어 보세요.' })));
  }
  function showRoomList() {
    $('#lobbyRoom').hidden = true; delete $('#lobbyRoom').dataset.room;
    $('#roomListWrap').hidden = false;
    loadRoomList();
  }
  let lobbyMembers = [];
  function syncEnterBtn() {
    const b = $('#enterAsMe'); if (!b) return;
    const p = getProfile();
    const mine = p && lobbyMembers.find(m => m.name === p.name);
    const full = !mine && lobbyMembers.length >= 8;
    b.disabled = !!(p && full);
    fill(b, full && p ? '자리가 다 찼어요 (8명)' : p ? [avatar(p, { size: 'sm' }), mine ? `${p.name} 자리로 들어가기` : `${p.name}(으)로 들어가기`] : '프로필 만들고 들어가기');
  }
  async function enterAsMe() {
    const roomId = $('#lobbyRoom').dataset.room; if (!roomId) return;
    const p = getProfile();
    if (!p) return openProfile(() => enterAsMe());
    const mine = lobbyMembers.find(m => m.name === p.name);
    try {
      if (mine) {
        if ((mine.avatar || '') !== (p.avatar || '')) await api('PUT', `/api/rooms/${encodeURIComponent(roomId)}/members/${mine.user_id}/avatar`, { avatar: p.avatar || '' });
        return pickSeat(roomId, mine);
      }
      const m = await api('POST', `/api/rooms/${encodeURIComponent(roomId)}/members`, { name: p.name, role: '', avatar: p.avatar || '' });
      enter(roomId, m.user_id, () => afterSeat(m.user_id, { name: m.name, isNew: true }));
    } catch (err) { toast(err.message, 'bad'); }
  }

  function showLobby(roomId) {
    closeWs();
    $('#app').hidden = true;
    $('#demoPanel').hidden = true;
    $('#lobby').hidden = false;
    renderAutoplay(null);
    document.title = 'MINIME';
    renderLobbyNext();
    renderMeStrip();
    if (roomId) { $('#roomInput').value = roomId; loadLobbyRoom(roomId); } else showRoomList();
    clearInterval(S.lobbyT);
    S.lobbyT = setInterval(() => { if (!$('#lobby').hidden && !$('#roomListWrap').hidden && !$('#joinPane').hidden) loadRoomList(); }, 6000);
  }

  async function loadLobbyRoom(roomId) {
    if ($('#joinPane').hidden) lobbyTab('join');
    try {
      const d = await api('GET', `/api/rooms/${encodeURIComponent(roomId)}`);
      const box = $('#lobbyRoom');
      box.hidden = false;
      $('#roomListWrap').hidden = true;
      box.dataset.room = roomId;
      $('#lobbyRoomTitle').textContent = d.room.title || roomId;
      $('#lobbyAgenda').textContent = d.room.agenda || '안건이 아직 없어요';
      const members = d.members.members;
      lobbyMembers = members;
      syncEnterBtn();
      const online = members.filter(m => m.online).length;
      $('#lobbyOnline').textContent = online ? `${online}명 접속 중` : '';
      $('#seatHint').hidden = !members.length;
      fill($('#seatGrid'), members.map(m => {
        const r = m.readiness || { covered: 0, total: 0 };
        return h('button', { class: `seat c${m.color || 0}`, type: 'button', on: { click: () => pickSeat(roomId, m) } },
          avatar(m, { size: 'lg', online: m.online }),
          h('div', { class: 'grow' }, h('div', { class: 'nm', text: m.name }),
            h('div', { class: 'rl', text: m.online ? `${m.role || '역할 미정'} · 접속 중` : `${m.role || '역할 미정'} · 준비 ${r.covered}/${r.total}` })));
      }));
    } catch (e) {
      showRoomList();
      toast(e.message, 'bad');
      if (/없는 방/.test(e.message)) { lobbyTab('create'); $('#newRoomId').value = roomId; }
    }
  }

  function pickSeat(roomId, m) {
    if (!m.online) return enter(roomId, m.user_id, () => afterSeat(m.user_id, m));
    confirmModal({
      eyebrow: '자리 선택', title: `${m.name} 님 자리는 이미 접속 중이에요`,
      body: '같은 사람이 다른 기기로 들어오는 경우에만 계속하세요.', ok: '들어가기', onOk: () => enter(roomId, m.user_id, () => afterSeat(m.user_id, m)),
    });
  }
  // 자리에 앉기 전에 개인정보 수집·이용 동의를 받는다 (항목별 · 기본값 해제). 거부하면 관전으로만 볼 수 있다.
  async function enter(roomId, uid, after) {
    const r = await guide().ensureConsent(roomId, uid);
    if (r === 'ok') { join(roomId, uid, false); if (after) after(); }
    else if (r === 'observe') { join(roomId, null, true); toast('동의 없이 발표 화면(관전)으로 들어왔어요. 말하려면 자리를 다시 골라 주세요.'); }
    else if (!$('#lobby').hidden) loadLobbyRoom(roomId);
    else showLobby(roomId);
  }

  // ================================================================ 입장 · 연결
  function join(roomId, uid, observer) {
    S.roomId = roomId; S.me = observer ? null : uid; S.observer = !!observer;
    S.messages = []; S.msgEls.clear(); S.gateByMsg.clear(); S.gate = null; S.selGate = null; S.drift = [];
    tabStore.set('minime.session', { room: roomId, uid, observer: !!observer });
    const url = new URL(location.href);
    url.searchParams.set('room', roomId); url.searchParams.delete('lobby');
    history.replaceState(null, '', url);
    $('#lobby').hidden = true;
    $('#app').hidden = false;
    fill($('#feed'));
    renderComposerState();
    $('#demoGroup').hidden = roomId !== 'demo';            // 시연 가이드는 예시 방(demo)의 더 보기 메뉴에만 둔다
    if (observer && roomId === 'demo') openDemoPanel();
    connect();
  }
  function checkMyConsent() {
    const m = me();
    if (!m || S.observer || !m.consent || m.consent.ok || S.consentAsked) return;
    S.consentAsked = true;
    guide().openConsent(S.roomId, S.me, { current: m.consent }).then(r => {
      S.consentAsked = false;
      if (!(r && r.result === 'ok')) { toast('동의하지 않으면 회의에서 말할 수 없어요. 관전으로 바꿀게요.'); leave(); }
    });
  }
  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const uid = S.observer ? `obs${Math.random().toString(36).slice(2, 8)}` : S.me;
    return `${proto}://${location.host}/ws/${encodeURIComponent(S.roomId)}/${encodeURIComponent(uid)}${S.observer ? '?observer=1' : ''}`;
  }
  function connect() {
    closeWs();
    S.closedByUser = false;
    const ws = new WebSocket(wsUrl());
    S.ws = ws;
    ws.onopen = () => {
      S.retry = 0;
      $('#connBanner').hidden = true;
      clearInterval(S.pingT);
      S.pingT = setInterval(() => send({ type: 'ping' }, true), 20000);
    };
    ws.onmessage = ev => { try { dispatch(JSON.parse(ev.data)); } catch (e) { console.error(e); } };
    ws.onclose = ev => {
      clearInterval(S.pingT);
      if (S.ws !== ws || S.closedByUser) return;
      if (ev.code === 4404) { tabStore.del('minime.session'); toast('방에 없는 팀원이거나 방이 바뀌었어요. 자리를 다시 골라 주세요.', 'bad'); showLobby(S.roomId); return; }
      $('#connBanner').hidden = false;
      const wait = Math.min(8000, 600 * 2 ** S.retry++);
      setTimeout(() => { if (S.ws === ws) connect(); }, wait);
    };
  }
  function closeWs() {
    S.closedByUser = true;
    clearInterval(S.pingT);
    if (S.ws) { try { S.ws.close(); } catch { /* */ } }
    S.ws = null;
  }
  function send(obj, quiet = false) {
    if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify(obj)); return true; }
    if (!quiet) toast('연결 중이에요. 잠시 후 다시 시도해 주세요.', 'bad');
    return false;
  }

  // ================================================================ 서버 이벤트
  function dispatch(d) {
    switch (d.type) {
      case 'room': S.room = d; renderRoom(); break;
      case 'members': setMembers(d.members); break;
      case 'history':
        S.messages = d.messages || []; S.drift = d.drift || [];
        if (d.gate) { S.gate = d.gate; S.gateByMsg.set(d.gate.msg_id, d.gate); }
        renderFeed(); renderDash(); break;
      case 'message': addMessage(d); if (d.kind === 'mini') { const el = S.msgEls.get(d.id); if (el) el.classList.add('fresh'); sayMini(d); } break;
      case 'message_update': updateMessage(d.message); break;
      case 'gate': S.gate = d; S.gateByMsg.set(d.msg_id, d); S.selGate = null; panels().renderGate(); panels().renderEvidence(); break;
      case 'drift': S.drift.push(d); if (S.drift.length > 200) S.drift.shift(); panels().renderDrift(); break;
      case 'typing': onTyping(d); break;
      case 'status': S.status = d; renderEnginePill(); panels().renderEngine(); break;
      case 'decision': updateDecision(d.decision); break;
      case 'away_digest': if (d.user_id === S.me) panels().openDigest(d, { preview: false, uid: S.me }); break;
      case 'digest_ready': panels().onDigestReady(d.user_id); break;
      case 'memory':
        if (d.user_id === S.me && d.stances.length) toast(`회의에서 입장 변화 후보 ${d.stances.length}개를 찾았어요. 내 미니미 › 입장 카드에서 확인해 주세요.`);
        break;
      case 'refine': showRefine(d); break;
      case 'prep_update':
        if (S.prep && S.prep.uid === d.user_id) {
          if (S.prep.preview) S.prep.tab = d.event === 'report' ? 1 : 2;   // 시연 미리보기는 흐름을 따라간다
          panels().refreshPrep();
        }
        break;
      case 'demo': S.demo = d; onDemo(d); break;
      case 'autoplay': renderAutoplay(d); break;
      case 'reset':
        S.messages = []; S.msgEls.clear(); S.gate = null; S.gateByMsg.clear(); S.drift = [];
        renderFeed(); renderDash(); closeModal();
        if (S.prep && !S.prep.preview) closeSheet();
        toast('방을 시연 시작 상태로 되돌렸어요.');
        break;
      case 'activity': toast(d.text); break;
      case 'error': toast(d.text || '오류가 났어요.', 'bad'); break;
      default: break;
    }
  }

  // ---- 자리 바뀜 연출: 누가 자리 비움을 켜면 그 사람 캐릭터가 뒤집히며 미니미로 바뀐다 (돌아오면 반대로)
  function swapFx(m, on) {
    document.querySelectorAll('.swap-fx').forEach(x => x.remove());
    const el = h('div', { class: `swap-fx ${on ? 'to-mini' : 'to-me'} c${m.color || 0}`, role: 'status' },
      h('div', { class: 'swap-card' },
        h('div', { class: 'swap-stage' },
          h('span', { class: 'swap-ring' }), h('span', { class: 'swap-ring r2' }),
          Array.from({ length: 10 }, (_, i) => h('i', { class: 'swap-spark', style: `--a:${i * 36}deg;--d:${(i % 3) * 60}ms` })),
          h('div', { class: 'swap-flip' },
            h('div', { class: 'face front' }, avatar(m, { size: 'fill' })),
            h('div', { class: 'face back' }, h('img', { src: '/static/brand/icon-512.png', alt: '' })))),
        h('b', { text: on ? `${m.name} 님 대신 미니미가 참석해요` : `${m.name} 님이 돌아왔어요` }),
        h('span', { text: on ? '본인이 확인한 입장만 출처와 함께 말해요' : '미니미가 한 말과 보류된 결정을 직접 확인해요' })));
    const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 320); };
    el.addEventListener('click', close);
    document.body.append(el);
    setTimeout(close, 2600);
  }

  function setMembers(list) {
    if (S.members && S.members.length && !$('#app').hidden) {
      for (const m of list) {
        const was = S.byId[m.user_id];
        if (was && !!was.mini_on !== !!m.mini_on && (m.mini_on || m.user_id !== S.me)) swapFx(m, !!m.mini_on);
      }
    }
    S.members = list;
    S.byId = Object.fromEntries(list.map(m => [m.user_id, m]));
    if (S.unknownSeen) { S.unknownSeen = false; renderFeed(); }
    renderMembers(); renderMyCard(); renderAvatarStack(); renderComposerState(); panels().renderGate();
    if (S.prep && S.prep.preview) panels().refreshPrep();
    checkMyConsent();
    if (!S.messages.length) renderFeed();
  }

  // ================================================================ 사이드바 · 헤더
  let timerT = null;
  function renderRoom() {
    const r = S.room;
    if (!r) return;
    document.title = `${r.title || r.room_id} · MINIME`;
    $('#roomMark').textContent = (r.title || r.room_id || 'M').trim().slice(0, 1);
    $('#roomTitle').textContent = r.title || r.room_id;
    $('#agendaTitle').textContent = r.agenda || '안건을 정해 주세요';
    $$('#meMenu [data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === (r.mode || 'intervene'))));
    renderIssues(); renderDecisions(); renderHeadTitle(); renderMeeting(); refreshDecisionCards();
    if (S.digest && S.digest.preview) panels().renderDigest();
  }
  function renderHeadTitle() {
    const r = S.room;
    const cur = r && r.issues.find(i => i.id === r.current_issue);
    fill($('#issueStrip'), icon('hash'), cur ? h('span', { class: 't', text: cur.title })
      : h('span', { class: 't dim', text: r && r.issues.length ? '쟁점을 이야기하면 지금 쟁점이 여기에 보여요' : (r && r.agenda) || '회의' }));
  }
  function renderMeeting() {
    clearInterval(timerT);
    const el = $('#meetingState');
    const m = (S.room && S.room.meeting) || {};
    const tick = () => {
      if (m.status === 'live') fill(el, h('span', { class: 'live', text: `회의 중 ${fmtDur(Date.now() / 1000 - m.started_at)}` }));
      else if (m.status === 'ended') fill(el, '회의 종료');
      else fill(el, '시작 전');
    };
    tick();
    if (m.status === 'live') timerT = setInterval(tick, 1000);
    const ended = m.status === 'ended';                            // 끝난 뒤에는 같은 자리에서 다음 회의를 연다
    fill($('#endBtn'), icon(ended ? 'play' : 'flag'), ended ? '새 회의 시작' : '회의 끝내고 회의록 보기');
    $('#endBtn').disabled = S.observer || !(m.status === 'live' || ended);
  }
  function renderIssues() {
    const issues = (S.room && S.room.issues) || [];
    fill($('#issueList'), issues.length ? issues.map((it, i) => h('li', { class: `issue${it.id === S.room.current_issue ? ' current' : ''}`, 'data-status': it.status || 'open', title: (ISTATUS[it.status] || [''])[0] },
      h('span', { class: 'num' }, it.status === 'decided' ? icon('check', 'xs') : String(i + 1)),
      h('span', { class: 't', text: it.title }),
      it.options && it.options.length ? h('span', { class: 's', text: it.options.map(o => o.label).join(' · ') }) : null))
      : h('li', { class: 'empty', text: '쟁점을 추가해 주세요' }));
  }
  function renderDecisions() {
    const ds = (S.room && S.room.decisions) || [];
    $('#decisionCount').textContent = ds.length ? ds.length : '';
    fill($('#decisionList'), ds.length ? ds.slice().reverse().map(d => {
      const [label] = DSTATUS[d.status] || [''];
      return h('li', { class: 'dec', 'data-status': d.status || '', title: label }, h('span', { class: 'dot' }), h('span', { class: 't', text: d.text }));
    }) : h('li', { class: 'empty', text: '아직 없어요' }));
  }
  function renderMembers() {
    const online = S.members.filter(m => m.online).length;
    $('#presenceCount').textContent = `${online}/${S.members.length}`;
    fill($('#memberList'), S.members.map(m => {
      const r = m.readiness || { covered: 0, total: 0 };
      const st = m.mini_on ? '미니미가 대신 참석' : m.online ? (m.role || '대화 중') : '오프라인';
      return h('li', { class: `member c${m.color || 0}${m.mini_on ? ' away' : ''}${!m.online && !m.mini_on ? ' offline' : ''}` },
        avatar(m, { mini: m.mini_on, online: m.mini_on ? null : m.online }),
        h('div', { class: 'grow' },
          h('div', { class: 'nm' }, m.name, m.user_id === S.me ? h('span', { class: 'me', text: '나' }) : null),
          h('div', { class: 'st', text: st })),
        h('span', { class: `rd${r.ready ? ' full' : ''}`, title: '미니미 준비: 쟁점 중 입장이 있는 수', text: `준비 ${r.covered}/${r.total}` }));
    }));
  }
  function renderAvatarStack() {
    const on = S.members.filter(m => m.online || m.mini_on).slice(0, 5);
    fill($('#avatarStack'), on.map(m => { const a = avatar(m, { size: 'sm', mini: m.mini_on }); a.title = `${m.name}${m.mini_on ? ' (미니미)' : ''}`; return a; }));
  }
  function renderMyCard() {
    const bar = $('#myCard');
    const m = me();
    if (S.observer || !m) {
      bar.className = 'me-bar observer';
      fill(bar, icon('eye'), h('span', { class: 'grow', text: '발표 화면으로 보는 중' }),
        h('button', { class: 'text-btn', type: 'button', on: { click: leave } }, '자리 고르기'));
      return;
    }
    const r = m.readiness || { covered: 0, total: 0 };
    bar.className = `me-bar c${m.color || 0}`;
    fill(bar, avatar(m, { online: true }),
      h('div', { class: 'info', title: `준비도: 쟁점 ${r.total}개 중 ${r.covered}개에 답할 수 있어요` }, h('div', { class: 'nm', text: m.name }),
        h('div', { class: `sub${r.ready ? ' ready' : ''}`, text: r.ready ? '준비 완료' : `준비 ${r.covered}/${r.total}` })),
      h('button', { class: 'icon-btn sm prep-btn', type: 'button', title: '내 미니미 준비', 'aria-label': '내 미니미 준비', on: { click: () => panels().openPrep(S.me) } }, icon('mini')),
      h('button', { class: 'away-toggle', type: 'button', role: 'switch', 'aria-checked': String(!!m.mini_on), title: '자리를 비우면 미니미가 대신 참석해요', on: { click: () => toggleAway() } },
        '자리 비움', h('span', { class: 'switch' })));
  }

  function toggleAway(force) {
    const m = me();
    if (!m) return;
    const on = force != null ? force : !m.mini_on;
    if (on && !(m.readiness && m.readiness.ready)) {
      const r = m.readiness || { covered: 0, total: 0 };
      confirmModal({
        eyebrow: '대리 참석', title: `쟁점 ${r.total}개 중 ${r.covered}개만 답할 수 있어요`,
        body: h('div', { class: 'stack' },
          h('p', { class: 'lead-text', text: '근거가 없는 쟁점에서는 미니미가 말하지 않고, 돌아오면 볼 질문으로 남겨요.' }),
          panels().readinessList(m.readiness_items || [])),
        ok: '그래도 켜기', cancel: '준비 먼저 하기',
        onOk: () => send({ type: 'away', value: true }), onCancel: () => panels().openPrep(S.me, { tab: 2 }),
      });
      return;
    }
    send({ type: 'away', value: on });
  }

  // ================================================================ 대화
  const talked = () => S.messages.some(x => x.kind === 'human' || x.kind === 'mini');
  function renderFeed() {
    const feed = $('#feed');
    S.msgEls.clear();
    if (!talked()) {
      const m = me();
      const r = (m && m.readiness) || { covered: 0, total: 0 };
      const step = (done, title, desc, btn) => h('li', { class: done ? 'done' : '' },
        h('span', { class: 'n' }, done ? icon('check', 'xs') : null),
        h('div', { class: 'grow' }, h('b', { text: title }), h('div', { class: 'muted sm', text: desc })), btn);
      fill(feed, h('div', { class: 'feed-empty' }, h('img', { class: 'brand-icon', src: '/static/brand/apple-touch-icon.png', alt: '' }),
        h('h3', { text: '회의를 시작해 보세요' }),
        m && !S.observer ? h('ol', { class: 'start-steps' },
          step(r.total > 0 && r.covered === r.total, '내 미니미 준비', r.total ? `쟁점 ${r.covered}/${r.total} 준비됨 · 1분이면 돼요` : '안건과 쟁점을 먼저 정해 주세요',
            h('button', { class: 'btn xs', type: 'button', on: { click: () => panels().openPrep(S.me, { tab: 1 }) } }, '준비하기')),
          step(!!m.mini_on, '못 오는 날엔 자리 비움', '미니미가 대신 참석해요', null),
          step(false, '첫 메시지로 회의 시작', '안건 이야기를 꺼내 보세요', null))
          : h('p', { text: '첫 메시지를 보내면 회의가 시작돼요.' }),
        h('button', { class: 'text-btn sm', type: 'button', on: { click: () => openGuide() } }, icon('help', 'xs'), '이용 안내')));
      let prev0 = null;                                    // 안건 변경 같은 알림은 시작 안내 위에 그대로 보여 준다
      feed.prepend(...S.messages.map(x => { const el = renderMessage(x, prev0); prev0 = x; return el; }));
      return;
    }
    let prev = null;
    fill(feed, S.messages.map(m => { const el = renderMessage(m, prev); prev = m; return el; }));
    feed.scrollTop = feed.scrollHeight;
  }
  function addMessage(m) {
    if (S.msgEls.has(m.id)) return;
    const feed = $('#feed');
    const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 180;
    const prev = S.messages[S.messages.length - 1] || null;
    S.messages.push(m);
    const empty = $('.feed-empty', feed);
    if (empty && (m.kind === 'human' || m.kind === 'mini')) empty.remove();
    if (empty && empty.isConnected) empty.before(renderMessage(m, prev));
    else feed.append(renderMessage(m, prev));
    if (m.kind === 'mini' || m.kind === 'human') delete S.typing[`${m.user_id}|${m.kind === 'mini'}`];
    renderTyping();
    if (near || m.user_id === S.me || ['verify', 'result', 'facilitator', 'decision'].includes(m.kind)) {
      requestAnimationFrame(() => { feed.scrollTop = feed.scrollHeight; });
    }
  }
  function updateMessage(m) {
    if (!m) return;
    const i = S.messages.findIndex(x => x.id === m.id);
    if (i < 0) return;
    S.messages[i] = m;
    const old = S.msgEls.get(m.id);
    if (old) old.replaceWith(renderMessage(m, S.messages[i - 1] || null));
  }
  function renderMessage(m, prev) {
    let el;
    switch (m.kind) {
      case 'human': el = humanRow(m, prev); break;
      case 'mini': el = miniRow(m, prev); break;
      case 'facilitator': el = facilitatorCard(m); break;
      case 'decision': el = decisionCard(m); break;
      case 'verify': el = verifyCard(m, prev); break;
      case 'result': el = resultCard(m); break;
      default: el = h('div', { class: 'sys', text: m.text });
    }
    el.dataset.id = m.id;
    S.msgEls.set(m.id, el);
    return el;
  }
  const grouped = (m, prev) => prev && prev.kind === m.kind && prev.user_id === m.user_id && m.ts - prev.ts < 180
    && !(m.meta && m.meta.abstain) && !(prev.meta && prev.meta.abstain);

  function humanRow(m, prev) {
    const mine = m.user_id === S.me;
    const meta = m.meta || {};
    const cont = grouped(m, prev);
    const canAct = !S.observer && S.me && !(me() && me().mini_on);
    const acts = canAct ? h('div', { class: 'hover-actions' },
      h('button', { type: 'button', title: '내 미니미가 근거 · 이전 발언 · 놓친 점을 확인해요', on: { click: () => { send({ type: 'verify', message_id: m.id }); toast('미니미에게 2차 검증을 맡겼어요.'); } } }, icon('shield'), '2차 검증'),
      !meta.decision_id ? h('button', { type: 'button', title: '이 발언을 결정으로 기록해요', on: { click: () => send({ type: 'mark_decision', message_id: m.id }) } }, icon('flag'), '결정으로 기록') : null) : null;
    return h('div', { class: `row human ${mine ? 'mine' : 'other'} c${colorOf(m.user_id)} ${cont ? 'cont' : 'first'}` },
      avatar(S.byId[m.user_id] || { name: nameOf(m.user_id) }),
      h('div', { class: 'col' },
        cont ? null : whoLine(nameOf(m.user_id), [
          meta.refined ? chipTag('다듬음', '미니미가 다듬어 준 문장') : null,
          meta.decision_id ? chipTag('결정', '결정으로 기록된 발언') : null], m.ts),
        h('div', { class: 'bubble', text: m.text, tabindex: acts ? '0' : null, title: acts ? '눌러서 2차 검증 · 결정으로 기록' : null,
          on: acts ? { click: e => { const r = e.currentTarget.closest('.row'); const open = !r.classList.contains('acts-open');
            $$('.row.acts-open').forEach(x => x.classList.remove('acts-open')); r.classList.toggle('acts-open', open); } } : null })),
      acts);
  }
  // 다른 주인의 미니미가 바로 이어 말하면 한 줄기 대화로 잇는다
  const isMiniLike = m => !!m && (m.kind === 'mini' || m.kind === 'verify');
  const ownerOf = m => (m.kind === 'verify' ? (m.meta || {}).requester : m.user_id);
  const chained = (m, prev) => isMiniLike(prev) && ownerOf(prev) !== ownerOf(m) && m.ts - prev.ts < 180;
  const chipTag = (text, title) => h('span', { class: 'chip-tag', text, title: title || '' });
  const whoLine = (name, tags, ts) => h('div', { class: 'who' }, h('b', { text: name }), tags, ts ? h('time', { text: fmtTime(ts) }) : null);
  const miniHead = (mem, label, ts) => whoLine(`${mem.name} 미니미`, [label ? chipTag(label) : null], ts);
  const miniAvatar = mem => { const a = avatar(mem, { mini: true }); a.title = `${mem.name} 미니미`; return a; };
  const aiTag = () => h('span', { class: 'ai-tag', title: '사람이 아니라 AI가 한 말이에요', text: 'AI' });

  // 미니미 말풍선을 누르면 왜 말했는지(개입 판단 · 근거)를 서랍으로 연다
  function whyBubble(bubble, meta) {
    bubble.setAttribute('role', 'button');
    bubble.tabIndex = 0;
    bubble.title = '왜 이렇게 말했는지 보기';
    const open = e => {
      if (e.target.closest('.src, a, summary, details, button')) return;
      if (meta.reply_to && S.gateByMsg.has(meta.reply_to)) showGateFor(meta.reply_to);
      else { openRight(); setTab('evidence', true); }
    };
    bubble.addEventListener('click', open);
    bubble.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
    return bubble;
  }
  function miniRow(m, prev) {
    const mem = S.byId[m.user_id] || { name: nameOf(m.user_id), color: 0 };
    const meta = m.meta || {};
    const abst = meta.abstain;
    const cont = grouped(m, prev);
    const bubble = h('div', { class: 'bubble' });
    renderCited(bubble, m.text, meta.citations || []);
    whyBubble(bubble, meta);
    const label = abst ? (abst === 'commit' ? '약속 보류' : '확인 필요') : (meta.memo ? '전달 메모' : (ACT[meta.act] || ''));
    const rv = meta.review || {};
    const vf = meta.verify;
    const vtxt = vf && (vf.passed || vf.dropped) ? `근거 검증(${VERIFIER_KO[vf.method] || vf.method}) ${vf.passed}문장 통과${vf.dropped ? ` · ${vf.dropped}문장 삭제` : ''}` : (meta.dropped ? `근거 없는 문장 ${meta.dropped}개 삭제` : '');
    bubble.title = [`왜 이렇게 말했는지 보기 · ${engineLabel(meta.engine)}`, vtxt].filter(Boolean).join(' · ');
    if (meta.memo) bubble.title = `${mem.name} 님이 회의 전에 남긴 메모를 미니미가 고치지 않고 그대로 전했어요`;
    const guard = (meta.sentences || []).some(x => x.guard === 'red_line');
    return h('div', { class: `row mini other c${mem.color || 0} ${cont ? 'cont' : 'first'}${!cont && chained(m, prev) ? ' chain' : ''}${abst ? ' abstain' : ''}${meta.memo ? ' memo' : ''}${rv.status === 'fix' ? ' fixed' : ''}` },
      miniAvatar(mem),
      h('div', { class: 'col' },
        cont && !rv.status ? null : h('div', { class: 'who' }, h('b', { text: `${mem.name} 미니미` }), aiTag(), label ? chipTag(label) : null,
          rv.status === 'ok' ? h('span', { class: 'chip-tag ok', title: `${mem.name} 님이 돌아와서 맞다고 확인했어요`, text: '본인 확인' }) : null,
          rv.status === 'fix' ? h('span', { class: 'chip-tag bad', title: `${mem.name} 님이 돌아와서 바로잡았어요`, text: '본인 정정' }) : null,
          guard ? h('span', { class: 'chip-tag', title: '입장 카드의 양보 불가 조건이 빠지지 않게 덧붙였어요', text: '조건 유지' }) : null,
          m.ts ? h('time', { text: fmtTime(m.ts) }) : null),
        bubble,
        rv.status === 'fix' && rv.note ? h('div', { class: 'fix-note' }, h('b', { text: `${mem.name} 님 정정 ` }), rv.note) : null));
  }
  function renderCited(el, text, citations) {
    // 문장 뒤 [보고서 3] 같은 꼬리표는 지우고, 그 문장에 은은한 밑줄을 그어 누르면 원문이 보이게 한다
    const byLabel = Object.fromEntries((citations || []).map(c => [c.label, c]));
    const re = /\s*\[([^\]\n]{1,30})\]/g;
    let last = 0; let mm; let prevSrc = null;
    while ((mm = re.exec(text))) {
      const c = byLabel[mm[1]];
      if (!c) continue;                                              // 모르는 꼬리표는 글자 그대로 둔다
      const body = text.slice(last, mm.index);
      let cut = 0; const bre = /[.?!…]+["'”’)]*\s+/g; let b;
      while ((b = bre.exec(body))) cut = b.index + b[0].length;
      const cited = body.slice(cut);
      if (body.slice(0, cut)) el.append(document.createTextNode(body.slice(0, cut)));
      if (cited.trim()) {
        const span = h('span', { class: 'src', role: 'button', tabindex: '0' }, cited);
        span._cites = [c];
        span.title = `출처: ${c.label}`;
        const open = e => { e.stopPropagation(); showPopover(span, span._cites); };
        span.addEventListener('click', open);
        span.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
        el.append(span); prevSrc = span;
      } else if (prevSrc) { prevSrc._cites.push(c); prevSrc.title += `, ${c.label}`; }   // [입장 1][보고서 2]처럼 붙은 꼬리표
      last = re.lastIndex;
    }
    if (last < text.length) el.append(document.createTextNode(text.slice(last)));
  }
  function showPopover(anchor, cites) {
    const pop = $('#popover');
    const KIND = { report: '보고서', stance: '입장 카드', interview: '인터뷰 답', profile: '약력', past: '지난 발언' };
    fill(pop, [].concat(cites).map(c => h('div', { class: 'src-item' },
      h('div', { class: 'lab' }, c.label, KIND[c.kind] && !c.label.includes(KIND[c.kind]) ? h('span', { class: 'kind', text: KIND[c.kind] }) : null),
      h('div', { text: c.text }))));
    pop.hidden = false;
    const r = anchor.getBoundingClientRect();
    const w = Math.min(340, innerWidth - 24);
    pop.style.width = `${w}px`;
    pop.style.left = `${clip(r.left - 12, 12, innerWidth - w - 12)}px`;
    pop.style.top = `${r.bottom + 8}px`;
    requestAnimationFrame(() => { const ph = pop.offsetHeight; if (r.bottom + 8 + ph > innerHeight - 12) pop.style.top = `${Math.max(12, r.top - ph - 8)}px`; });
  }
  // 회의 도우미(규칙 기반 진행 봇)의 말풍선
  function botRow(cls, kids, ts) {
    return h('div', { class: `row bot other first${cls ? ` ${cls}` : ''}` },
      h('span', { class: 'av bot', 'aria-hidden': 'true' }, icon('spark')),
      h('div', { class: 'col' }, whoLine('회의 도우미', [chipTag('AI')], ts), h('div', { class: 'bubble' }, kids)));
  }
  function facilitatorCard(m) {
    return botRow('', [m.text], m.ts);
  }

  // ---- 결정: 대화 사이에 끼는 작은 알림
  function liveDecision(id, fallback) {
    return ((S.room && S.room.decisions) || []).find(d => d.id === id) || fallback || {};
  }
  function decisionCard(m) {
    const el = h('div', { class: 'event decision' });
    const id = m.meta && m.meta.decision && m.meta.decision.id;
    el.dataset.decisionId = id || '';
    fillDecision(el, liveDecision(id, m.meta && m.meta.decision));
    return el;
  }
  function fillDecision(el, d) {
    const [label] = DSTATUS[d.status] || [''];
    el.dataset.status = d.status || '';
    const responses = d.responses || {};
    const affected = d.affected || [];
    const canDecide = S.me && !S.observer && !responses[S.me]
      && ((affected.includes(S.me) && d.status === 'pending') || d.status === 'needs_check');
    const why = [d.by_name ? `${d.by_name} 님 발언` : '', d.issue_title, d.status === 'pending' ? '불참자와 관련돼 보류됐어요' : ''].filter(Boolean).join(' · ');
    fill(el,
      h('div', { class: 'event-pill', title: why },
        icon('flag', 'xs'), h('b', { text: `결정 ${label}` }), h('span', { class: 't', text: d.text }),
        affected.length ? h('span', { class: 'resp' }, affected.map(u => {
          const r = responses[u];
          return h('span', { class: `who-chip c${colorOf(u)}` }, avatar(S.byId[u] || { name: nameOf(u) }, { size: 'xs' }), nameOf(u),
            h('span', { class: `s ${r ? (r.action === 'approve' ? 'ok' : 'bad') : ''}`, text: r ? (r.action === 'approve' ? '승인' : '이의') : '확인 전' }));
        })) : null),
      Object.entries(responses).filter(([, r]) => r.note).map(([u, r]) => h('div', { class: 'note-line' }, h('b', { text: `${nameOf(u)} ` }), r.note)),
      (d.dissent_names || []).length ? h('div', { class: 'note-line dissent', title: '결정과 다른 입장을 밝힌 사람이에요. 회의록에도 남아요.' },
        h('b', { text: '다른 입장 ' }), d.dissent_names.join(', ')) : null,
      canDecide ? decideForm(d) : null);
  }
  function decideForm(d, after) {
    const note = h('input', { placeholder: '이의가 있으면 이유 (선택)', maxlength: 300 });
    const go = action => {
      if (action === 'object' && !note.value.trim()) { note.focus(); toast('이의를 다는 이유를 한 줄 적어 주세요.'); return; }
      send({ type: 'decide', decision_id: d.id, action, note: note.value });
      if (after) after();
    };
    return h('div', { class: 'decide-form' }, note,
      h('button', { class: 'btn primary xs', type: 'button', on: { click: () => go('approve') } }, '승인'),
      h('button', { class: 'btn xs danger', type: 'button', on: { click: () => go('object') } }, '이의'));
  }
  function updateDecision(d) {
    if (!S.room) return;
    const i = S.room.decisions.findIndex(x => x.id === d.id);
    if (i >= 0) S.room.decisions[i] = d; else S.room.decisions.push(d);
    renderDecisions(); refreshDecisionCards();
    if (S.digest) panels().renderDigest();
  }
  function refreshDecisionCards() {
    if (!S.room) return;
    $$('.event.decision[data-decision-id]').forEach(el => {
      const d = S.room.decisions.find(x => x.id === el.dataset.decisionId);
      if (d) fillDecision(el, d);
    });
    if (S.minutesOpen && !$('#modal').hidden) {                     // 열려 있는 회의록의 결정 상태도 최신으로
      const m = S.messages.find(x => x.id === S.minutesOpen);
      const old = $('#modalBody .result-card');
      if (m && old) old.replaceWith(minutesBody(m));
    }
  }

  // ---- 2차 검증: 부탁한 사람의 미니미가 대화로 알려 준다
  function verifyCard(m, prev) {
    const v = m.meta || {};
    const req = S.byId[v.requester] || { name: nameOf(v.requester), color: colorOf(v.requester) };
    const sp = S.byId[v.speaker] || { name: nameOf(v.speaker) };
    const items = [
      ...(v.claims || []).map(c => {
        const [vl, vc] = VERDICT[c.verdict] || ['판정 없음', 'info'];
        return h('li', { class: vc || 'info' }, h('b', { class: 'k', text: vl }), h('span', { text: c.note || c.claim }));
      }),
      ...(v.missed || []).map(x => h('li', { class: 'warn' }, h('b', { class: 'k', text: '놓친 점' }), h('span', { text: x.replace(/\s*\[[^\]]{1,30}\]/g, '') }))),
      v.devil ? h('li', { class: 'info' }, h('b', { class: 'k', text: '반대 관점' }),
        h('span', { class: v.devil.cite ? 'src plain' : '', title: v.devil.cite ? `출처: ${v.devil.cite}` : '', text: v.devil.text })) : null,
    ];
    const target = v.target_text || '';
    const bubble = h('div', { class: 'bubble' },
      h('p', { class: 'lead' }, `${sp.name} 님 말을 확인해 봤어요`, target ? h('span', { class: 'q', text: ` "${target.length > 40 ? `${target.slice(0, 40)}…` : target}"` }) : null),
      h('ul', { class: 'vlist' }, items),
      (v.claims || []).length ? h('details', { class: 'more' }, h('summary', { text: '자세히' }),
        h('div', { class: 'claims' }, (v.claims || []).map(claimRow)),
        h('div', { class: 'hint', text: `고칠지는 사람이 정해요 · ${engineLabel(v.engine)}` })) : null);
    return h('div', { class: `row mini verify other c${req.color || 0} first${chained(m, prev) ? ' chain' : ''}` },
      miniAvatar(req),
      h('div', { class: 'col' }, miniHead(req, '2차 검증', m.ts), bubble));
  }
  function claimRow(c) {
    const [vl, vc] = VERDICT[c.verdict] || ['판정 없음', ''];
    const ev = (c.conflicts || []).map(x => ({ ...x, conflict: true })).concat(c.evidence || []);
    return h('div', { class: 'claim' },
      h('span', { class: `v ${vc}`, text: vl }), h('span', { class: 'c', text: c.claim }),
      c.note ? h('span', { class: 'note', text: c.note }) : null,
      h('details', {}, h('summary', { text: '논리 구조와 근거' }),
        h('dl', { class: 'toulmin' },
          h('dt', { text: '근거' }), h('dd', { class: c.grounds ? '' : 'none', text: c.grounds || '발언에 근거가 없어요' }),
          c.warrant ? [h('dt', { text: '전제' }), h('dd', { text: c.warrant })] : null,
          c.qualifier ? [h('dt', { text: '단정 표현' }), h('dd', { text: c.qualifier })] : null,
          (c.questions || []).length ? [h('dt', { text: '검증 질문' }), h('dd', { text: c.questions.join(' / ') })] : null),
        ev.map(e => h('div', { class: `ev${e.conflict ? ' conflict' : ''}` }, h('span', { class: 'lab', text: e.label }), h('span', { text: e.numeric || e.text })))));
  }

  // ---- 회의록: 도우미가 짧게 알리고, 자세한 건 창으로 연다
  function resultCard(m) {
    const x = m.meta || {};
    const st = x.stats || {};
    const row = botRow('result', [
      h('p', { text: x.summary || m.text }),
      h('div', { class: 'stats' }, h('span', {}, '발언 ', h('b', { text: st.messages || 0 })), h('span', {}, '미니미 ', h('b', { text: st.mini || 0 })),
        h('span', {}, '결정 ', h('b', { text: st.decisions || 0 })), h('span', {}, h('b', { text: `${st.minutes || 0}분` }))),
      h('div', { class: 'actions' },
        h('button', { class: 'btn sm', type: 'button', on: { click: () => openMinutes(m.id) } }, icon('doc'), '회의록 보기'),
        h('a', { class: 'btn sm ghost', href: `/api/rooms/${encodeURIComponent(S.roomId)}/minutes.md`, download: '' }, icon('download'), '내보내기')),
    ], m.ts);
    row.dataset.kind = 'result';
    return row;
  }
  function openMinutes(id) {
    const m = S.messages.find(x => x.id === id);
    if (!m) return;
    openModal({ eyebrow: '회의 도우미', title: '회의록', body: minutesBody(m), wide: true });
    S.minutesOpen = id;
    // 본인 확인은 회의가 끝난 뒤에 쌓이므로 지금 값으로 다시 그린다
    api('GET', `/api/rooms/${encodeURIComponent(S.roomId)}/review`).then(rv => {
      if (S.minutesOpen !== id || $('#modal').hidden) return;
      m.meta = { ...(m.meta || {}), review: rv };
      const old = $('#modalBody .result-card');
      if (old) old.replaceWith(minutesBody(m));
    }).catch(() => {});
  }
  function minutesBody(m) {
    const x = m.meta || {};
    const rv = x.review || {};
    const spoken = () => [x.summary || m.text, ...(x.issues || []).map(it => {
      const d = it.decision ? liveDecision(it.decision.id, it.decision) : null;
      return `${it.title}. ${d ? `결정, ${d.text}. ${d.status_ko || ''}` : '아직 결정 없음'}`;
    }), ...(x.next_steps || []).map(t => `다음 할 일, ${t}`)].join('. ');
    return h('div', { class: 'result-card' },
      h('div', { class: 'hrow', style: 'justify-content:space-between' }, h('p', { class: 'lead-text', style: 'margin:0', text: x.summary || m.text }), speakBtn(spoken)),
      rv.spoken ? h('div', { class: 'stats' }, h('span', {}, '미니미 발언 ', h('b', { text: rv.spoken })),
        h('span', {}, '본인 확인 ', h('b', { text: rv.reviewed })), h('span', {}, '정정 ', h('b', { text: rv.fix })),
        rv.fix_rate != null ? h('span', { title: '계획서 07 종료 기준: 발언 수정률 15% 이하' }, '수정률 ', h('b', { text: `${Math.round(rv.fix_rate * 100)}%` })) : null) : null,
      (x.issues || []).map((it, i) => {
        const d = it.decision ? liveDecision(it.decision.id, it.decision) : null;
        const s = d ? (DSTATUS[d.status] || ['', '']) : (it.status === 'untouched' ? ['미논의', 'plain'] : ['논의 중', 'info']);
        return h('div', { class: 'minutes-issue' },
          h('div', { class: 'h' }, h('span', { text: `${i + 1}. ${it.title}` }), tag(s[0], s[1])),
          (it.opinions || []).length ? h('ul', {}, it.opinions.map(o => h('li', { class: `op c${colorOf(o.uid)}` }, h('b', { text: o.who }), o.position ? ` (${o.position})` : '', ` ${o.text}`))) : null,
          (it.conflicts || []).map(c => h('div', { class: 'conf', text: `충돌 · ${c}` })),
          d ? h('div', { class: 'note-line' }, h('b', { text: '결정 ' }), d.text,
            d.status === 'pending' && (d.affected_names || []).length ? ` · ${d.affected_names.join(', ')} 확인 전` : '',
            (d.dissent_names || []).length ? ` · 다른 입장: ${d.dissent_names.join(', ')}` : '') : null);
      }),
      (x.questions || []).length ? h('div', { class: 'points' }, x.questions.map(q => h('div', { class: 'point' }, h('span', { class: 'k', text: `${q.who} 확인` }), h('span', { text: q.text })))) : null,
      (x.next_steps || []).length ? h('div', { class: 'points' }, x.next_steps.map(s2 => h('div', { class: 'point' }, h('span', { class: 'k', text: '다음' }), h('span', { text: s2 })))) : null,
      h('div', { class: 'modal-actions' },
        h('a', { class: 'btn', href: `/api/rooms/${encodeURIComponent(S.roomId)}/minutes.md`, download: '' }, icon('download'), '마크다운으로 내보내기')));
  }

  // ---- 입력 중
  function onTyping(d) {
    const key = `${d.user_id}|${!!d.mini}`;
    if (d.user_id === S.me && !d.mini) return;
    if (d.on) S.typing[key] = { label: d.label || '', until: Date.now() + (d.mini ? 30000 : 5000) };
    else delete S.typing[key];
    renderTyping();
  }
  function renderTyping() {
    const now = Date.now();
    const parts = [];
    for (const [key, v] of Object.entries(S.typing)) {
      if (v.until < now) { delete S.typing[key]; continue; }
      const [uid, mini] = key.split('|');
      parts.push(mini === 'true' ? `${nameOf(uid)}의 미니미가 ${v.label || '생각 중'}` : `${nameOf(uid)} 님이 입력 중`);
    }
    fill($('#typing'), parts.length ? [h('span', { class: 'dots' }, h('i'), h('i'), h('i')), parts.join(' · ')] : []);
  }
  setInterval(renderTyping, 1500);

  // ================================================================ 입력창
  function renderComposerState() {
    const m = me();
    const away = !!(m && m.mini_on);
    $('#composerWrap').hidden = S.observer || away;
    $('#observerBar').hidden = !S.observer;
    const bar = $('#awayBar');
    bar.hidden = !away || S.observer;
    if (away) {
      bar.className = `away-bar c${m.color || 0}`;
      fill(bar, avatar(m, { mini: true, size: 'sm' }), h('span', { class: 't' }, h('b', { text: '미니미가 대신 참석 중이에요. ' }), '확인된 입장과 보고서에 있는 말만 해요.'),
        h('button', { class: 'btn primary sm', type: 'button', on: { click: () => toggleAway(false) } }, '돌아왔어요'));
    }
    $$('[data-act="prep"],[data-act="digest"],[data-act="agenda"]').forEach(b => { b.hidden = S.observer; });
    $('#endBtn').hidden = S.observer;
    $$('#meMenu [data-mode]').forEach(b => { b.disabled = S.observer; });
  }
  function autosize() { const t = $('#input'); t.style.height = 'auto'; t.style.height = `${Math.min(160, t.scrollHeight)}px`; }
  function sendTyping(on) {
    const now = Date.now();
    if (on && now - S.typingSent < 2500) return;
    S.typingSent = on ? now : 0;
    send({ type: 'typing', on }, true);
  }
  function setComposerMode(mode) {
    S.cmode = mode;
    $$('.composer-modes button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.cmode === mode)));
    $('#input').placeholder = mode === 'refine' ? '한 줄만 적으면 미니미가 다듬어요' : '메시지 보내기';
  }
  function submitComposer(e) {
    if (e) e.preventDefault();
    const t = $('#input');
    const text = t.value.trim();
    if (!text) return;
    if (S.cmode === 'refine') {
      if (send({ type: 'refine', text })) {
        const card = $('#refineCard');
        card.hidden = false;
        fill(card, h('div', { class: 'head' }, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), '미니미가 다듬는 중'));
      }
      return;
    }
    if (send({ type: 'message', text })) { t.value = ''; autosize(); sendTyping(false); closeMention(); }
  }
  function showRefine(d) {
    const card = $('#refineCard');
    card.hidden = false;
    const ta = h('textarea', { rows: 2, value: d.text, id: 'refineText' });
    const done = () => { card.hidden = true; $('#input').value = ''; autosize(); setComposerMode('direct'); };
    fill(card,
      h('div', { class: 'head' }, icon('wand'), '미니미가 다듬었어요 · 보내기 전에 확인해 주세요', h('span', { class: 'grow' }), h('span', { text: engineLabel(d.engine) })),
      ta,
      h('div', { class: 'hrow' },
        h('button', { class: 'btn primary sm', type: 'button', on: { click: () => { if (send({ type: 'message', text: ta.value.trim() || d.text, refined_from: d.original })) done(); } } }, '이대로 보내기'),
        h('button', { class: 'btn sm', type: 'button', on: { click: () => { if (send({ type: 'message', text: d.original })) done(); } } }, '원래 문장으로'),
        h('button', { class: 'btn ghost sm', type: 'button', on: { click: () => { card.hidden = true; } } }, '취소')));
  }
  // @호출
  function onInputMention() {
    const t = $('#input');
    const upto = t.value.slice(0, t.selectionStart);
    const m = upto.match(/@([^\s@]{0,8})$/);
    if (!m) return closeMention();
    const list = S.members.filter(x => x.user_id !== S.me && x.name.startsWith(m[1])).sort((a, b) => (b.mini_on - a.mini_on));
    if (!list.length) return closeMention();
    S.mention = { start: upto.length - m[0].length, list, sel: 0 };
    renderMention();
  }
  function renderMention() {
    const pop = $('#mentionPop');
    pop.hidden = false;
    fill(pop, S.mention.list.map((x, i) => h('button', { type: 'button', class: `${i === S.mention.sel ? 'sel' : ''} c${x.color || 0}`, on: { mousedown: e => { e.preventDefault(); pickMention(i); } } },
      avatar(x, { size: 'sm', mini: x.mini_on }), h('span', { class: 'grow' }, x.mini_on ? `${x.name}의 미니미` : x.name),
      h('span', { class: 'muted sm', text: x.mini_on ? '대리 참석' : (x.online ? '접속 중' : '') }))));
  }
  function pickMention(i) {
    const t = $('#input');
    const x = S.mention.list[i];
    const before = t.value.slice(0, S.mention.start);
    const after = t.value.slice(t.selectionStart);
    t.value = `${before}@${x.name} ${after}`;
    const pos = before.length + x.name.length + 2;
    t.setSelectionRange(pos, pos);
    closeMention(); t.focus();
  }
  function closeMention() { S.mention = null; $('#mentionPop').hidden = true; }

  // ================================================================ 머릿속
  function renderDash() { const p = panels(); p.renderGate(); p.renderEvidence(); p.renderDrift(); p.renderEngine(); }
  function setTab(tab, flash = false) {
    S.dash = tab;
    $$('.tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    ['gate', 'evidence', 'drift', 'engine'].forEach(t => { $(`#tab-${t}`).hidden = t !== tab; });
    if (flash) { const el = $(`#tab-${tab}`); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  function showGateFor(msgId) {
    const g = S.gateByMsg.get(msgId);
    if (!g) { toast('이 판단 기록은 접속하기 전 것이라 볼 수 없어요.'); return; }
    S.selGate = g;
    panels().renderGate(); panels().renderEvidence();
    openRight(); setTab('gate', true);
  }
  function renderEnginePill() {
    const st = S.status;
    if (!st) return;
    let cls = 'rule'; let text = '규칙 대체';
    if (st.force_rule) text = '규칙 대체 (모델 끔)';
    else if (st.slow.startsWith('ollama')) { cls = 'local'; text = `로컬 ${st.slow.split(':').slice(1).join(':')}`; }
    else if (st.slow.startsWith('api')) { cls = 'api'; text = `API ${st.slow.split(':').slice(1).join(':')}`; }
    const pill = $('#enginePill');
    const vm = (st.verifier && st.verifier.method) || '';
    const weak = vm === 'lexical' && !st.slow.startsWith('rule') && !st.force_rule;   // 모델이 쓰는데 검증은 핵심어뿐
    pill.className = `engine ${cls}${weak ? ' weak' : ''}`;
    pill.hidden = cls === 'rule' && !weak;                // 규칙 모드는 사용자가 알 필요가 없어 숨긴다
    $('#engineText').textContent = weak ? `${text} · 근거 검증 약함` : text;
    pill.title = `판단 ${engineLabel(st.fast)} · 작성 ${engineLabel(st.slow)} · 임베딩 ${st.embed} · 근거 검증 ${VERIFIER_KO[vm] || vm || '-'}`
      + (weak ? '\nNLI 검증 모델이 없어 핵심어 검사로 대신하고 있어요. 시연 전에 requirements-ml.txt를 설치해 주세요.' : '');
  }

  // ================================================================ 모달 · 시트
  function openModal({ eyebrow = '', title = '', body, wide = false }) {
    $('#modalEyebrow').textContent = eyebrow;
    $('#modalTitle').textContent = title;
    $('.modal-card').classList.toggle('wide', wide);
    fill($('#modalBody'), body);
    $('#modal').hidden = false;
    dockDemo();
  }
  function closeModal() { $('#modal').hidden = true; S.digest = null; S.minutesOpen = null; dockDemo(); }
  function dockDemo() {
    // 오른쪽에 시트·모달이 열리면 시연 가이드는 왼쪽으로 비켜서 발표자가 언제든 다음 장면을 누를 수 있게 한다
    const left = !$('#sheet').hidden || !$('#modal').hidden || $('#rightPanel').classList.contains('open');
    $('#demoPanel').classList.toggle('dock-left', left);
    document.body.classList.toggle('demo-left', left && !$('#demoPanel').hidden);
  }
  function confirmModal({ eyebrow, title, body, ok = '확인', cancel = '취소', onOk, onCancel, danger = false }) {
    openModal({
      eyebrow, title, body: [typeof body === 'string' ? h('p', { class: 'lead-text', text: body }) : body,
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn', type: 'button', on: { click: () => { closeModal(); if (onCancel) onCancel(); } } }, cancel),
          h('button', { class: `btn primary${danger ? ' danger' : ''}`, type: 'button', on: { click: () => { closeModal(); if (onOk) onOk(); } } }, ok))],
    });
  }
  function openSheet(eyebrow, title) {
    $('#sheetEyebrow').textContent = eyebrow;
    $('#sheetTitle').textContent = title;
    $('#sheet').hidden = false;
    dockDemo();
  }
  function closeSheet() { $('#sheet').hidden = true; S.prep = null; dockDemo(); }

  // ================================================================ 시연 가이드
  // ---------------------------------------------------------------- 실전 시연 자동 진행 (app/autoplay.py)
  let autoTimer = null;
  function renderAutoplay(d) {
    const bar = $('#autoBar');
    S.autoplay = d;
    clearInterval(autoTimer);
    if (!d || !d.status || d.status === 'idle') { bar.hidden = true; return; }
    const skew = (d.now || Date.now() / 1000) - Date.now() / 1000;
    const ctl = (action, label) => h('button', { class: 'text-btn', type: 'button',
      on: { click: async () => { try { renderAutoplay(await api('POST', `/api/rooms/${encodeURIComponent(S.roomId)}/autoplay`, { action })); } catch (e) { toast(e.message, 'bad'); } } } }, label);
    const left = h('span', { class: 'left' });
    const paint = () => {
      const remain = d.until ? Math.max(0, Math.ceil(d.until - (Date.now() / 1000 + skew))) : 0;
      left.textContent = d.status === 'paused' ? '멈춤' : (d.next_label && remain ? `다음: ${d.next_label} · ${remain}초` : '');
    };
    const running = d.status === 'running' || d.status === 'paused';
    fill(bar,
      h('span', { class: `dot ${d.status}` }),
      h('b', { text: running ? `자동 진행 ${d.step || 0}/${d.total}` : '자동 진행' }),
      h('span', { class: 'lbl', text: d.label || '' }),
      left,
      running ? ctl('next', '바로 다음') : null,
      running ? (d.status === 'paused' ? ctl('resume', '이어서') : ctl('pause', '멈춤')) : null);
    bar.hidden = false;
    paint();
    if (running) autoTimer = setInterval(paint, 500);
  }

  // ---------------------------------------------------------------- 방 관리 (비밀번호는 서버 .env 의 ADMIN_PASSWORD)
  async function adminApi(method, path, pw, body) {
    const opt = { method, headers: { 'X-Admin-Password': pw } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(path, opt);
    let data = null;
    try { data = await r.json(); } catch { /* 본문 없음 */ }
    if (!r.ok) throw Object.assign(new Error((data && data.detail) || `요청 실패 (${r.status})`), { status: r.status });
    return data;
  }
  const ago = ts => {
    if (!ts) return '-';
    const s = Math.max(0, Date.now() / 1000 - ts);
    return s < 60 ? '방금' : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : `${Math.floor(s / 86400)}일 전`;
  };
  const MEETING_KO = { live: '회의 중', ended: '회의 끝', idle: '시작 전' };

  function openAdmin(note = '') {
    const pw = tabStore.get('minime.admin', '');
    if (!pw) return adminLogin(note);
    loadAdmin(pw);
  }
  function adminLogin(note = '') {
    const inp = h('input', { type: 'password', id: 'adminPw', placeholder: '비밀번호', inputmode: 'numeric', autocomplete: 'off' });
    const go = async () => {
      try { await adminApi('GET', '/api/rooms', inp.value); tabStore.set('minime.admin', inp.value); loadAdmin(inp.value); }
      catch (e) { toast(e.message, 'bad'); inp.select(); }
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) go(); });
    openModal({ eyebrow: '관리자', title: '비밀번호를 입력해 주세요', body: [
      note ? h('p', { class: 'muted sm', text: note }) : null,
      h('div', { class: 'row-form' }, inp, h('button', { class: 'btn primary', type: 'button', on: { click: go } }, '열기'))] });
    setTimeout(() => inp.focus(), 50);
  }
  async function loadAdmin(pw) {
    let rooms;
    try { rooms = await adminApi('GET', '/api/rooms', pw); }
    catch (e) { tabStore.del('minime.admin'); return adminLogin(e.status === 401 ? '비밀번호가 바뀌었거나 맞지 않아요.' : e.message); }
    const act = (label, cls, fn) => h('button', { class: `btn xs ${cls}`, type: 'button', on: { click: fn } }, label);
    const enter = r => () => { closeModal(); $('#roomInput').value = r.room_id; loadLobbyRoom(r.room_id); };
    const reset = r => () => confirmModal({
      eyebrow: '대화 초기화', title: `'${r.room_id}' 방의 대화를 지울까요?`,
      body: '팀원과 보고서·입장 카드, 안건은 그대로 두고 대화·결정·회의록만 지워요. 되돌릴 수 없어요.', ok: '대화 지우기', danger: true,
      onOk: async () => { try { await adminApi('POST', `/api/rooms/${encodeURIComponent(r.room_id)}/reset`, pw, { seed: false }); toast('대화를 지웠어요.'); } catch (e) { toast(e.message, 'bad'); } loadAdmin(pw); },
      onCancel: () => loadAdmin(pw) });
    const remove = r => () => confirmModal({
      eyebrow: '방 삭제', title: `'${r.room_id}' 방을 삭제할까요?`,
      body: '팀원·보고서·대화가 모두 지워지고, 접속 중인 화면은 로비로 돌아가요. 되돌릴 수 없어요.', ok: '삭제', danger: true,
      onOk: async () => { try { await adminApi('DELETE', `/api/rooms/${encodeURIComponent(r.room_id)}`, pw); toast('방을 삭제했어요.'); } catch (e) { toast(e.message, 'bad'); } loadAdmin(pw); },
      onCancel: () => loadAdmin(pw) });
    const rows = rooms.map(r => h('tr', {},
      h('td', {}, h('b', { text: r.room_id }), h('div', { class: 'muted sm', text: r.title || '' })),
      h('td', {}, h('div', { text: `${r.members}명 · 접속 ${r.online}${r.observers ? ` · 관전 ${r.observers}` : ''}` }),
        h('div', { class: 'muted sm', text: (r.names || []).join(' · ') + ((r.away || []).length ? ` (자리 비움: ${r.away.join(', ')})` : '') })),
      h('td', {}, h('div', { text: MEETING_KO[r.status] || r.status }), h('div', { class: 'muted sm', text: `대화 ${r.messages} · 결정 ${r.decisions}` })),
      h('td', { class: 'muted sm', text: ago(r.last_ts) }),
      h('td', { class: 'acts' }, act('들어가기', '', enter(r)), act('대화 초기화', 'ghost', reset(r)), act('삭제', 'danger', remove(r)))));
    const cur = !$('#lobby').hidden && !$('#lobbyRoom').hidden ? $('#lobbyRoom').dataset.room : '';
    const tool = (ic, label, desc, fn) => h('button', { class: 'admin-tool', type: 'button', on: { click: fn } },
      h('span', { class: 'admin-tool-ic', 'aria-hidden': 'true' }, icon(ic)),
      h('span', { class: 'admin-tool-txt' }, h('b', { text: label }), h('span', { text: desc })));
    openModal({ eyebrow: '관리자', title: '시연과 방 관리', wide: true, body: [
      h('section', { class: 'admin-sec' },
        h('h4', { class: 'admin-sub', text: '시연 도구' }),
        h('div', { class: 'admin-tools' },
          tool('play', '예시 회의방 열기', '대화가 준비된 demo 방으로 가요.', () => { closeModal(); lobbyTab('join'); $('#roomInput').value = 'demo'; loadLobbyRoom('demo'); }),
          tool('users', '연습 방 만들기', '예시 팀원 자료가 채워진 새 방을 만들어요.', () => { closeModal(); lobbyTab('create', { seed: true }); }),
          tool('flag', '발표용 방 만들기', '발표 주제의 안건과 쟁점이 채워진 빈 방을 만들어요.', () => { closeModal(); lobbyTab('create', { seed: 'final' }); }),
          tool('eye', '발표 화면으로 보기', cur ? `'${cur}' 방을 자리 없이 지켜봐요.` : '첫 화면에서 방을 먼저 찾아 주세요.', cur ? () => { closeModal(); join(cur, null, true); } : null))),
      h('section', { class: 'admin-sec' },
        h('h4', { class: 'admin-sub' }, '회의방', h('span', { class: 'admin-count', text: String(rooms.length) })),
        rooms.length ? h('div', { class: 'admin-table' }, h('table', {},
          h('thead', {}, h('tr', {}, ['방', '팀원', '상태', '마지막 활동', ''].map(t => h('th', { text: t })))),
          h('tbody', {}, rows))) : h('div', { class: 'admin-empty' }, h('b', { text: '아직 만든 방이 없어요' }), h('span', { text: '위의 시연 도구나 첫 화면의 새 방 만들기로 시작해 보세요.' }))),
      h('div', { class: 'modal-actions admin-actions' },
        h('button', { class: 'btn ghost', type: 'button', on: { click: () => { tabStore.del('minime.admin'); closeModal(); } } }, icon('shield', 'xs'), '잠그기'),
        h('button', { class: 'btn', type: 'button', on: { click: () => loadAdmin(pw) } }, '새로고침'))] });
    const off = $('.admin-tool:last-child'); if (off && !cur) off.disabled = true;
  }

  function openDemoPanel() {
    $('#demoPanel').hidden = false;
    $('#demoPanel').classList.remove('min');
    $('#demoBtn').setAttribute('aria-pressed', 'true');
    renderDemo(); dockDemo();
  }
  function closeDemoPanel() { $('#demoPanel').hidden = true; $('#demoBtn').setAttribute('aria-pressed', 'false'); dockDemo(); }
  function onDemo(d) {
    const prev = S.demoPrev || {};
    S.demoPrev = { scene: d.scene, status: d.status };
    if (d.status === 'running' && d.scene >= 0) S.demoSel = d.scene;
    if (d.status === 'done' && prev.status !== 'done' && d.scene >= 0) S.demoSel = Math.min(d.scene + 1, (d.scenes || []).length - 1);
    renderDemo();
    if (d.status === 'running' && (prev.scene !== d.scene || prev.status !== 'running')) applyDemoFocus(d);
    if (d.status === 'done' && prev.status === 'running') {
      if (S.prep && S.prep.preview && (d.view || '').startsWith('prep:')) { S.prep.tab = 4; panels().refreshPrep(); }
      if (d.focus === 'minutes' || d.focus === 'verify') {
        const kind = d.focus === 'minutes' ? 'result' : 'verify';
        const last = [...S.messages].reverse().find(m => m.kind === kind);
        if (last) flashMsg(last.id);
      }
      if ((d.view || '').startsWith('digest:')) panels().refreshDigestPreview();
    }
    if (S.digest && S.digest.preview && d.status === 'running') panels().refreshDigestPreview();
  }
  function applyDemoFocus(d) {
    const v = d.view || '';
    if (v.startsWith('prep:')) {
      const uid = v.split(':')[1];
      panels().openPrep(uid, { tab: 1, preview: uid !== S.me });
    } else if (S.prep && S.prep.preview) closeSheet();
    if (!v.startsWith('digest:') && S.digest && S.digest.preview) closeModal();
    if (['gate', 'evidence', 'drift', 'engine'].includes(d.focus)) { setTab(d.focus, true); if (S.observer) openRight(); }
    if (d.focus === 'agenda') { const el = $('#issueList'); el.classList.remove('focus-ring'); void el.offsetWidth; el.classList.add('focus-ring'); }
  }
  function flashMsg(id) {
    const el = S.msgEls.get(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('focus-ring'); void el.offsetWidth; el.classList.add('focus-ring');
  }
  function renderDemo() {
    const d = S.demo;
    if ($('#demoPanel').hidden || !d) return;
    const scenes = d.scenes || [];
    const sel = clip(S.demoSel, 0, scenes.length - 1);
    const sc = scenes[sel] || {};
    const running = d.status === 'running';
    const done = d.done || [];
    fill($('#demoSteps'), scenes.map((s, i) => h('li', {}, h('button', {
      type: 'button', class: done.includes(i) ? 'done' : '', 'aria-current': String(i === sel), title: `${i}. ${s.title}`, 'aria-label': `${i}. ${s.title}`,
      on: { click: () => { S.demoSel = i; renderDemo(); } },
    }))));
    $('#demoMetric').textContent = `장면 ${sel} / ${scenes.length - 1} · ${sc.metric || ''}`;
    $('#demoTitle').textContent = sc.title || '';
    $('#demoNarration').textContent = sc.narration || '';
    const st = $('#demoStatus');
    st.className = `demo-status${running ? ' running' : ''}`;
    if (running) fill(st, h('span', { class: 'dots' }, h('i'), h('i'), h('i')), d.scene === sel ? (d.step || '실행 중') : `장면 ${d.scene} 실행 중`);
    else if (d.status === 'error') fill(st, icon('alert', 'xs'), d.step || '오류가 났어요');
    else if (done.includes(sel)) fill(st, icon('check', 'xs'), '실행했어요');
    else fill(st, sel === 0 ? '0번부터 시작하면 방이 시연 상태로 바뀌어요' : '실행하면 모든 접속자 화면이 같이 움직여요');
    $('#demoRun').disabled = running;
    $('#demoNext').disabled = running || sel >= scenes.length - 1;
    $('#demoAuto').textContent = running && d.auto ? '멈추기' : '자동 재생';
    $('#demoAuto').disabled = running && !d.auto;
    if (running) $('#demoSpeed').value = String(d.speed || 1);
  }
  async function demoRun(scene, auto = false) {
    const go = async () => {
      try { S.demo = await api('POST', `/api/demo/${encodeURIComponent(S.roomId)}/run`, { scene, auto, speed: Number($('#demoSpeed').value) }); S.demoSel = scene; renderDemo(); } catch (e) { toast(e.message, 'bad'); }
    };
    if (scene === 0 && S.messages.length) {
      confirmModal({ eyebrow: '시연', title: '방을 시연 시작 상태로 되돌릴까요?', body: '지금 방의 대화·결정·준비 내용이 지워지고 시연 시나리오로 다시 채워져요.', ok: '되돌리고 시작', onOk: go });
      return;
    }
    if (scene > 0 && S.demo && !(S.demo.done || []).length) {
      confirmModal({ eyebrow: '시연', title: '0번 장면부터 할까요?', body: '장면은 앞 장면의 결과를 이어 받아요. 처음이면 0번부터 실행하는 게 안전해요.', ok: '이 장면만 실행', onOk: go });
      return;
    }
    await go();
  }

  // ================================================================ 반응형 패널
  function openLeft() { $('#leftPanel').classList.add('open'); scrim(true); setNav('left'); }
  function openRight() { $('#rightPanel').classList.add('open'); scrim(true); setNav('right'); dockDemo(); }
  function closePanels() { $('#leftPanel').classList.remove('open'); $('#rightPanel').classList.remove('open'); scrim(false); setNav('chat'); dockDemo(); }
  function scrim(on) { $('#scrim').hidden = !on; $('#scrim').classList.toggle('on', on); }
  function setNav(k) { $$('#bottomNav button').forEach(b => b.setAttribute('aria-current', String(b.dataset.nav === k))); }
  function leave() {
    tabStore.del('minime.session');
    const url = new URL(location.href); url.searchParams.set('lobby', '1'); history.replaceState(null, '', url);
    showLobby(S.roomId);
  }
  function closeMenus(except) { ['#meMenu'].forEach(id => { if (id !== except) $(id).hidden = true; }); }

  // ================================================================ 정적 바인딩
  function bindStatic() {
    $('#roomForm').addEventListener('submit', e => { e.preventDefault(); const v = $('#roomInput').value.trim(); if (v) loadLobbyRoom(v); });
    $('#newMemberForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.currentTarget; const room = $('#lobbyRoom').dataset.room;
      try {
        const m = await api('POST', `/api/rooms/${encodeURIComponent(room)}/members`, { name: f.name.value, role: f.role.value });
        f.reset();
        enter(room, m.user_id, () => afterSeat(m.user_id, { name: m.name, isNew: true }));
      } catch (err) { toast(err.message, 'bad'); }
    });
    document.addEventListener('minime:guide-mode', () => renderLobbyNext());
    $('#adminBtn').addEventListener('click', () => openAdmin());
    $('#enterAsMe').addEventListener('click', () => enterAsMe());
    $('#backToList').addEventListener('click', () => { $('#roomInput').value = ''; showRoomList(); });
    $('#tabJoin').addEventListener('click', () => lobbyTab('join'));
    $('#tabCreate').addEventListener('click', () => lobbyTab('create'));
    $('#newRoomForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.currentTarget;
      const issues = f.issues.value.split('\n').map(s => s.trim()).filter(Boolean).map(line => {
        const [t, opts] = line.split(/[:：]/);
        return { title: t.trim(), options: opts ? opts.split(/[,，/]/).map(s => s.trim()).filter(Boolean) : [] };
      });
      try {
        await api('POST', '/api/rooms', { room_id: f.room_id.value.trim(), title: f.title.value, agenda: f.agenda.value, issues, listed: f.listed.checked, seed: f.dataset.seed || (f.seed_live.checked ? 'live' : false) });
        const id = f.room_id.value.trim();
        f.reset(); lobbyTab('join'); $('#roomInput').value = id; loadLobbyRoom(id);
        toast('방을 만들었어요. 내 프로필로 들어가 보세요.');
      } catch (err) { toast(err.message, 'bad'); }
    });

    $('#composer').addEventListener('submit', submitComposer);
    const input = $('#input');
    input.addEventListener('input', () => { autosize(); sendTyping(true); clearTimeout(S.typingOffT); S.typingOffT = setTimeout(() => sendTyping(false), 3000); onInputMention(); });
    input.addEventListener('keydown', e => {
      if (S.mention) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); S.mention.sel = (S.mention.sel + (e.key === 'ArrowDown' ? 1 : -1) + S.mention.list.length) % S.mention.list.length; renderMention(); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); pickMention(S.mention.sel); return; }
        if (e.key === 'Escape') { closeMention(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submitComposer(); }
    });
    input.addEventListener('blur', () => setTimeout(closeMention, 150));
    $$('.composer-modes button').forEach(b => b.addEventListener('click', () => {
      setComposerMode(b.dataset.cmode === 'refine' && S.cmode === 'refine' ? 'direct' : b.dataset.cmode);
      input.focus();
    }));

    $$('#meMenu [data-mode]').forEach(b => b.addEventListener('click', () => { $('#meMenu').hidden = true; send({ type: 'mode', mode: b.dataset.mode }); }));
    $$('.tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
    const eng = $('#enginePill');
    eng.addEventListener('click', () => { setTab('engine', true); openRight(); });
    eng.addEventListener('keydown', e => { if (e.key === 'Enter') { setTab('engine', true); openRight(); } });
    $('#inviteBtn').addEventListener('click', () => panels().openInvite());
    $('#endBtn').addEventListener('click', () => {
      $('#meMenu').hidden = true;
      if (S.room && S.room.meeting && S.room.meeting.status === 'ended') {
        confirmModal({ eyebrow: '새 회의', title: '다음 회의를 시작할까요?', body: '안건과 쟁점, 결정 기록은 그대로 이어져요. 지난 회의록은 대화에 남아 있어요.', ok: '시작하기', onOk: () => send({ type: 'start_meeting' }) });
        return;
      }
      confirmModal({ eyebrow: '회의 종료', title: '회의를 끝내고 회의록을 만들까요?', body: '쟁점별 의견과 결정 상태가 정리돼요. 보류된 결정은 불참자가 확인할 때까지 남아요.', ok: '끝내고 정리', onOk: () => send({ type: 'end_meeting' }) });
    });
    syncVoiceBtn();
    $('#voiceBtn').addEventListener('click', () => {
      const on = !voiceOn(); store.set('minime.voice', on); syncVoiceBtn();
      if (!on && window.speechSynthesis) window.speechSynthesis.cancel();
      if (on && !window.speechSynthesis) return toast('이 브라우저는 음성 읽기를 지원하지 않아요.', 'bad');
      if (on) { const u = new SpeechSynthesisUtterance('미니미가 말하면 소리로 읽어 드릴게요.'); u.lang = 'ko-KR'; window.speechSynthesis.speak(u); }
      toast(on ? '미니미가 말하면 소리로 읽어요.' : '소리로 읽기를 껐어요.');
    });
    $('#themeBtn').addEventListener('click', () => {
      const cur = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = cur; store.set('minime.theme', cur); $('#meMenu').hidden = true;
    });
    $('#meBtn').addEventListener('click', e => { e.stopPropagation(); closeMenus('#meMenu'); $('#meMenu').hidden = !$('#meMenu').hidden; });
    document.addEventListener('click', e => {
      if (!e.target.closest('.pop-wrap')) closeMenus();
      if (!$('#popover').hidden && !e.target.closest('.popover') && !e.target.closest('.src')) $('#popover').hidden = true;
      if (!e.target.closest('.row.acts-open')) $$('.row.acts-open').forEach(x => x.classList.remove('acts-open'));
      const b = e.target.closest('[data-act]');
      if (!b) return;
      closeMenus();
      const act = b.dataset.act;
      if (act === 'prep') panels().openPrep(S.me);
      else if (act === 'digest') { if (send({ type: 'digest' })) setTimeout(() => { if (!S.digest) toast('아직 기록이 없어요. 자리 비움을 켰다가 돌아오면 생겨요.'); }, 700); }
      else if (act === 'agenda') { if (S.observer) toast('발표 화면에서는 안건을 바꿀 수 없어요.'); else panels().openAgenda(); }
      else if (act === 'leave') leave();
      else if (act === 'guide') openGuide();
      else if (act === 'privacy') { if (S.observer || !S.me) toast('자리를 고른 뒤에 볼 수 있어요.'); else guide().openConsent(S.roomId, S.me, { current: (me() || {}).consent, change: true }).then(r => { if (r && r.member && S.prep) panels().refreshPrep(); }); }
    });
    $('#modal').addEventListener('click', e => { if (e.target.closest('[data-close]')) closeModal(); });
    $('#sheet').addEventListener('click', e => { if (e.target.closest('[data-sclose]')) closeSheet(); });
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (!$('#popover').hidden) { $('#popover').hidden = true; return; }
      if (!$('#modal').hidden) { closeModal(); return; }
      if (!$('#sheet').hidden) { closeSheet(); return; }
      closeMenus(); closePanels();
    });
    $('#openLeft').addEventListener('click', openLeft);
    $('#brainBtn').addEventListener('click', () => { if ($('#rightPanel').classList.contains('open')) closePanels(); else { renderDash(); openRight(); } });
    $('#closeRight').addEventListener('click', closePanels);
    $('#scrim').addEventListener('click', closePanels);
    $$('#bottomNav button').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.nav;
      closePanels();
      if (k === 'left') openLeft();
      else if (k === 'right') { renderDash(); openRight(); }
      else if (k === 'prep') { if (S.observer) toast('발표 화면에는 내 미니미가 없어요.'); else panels().openPrep(S.me); }
    }));

    $('#demoBtn').addEventListener('click', () => { closeMenus(); if ($('#demoPanel').hidden) openDemoPanel(); else closeDemoPanel(); });
    $('#demoClose').addEventListener('click', closeDemoPanel);
    $('#demoMin').addEventListener('click', () => $('#demoPanel').classList.toggle('min'));
    $('#demoRun').addEventListener('click', () => demoRun(S.demoSel));
    $('#demoNext').addEventListener('click', () => { S.demoSel = Math.min(S.demoSel + 1, ((S.demo && S.demo.scenes) || []).length - 1); demoRun(S.demoSel); });
    $('#demoAuto').addEventListener('click', async () => {
      if (S.demo && S.demo.status === 'running' && S.demo.auto) { try { S.demo = await api('POST', `/api/demo/${encodeURIComponent(S.roomId)}/stop`); renderDemo(); } catch (e) { toast(e.message, 'bad'); } return; }
      demoRun(S.demoSel, true);
    });
    $('#demoRestart').addEventListener('click', () => { S.demoSel = 0; demoRun(0); });
    addEventListener('resize', () => { if (innerWidth > 900 && $('#leftPanel').classList.contains('open')) closePanels(); });
  }

  init();
})();
